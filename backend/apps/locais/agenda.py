from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from .models import Local


class ConflitoMotorAgenda(APIException):
    status_code = 409
    default_code = "conflito_motor_agenda"

    def __init__(self, mensagem):
        super().__init__({"local": [mensagem]})


def travar_local(local_id):
    return Local.objects.select_for_update().get(pk=local_id)


def atendimentos_legados_futuros(local_id):
    from apps.agendamentos.models import Atendimento, StatusAtendimento

    return Atendimento.objects.filter(
        local_id=local_id, status=StatusAtendimento.PENDENTE, horario__fim__gt=timezone.now(),
        reserva_intervalo__isnull=True,
    )


def exigir_agenda_legada(local_id):
    local = travar_local(local_id)
    if local.agenda_intervalos:
        raise ConflitoMotorAgenda(
            "Esta unidade usa a Agenda de reservas. Use-a para agendar por intervalo."
        )
    return local


def ativar_agenda_intervalos(local):
    """Recebe a unidade já bloqueada pelo chamador, na mesma transação."""
    if not local.ativo:
        raise ValidationError({"local": ["A unidade precisa estar ativa."]})
    if local.agenda_intervalos:
        return
    if atendimentos_legados_futuros(local.pk).exists():
        raise ConflitoMotorAgenda(
            "Esta unidade tem atendimentos futuros na grade legada. "
            "Migre os atendimentos antes de ativar a agenda de reservas."
        )
    local.agenda_intervalos = True
    local.save(update_fields=["agenda_intervalos"])
