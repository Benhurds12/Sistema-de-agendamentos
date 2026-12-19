from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models

validar_hex = RegexValidator(
    regex=r"^#[0-9A-Fa-f]{6}$",
    message="Informe uma cor hexadecimal válida no formato #RRGGBB.",
)


class SegmentoOrganizacao(models.TextChoices):
    CLINICA = "clinica", "Clínicas & Consultórios"
    CORPORATIVO = "corporativo", "Reuniões & Corporativo"
    SERVICOS = "servicos", "Serviços & Atendimento"


class ModoExibicaoLogo(models.TextChoices):
    ICONE_TEXTO = "icone_texto", "Ícone + Nome"
    LOGO_COMPLETA = "logo_completa", "Logo horizontal completa"


class Organizacao(models.Model):
    """Identidade visual, vocabulário e políticas da instalação.

    No modelo de uma instalação por organização, mantém um registro ativo
    que alimenta tanto o painel da equipe quanto o portal público `/agendar/<slug>`.
    """

    nome = models.CharField("nome", max_length=120, default="Aurora Saúde Integrada")
    slug = models.SlugField("slug público", max_length=80, unique=True, default="agenda")
    subtitulo = models.CharField(
        "subtítulo operacional", max_length=160, blank=True, default="Gestão de Agenda e Unidades"
    )
    logo = models.ImageField(
        "logotipo", upload_to="organizacao/logos/", null=True, blank=True
    )
    modo_logo = models.CharField(
        "modo de exibição da logo",
        max_length=20,
        choices=ModoExibicaoLogo.choices,
        default=ModoExibicaoLogo.ICONE_TEXTO,
    )
    cor_primaria = models.CharField(
        "cor institucional",
        max_length=7,
        default="#0F5E4C",
        validators=[validar_hex],
    )
    segmento = models.CharField(
        "segmento",
        max_length=20,
        choices=SegmentoOrganizacao.choices,
        default=SegmentoOrganizacao.CLINICA,
    )
    mensagem_publica = models.CharField(
        "mensagem do portal público",
        max_length=240,
        blank=True,
        default="Escolha o serviço, o profissional ou espaço e o melhor horário disponível.",
    )
    fuso_horario = models.CharField(
        "fuso horário", max_length=64, default="America/Sao_Paulo"
    )

    # Políticas de disponibilidade e portal
    passo_disponibilidade_minutos = models.PositiveSmallIntegerField(
        "passo de horários (min)",
        default=30,
        validators=[MinValueValidator(5), MaxValueValidator(120)],
    )
    antecedencia_minima_minutos = models.PositiveIntegerField(
        "antecedência mínima para agendar (min)", default=30
    )
    antecedencia_cancelamento_minutos = models.PositiveIntegerField(
        "antecedência mínima para cancelar pelo portal (min)", default=60
    )
    horizonte_maximo_dias = models.PositiveSmallIntegerField(
        "horizonte máximo de agendamento (dias)",
        default=30,
        validators=[MinValueValidator(1), MaxValueValidator(365)],
    )
    ativa = models.BooleanField("ativa", default=True)

    criado_em = models.DateTimeField("criado em", auto_now_add=True)
    atualizado_em = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "organização"
        verbose_name_plural = "organizações"
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.nome} ({self.slug})"

    @classmethod
    def obter_ativa(cls) -> "Organizacao":
        org = cls.objects.filter(ativa=True).order_by("id").first()
        if org is not None:
            return org
        org, _ = cls.objects.get_or_create(slug="agenda")
        return org
