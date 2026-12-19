from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange

from apps.locais.agenda import atendimentos_legados_futuros, travar_local
from apps.locais.models import Local
from apps.reservas.models import Ocupacao, OrigemReserva, Recurso, Reserva, TipoOcupacao


class Command(BaseCommand):
    help = "Transfere os atendimentos futuros de uma unidade para o recurso informado."

    def add_arguments(self, parser):
        parser.add_argument("--local", type=int, required=True)
        parser.add_argument("--recurso", type=int, required=True)
        parser.add_argument("--confirmar", action="store_true", help="Aplica a migração. Sem a opção, só simula.")

    def handle(self, *args, **options):
        try:
            with transaction.atomic():
                local = travar_local(options["local"])
                recurso = Recurso.objects.select_for_update().get(
                    pk=options["recurso"], local=local, ativo=True
                )
                if not local.ativo:
                    raise CommandError("A unidade precisa estar ativa.")
                atendimentos = list(
                    atendimentos_legados_futuros(local.pk)
                    .select_related("horario", "cliente", "tipo")
                    .order_by("horario__inicio")
                )
                periodos = []
                for atendimento in atendimentos:
                    if not recurso.aceita_servico(atendimento.tipo):
                        raise CommandError(
                            f"O recurso escolhido não atende o serviço {atendimento.tipo.nome} "
                            f"do atendimento #{atendimento.pk}."
                        )
                    slot = atendimento.horario
                    periodo = DateTimeTZRange(slot.inicio, slot.fim, "[)")
                    if periodos and periodos[-1].upper > slot.inicio:
                        raise CommandError("A grade legada contém horários sobrepostos para o recurso escolhido.")
                    if Ocupacao.objects.filter(
                        recurso=recurso, liberada_em__isnull=True, periodo__overlap=periodo
                    ).exists():
                        raise CommandError("Há uma ocupação ou um bloqueio no recurso escolhido.")
                    periodos.append(periodo)
                self.stdout.write(f"{len(atendimentos)} atendimento(s) para {recurso.nome}.")
                if not options["confirmar"]:
                    return

                for atendimento, periodo in zip(atendimentos, periodos, strict=True):
                    slot = atendimento.horario
                    contato = atendimento.cliente
                    ocupacao = Ocupacao.objects.create(
                        recurso=recurso, periodo=periodo, tipo=TipoOcupacao.RESERVA,
                    )
                    reserva = Reserva.objects.create(
                        recurso=recurso, servico=atendimento.tipo, cliente=contato,
                        atendimento_legado=atendimento, inicio=slot.inicio, fim=slot.fim,
                        duracao_minutos=max(1, round((slot.fim - slot.inicio).total_seconds() / 60)),
                        contato_nome=contato.nome, contato_telefone=contato.telefone,
                        contato_email=contato.email, observacoes=atendimento.descricao,
                        ocupacao_ativa=ocupacao, origem=OrigemReserva.PAINEL,
                        token_expira_em=slot.fim,
                    )
                    ocupacao.reserva = reserva
                    ocupacao.save(update_fields=["reserva"])
                local.agenda_intervalos = True
                local.save(update_fields=["agenda_intervalos"])
        except (Local.DoesNotExist, Recurso.DoesNotExist) as exc:
            raise CommandError("Informe uma unidade e um recurso ativo dessa unidade.") from exc
        except IntegrityError as exc:
            raise CommandError(
                "A migração não foi aplicada. Verifique horários sobrepostos ou bloqueios no recurso."
            ) from exc
        self.stdout.write(self.style.SUCCESS("Agenda por intervalos ativada."))
