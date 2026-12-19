from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta
from threading import Barrier
from zoneinfo import ZoneInfo

import pytest
from django.db import connection, connections
from rest_framework.exceptions import ValidationError

from apps.locais.models import Local
from apps.organizacao.models import Organizacao
from apps.reservas.models import (
    DiaSemana,
    Ocupacao,
    OrigemReserva,
    Recurso,
    RegraExpediente,
    Reserva,
    StatusReserva,
    TipoOcupacao,
    TipoRecurso,
)
from apps.reservas import services
from apps.reservas.services import (
    ConflitoOcupacaoError,
    atualizar_status_reserva,
    calcular_disponibilidade,
    cancelar_reserva,
    criar_bloqueio,
    criar_reserva,
    liberar_bloqueio,
    remarcar_reserva,
)
from apps.tipos_atendimento.models import TipoAtendimento

TZ = ZoneInfo("America/Sao_Paulo")


def _proxima_segunda() -> date:
    hoje = datetime.now(TZ).date()
    dias = (7 - hoje.weekday()) % 7
    if dias == 0:
        dias = 7
    return hoje + timedelta(days=dias)


def _dt(d: date, hora: int, minuto: int = 0) -> datetime:
    return datetime(d.year, d.month, d.day, hora, minuto, tzinfo=TZ)


@pytest.fixture
def cenario_barbearia(db):
    Organizacao.objects.get_or_create(
        slug="barbearia-piloto",
        defaults={
            "nome": "Barbearia Piloto",
            "passo_disponibilidade_minutos": 30,
            "antecedencia_minima_minutos": 15,
            "antecedencia_cancelamento_minutos": 60,
            "horizonte_maximo_dias": 60,
        },
    )
    unidade = Local.objects.create(nome="Unidade Centro", endereco="Rua das Flores, 100")
    corte = TipoAtendimento.objects.create(nome="Corte", duracao_minutos=30)
    combo = TipoAtendimento.objects.create(nome="Corte + Barba", duracao_minutos=50)

    barbeiro_a = Recurso.objects.create(
        local=unidade, nome="João Barbeiro", tipo=TipoRecurso.PROFISSIONAL
    )
    barbeiro_b = Recurso.objects.create(
        local=unidade, nome="Pedro Barbeiro", tipo=TipoRecurso.PROFISSIONAL
    )
    for barbeiro in (barbeiro_a, barbeiro_b):
        RegraExpediente.objects.create(
            recurso=barbeiro,
            dia_semana=DiaSemana.SEGUNDA,
            hora_inicio=time(9, 0),
            hora_fim=time(18, 0),
            pausa_inicio=time(12, 0),
            pausa_fim=time(13, 0),
        )

    return {
        "unidade": unidade,
        "corte": corte,
        "combo": combo,
        "barbeiro_a": barbeiro_a,
        "barbeiro_b": barbeiro_b,
        "segunda": _proxima_segunda(),
    }


def test_status_com_instancia_atrasada_nao_sobrescreve_cancelamento(cenario_barbearia):
    dados = {
        "recurso": cenario_barbearia["barbeiro_a"],
        "servico": cenario_barbearia["corte"],
        "inicio": _dt(cenario_barbearia["segunda"], 9),
        "contato_nome": "Reserva inicial",
    }
    reserva, _ = criar_reserva(**dados)
    antiga = Reserva.objects.get(pk=reserva.pk)
    cancelar_reserva(reserva)
    substituta, _ = criar_reserva(**{**dados, "contato_nome": "Nova reserva"})
    with pytest.raises(ValidationError, match="Somente reservas confirmadas"):
        atualizar_status_reserva(antiga, novo_status=StatusReserva.REALIZADA)
    reserva.refresh_from_db()
    assert reserva.status == StatusReserva.CANCELADA
    assert reserva.ocupacao_ativa_id is None
    assert substituta.ocupacao_ativa_id is not None


def test_remarcacao_rele_recurso_inativado_e_conserva_reserva(cenario_barbearia):
    dia = cenario_barbearia["segunda"]
    origem = cenario_barbearia["barbeiro_a"]
    destino_desatualizado = cenario_barbearia["barbeiro_b"]
    reserva, _ = criar_reserva(
        recurso=origem, servico=cenario_barbearia["corte"], inicio=_dt(dia, 9),
        contato_nome="Teste de remarcação",
    )
    Recurso.objects.filter(pk=destino_desatualizado.pk).update(ativo=False)
    with pytest.raises(ValidationError, match="inativo"):
        remarcar_reserva(reserva, novo_inicio=_dt(dia, 11), novo_recurso=destino_desatualizado)
    reserva.refresh_from_db()
    assert reserva.recurso == origem
    assert reserva.inicio == _dt(dia, 9)


def test_reenvios_simultaneos_mesma_chave_retornam_a_mesma_reserva(transactional_db, monkeypatch):
    Organizacao.objects.create(slug="teste-idempotencia", horizonte_maximo_dias=60)
    unidade = Local.objects.create(nome="Unidade", endereco="Endereço de teste")
    recurso = Recurso.objects.create(local=unidade, nome="Profissional")
    servico = TipoAtendimento.objects.create(nome="Corte", duracao_minutos=30)
    RegraExpediente.objects.create(
        recurso=recurso, dia_semana=DiaSemana.SEGUNDA, hora_inicio=time(9), hora_fim=time(18),
    )
    barreira = Barrier(2)
    obter_reenvio = services._obter_reenvio

    def sincronizar_primeira_consulta(chave, assinatura):
        resultado = obter_reenvio(chave, assinatura)
        if not connection.in_atomic_block:
            barreira.wait(timeout=5)
        return resultado

    monkeypatch.setattr(services, "_obter_reenvio", sincronizar_primeira_consulta)

    def enviar():
        try:
            reserva, criada = criar_reserva(
                recurso=Recurso.objects.get(pk=recurso.pk),
                servico=TipoAtendimento.objects.get(pk=servico.pk),
                inicio=_dt(_proxima_segunda(), 9), contato_nome="Mesmo contato",
                contato_email="reserva@example.invalid", origem=OrigemReserva.PORTAL,
                chave_idempotencia="mesma-chave",
            )
            return reserva.pk, criada
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        envios = [pool.submit(enviar) for _ in range(2)]
        resultados = [envio.result(timeout=10) for envio in envios]
    assert len({pk for pk, _ in resultados}) == 1
    assert sorted(criada for _, criada in resultados) == [False, True]
    assert Ocupacao.objects.count() == 1


def test_dois_barbeiros_na_mesma_unidade_atendem_em_paralelo_as_9h(cenario_barbearia):
    seg = cenario_barbearia["segunda"]
    r1, criada1 = criar_reserva(
        recurso=cenario_barbearia["barbeiro_a"],
        servico=cenario_barbearia["corte"],
        inicio=_dt(seg, 9, 0),
        contato_nome="Lucas",
        contato_telefone="11999990001",
    )
    r2, criada2 = criar_reserva(
        recurso=cenario_barbearia["barbeiro_b"],
        servico=cenario_barbearia["combo"],
        inicio=_dt(seg, 9, 0),
        contato_nome="Mateus",
        contato_telefone="11999990002",
    )

    assert criada1 and criada2
    assert r1.fim == _dt(seg, 9, 30)
    assert r2.fim == _dt(seg, 9, 50)
    assert r1.duracao_minutos == 30
    assert r2.duracao_minutos == 50


def test_pausa_de_almoco_impede_servico_de_50_min_as_11h30_mas_permite_30_min(cenario_barbearia):
    seg = cenario_barbearia["segunda"]
    barbeiro = cenario_barbearia["barbeiro_a"]

    slots_corte = calcular_disponibilidade(
        recurso=barbeiro, servico=cenario_barbearia["corte"], data_alvo=seg
    )
    slots_combo = calcular_disponibilidade(
        recurso=barbeiro, servico=cenario_barbearia["combo"], data_alvo=seg
    )

    inicios_corte = {s.inicio for s in slots_corte}
    inicios_combo = {s.inicio for s in slots_combo}

    # 11:30 cabe corte de 30 min (11:30-12:00), mas NAO cabe combo de 50 min (11:30-12:20 cruza almoco)
    assert _dt(seg, 11, 30) in inicios_corte
    assert _dt(seg, 11, 30) not in inicios_combo
    assert _dt(seg, 12, 0) not in inicios_corte
    assert _dt(seg, 12, 30) not in inicios_corte
    assert _dt(seg, 13, 0) in inicios_corte
    assert _dt(seg, 13, 0) in inicios_combo

    # Tentar forcar reserva de 50 min as 11:30 e recusado
    with pytest.raises(ValidationError):
        criar_reserva(
            recurso=barbeiro,
            servico=cenario_barbearia["combo"],
            inicio=_dt(seg, 11, 30),
            contato_nome="Cliente",
        )


def test_horarios_consecutivos_sem_sobreposicao_funcionam(cenario_barbearia):
    seg = cenario_barbearia["segunda"]
    barbeiro = cenario_barbearia["barbeiro_a"]

    r1, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["corte"],
        inicio=_dt(seg, 9, 0),
        contato_nome="Primeiro",
    )
    r2, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["combo"],
        inicio=_dt(seg, 9, 30),
        contato_nome="Segundo",
    )

    assert r1.fim == r2.inicio == _dt(seg, 9, 30)
    assert r2.fim == _dt(seg, 10, 20)

    # Tentar reservar as 10:00 (colide com 09:30-10:20) falha com 409
    with pytest.raises(ConflitoOcupacaoError):
        criar_reserva(
            recurso=barbeiro,
            servico=cenario_barbearia["corte"],
            inicio=_dt(seg, 10, 0),
            contato_nome="Terceiro",
        )


def test_cancelamento_libera_ocupacao_e_preserva_historico(cenario_barbearia):
    seg = cenario_barbearia["segunda"]
    barbeiro = cenario_barbearia["barbeiro_a"]

    r1, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["corte"],
        inicio=_dt(seg, 10, 0),
        contato_nome="Cliente A",
    )
    ocupacao_antiga_id = r1.ocupacao_ativa_id

    cancelada = cancelar_reserva(r1, motivo="Imprevisto")
    assert cancelada.status == StatusReserva.CANCELADA
    assert cancelada.ocupacao_ativa is None

    occ_antiga = Ocupacao.objects.get(pk=ocupacao_antiga_id)
    assert occ_antiga.liberada_em is not None
    assert occ_antiga.reserva_id == r1.id

    # Agora outro cliente consegue reservar exatamente o mesmo intervalo
    r2, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["corte"],
        inicio=_dt(seg, 10, 0),
        contato_nome="Cliente B",
    )
    assert r2.status == StatusReserva.CONFIRMADA
    assert Reserva.objects.filter(recurso=barbeiro, inicio=_dt(seg, 10, 0)).count() == 2


def test_remarcacao_atomica_preserva_original_em_conflito_e_permite_deslocamento_parcial(
    cenario_barbearia,
):
    seg = cenario_barbearia["segunda"]
    barbeiro = cenario_barbearia["barbeiro_a"]

    r1, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["combo"],  # 50 min: 09:00-09:50
        inicio=_dt(seg, 9, 0),
        contato_nome="Cliente 1",
    )
    criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["corte"],  # 30 min: 14:00-14:30
        inicio=_dt(seg, 14, 0),
        contato_nome="Cliente 2",
    )

    # Tentar remarcar r1 para 14:00 (ja ocupado) falha e preserva 09:00-09:50 intacto
    with pytest.raises(ConflitoOcupacaoError):
        remarcar_reserva(r1, novo_inicio=_dt(seg, 14, 0))

    r1.refresh_from_db()
    assert r1.inicio == _dt(seg, 9, 0)
    assert r1.fim == _dt(seg, 9, 50)
    assert r1.ocupacao_ativa is not None
    assert r1.ocupacao_ativa.liberada_em is None

    # Deslocamento parcial no mesmo recurso (09:00-09:50 -> 09:30-10:20) funciona
    remarcada = remarcar_reserva(r1, novo_inicio=_dt(seg, 9, 30))
    assert remarcada.inicio == _dt(seg, 9, 30)
    assert remarcada.fim == _dt(seg, 10, 20)
    assert remarcada.historico_ocupacoes.count() == 2


def test_bloqueio_impede_reserva_e_reserva_impede_bloqueio_sobreposto(cenario_barbearia):
    seg = cenario_barbearia["segunda"]
    barbeiro = cenario_barbearia["barbeiro_a"]

    bloqueio = criar_bloqueio(
        recurso=barbeiro, inicio=_dt(seg, 14, 0), fim=_dt(seg, 16, 0), motivo="Tarde de folga"
    )
    assert bloqueio.tipo == TipoOcupacao.BLOQUEIO

    # Disponibilidade nao oferece 14:00 nem 15:30
    slots = calcular_disponibilidade(
        recurso=barbeiro, servico=cenario_barbearia["corte"], data_alvo=seg
    )
    inicios = {s.inicio for s in slots}
    assert _dt(seg, 14, 0) not in inicios
    assert _dt(seg, 15, 30) not in inicios
    assert _dt(seg, 16, 0) in inicios

    with pytest.raises(ConflitoOcupacaoError):
        criar_reserva(
            recurso=barbeiro,
            servico=cenario_barbearia["corte"],
            inicio=_dt(seg, 14, 30),
            contato_nome="Tentativa",
        )

    # Liberar bloqueio devolve o horario
    liberar_bloqueio(bloqueio)
    r, _ = criar_reserva(
        recurso=barbeiro,
        servico=cenario_barbearia["corte"],
        inicio=_dt(seg, 14, 30),
        contato_nome="Confirmado",
    )

    # Bloquear sobre a reserva confirmada falha com 409 identificando a reserva
    with pytest.raises(ConflitoOcupacaoError) as exc_info:
        criar_bloqueio(recurso=barbeiro, inicio=_dt(seg, 14, 0), fim=_dt(seg, 15, 0))
    assert str(exc_info.value.detail["reserva_conflito_id"]) == str(r.id)


def test_sala_sem_profissional_suporta_reunioes_de_duracoes_diferentes(db):
    Organizacao.objects.get_or_create(slug="escritorio-piloto", defaults={"nome": "Escritório"})
    sede = Local.objects.create(nome="Sede Paulista", endereco="Av. Paulista, 500")
    sala = Recurso.objects.create(local=sede, nome="Sala Boardroom", tipo=TipoRecurso.ESPACO)
    seg = _proxima_segunda()
    RegraExpediente.objects.create(
        recurso=sala, dia_semana=DiaSemana.SEGUNDA, hora_inicio=time(8, 0), hora_fim=time(18, 0)
    )
    reuniao_30 = TipoAtendimento.objects.create(nome="Alinhamento 30m", duracao_minutos=30)
    reuniao_90 = TipoAtendimento.objects.create(nome="Workshop 90m", duracao_minutos=90)

    r1, _ = criar_reserva(
        recurso=sala, servico=reuniao_30, inicio=_dt(seg, 9, 0), contato_nome="Ana"
    )
    r2, _ = criar_reserva(
        recurso=sala, servico=reuniao_90, inicio=_dt(seg, 9, 30), contato_nome="Bruno"
    )
    assert r1.fim == _dt(seg, 9, 30)
    assert r2.fim == _dt(seg, 11, 0)


def test_concorrencia_real_duas_reservas_mesmo_recurso_uma_passa_e_outra_conflita(
    transactional_db,
):
    Organizacao.objects.get_or_create(slug="conc-reservas", defaults={"nome": "Conc"})
    unidade = Local.objects.create(nome="Unidade", endereco="Rua 1")
    corte = TipoAtendimento.objects.create(nome="Corte", duracao_minutos=30)
    barbeiro = Recurso.objects.create(local=unidade, nome="Barbeiro 1")
    seg = _proxima_segunda()
    RegraExpediente.objects.create(
        recurso=barbeiro, dia_semana=DiaSemana.SEGUNDA, hora_inicio=time(9, 0), hora_fim=time(18, 0)
    )

    barreira = Barrier(2)

    def tentar(nome: str):
        connections.close_all()
        try:
            barreira.wait(timeout=5)
            criar_reserva(
                recurso=barbeiro,
                servico=corte,
                inicio=_dt(seg, 10, 0),
                contato_nome=nome,
                contato_telefone="11999990000",
                origem=OrigemReserva.PORTAL,
            )
            return "OK"
        except ConflitoOcupacaoError:
            return "CONFLITO"
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(tentar, "Cliente 1")
        f2 = pool.submit(tentar, "Cliente 2")
        resultados = sorted([f1.result(), f2.result()])

    assert resultados == ["CONFLITO", "OK"]
    assert Ocupacao.objects.filter(recurso=barbeiro, liberada_em__isnull=True).count() == 1


def test_concorrencia_real_disputa_reserva_versus_bloqueio_uma_prevalece(transactional_db):
    Organizacao.objects.get_or_create(slug="conc-bloqueio", defaults={"nome": "Conc Bloqueio"})
    unidade = Local.objects.create(nome="Unidade", endereco="Rua 2")
    combo = TipoAtendimento.objects.create(nome="Combo", duracao_minutos=50)
    barbeiro = Recurso.objects.create(local=unidade, nome="Barbeiro 2")
    seg = _proxima_segunda()
    RegraExpediente.objects.create(
        recurso=barbeiro, dia_semana=DiaSemana.SEGUNDA, hora_inicio=time(9, 0), hora_fim=time(18, 0)
    )

    barreira = Barrier(2)

    def tentar_reserva():
        connections.close_all()
        try:
            barreira.wait(timeout=5)
            criar_reserva(
                recurso=barbeiro,
                servico=combo,
                inicio=_dt(seg, 14, 0),
                contato_nome="Cliente Portal",
                contato_telefone="11988887777",
                origem=OrigemReserva.PORTAL,
            )
            return "RESERVA_OK"
        except ConflitoOcupacaoError:
            return "CONFLITO"
        finally:
            connections.close_all()

    def tentar_bloqueio():
        connections.close_all()
        try:
            barreira.wait(timeout=5)
            criar_bloqueio(
                recurso=barbeiro,
                inicio=_dt(seg, 14, 0),
                fim=_dt(seg, 16, 0),
                motivo="Folga",
            )
            return "BLOQUEIO_OK"
        except ConflitoOcupacaoError:
            return "CONFLITO"
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_res = pool.submit(tentar_reserva)
        f_bloq = pool.submit(tentar_bloqueio)
        resultados = sorted([f_res.result(), f_bloq.result()])

    assert resultados in (["BLOQUEIO_OK", "CONFLITO"], ["CONFLITO", "RESERVA_OK"])
    assert Ocupacao.objects.filter(recurso=barbeiro, liberada_em__isnull=True).count() == 1
