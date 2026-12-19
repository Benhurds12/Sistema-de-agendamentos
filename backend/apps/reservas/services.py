"""Motor de disponibilidade, ocupações e reservas por intervalo no PostgreSQL.

Toda reserva e todo bloqueio disputam o mesmo intervalo `[inicio, fim)` na
tabela `Ocupacao`, protegida pela `ExclusionConstraint` condicional
(`liberada_em IS NULL`). Isso garante atomicidade no banco tanto em
reserva×reserva quanto em reserva×bloqueio, sem perder histórico ao liberar.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from hashlib import sha256
import json
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db import IntegrityError, transaction
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError

from apps.clientes.models import Cliente
from apps.locais.agenda import ativar_agenda_intervalos, atendimentos_legados_futuros, travar_local
from apps.organizacao.models import Organizacao
from apps.tipos_atendimento.models import TipoAtendimento

from .models import (
    Ocupacao,
    OrigemReserva,
    Recurso,
    RegraExpediente,
    Reserva,
    StatusReserva,
    TipoOcupacao,
)


class ConflitoOcupacaoError(APIException):
    """HTTP 409 Conflict — conflito recuperável de horário/ocupação."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "conflito_ocupacao"

    def __init__(self, mensagem: str, *, detalhe_extra: dict | None = None):
        payload: dict = {"nao_campo": [mensagem]}
        if detalhe_extra:
            payload.update(detalhe_extra)
        super().__init__(detail=payload)


@dataclass(frozen=True)
class SlotDisponivel:
    inicio: datetime
    fim: datetime


def fuso_organizacao(org: Organizacao | None = None) -> ZoneInfo:
    org_ativa = org or Organizacao.obter_ativa()
    try:
        return ZoneInfo(org_ativa.fuso_horario)
    except (ValueError, ZoneInfoNotFoundError):
        return ZoneInfo("America/Sao_Paulo")


def instante_utc(valor: datetime, fuso: ZoneInfo) -> datetime:
    if timezone.is_aware(valor):
        return valor.astimezone(UTC)
    candidatos = {
        candidato
        for fold in (0, 1)
        if (candidato := valor.replace(tzinfo=fuso, fold=fold).astimezone(UTC))
        .astimezone(fuso).replace(tzinfo=None) == valor
    }
    if len(candidatos) != 1:
        raise ValueError("Horário inexistente ou ambíguo no fuso da agenda. Informe o offset.")
    return candidatos.pop()


def _interpretar_horario(valor: datetime, fuso: ZoneInfo, campo: str) -> datetime:
    try:
        return instante_utc(valor, fuso)
    except ValueError as exc:
        raise ValidationError({campo: [str(exc)]}) from exc


def _janelas_trabalho_do_dia(
    regra: RegraExpediente, data_alvo: date, tz: ZoneInfo
) -> list[tuple[datetime, datetime]]:
    """Devolve 1 janela (sem pausa) ou 2 janelas (antes e depois da pausa)."""
    limites = [(regra.hora_inicio, regra.hora_fim)]
    if regra.pausa_inicio and regra.pausa_fim:
        limites = [
            (regra.hora_inicio, regra.pausa_inicio), (regra.pausa_fim, regra.hora_fim),
        ]
    janelas = []
    for primeiro, ultimo in limites:
        try:
            inicio = instante_utc(datetime.combine(data_alvo, primeiro), tz)
            fim = instante_utc(datetime.combine(data_alvo, ultimo), tz)
        except ValueError:
            continue
        if inicio < fim:
            janelas.append((inicio, fim))
    return janelas


def _validar_intervalo_no_expediente(
    recurso: Recurso, inicio: datetime, fim: datetime, tz: ZoneInfo
) -> None:
    """Garante que `[inicio, fim)` caiba inteiramente no expediente sem cruzar pausa."""
    ini_local = inicio.astimezone(tz)
    fim_local = fim.astimezone(tz)

    if ini_local.date() != fim_local.date():
        raise ValidationError(
            {"inicio": ["O atendimento não pode ultrapassar o expediente do mesmo dia."]}
        )

    regra = RegraExpediente.objects.filter(
        recurso=recurso, dia_semana=ini_local.weekday(), ativo=True
    ).first()
    if regra is None:
        raise ValidationError(
            {"inicio": ["O recurso selecionado não possui expediente ativo neste dia da semana."]}
        )

    janelas = _janelas_trabalho_do_dia(regra, ini_local.date(), tz)
    cabe_em_alguma = any(inicio >= j_ini and fim <= j_fim for j_ini, j_fim in janelas)
    if not cabe_em_alguma:
        raise ValidationError(
            {
                "inicio": [
                    "O horário escolhido ultrapassa o expediente ou atravessa o intervalo de pausa."
                ]
            }
        )


def _nome_constraint(exc: IntegrityError) -> str:
    return getattr(getattr(exc.__cause__, "diag", None), "constraint_name", "") or ""


def _obter_reenvio(chave: str | None, assinatura: str) -> Reserva | None:
    if not chave:
        return None
    reserva = Reserva.objects.select_related("recurso", "recurso__local", "servico").filter(
        chave_idempotencia=chave
    ).first()
    if reserva is not None and reserva.assinatura_idempotencia != assinatura:
        raise ConflitoOcupacaoError(
            "Esta chave de envio já pertence a uma solicitação diferente. Inicie um novo envio."
        )
    return reserva


def calcular_disponibilidade(
    *,
    recurso: Recurso,
    servico: TipoAtendimento,
    data_alvo: date,
    agora: datetime | None = None,
    passo_minutos: int | None = None,
    exigir_antecedencia: bool = True,
    exigir_horizonte: bool = True,
    remarcacao: Reserva | None = None,
) -> list[SlotDisponivel]:
    """Calcula os horários livres de início para `(recurso, servico, data_alvo)`."""
    if not recurso.ativo or not recurso.local.ativo or (not servico.ativo and remarcacao is None):
        return []
    if not recurso.aceita_servico(servico):
        return []
    if not recurso.local.agenda_intervalos and atendimentos_legados_futuros(recurso.local_id).exists():
        return []

    org = Organizacao.obter_ativa()
    tz = fuso_organizacao(org)
    regra = RegraExpediente.objects.filter(
        recurso=recurso, dia_semana=data_alvo.weekday(), ativo=True
    ).first()
    if regra is None:
        return []

    ref_agora = (agora or timezone.now()).astimezone(UTC)
    passo = timedelta(minutes=passo_minutos or org.passo_disponibilidade_minutos)
    duracao = timedelta(minutes=remarcacao.duracao_minutos if remarcacao else servico.duracao_minutos)
    min_inicio = (
        ref_agora + timedelta(minutes=org.antecedencia_minima_minutos)
        if exigir_antecedencia
        else ref_agora
    )
    max_inicio = (
        ref_agora + timedelta(days=org.horizonte_maximo_dias) if exigir_horizonte else None
    )

    janelas = _janelas_trabalho_do_dia(regra, data_alvo, tz)
    if not janelas:
        return []
    dia_inicio = janelas[0][0]
    dia_fim = janelas[-1][1]

    ocupacoes_qs = Ocupacao.objects.filter(
        recurso=recurso,
        liberada_em__isnull=True,
        periodo__overlap=DateTimeTZRange(dia_inicio, dia_fim, "[)"),
    )
    if remarcacao is not None:
        ocupacoes_qs = ocupacoes_qs.exclude(reserva_id=remarcacao.pk)
    ocupacoes = list(ocupacoes_qs.values_list("periodo", flat=True))

    disponiveis: list[SlotDisponivel] = []
    for j_ini, j_fim in janelas:
        cursor = j_ini.astimezone(UTC)
        fim_janela = j_fim.astimezone(UTC)
        while cursor + duracao <= fim_janela:
            slot_fim = cursor + duracao
            dentro_janela_tempo = cursor >= min_inicio and (
                max_inicio is None or cursor <= max_inicio
            )
            if dentro_janela_tempo:
                colide = any(
                    occ.lower < slot_fim and occ.upper > cursor
                    for occ in ocupacoes
                    if occ.lower is not None and occ.upper is not None
                )
                if not colide:
                    disponiveis.append(SlotDisponivel(inicio=cursor.astimezone(tz), fim=slot_fim.astimezone(tz)))
            cursor += passo

    return disponiveis


def criar_reserva(
    *,
    recurso: Recurso,
    servico: TipoAtendimento,
    inicio: datetime,
    contato_nome: str,
    contato_telefone: str = "",
    contato_email: str = "",
    cliente=None,
    observacoes: str = "",
    origem: str = OrigemReserva.PAINEL,
    chave_idempotencia: str | None = None,
    agora: datetime | None = None,
) -> tuple[Reserva, bool]:
    """Cria uma reserva calculando `fim` no servidor e alocando `Ocupacao` atomicamente.

    Retorna `(reserva, criada)`. Em reenvio idempotente com a mesma
    `chave_idempotencia`, retorna `(reserva_existente, False)` sem duplicar.
    """
    chave_limpa = (chave_idempotencia or "").strip() or None
    if chave_limpa and len(chave_limpa) > 100:
        raise ValidationError({"chave_idempotencia": ["Use até 100 caracteres."]})
    org = Organizacao.obter_ativa()
    tz = fuso_organizacao(org)
    inicio = _interpretar_horario(inicio, tz, "inicio")
    nome_limpo = (contato_nome or "").strip()
    telefone_limpo = (contato_telefone or "").strip()
    email_limpo = (contato_email or "").strip()
    observacoes = (observacoes or "").strip()
    dados_envio = (
        origem, recurso.pk, servico.pk, inicio.isoformat(),
        cliente.pk if cliente else None, nome_limpo, telefone_limpo, email_limpo, observacoes,
    )
    assinatura = sha256(json.dumps(dados_envio).encode()).hexdigest() if chave_limpa else ""
    if existente := _obter_reenvio(chave_limpa, assinatura):
        return existente, False

    if len(nome_limpo) < 2:
        raise ValidationError({"contato_nome": ["Informe o nome do contato (mínimo 2 caracteres)."]})

    if origem == OrigemReserva.PORTAL and not telefone_limpo and not email_limpo:
        raise ValidationError(
            {"contato_telefone": ["Informe pelo menos um telefone ou e-mail para confirmação."]}
        )

    ref_agora = agora or timezone.now()

    if inicio <= ref_agora:
        raise ValidationError({"inicio": ["Não é possível reservar em um horário passado."]})

    if origem == OrigemReserva.PORTAL:
        min_inicio = ref_agora + timedelta(minutes=org.antecedencia_minima_minutos)
        max_inicio = ref_agora + timedelta(days=org.horizonte_maximo_dias)
        if inicio < min_inicio:
            raise ValidationError(
                {
                    "inicio": [
                        f"As reservas pelo portal exigem antecedência mínima de "
                        f"{org.antecedencia_minima_minutos} minuto(s)."
                    ]
                }
            )
        if inicio > max_inicio:
            raise ValidationError(
                {
                    "inicio": [
                        f"Só é possível agendar com até {org.horizonte_maximo_dias} dia(s) "
                        f"de antecedência."
                    ]
                }
            )

    try:
        with transaction.atomic():
            local = travar_local(recurso.local_id)
            recurso = Recurso.objects.select_for_update().get(pk=recurso.pk)
            if existente := _obter_reenvio(chave_limpa, assinatura):
                return existente, False
            if not local.ativo or not recurso.ativo:
                raise ValidationError({"recurso": ["O recurso ou a unidade está inativo."]})
            servico = TipoAtendimento.objects.select_for_update().get(pk=servico.pk)
            if not servico.ativo:
                raise ValidationError({"servico": ["Serviço inativo não pode ser reservado."]})
            if not recurso.aceita_servico(servico):
                raise ValidationError({"servico": ["O recurso selecionado não atende este serviço."]})
            if cliente is not None:
                cliente = Cliente.objects.select_for_update().get(pk=cliente.pk)
                if not cliente.ativo:
                    raise ValidationError({"cliente": ["Cliente inativo não pode ser vinculado à reserva."]})
            duracao_min = servico.duracao_minutos
            fim = inicio + timedelta(minutes=duracao_min)
            _validar_intervalo_no_expediente(recurso, inicio, fim, tz)
            ativar_agenda_intervalos(local)
            ocupacao = Ocupacao.objects.create(
                recurso=recurso,
                periodo=DateTimeTZRange(inicio, fim, "[)"),
                tipo=TipoOcupacao.RESERVA,
            )
            reserva = Reserva.objects.create(
                recurso=recurso,
                servico=servico,
                ocupacao_ativa=ocupacao,
                cliente=cliente,
                contato_nome=nome_limpo,
                contato_telefone=telefone_limpo,
                contato_email=email_limpo,
                inicio=inicio,
                fim=fim,
                duracao_minutos=duracao_min,
                status=StatusReserva.CONFIRMADA,
                origem=origem,
                observacoes=observacoes,
                chave_idempotencia=chave_limpa,
                assinatura_idempotencia=assinatura,
                token_expira_em=fim,
            )
            ocupacao.reserva = reserva
            ocupacao.save(update_fields=["reserva"])
            return reserva, True
    except IntegrityError as exc:
        if chave_limpa and "chave_idempotencia" in _nome_constraint(exc):
            if existente := _obter_reenvio(chave_limpa, assinatura):
                return existente, False
        if _nome_constraint(exc) != "excl_ocupacao_recurso_periodo_ativa":
            raise
        raise ConflitoOcupacaoError(
            "Este horário não está mais disponível para este recurso. Escolha outra opção."
        ) from exc


def criar_bloqueio(
    *,
    recurso: Recurso,
    inicio: datetime,
    fim: datetime,
    motivo: str = "",
) -> Ocupacao:
    """Cria um bloqueio operacional (folga, feriado, manutenção) na mesma tabela de ocupações."""
    tz = fuso_organizacao()
    inicio = _interpretar_horario(inicio, tz, "inicio")
    fim = _interpretar_horario(fim, tz, "fim")

    if fim <= inicio:
        raise ValidationError({"fim": ["A data/hora final do bloqueio deve ser posterior à inicial."]})

    try:
        with transaction.atomic():
            local = travar_local(recurso.local_id)
            recurso = Recurso.objects.select_for_update().get(pk=recurso.pk)
            if not local.ativo or not recurso.ativo:
                raise ValidationError({"recurso": ["O recurso ou a unidade está inativo."]})
            ativar_agenda_intervalos(local)
            return Ocupacao.objects.create(
                recurso=recurso,
                periodo=DateTimeTZRange(inicio, fim, "[)"),
                tipo=TipoOcupacao.BLOQUEIO,
                motivo=(motivo or "").strip(),
            )
    except IntegrityError as exc:
        if _nome_constraint(exc) != "excl_ocupacao_recurso_periodo_ativa":
            raise
        conflito = (
            Ocupacao.objects.select_related("reserva")
            .filter(
                recurso=recurso,
                liberada_em__isnull=True,
                periodo__overlap=DateTimeTZRange(inicio, fim, "[)"),
            )
            .order_by("periodo")
            .first()
        )
        if conflito and conflito.tipo == TipoOcupacao.RESERVA and conflito.reserva:
            res = conflito.reserva
            ini_local = res.inicio.astimezone(tz)
            raise ConflitoOcupacaoError(
                f"Existe uma reserva confirmada de {res.contato_nome} às {ini_local:%d/%m/%Y %H:%M} "
                f"nesta janela. Remarque ou cancele antes de bloquear.",
                detalhe_extra={"reserva_conflito_id": res.id},
            ) from exc

        raise ConflitoOcupacaoError(
            "Já existe uma ocupação ou bloqueio ativo nesta janela para este recurso."
        ) from exc


@transaction.atomic
def liberar_bloqueio(ocupacao: Ocupacao) -> Ocupacao:
    ocupacao = Ocupacao.objects.select_for_update().get(pk=ocupacao.pk)
    if ocupacao.tipo != TipoOcupacao.BLOQUEIO:
        raise ValidationError({"nao_campo": ["Somente bloqueios podem ser removidos por esta ação."]})
    if ocupacao.liberada_em is not None:
        raise ValidationError({"nao_campo": ["Este bloqueio já foi liberado."]})

    ocupacao.liberada_em = timezone.now()
    ocupacao.save(update_fields=["liberada_em"])
    return ocupacao


def cancelar_reserva(
    reserva: Reserva,
    *,
    motivo: str = "",
    por_portal: bool = False,
    agora: datetime | None = None,
) -> Reserva:
    """Cancela a reserva e libera sua ocupação na mesma transação, preservando o histórico."""
    ref_agora = agora or timezone.now()

    with transaction.atomic():
        reserva_locked = (
            Reserva.objects.select_for_update(of=("self",))
            .select_related("ocupacao_ativa", "recurso", "servico")
            .get(pk=reserva.pk)
        )

        if reserva_locked.status != StatusReserva.CONFIRMADA:
            raise ValidationError(
                {"status": ["Somente reservas confirmadas podem ser canceladas."]}
            )

        if por_portal:
            org = Organizacao.obter_ativa()
            limite = reserva_locked.inicio - timedelta(
                minutes=org.antecedencia_cancelamento_minutos
            )
            if ref_agora > limite:
                raise ValidationError(
                    {
                        "nao_campo": [
                            f"Cancelamentos pelo portal precisam ser feitos com ao menos "
                            f"{org.antecedencia_cancelamento_minutos} minuto(s) de antecedência."
                        ]
                    }
                )

        if reserva_locked.ocupacao_ativa is not None:
            ocupacao = reserva_locked.ocupacao_ativa
            ocupacao.liberada_em = ref_agora
            ocupacao.save(update_fields=["liberada_em"])
            reserva_locked.ocupacao_ativa = None

        reserva_locked.status = StatusReserva.CANCELADA
        if motivo:
            reserva_locked.motivo_cancelamento = motivo.strip()
        reserva_locked.save(
            update_fields=["ocupacao_ativa", "status", "motivo_cancelamento", "atualizado_em"]
        )
        return reserva_locked


def remarcar_reserva(
    reserva: Reserva,
    *,
    novo_inicio: datetime,
    novo_recurso: Recurso | None = None,
    agora: datetime | None = None,
) -> Reserva:
    """Move a reserva atomicamente. Se o novo intervalo colidir, a original permanece intacta."""
    ref_agora = agora or timezone.now()
    org = Organizacao.obter_ativa()
    tz = fuso_organizacao(org)
    novo_inicio = _interpretar_horario(novo_inicio, tz, "inicio")

    if novo_inicio <= ref_agora:
        raise ValidationError({"inicio": ["Não é possível remarcar para um horário passado."]})

    try:
        with transaction.atomic():
            reserva_locked = (
                Reserva.objects.select_for_update(of=("self",))
                .select_related("ocupacao_ativa", "recurso", "recurso__local", "servico")
                .get(pk=reserva.pk)
            )
            if reserva_locked.status != StatusReserva.CONFIRMADA:
                raise ValidationError(
                    {"status": ["Somente reservas confirmadas podem ser remarcadas."]}
                )

            recurso_alvo = novo_recurso or reserva_locked.recurso
            locais = {
                pk: travar_local(pk)
                for pk in sorted({reserva_locked.recurso.local_id, recurso_alvo.local_id})
            }
            ids_recursos = sorted({reserva_locked.recurso_id, recurso_alvo.pk})
            recursos = {
                item.pk: item
                for item in Recurso.objects.select_for_update().filter(pk__in=ids_recursos).order_by("pk")
            }
            recurso_alvo = recursos[recurso_alvo.pk]
            local_alvo = locais[recurso_alvo.local_id]
            if not recurso_alvo.ativo or not local_alvo.ativo:
                raise ValidationError({"recurso": ["Recurso ou unidade de destino está inativo."]})
            if not recurso_alvo.aceita_servico(reserva_locked.servico):
                raise ValidationError(
                    {"recurso": ["O recurso escolhido não atende este serviço."]}
                )

            novo_fim = novo_inicio + timedelta(minutes=reserva_locked.duracao_minutos)
            _validar_intervalo_no_expediente(recurso_alvo, novo_inicio, novo_fim, tz)
            ativar_agenda_intervalos(local_alvo)

            # Libera a ocupacao anterior dentro da mesma transacao para permitir
            # deslocamento parcial no mesmo recurso (ex.: 09:00-09:50 -> 09:30-10:20).
            # Se a nova ocupacao colidir com outra reserva ou bloqueio, o rollback
            # desfaz esta liberacao e preserva a reserva original intacta.
            if reserva_locked.ocupacao_ativa is not None:
                antiga = reserva_locked.ocupacao_ativa
                antiga.liberada_em = ref_agora
                antiga.save(update_fields=["liberada_em"])

            nova_ocupacao = Ocupacao.objects.create(
                recurso=recurso_alvo,
                periodo=DateTimeTZRange(novo_inicio, novo_fim, "[)"),
                tipo=TipoOcupacao.RESERVA,
                reserva=reserva_locked,
            )

            reserva_locked.recurso = recurso_alvo
            reserva_locked.inicio = novo_inicio
            reserva_locked.fim = novo_fim
            reserva_locked.ocupacao_ativa = nova_ocupacao
            reserva_locked.token_expira_em = novo_fim
            reserva_locked.save(
                update_fields=[
                    "recurso",
                    "inicio",
                    "fim",
                    "ocupacao_ativa",
                    "token_expira_em",
                    "atualizado_em",
                ]
            )
            return reserva_locked
    except IntegrityError as exc:
        if _nome_constraint(exc) != "excl_ocupacao_recurso_periodo_ativa":
            raise
        raise ConflitoOcupacaoError(
            "O novo horário escolhido já está ocupado. A reserva original foi mantida."
        ) from exc


@transaction.atomic
def atualizar_status_reserva(
    reserva: Reserva,
    *,
    novo_status: str,
    relatorio: str = "",
    motivo: str = "",
) -> Reserva:
    if novo_status == StatusReserva.CANCELADA:
        return cancelar_reserva(reserva, motivo=motivo, por_portal=False)

    reserva = Reserva.objects.select_for_update().get(pk=reserva.pk)
    if reserva.status != StatusReserva.CONFIRMADA:
        raise ValidationError(
            {"status": ["Somente reservas confirmadas podem mudar de status."]}
        )

    if novo_status not in (StatusReserva.REALIZADA, StatusReserva.NAO_COMPARECEU):
        raise ValidationError({"status": ["Transição de status inválida."]})

    reserva.status = novo_status
    campos = ["status", "atualizado_em"]
    if novo_status == StatusReserva.REALIZADA and relatorio:
        reserva.relatorio = relatorio.strip()
        campos.append("relatorio")
    reserva.save(update_fields=campos)
    return reserva
