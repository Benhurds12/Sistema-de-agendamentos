import io
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo
from urllib.parse import urlsplit

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction
from django.db.backends.postgresql.psycopg_any import DateTimeTZRange
from django.db.migrations.exceptions import IrreversibleError
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.agendamentos.models import Atendimento, HorarioAgendamento
from apps.clientes.models import Cliente
from apps.locais.models import Local
from apps.organizacao.models import Organizacao
from apps.reservas.models import DiaSemana, Ocupacao, Recurso, RegraExpediente, Reserva, StatusReserva, TipoOcupacao
from apps.tipos_atendimento.models import TipoAtendimento

TZ = ZoneInfo("America/Sao_Paulo")


def _proxima_segunda() -> date:
    hoje = datetime.now(TZ).date()
    dias = (7 - hoje.weekday()) % 7
    if dias == 0:
        dias = 7
    return hoje + timedelta(days=dias)


@pytest.fixture
def ambiente_portal(db):
    org = Organizacao.objects.create(
        nome="Barbearia Navalha",
        slug="barbearia-navalha",
        cor_primaria="#1E3A5F",
        segmento="servicos",
        passo_disponibilidade_minutos=30,
        antecedencia_minima_minutos=15,
        antecedencia_cancelamento_minutos=60,
        horizonte_maximo_dias=60,
    )
    local = Local.objects.create(nome="Unidade Jardins", endereco="Rua Augusta, 200")
    corte = TipoAtendimento.objects.create(nome="Corte Masculino", duracao_minutos=30)
    recurso = Recurso.objects.create(local=local, nome="Barbeiro Carlos")
    RegraExpediente.objects.create(
        recurso=recurso,
        dia_semana=DiaSemana.SEGUNDA,
        hora_inicio=time(9, 0),
        hora_fim=time(18, 0),
        pausa_inicio=time(12, 0),
        pausa_fim=time(13, 0),
    )
    return {"org": org, "local": local, "corte": corte, "recurso": recurso, "segunda": _proxima_segunda()}


def test_portal_publico_funciona_sem_login_e_mesmo_com_jwt_invalido(ambiente_portal):
    client_publico = APIClient()
    # Simula navegador com JWT administrativo expirado/invalido no header
    client_publico.credentials(HTTP_AUTHORIZATION="Bearer token-expirado-qualquer")

    slug = ambiente_portal["org"].slug
    resp_cfg = client_publico.get(f"/api/publico/{slug}/config/")
    assert resp_cfg.status_code == 200
    assert resp_cfg.data["organizacao"]["nome"] == "Barbearia Navalha"
    assert len(resp_cfg.data["recursos"]) == 1
    assert len(resp_cfg.data["servicos"]) == 1

    seg = ambiente_portal["segunda"]
    resp_disp = client_publico.get(
        f"/api/publico/{slug}/disponibilidade/",
        {
            "recurso": ambiente_portal["recurso"].id,
            "servico": ambiente_portal["corte"].id,
            "data": seg.isoformat(),
        },
    )
    assert resp_disp.status_code == 200
    assert len(resp_disp.data) > 0

    primeiro_slot = resp_disp.data[0]["inicio"]
    payload = {
        "recurso": ambiente_portal["recurso"].id,
        "servico": ambiente_portal["corte"].id,
        "inicio": primeiro_slot,
        "contato_nome": "João da Silva",
        "contato_telefone": "11999998888",
        "chave_idempotencia": "req-portal-123",
    }

    # Primeira chamada cria a reserva (201) sem exigir CPF
    r1 = client_publico.post(f"/api/publico/{slug}/reservas/", payload)
    assert r1.status_code == 201
    token = r1.data["token_publico"]
    assert r1.data["status"] == StatusReserva.CONFIRMADA

    # Reenvio idempotente (ex.: queda de conexao) devolve 200 com a MESMA reserva
    r2 = client_publico.post(f"/api/publico/{slug}/reservas/", payload)
    assert r2.status_code == 200
    assert r2.data["token_publico"] == token
    assert Reserva.objects.count() == 1
    reutilizado = client_publico.post(
        f"/api/publico/{slug}/reservas/", {**payload, "contato_nome": "Nome diferente"}
    )
    assert reutilizado.status_code == 409
    assert "token_publico" not in reutilizado.data

    # Outro horario com o mesmo telefone funciona sem conflito de unicidade de Cliente
    segundo_slot = resp_disp.data[1]["inicio"]
    r3 = client_publico.post(
        f"/api/publico/{slug}/reservas/",
        {**payload, "inicio": segundo_slot, "chave_idempotencia": "req-portal-456"},
    )
    assert r3.status_code == 201

    # Conflito no mesmo slot com outra chave devolve 409 recuperavel
    r_conf = client_publico.post(
        f"/api/publico/{slug}/reservas/",
        {**payload, "contato_nome": "Outro Cliente", "chave_idempotencia": "req-portal-789"},
    )
    assert r_conf.status_code == 409

    # GET no token apenas visualiza, nao cancela
    detalhe = client_publico.get(f"/api/publico/{slug}/reservas/{token}/")
    assert detalhe.status_code == 200
    assert detalhe.data["status"] == StatusReserva.CONFIRMADA

    # POST no /cancelar/ cancela e libera o horario
    canc = client_publico.post(
        f"/api/publico/{slug}/reservas/{token}/cancelar/", {"motivo": "Mudança de planos"}
    )
    assert canc.status_code == 200
    assert canc.data["status"] == StatusReserva.CANCELADA
    assert "motivo_cancelamento" not in canc.data

    # Apos cancelar, o primeiro slot volta a aparecer disponivel
    resp_disp2 = client_publico.get(
        f"/api/publico/{slug}/disponibilidade/",
        {
            "recurso": ambiente_portal["recurso"].id,
            "servico": ambiente_portal["corte"].id,
            "data": seg.isoformat(),
        },
    )
    inicios_depois = [s["inicio"] for s in resp_disp2.data]
    assert primeiro_slot in inicios_depois

    Reserva.objects.filter(token_publico=token).update(token_expira_em=timezone.now())
    for resposta in (
        client_publico.get(f"/api/publico/{slug}/reservas/{token}/"),
        client_publico.post(f"/api/publico/{slug}/reservas/{token}/cancelar/", {}),
        client_publico.post(f"/api/publico/{slug}/reservas/", payload),
    ):
        assert resposta.status_code == 410
        assert resposta.headers["Cache-Control"] == "no-store"
        assert "contato_nome" not in resposta.data


def test_corte_de_unidade_bloqueia_dupla_reserva_e_preserva_historico(api_client, ambiente_portal):
    org, local, servico, recurso = (
        ambiente_portal[chave] for chave in ("org", "local", "corte", "recurso")
    )
    inicio = datetime.combine(ambiente_portal["segunda"], time(9), TZ)
    cliente = Cliente.objects.create(
        nome="Cliente legado", documento="52998224725", email="teste@example.invalid",
    )
    slot = HorarioAgendamento.objects.create(
        local=local, inicio=inicio, fim=inicio + timedelta(minutes=30),
    )
    outro_slot = HorarioAgendamento.objects.create(
        local=local, inicio=inicio + timedelta(hours=1), fim=inicio + timedelta(minutes=90),
    )
    dados_legado = {"local": local.pk, "cliente": cliente.pk, "tipo": servico.pk, "horario": slot.pk}
    legado = api_client.post("/api/atendimentos/", dados_legado)
    assert legado.status_code == 201
    assert api_client.get("/api/recursos/").data[0]["agenda_disponivel"] is False

    portal = APIClient()
    rota = f"/api/publico/{org.slug}/reservas/"
    payload = {
        "recurso": recurso.pk, "servico": servico.pk, "inicio": inicio.isoformat(),
        "contato_nome": "Contato portal", "contato_telefone": "11999990000",
    }
    assert portal.post(rota, payload).status_code == 409
    alternativo = TipoAtendimento.objects.create(nome="Outro serviço", duracao_minutos=30)
    recurso.servicos.set([alternativo])
    with pytest.raises(CommandError, match="não atende o serviço"):
        call_command("migrar_agenda_intervalos", local=local.pk, recurso=recurso.pk)
    recurso.servicos.set([servico])
    call_command("migrar_agenda_intervalos", local=local.pk, recurso=recurso.pk, stdout=io.StringIO())
    assert not Reserva.objects.exists()

    call_command(
        "migrar_agenda_intervalos", local=local.pk, recurso=recurso.pk,
        confirmar=True, stdout=io.StringIO(),
    )
    preservada = Reserva.objects.get()
    assert preservada.atendimento_legado_id == legado.data["id"]
    assert preservada.inicio == inicio
    assert preservada.token_expira_em == slot.fim
    assert portal.get(f"{rota}{preservada.token_publico}/").status_code == 200
    assert Atendimento.objects.filter(pk=legado.data["id"]).exists()
    assert api_client.get("/api/atendimentos/").data == []
    detalhe_antigo = api_client.get(f"/api/atendimentos/{legado.data['id']}/").data
    assert detalhe_antigo["reserva_intervalo_id"] == preservada.pk
    assert detalhe_antigo["transicoes_permitidas"] == []
    assert api_client.get("/api/horarios/", {"local": local.pk, "disponivel": True}).data == []
    assert api_client.get("/api/reservas/").data[0]["id"] == preservada.pk
    assert portal.post(rota, payload).status_code == 409
    assert api_client.post("/api/atendimentos/", {**dados_legado, "horario": outro_slot.pk}).status_code == 409
    assert api_client.post(f"/api/reservas/{preservada.pk}/cancelar/", {}).status_code == 200
    criada_publica = portal.post(rota, payload)
    assert criada_publica.status_code == 201
    reserva_publica = api_client.get("/api/reservas/", {"status": "CONFIRMADA"}).data[0]
    assert reserva_publica["origem"] == "PORTAL"
    novo_horario = inicio + timedelta(minutes=30)
    remarcada = api_client.post(
        f"/api/reservas/{reserva_publica['id']}/remarcar/", {"inicio": novo_horario.isoformat()},
    )
    assert remarcada.status_code == 200
    livres = portal.get(f"/api/publico/{org.slug}/disponibilidade/", {
        "recurso": recurso.pk, "servico": servico.pk, "data": inicio.date().isoformat(),
    })
    inicios_livres = {datetime.fromisoformat(item["inicio"]) for item in livres.data}
    assert inicio in inicios_livres
    assert novo_horario not in inicios_livres


def test_bloqueio_sem_offset_usa_fuso_da_organizacao(api_client, ambiente_portal):
    org = ambiente_portal["org"]
    org.fuso_horario = "America/Manaus"
    org.save(update_fields=["fuso_horario"])
    dia = ambiente_portal["segunda"].isoformat()
    bloqueio = api_client.post("/api/bloqueios/", {
        "recurso": ambiente_portal["recurso"].pk,
        "inicio": f"{dia}T09:00:00",
        "fim": f"{dia}T10:00:00",
    })
    assert bloqueio.status_code == 201
    assert datetime.fromisoformat(bloqueio.json()["inicio"]).astimezone(ZoneInfo("America/Manaus")).hour == 9
    assert api_client.patch("/api/organizacao/", {"fuso_horario": "Fuso/Inválido"}).status_code == 400


def test_bloqueios_recusam_dst_naive_range_vazio_e_unidade_inativa(api_client, ambiente_portal):
    org, local, recurso = (ambiente_portal[x] for x in ("org", "local", "recurso"))
    org.fuso_horario = "America/New_York"
    org.save(update_fields=["fuso_horario"])
    rota = "/api/bloqueios/"
    for dia, hora in (("2030-03-10", "02:30"), ("2030-11-03", "01:30")):
        resposta = api_client.post(rota, {
            "recurso": recurso.pk, "inicio": f"{dia}T{hora}", "fim": f"{dia}T04:00",
        })
        assert resposta.status_code == 400
        assert "inicio" in resposta.data
    with pytest.raises(IntegrityError), transaction.atomic():
        Ocupacao.objects.create(
            recurso=recurso, tipo=TipoOcupacao.BLOQUEIO, periodo=DateTimeTZRange(empty=True),
        )
    Local.objects.filter(pk=local.pk).update(ativo=False)
    assert api_client.post(rota, {
        "recurso": recurso.pk, "inicio": "2030-11-03T01:30:00-04:00", "fim": "2030-11-03T01:30:00-05:00",
    }).status_code == 400
    local.refresh_from_db()
    assert not local.agenda_intervalos


def test_proxy_tls_e_publicacao_de_marca_com_versao(settings, api_client, ambiente_portal):
    settings.SECURE_SSL_REDIRECT = True
    settings.SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    org = ambiente_portal["org"]
    org.logo = "organizacao/logos/marca.png"
    org.save(update_fields=["logo"])
    headers_proxy = {"HTTP_X_FORWARDED_PROTO": "https"}
    leitura = api_client.get("/api/organizacao/", **headers_proxy)
    assert leitura.status_code == 200
    assert leitura.data["logo_url"].startswith("https://")
    versao = leitura.data["atualizado_em"]
    resp = api_client.patch("/api/organizacao/", {
        "versao_publicada": versao, "fuso_horario": "America/Manaus",
    }, **headers_proxy)
    assert resp.status_code == 200
    assert resp.data["slug"] == org.slug
    assert resp.data["logo_url"] == leitura.data["logo_url"]
    obsoleta = api_client.patch("/api/organizacao/", {
        "versao_publicada": versao, "remover_logo": True,
    }, **headers_proxy)
    assert obsoleta.status_code == 409
    marca = APIClient().get("/api/publico/marca/", **headers_proxy)
    assert marca.status_code == 200
    assert marca.data["logo_url"] == leitura.data["logo_url"]
    assert APIClient().get("/api/publico/marca/").status_code == 301


def test_reversao_preserva_vinculos_de_atendimentos_migrados(transactional_db, api_client, ambiente_portal):
    local, servico, recurso = (ambiente_portal[x] for x in ("local", "corte", "recurso"))
    cliente = Cliente.objects.create(nome="Teste de reversão", documento="52998224725")
    inicio = datetime.combine(ambiente_portal["segunda"], time(9), TZ)
    slot = HorarioAgendamento.objects.create(local=local, inicio=inicio, fim=inicio + timedelta(minutes=30))
    legado = api_client.post("/api/atendimentos/", {
        "local": local.pk, "tipo": servico.pk, "cliente": cliente.pk, "horario": slot.pk,
    })
    assert legado.status_code == 201
    call_command("migrar_agenda_intervalos", local=local.pk, recurso=recurso.pk, confirmar=True, stdout=io.StringIO())
    try:
        with pytest.raises(IrreversibleError, match="vínculos"):
            call_command("migrate", "reservas", "0001", verbosity=0)
        assert Reserva.objects.get().atendimento_legado_id == legado.data["id"]
    finally:
        call_command("migrate", "reservas", "0003", verbosity=0)


def test_backfill_preserva_reenvio_original_e_ignora_cadastros_inativos(
    transactional_db, api_client, ambiente_portal,
):
    org, servico, recurso = (ambiente_portal[x] for x in ("org", "corte", "recurso"))
    local_inativo = Local.objects.create(nome="Unidade inativa", ativo=False)
    Recurso.objects.create(nome="Recurso de unidade inativa", local=local_inativo)
    local_sem_recursos_ativos = Local.objects.create(nome="Unidade sem profissional ativo")
    Recurso.objects.create(nome="Profissional inativo", local=local_sem_recursos_ativos, ativo=False)
    inicio = datetime.combine(ambiente_portal["segunda"], time(9), TZ)
    portal = APIClient()
    rota = f"/api/publico/{org.slug}/reservas/"
    payload = {
        "recurso": recurso.pk, "servico": servico.pk, "inicio": inicio.isoformat(),
        "contato_nome": "Teste de reenvio", "contato_email": "reserva@example.com",
        "chave_idempotencia": "teste-backfill-0002",
    }
    criada = portal.post(rota, payload)
    assert criada.status_code == 201
    reserva = Reserva.objects.get(token_publico=criada.data["token_publico"])
    assinatura_original = reserva.assinatura_idempotencia
    remarcada = api_client.post(f"/api/reservas/{reserva.pk}/remarcar/", {
        "inicio": (inicio + timedelta(minutes=30)).isoformat(),
    })
    assert remarcada.status_code == 200

    call_command("migrate", "reservas", "0001", verbosity=0)
    call_command("migrate", "reservas", "0003", verbosity=0)

    reserva.refresh_from_db()
    assert reserva.assinatura_idempotencia == assinatura_original
    reenvio = portal.post(rota, payload)
    assert reenvio.status_code == 200
    assert reenvio.data["inicio"] == remarcada.data["inicio"]
    assert not Local.objects.filter(
        pk__in=[local_inativo.pk, local_sem_recursos_ativos.pk], agenda_intervalos=True,
    ).exists()


def test_migracao_repara_vencimento_e_preserva_historico_de_bloqueio_vazio(
    transactional_db, api_client, ambiente_portal,
):
    local, servico, recurso = (ambiente_portal[x] for x in ("local", "corte", "recurso"))
    cliente = Cliente.objects.create(nome="Teste de atualização", documento="52998224725")
    inicio = datetime.combine(ambiente_portal["segunda"], time(9), TZ)
    slot = HorarioAgendamento.objects.create(local=local, inicio=inicio, fim=inicio + timedelta(minutes=30))
    resposta = api_client.post("/api/atendimentos/", {
        "local": local.pk, "tipo": servico.pk, "cliente": cliente.pk, "horario": slot.pk,
    })
    assert resposta.status_code == 201
    call_command("migrar_agenda_intervalos", local=local.pk, recurso=recurso.pk, confirmar=True, stdout=io.StringIO())
    reserva = Reserva.objects.get(atendimento_legado_id=resposta.data["id"])

    call_command("migrate", "reservas", "0002", verbosity=0)
    try:
        Reserva.objects.filter(pk=reserva.pk).update(token_expira_em=None)
        bloqueio = Ocupacao.objects.create(
            recurso=recurso, tipo=TipoOcupacao.BLOQUEIO, periodo=DateTimeTZRange(empty=True),
        )
    finally:
        call_command("migrate", "reservas", "0003", verbosity=0)

    reserva.refresh_from_db()
    bloqueio.refresh_from_db()
    assert reserva.token_expira_em == slot.fim
    assert bloqueio.periodo.isempty and bloqueio.liberada_em is not None


def test_painel_crud_recurso_expediente_bloqueio_remarcacao_e_organizacao(api_client, tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path

    # Atualizar marca e fazer upload de logo PNG real
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(15, 94, 76)).save(buf, format="PNG")
    buf.seek(0)
    arquivo_logo = SimpleUploadedFile("logo.png", buf.read(), content_type="image/png")

    resp_org = api_client.patch(
        "/api/organizacao/",
        {"nome": "Clínica Nova", "slug": "clinica-nova", "cor_primaria": "#0F5E4C", "logo": arquivo_logo},
        format="multipart",
    )
    assert resp_org.status_code == 200
    assert resp_org.data["nome"] == "Clínica Nova"
    assert resp_org.data["logo_url"] is not None
    caminho_logo = urlsplit(resp_org.data["logo_url"]).path
    settings.DEBUG = False
    logo_publica = APIClient().get(caminho_logo)
    assert logo_publica.status_code == 200
    assert logo_publica.headers["Content-Type"] == "image/png"
    assert b"".join(logo_publica.streaming_content).startswith(b"\x89PNG")

    # Remover logo
    resp_rem = api_client.patch("/api/organizacao/", {"remover_logo": True})
    assert resp_rem.status_code == 200
    assert resp_rem.data["logo_url"] is None
    assert APIClient().get(caminho_logo).status_code == 404

    # Criar local, servico, recurso e expediente pelo painel
    local = api_client.post(
        "/api/locais/", {"nome": "Unidade Sul", "endereco": "Av. Brasil, 10"}
    ).data
    servico = api_client.post(
        "/api/tipos-atendimento/", {"nome": "Consulta", "duracao_minutos": 45}
    ).data
    recurso = api_client.post(
        "/api/recursos/", {"local": local["id"], "nome": "Dra. Sofia", "tipo": "PROFISSIONAL"}
    ).data
    exp = api_client.post(
        "/api/expedientes/",
        {
            "recurso": recurso["id"],
            "dia_semana": DiaSemana.SEGUNDA,
            "hora_inicio": "09:00:00",
            "hora_fim": "18:00:00",
            "pausa_inicio": "12:00:00",
            "pausa_fim": "13:00:00",
        },
    )
    assert exp.status_code == 201

    seg = _proxima_segunda()
    dt_9h = datetime(seg.year, seg.month, seg.day, 9, 0, tzinfo=TZ).isoformat()
    dt_10h = datetime(seg.year, seg.month, seg.day, 10, 0, tzinfo=TZ).isoformat()

    res = api_client.post(
        "/api/reservas/",
        {
            "recurso": recurso["id"],
            "servico": servico["id"],
            "inicio": dt_9h,
            "contato_nome": "Maria",
            "contato_email": "maria@email.com",
        },
    )
    assert res.status_code == 201
    reserva_id = res.data["id"]

    # Remarcar pelo painel
    rem = api_client.post(f"/api/reservas/{reserva_id}/remarcar/", {"inicio": dt_10h})
    assert rem.status_code == 200
    assert rem.data["inicio"] == dt_10h

    # Bloqueio em conflito com 10:00 retorna 409
    bloq_conf = api_client.post(
        "/api/bloqueios/",
        {
            "recurso": recurso["id"],
            "inicio": datetime(seg.year, seg.month, seg.day, 9, 30, tzinfo=TZ).isoformat(),
            "fim": datetime(seg.year, seg.month, seg.day, 11, 0, tzinfo=TZ).isoformat(),
            "motivo": "Reunião interna",
        },
    )
    assert bloq_conf.status_code == 409

    # Indicadores refletem reserva confirmada
    ind = api_client.get("/api/reservas/indicadores/")
    assert ind.status_code == 200
    assert ind.data["confirmadas"] == 1
