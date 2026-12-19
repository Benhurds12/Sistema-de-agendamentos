from django.db import migrations, models
from django.utils import timezone


def reparar_dados_existentes(apps, schema_editor):
    alias = schema_editor.connection.alias
    Ocupacao = apps.get_model("reservas", "Ocupacao")
    Reserva = apps.get_model("reservas", "Reserva")
    Ocupacao.objects.using(alias).filter(periodo__isempty=True, liberada_em__isnull=True).update(
        liberada_em=timezone.now()
    )
    Reserva.objects.using(alias).filter(
        atendimento_legado__isnull=False, token_expira_em__isnull=True
    ).update(token_expira_em=models.F("fim"))


class Migration(migrations.Migration):
    dependencies = [("reservas", "0002_transicao_agenda")]
    operations = [
        migrations.RunPython(reparar_dados_existentes, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="ocupacao",
            constraint=models.CheckConstraint(
                name="ck_ocupacao_ativa_periodo_nao_vazio",
                condition=models.Q(liberada_em__isnull=False) | models.Q(periodo__isempty=False),
            ),
        ),
    ]
