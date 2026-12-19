import uuid

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateTimeRangeField, RangeOperators
from django.db import models
from django.db.models import F, Q

from apps.clientes.models import Cliente
from apps.locais.models import Local
from apps.tipos_atendimento.models import TipoAtendimento


class TipoRecurso(models.TextChoices):
    PROFISSIONAL = "PROFISSIONAL", "Profissional"
    ESPACO = "ESPACO", "Espaço / Sala"


class DiaSemana(models.IntegerChoices):
    SEGUNDA = 0, "Segunda-feira"
    TERCA = 1, "Terça-feira"
    QUARTA = 2, "Quarta-feira"
    QUINTA = 3, "Quinta-feira"
    SEXTA = 4, "Sexta-feira"
    SABADO = 5, "Sábado"
    DOMINGO = 6, "Domingo"


class TipoOcupacao(models.TextChoices):
    RESERVA = "RESERVA", "Reserva"
    BLOQUEIO = "BLOQUEIO", "Bloqueio"


class StatusReserva(models.TextChoices):
    CONFIRMADA = "CONFIRMADA", "Confirmada"
    REALIZADA = "REALIZADA", "Realizada"
    CANCELADA = "CANCELADA", "Cancelada"
    NAO_COMPARECEU = "NAO_COMPARECEU", "Não compareceu"


class OrigemReserva(models.TextChoices):
    PAINEL = "PAINEL", "Painel"
    PORTAL = "PORTAL", "Portal público"


class Recurso(models.Model):
    """O que fica ocupado em uma reserva: um profissional ou uma sala/espaço.

    Pertence a um `Local` (unidade). Se `servicos` estiver vazio, aceita todos
    os tipos de atendimento ativos; se preenchido, restringe o catálogo àqueles
    serviços habilitados para este recurso.
    """

    local = models.ForeignKey(
        Local, on_delete=models.PROTECT, related_name="recursos", verbose_name="unidade / local"
    )
    nome = models.CharField("nome", max_length=150)
    tipo = models.CharField(
        "tipo de recurso",
        max_length=20,
        choices=TipoRecurso.choices,
        default=TipoRecurso.PROFISSIONAL,
    )
    descricao = models.TextField("descrição", blank=True, default="")
    servicos = models.ManyToManyField(
        TipoAtendimento,
        blank=True,
        related_name="recursos",
        verbose_name="serviços habilitados",
    )
    ativo = models.BooleanField("ativo", default=True)

    criado_em = models.DateTimeField("criado em", auto_now_add=True)
    atualizado_em = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "recurso"
        verbose_name_plural = "recursos"
        ordering = ["nome"]

    def __str__(self) -> str:
        return f"{self.nome} ({self.local.nome})"

    def aceita_servico(self, servico: TipoAtendimento) -> bool:
        if not self.servicos.exists():
            return True
        return self.servicos.filter(pk=servico.pk).exists()


class RegraExpediente(models.Model):
    """Janela semanal de funcionamento de um recurso, com pausa opcional (ex.: almoço)."""

    recurso = models.ForeignKey(
        Recurso, on_delete=models.CASCADE, related_name="expedientes", verbose_name="recurso"
    )
    dia_semana = models.PositiveSmallIntegerField("dia da semana", choices=DiaSemana.choices)
    hora_inicio = models.TimeField("hora de início")
    hora_fim = models.TimeField("hora de fim")
    pausa_inicio = models.TimeField("início da pausa", null=True, blank=True)
    pausa_fim = models.TimeField("fim da pausa", null=True, blank=True)
    ativo = models.BooleanField("ativo", default=True)

    class Meta:
        verbose_name = "regra de expediente"
        verbose_name_plural = "regras de expediente"
        ordering = ["recurso_id", "dia_semana"]
        constraints = [
            models.UniqueConstraint(
                fields=["recurso", "dia_semana"],
                name="uniq_expediente_recurso_dia",
            ),
            models.CheckConstraint(
                condition=Q(hora_fim__gt=F("hora_inicio")),
                name="ck_expediente_fim_maior_inicio",
            ),
            models.CheckConstraint(
                condition=(
                    Q(pausa_inicio__isnull=True, pausa_fim__isnull=True)
                    | Q(
                        pausa_inicio__isnull=False,
                        pausa_fim__isnull=False,
                        pausa_fim__gt=F("pausa_inicio"),
                        pausa_inicio__gt=F("hora_inicio"),
                        pausa_fim__lt=F("hora_fim"),
                    )
                ),
                name="ck_expediente_pausa_valida",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.recurso.nome} - {self.get_dia_semana_display()} ({self.hora_inicio:%H:%M}-{self.hora_fim:%H:%M})"


class Ocupacao(models.Model):
    """Fonte única de ocupação de intervalo `[inicio, fim)` por recurso no PostgreSQL.

    Unifica reservas confirmadas e bloqueios (folga, feriado, manutenção) sob a
    mesma `ExclusionConstraint` condicional (`liberada_em__isnull=True`), usando
    apenas colunas da própria tabela — garantindo atomicidade real em disputas
    concorrentes reserva×reserva e reserva×bloqueio, preservando o histórico ao
    liberar a ocupação.
    """

    recurso = models.ForeignKey(
        Recurso, on_delete=models.PROTECT, related_name="ocupacoes", verbose_name="recurso"
    )
    periodo = DateTimeRangeField("período [início, fim)")
    tipo = models.CharField("tipo", max_length=20, choices=TipoOcupacao.choices, db_index=True)
    motivo = models.TextField("motivo", blank=True, default="")
    reserva = models.ForeignKey(
        "Reserva",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="historico_ocupacoes",
        verbose_name="reserva vinculada",
    )
    liberada_em = models.DateTimeField("liberada em", null=True, blank=True, db_index=True)
    criado_em = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        verbose_name = "ocupação"
        verbose_name_plural = "ocupações"
        ordering = ["periodo"]
        constraints = [
            models.CheckConstraint(
                name="ck_ocupacao_ativa_periodo_nao_vazio",
                condition=Q(liberada_em__isnull=False) | Q(periodo__isempty=False),
            ),
            ExclusionConstraint(
                name="excl_ocupacao_recurso_periodo_ativa",
                expressions=[
                    (F("recurso"), RangeOperators.EQUAL),
                    (F("periodo"), RangeOperators.OVERLAPS),
                ],
                condition=Q(liberada_em__isnull=True),
            ),
        ]
        indexes = [
            models.Index(fields=["recurso", "liberada_em"]),
        ]

    def __str__(self) -> str:
        estado = "ativa" if self.liberada_em is None else "liberada"
        return f"{self.recurso.nome} [{self.tipo}] ({estado})"


class Reserva(models.Model):
    """Reserva no motor por intervalo.

    Guarda os dados de contato diretamente no registro para o portal público
    funcionar sem exigir CPF/CNPJ nem expor ou sobrescrever cadastros
    administrativos de `Cliente`. O vínculo com `Cliente` é opcional.
    """

    recurso = models.ForeignKey(
        Recurso, on_delete=models.PROTECT, related_name="reservas", verbose_name="recurso"
    )
    servico = models.ForeignKey(
        TipoAtendimento,
        on_delete=models.PROTECT,
        related_name="reservas",
        verbose_name="serviço",
    )
    ocupacao_ativa = models.OneToOneField(
        Ocupacao,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reserva_ativa",
        verbose_name="ocupação ativa",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reservas",
        verbose_name="cliente (opcional)",
    )

    contato_nome = models.CharField("nome do contato", max_length=150)
    contato_telefone = models.CharField("telefone", max_length=30, blank=True, default="")
    contato_email = models.EmailField("e-mail", max_length=254, blank=True, default="")

    inicio = models.DateTimeField("início", db_index=True)
    fim = models.DateTimeField("fim")
    duracao_minutos = models.PositiveIntegerField("duração (minutos)")

    status = models.CharField(
        "status",
        max_length=20,
        choices=StatusReserva.choices,
        default=StatusReserva.CONFIRMADA,
        db_index=True,
    )
    origem = models.CharField(
        "origem",
        max_length=20,
        choices=OrigemReserva.choices,
        default=OrigemReserva.PAINEL,
    )

    observacoes = models.TextField("observações", blank=True, default="")
    motivo_cancelamento = models.TextField("motivo do cancelamento", blank=True, default="")
    relatorio = models.TextField("relatório / resumo", blank=True, default="")

    chave_idempotencia = models.CharField(
        "chave de idempotência", max_length=100, null=True, blank=True, unique=True
    )
    assinatura_idempotencia = models.CharField(max_length=64, blank=True, default="")
    atendimento_legado = models.OneToOneField(
        "agendamentos.Atendimento",
        on_delete=models.PROTECT,
        related_name="reserva_intervalo",
        null=True,
        blank=True,
    )
    token_publico = models.UUIDField(
        "token público", default=uuid.uuid4, unique=True, editable=False
    )
    token_expira_em = models.DateTimeField("expiração do token", null=True, blank=True)

    criado_em = models.DateTimeField("criado em", auto_now_add=True)
    atualizado_em = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "reserva"
        verbose_name_plural = "reservas"
        ordering = ["-inicio"]
        constraints = [
            models.CheckConstraint(
                condition=Q(fim__gt=F("inicio")),
                name="ck_reserva_fim_maior_inicio",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.contato_nome} - {self.recurso.nome} ({self.inicio:%d/%m/%Y %H:%M})"
