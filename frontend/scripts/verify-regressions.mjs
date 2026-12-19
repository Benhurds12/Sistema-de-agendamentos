import assert from 'node:assert/strict'
import axios from 'axios'
import { createServer } from 'vite'

function criarStorageEmMemoria() {
  const mapa = new Map()
  return {
    getItem(k) {
      return mapa.has(k) ? mapa.get(k) : null
    },
    setItem(k, v) {
      mapa.set(k, String(v))
    },
    removeItem(k) {
      mapa.delete(k)
    },
    clear() {
      mapa.clear()
    },
  }
}

async function rodarComAmbiente(storageAba, storageLocal, fn) {
  globalThis.sessionStorage = storageAba
  globalThis.localStorage = storageLocal
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })
  try {
    return await fn(server)
  } finally {
    await server.close()
  }
}

let executados = 0
function ok(nome) {
  executados++
  console.log(`  ✓ ${nome}`)
}

// ---------------------------------------------------------------------------
// 1. Isolamento de identidade entre duas abas (compartilhando o mesmo localStorage)
// ---------------------------------------------------------------------------
console.log('\n[1/5] Isolamento de sessão e tokens entre abas')
{
  const localCompartilhado = criarStorageEmMemoria()
  const sessionAba1 = criarStorageEmMemoria()
  const sessionAba2 = criarStorageEmMemoria()

  // Aba 1 faz login como conta A
  await rodarComAmbiente(sessionAba1, localCompartilhado, async (server) => {
    const { gravarTokensSessao, definirSessao, obterTokensSessao } =
      await server.ssrLoadModule('/src/api/session.ts')
    gravarTokensSessao('token-conta-A', 'refresh-conta-A')
    definirSessao('api')
    assert.equal(obterTokensSessao().access, 'token-conta-A')
  })

  // Aba 2 faz login como conta B (mesmo localStorage)
  await rodarComAmbiente(sessionAba2, localCompartilhado, async (server) => {
    const { gravarTokensSessao, definirSessao, obterTokensSessao } =
      await server.ssrLoadModule('/src/api/session.ts')
    gravarTokensSessao('token-conta-B', 'refresh-conta-B')
    definirSessao('api')
    assert.equal(obterTokensSessao().access, 'token-conta-B')
  })

  // Revalida Aba 1: continua com token da conta A, jamais conta B
  await rodarComAmbiente(sessionAba1, localCompartilhado, async (server) => {
    const { obterAccessToken } = await server.ssrLoadModule('/src/api/auth.ts')
    const { obterSessaoAtual } = await server.ssrLoadModule('/src/api/session.ts')
    assert.equal(obterSessaoAtual().modo, 'api')
    assert.equal(obterAccessToken(), 'token-conta-A')
    ok('Aba 1 preserva Bearer da Conta A após Aba 2 autenticar Conta B')
  })
}

// ---------------------------------------------------------------------------
// 2. Corrida de login atrasado vs entrada na demonstração
// ---------------------------------------------------------------------------
console.log('\n[2/5] Corrida de login atrasado vs Modo Demonstração')
{
  const local = criarStorageEmMemoria()
  const session = criarStorageEmMemoria()

  await rodarComAmbiente(session, local, async (server) => {
    const { login, LoginCanceladoError, obterAccessToken } =
      await server.ssrLoadModule('/src/api/auth.ts')
    const { ativarModoDemo } = await server.ssrLoadModule('/src/api/demoStore.ts')
    const { obterSessaoAtual } = await server.ssrLoadModule('/src/api/session.ts')

    let resolverResposta
    const adapterOriginal = axios.defaults.adapter
    axios.defaults.adapter = (config) =>
      new Promise((resolve) => {
        resolverResposta = () =>
          resolve({
            data: { access: 'token-atrasado', refresh: 'refresh-atrasado' },
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
          })
      })

    try {
      const versaoAntes = obterSessaoAtual().versao
      const promessaLogin = login('operador', 'segredo', { versaoSessaoEsperada: versaoAntes })

      // Aguarda o microtask do axios acionar o adapter
      await Promise.resolve()

      // Usuario entra na demonstracao antes de o login responder
      ativarModoDemo('clinica')
      assert.equal(obterSessaoAtual().modo, 'demo')

      // Resposta atrasada da API chega agora
      resolverResposta()

      await assert.rejects(promessaLogin, LoginCanceladoError)
      assert.equal(obterSessaoAtual().modo, 'demo')
      assert.equal(obterAccessToken(), null)
      ok('Login atrasado é descartado e não sobrescreve demonstração já aberta')
    } finally {
      axios.defaults.adapter = adapterOriginal
    }
  })
}

// ---------------------------------------------------------------------------
// 3. Troca/reinício de cenário na demonstração e bloqueio de mutação obsoleta
// ---------------------------------------------------------------------------
console.log('\n[3/5] Versionamento de cenário e contrato do adaptador de demonstração')
{
  const local = criarStorageEmMemoria()
  const session = criarStorageEmMemoria()

  await rodarComAmbiente(session, local, async (server) => {
    const {
      ativarModoDemo,
      definirSegmentoDemoAtivo,
      reiniciarCenarioDemo,
      demoAxiosAdapter,
    } = await server.ssrLoadModule('/src/api/demoStore.ts')
    const { obterSessaoAtual } = await server.ssrLoadModule('/src/api/session.ts')
    const { primeiraMensagemDeErro } = await server.ssrLoadModule('/src/api/errors.ts')

    const call = (method, url, data, params, sessaoSnap) =>
      demoAxiosAdapter({
        method,
        url,
        data,
        params,
        headers: {},
        ...(sessaoSnap ? { _sessao: sessaoSnap } : {}),
      })

    const expectStatus = async (fn, statusEsperado) => {
      try {
        const res = await fn()
        assert.fail(`Esperava HTTP ${statusEsperado}, recebeu ${res.status}`)
      } catch (e) {
        assert.equal(e?.response?.status, statusEsperado)
      }
    }

    ativarModoDemo('clinica')
    const sessaoClinica = obterSessaoAtual()
    const nomeOriginalCorp = (() => {
      // Descobre nome do cliente 1 no corporativo sem alterar clinica
      return 'Henrique Alves — Grupo Atlas'
    })()

    // Trocar cenario avanca versao da sessao
    definirSegmentoDemoAtivo('corporativo')
    const sessaoCorp = obterSessaoAtual()
    assert.ok(sessaoCorp.versao > sessaoClinica.versao)

    // Mutacao disparada com snapshot da sessao de Clinica e rejeitada com 409
    await expectStatus(
      () =>
        call(
          'put',
          '/clientes/1/',
          { nome: 'Invasao de cenario', documento: '52998224725', telefone: '119', email: 'a@b.com' },
          undefined,
          sessaoClinica,
        ),
      409,
    )
    const clientesCorp = (await call('get', '/clientes/')).data
    assert.equal(clientesCorp.find((c) => c.id === 1)?.nome, nomeOriginalCorp)
    ok('Troca de cenário avança versão e bloqueia escrita obsoleta (HTTP 409)')

    // Reiniciar cenario tambem avanca versao
    const versaoAntesReset = obterSessaoAtual().versao
    reiniciarCenarioDemo('corporativo')
    assert.ok(obterSessaoAtual().versao > versaoAntesReset)
    ok('Reinício de cenário avança versão da sessão')

    // Paridade de contrato com o Django
    definirSegmentoDemoAtivo('clinica')
    reiniciarCenarioDemo('clinica')

    await expectStatus(
      () =>
        call('post', '/clientes/', {
          nome: 'Teste Silva',
          documento: '12345678900',
          telefone: '11999999999',
          email: 'a@b.com',
        }),
      400,
    )
    ok('Rejeita CPF com dígito verificador inválido (400)')

    await expectStatus(
      () =>
        call('post', '/clientes/', {
          nome: 'Outro Nome',
          documento: '52998224725',
          telefone: '11999999999',
          email: 'x@b.com',
        }),
      400,
    )
    ok('Rejeita CPF duplicado (400)')

    const horarios = (await call('get', '/horarios/')).data
    const passado = horarios.find((h) => h.disponivel && new Date(h.inicio).getTime() <= Date.now())
    if (passado) {
      await expectStatus(
        () =>
          call('post', '/atendimentos/', {
            cliente: 1,
            local: passado.local,
            tipo: 1,
            horario: passado.id,
          }),
        400,
      )
      ok('Rejeita reserva em horário passado (400)')
    }

    const futuroLocal1 = horarios.find(
      (h) => h.disponivel && h.local === 1 && new Date(h.inicio).getTime() > Date.now(),
    )
    await expectStatus(
      () =>
        call('post', '/atendimentos/', {
          cliente: 1,
          local: 2,
          tipo: 1,
          horario: futuroLocal1.id,
        }),
      400,
    )
    ok('Rejeita reserva com horário pertencente a outro local (400)')

    const atendimentos = (await call('get', '/atendimentos/')).data
    const pendente = atendimentos.find((a) => a.status === 'PENDENTE')
    await expectStatus(
      () => call('patch', `/atendimentos/${pendente.id}/observacoes/`, { motivo: 'indevido' }),
      400,
    )
    ok('Rejeita motivo em atendimento PENDENTE (400)')

    const futuro = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10)
    const g1 = await call('post', '/horarios/gerar-grade/', {
      local: 3,
      inicio: `${futuro}T09:40`,
      fim: `${futuro}T10:10`,
      duracao_minutos: 30,
    })
    assert.equal(g1.status, 201)
    await expectStatus(
      () =>
        call('post', '/horarios/gerar-grade/', {
          local: 3,
          inicio: `${futuro}T08:00`,
          fim: `${futuro}T09:50`,
          duracao_minutos: 60,
        }),
      400,
    )
    ok('Rejeita sobreposição no trecho final da janela diária (400)')

    await expectStatus(() => call('get', '/rota-inexistente/'), 404)
    ok('Retorna 404 em rota desconhecida')

    const erroDetail = Object.assign(new Error('403'), {
      isAxiosError: true,
      response: { data: { detail: 'Acesso negado.' } },
    })
    assert.equal(primeiraMensagemDeErro(erroDetail), 'Acesso negado.')
    ok('Normaliza campo `detail` do DRF')
  })
}

// ---------------------------------------------------------------------------
// 4. Contraste WCAG 2.1 >= 4.5:1 em todas as cores críticas
// ---------------------------------------------------------------------------
console.log('\n[4/5] Contraste WCAG 2.1 dos tokens dinâmicos de marca')
{
  const local = criarStorageEmMemoria()
  const session = criarStorageEmMemoria()

  await rodarComAmbiente(session, local, async (server) => {
    const { calcularTokensMarca, calcularContrasteRgb, PRESETS_MARCA, PALETA_SUGERIDA } =
      await server.ssrLoadModule('/src/context/BrandContext.tsx')

    const BRANCO = { r: 255, g: 255, b: 255 }
    const coresTeste = [
      '#7C7C7C',
      '#767676',
      '#999999',
      '#FFFF00',
      '#00FFFF',
      '#F59E0B',
      '#000000',
      '#FFFFFF',
      ...PRESETS_MARCA.map((p) => p.config.corPrimaria),
      ...PALETA_SUGERIDA.map((c) => c.hex),
    ]

    for (const hex of coresTeste) {
      const t = calcularTokensMarca(hex)
      const cBotao = calcularContrasteRgb(t._rgb.brand, t._rgb.brandFg)
      const cHover = calcularContrasteRgb(t._rgb.brandHover, t._rgb.brandHoverFg)
      const cTextoBranco = calcularContrasteRgb(t._rgb.brandText, BRANCO)
      const cTextoSoft = calcularContrasteRgb(t._rgb.brandText, t._rgb.brandSoft)
      const cFoco = calcularContrasteRgb(t._rgb.brandFocus, BRANCO)

      assert.ok(cBotao >= 4.5, `${hex}: botão ${cBotao.toFixed(2)}:1 < 4.5`)
      assert.ok(cHover >= 4.5, `${hex}: hover ${cHover.toFixed(2)}:1 < 4.5`)
      assert.ok(cTextoBranco >= 4.5, `${hex}: texto/branco ${cTextoBranco.toFixed(2)}:1 < 4.5`)
      assert.ok(cTextoSoft >= 4.5, `${hex}: texto/soft ${cTextoSoft.toFixed(2)}:1 < 4.5`)
      assert.ok(cFoco >= 3.0, `${hex}: foco ${cFoco.toFixed(2)}:1 < 3.0`)
    }
    ok(
      `Todas as ${coresTeste.length} cores (incluindo #7C7C7C e #767676) cumprem >= 4.5:1 em botão, hover, branco e soft`,
    )
  })
}

// ---------------------------------------------------------------------------
// 5. Migração automática v1 -> v2 e sanitização de marca
// ---------------------------------------------------------------------------
console.log('\n[5/5] Migração v1 → v2 e sanitização de identidade')
{
  const local = criarStorageEmMemoria()
  const session = criarStorageEmMemoria()

  local.setItem(
    'agendamento_whitelabel_brand_v1',
    JSON.stringify({
      nomeEmpresa: 'Clínica Legada V1',
      subtitulo: 'Migrada automaticamente',
      slug: 'clinica-legada',
      corPrimaria: '#155E75',
      segmento: 'clinica',
      modoLogo: 'icone_texto',
      logoDataUrl: null,
      mensagemPublica: 'Bem-vindo',
    }),
  )

  await rodarComAmbiente(session, local, async (server) => {
    const { carregarBrandOrganizacao, sanitizarBrandConfig } = await server.ssrLoadModule(
      '/src/context/brandRepository.ts',
    )

    const carregada = carregarBrandOrganizacao()
    assert.equal(carregada.nomeEmpresa, 'Clínica Legada V1')
    assert.equal(carregada.corPrimaria, '#155E75')

    const persistidaV2 = JSON.parse(local.getItem('agendamento_whitelabel_brand_v2:default'))
    assert.equal(persistidaV2.nomeEmpresa, 'Clínica Legada V1')
    ok('Migra marca salva em v1 para v2 automaticamente')

    const san = sanitizarBrandConfig({
      corPrimaria: 'red; background:url(x)',
      segmento: 'invalido',
      logoDataUrl: 'javascript:alert(1)',
    })
    assert.equal(san.corPrimaria, '#0F5E4C')
    assert.equal(san.segmento, 'clinica')
    assert.equal(san.logoDataUrl, null)
    ok('Sanitiza valores malformados ou inseguros')
  })
}

console.log('\nFuso da agenda e publicação da logo')
await rodarComAmbiente(criarStorageEmMemoria(), criarStorageEmMemoria(), async (server) => {
  const { diaNoFuso, horaNoFuso, instanteNoFuso } = await server.ssrLoadModule(
    '/src/utils/fusoOrganizacao.ts',
  )
  const madrugada = '2026-12-12T03:30:00Z'
  assert.equal(diaNoFuso(new Date(madrugada), 'America/Manaus'), '2026-12-11')
  assert.equal(horaNoFuso(madrugada, 'America/Manaus'), '23:30')
  assert.equal(instanteNoFuso('2026-12-11T23:30', 'America/Manaus'), '2026-12-12T03:30:00.000Z')
  ok('Dia, horário e bloqueio usam o fuso da organização')

  assert.equal(instanteNoFuso('2026-03-08T02:30', 'America/New_York'), null)
  assert.equal(instanteNoFuso('2026-11-01T01:30', 'America/New_York'), null)
  ok('Bloqueio não envia um horário inexistente ou ambíguo')

  const { salvarBrandOrganizacao, carregarBrandOrganizacao } = await server.ssrLoadModule(
    '/src/context/brandRepository.ts',
  )
  const brand = carregarBrandOrganizacao()
  assert.equal(salvarBrandOrganizacao({ ...brand, logoDataUrl: null, removerLogoPublicada: true }).ok, true)
  assert.equal(carregarBrandOrganizacao().removerLogoPublicada, true)
  ok('A remoção da logo publicada permanece no rascunho após recarregar')
})

console.log(`\nTodas as ${executados} verificações de regressão passaram.\n`)
