from datetime import UTC
from hashlib import sha256
import json

import django.db.models.deletion
from django.db import migrations, models
from django.db.migrations.exceptions import IrreversibleError
from django.utils import timezone


def marcar_unidades_sem_atendimentos_pendentes(apps, schema_editor):
    alias = schema_editor.connection.alias
    Local = apps.get_model("locais", "Local")
    Atendimento = apps.get_model("agendamentos", "Atendimento")
    Recurso = apps.get_model("reservas", "Recurso")
    com_recursos = Recurso.objects.using(alias).filter(ativo=True).values("local_id")
    com_legado = Atendimento.objects.using(alias).filter(
        status="PENDENTE", horario__fim__gt=timezone.now()
    ).values("local_id")
    Local.objects.using(alias).filter(ativo=True, pk__in=com_recursos).exclude(
        pk__in=com_legado
    ).update(agenda_intervalos=True)


def assinar_reenvios_existentes(apps, schema_editor):
    alias = schema_editor.connection.alias
    Reserva = apps.get_model("reservas", "Reserva")
    reservas = Reserva.objects.using(alias).filter(chave_idempotencia__isnull=False)
    for reserva in reservas.iterator():
        original = reserva.historico_ocupacoes.order_by("criado_em", "pk").first()
        recurso_id = original.recurso_id if original else reserva.recurso_id
        inicio = original.periodo.lower if original else reserva.inicio
        dados = (
            reserva.origem, recurso_id, reserva.servico_id, inicio.astimezone(UTC).isoformat(),
            reserva.cliente_id, reserva.contato_nome.strip(), reserva.contato_telefone.strip(),
            reserva.contato_email.strip(), reserva.observacoes.strip(),
        )
        reservas.filter(pk=reserva.pk).update(
            assinatura_idempotencia=sha256(json.dumps(dados).encode()).hexdigest()
        )


def proteger_reservas_migradas(apps, schema_editor):
    Reserva = apps.get_model("reservas", "Reserva")
    if Reserva.objects.using(schema_editor.connection.alias).filter(
        atendimento_legado__isnull=False
    ).exists():
        raise IrreversibleError(
            "A reversão apagaria vínculos com atendimentos já migrados. Preserve os dados ou restaure o backup anterior ao corte."
        )


class Migration(migrations.Migration):
    dependencies = [
        ("agendamentos", "0001_initial"),
        ("locais", "0002_local_agenda_intervalos"),
        ("reservas", "0001_initial"),
    ]
    operations = [
        migrations.AddField(
            model_name="reserva",
            name="assinatura_idempotencia",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
        migrations.AddField(
            model_name="reserva",
            name="atendimento_legado",
            field=models.OneToOneField(
                blank=True, null=True, on_delete=django.db.models.deletion.PROTECT,
                related_name="reserva_intervalo", to="agendamentos.atendimento",
            ),
        ),
        migrations.RunPython(marcar_unidades_sem_atendimentos_pendentes, migrations.RunPython.noop),
        migrations.RunPython(assinar_reenvios_existentes, proteger_reservas_migradas),
    ]
