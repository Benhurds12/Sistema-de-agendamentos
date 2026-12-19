from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("locais", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="local",
            name="agenda_intervalos",
            field=models.BooleanField(default=False, editable=False, verbose_name="agenda por intervalos"),
        ),
    ]
