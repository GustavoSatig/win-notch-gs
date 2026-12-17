// Cena do Celular › O notch inteiro no celular (parte 3: Fila e Agentes) — os AGENTES: dentro da aba Agora do app do celular, o botão "Agentes" (e a linha
// "N agentes" do cartão do Claude) abre a mesma tela do notch do PC (AgentsTab com useRemote): subagentes por sessão, linha que expande, cabeçalho da sessão
// em duas linhas e sem clique (trazer a janela para a frente é coisa do PC). Montagem em tools/celular-notch-montagem.mjs.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=80 node tools/preview.mjs <pasta> celular-notch-agentes (qualquer slot livre serve).
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR (modo leve): a orquestradora roda na junção.
import { montar } from '../celular-notch-montagem.mjs'

export default function scenes(ctx) {
  const { evaluate, sleep, SETTINGS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } }
  const settingsFor = (modules = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: false, mirror: true }, modules })
  const S1 = 'a1b2c3d4-0001-4000-8000-000000000001'
  const S2 = 'a1b2c3d4-0002-4000-8000-000000000002'
  const sessions = [
    { id: S1, estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular com um título bem comprido para testar a quebra', mensagem: 'Revisando o espelho', inicio: iso(120e3), atualizado: iso(1000), ferramentas: 14, atividade: { tipo: 'editar', texto: 'Editando notch-remote.tsx', arquivo: 'notch-remote.tsx' } },
    { id: S2, estado: 'pronto', projeto: 'lectio', titulo: 'Relatório de pagamento', mensagem: 'Terminou', inicio: iso(900e3), atualizado: iso(60e3), ferramentas: 6 },
  ]
  const run = (id, sessao, estado, over = {}) => ({
    versao: 1, id, sessao, tipo: 'Explore', descricao: 'Procura os destinos de cada mensagem', prompt: 'Ache onde cada tipo de mensagem é tratado no host e no front.', segundoPlano: false, estado,
    modelo: 'claude-sonnet-5-5', esforco: 'medium', inicio: iso(estado === 'rodando' ? 45e3 : 120e3), fim: estado === 'rodando' ? null : iso(20e3), ferramentas: 7,
    atividade: estado === 'rodando' ? { tipo: 'ler', texto: 'Lendo phone-mirror.ps1' } : null, resumo: estado === 'rodando' ? '' : 'Os tipos são tratados em host/notch2.ps1 e hooks/use-*.ts', duracaoMs: estado === 'rodando' ? null : 100e3, atualizado: iso(1000), ...over,
  })
  const AGENTS = {
    type: 'agents',
    sessions: [
      { id: S1, info: { versao: 1, sessao: S1, nome: 'Notch inteiro no celular', modelo: 'Opus', modeloId: 'claude-opus-5-5', esforco: 'high', contexto: 42, atualizado: iso(1000) }, agents: [run('a1', S1, 'rodando'), run('a2', S1, 'pronto', { descricao: 'Confere os testes do host', tipo: 'general-purpose' })] },
      { id: S2, info: null, agents: [run('b1', S2, 'pronto', { descricao: 'Lista os arquivos do relatório', segundoPlano: true })] },
    ],
  }

  return {
    'celular-notch-agentes': async () => {
      console.log('PWA do celular: os Agentes dentro da aba Agora (ponte real em 127.0.0.1 + host falso com 2 sessões e 3 subagentes)')
      const snapshot = () => [{ type: 'capabilities', ...caps }, { type: 'notchConfig', ...settingsFor() }, { type: 'claude', sessions, requests: [], limit: null }, { type: 'media', sessions: [] }, { type: 'game', on: false }, AGENTS]
      const world = await montar(ctx, { name: 'celular-notch-agentes', snapshot })
      if (!world) return console.log('  dist/phone não existe: rode npm run build')
      const { size, bodyText, until, shot, clickBtn, hasBtn, clickTitle, overflow, fits } = world
      try {
        // 1. Agora: o botão "Agentes" mostra "1 rodando" e a linha do cartão do Claude diz "2 agentes · 1 rodando"
        await until(async () => /1 rodando/.test(await bodyText()), 12000)
        const t1 = await bodyText()
        console.log('  Agora: botão "Agentes" com "1 rodando":', ok(/Agentes/.test(t1) && /1 rodando/.test(t1)))
        console.log('  cartão do Claude: linha "2 agentes · 1 rodando" (a sessão atual):', ok(/2 agentes · 1 rodando/.test(t1)))
        await shot('celular-agentes-agora')

        // 2. a tela: duas sessões, cabeçalho em duas linhas, sem clique
        await clickBtn('Agentes', true); await sleep(500)
        const t2 = await bodyText()
        console.log('  tela Agentes: as duas sessões (títulos) e o botão ‹ Agora:', ok(/Notch inteiro no celular/.test(t2) && /Relatório de pagamento/.test(t2) && (await hasBtn('Agora'))))
        console.log('  1 sessão rodando ("1/2 rodando") e a outra com "1 agente":', ok(/1\/2 rodando/.test(t2) && /1 agente/.test(t2)))
        console.log('  cabeçalho da sessão sem clique (nada de "Abrir …", sem cursor de mão):', ok(await evaluate(`(() => { const box = document.querySelector('.notch-remote'); return !box.querySelector('[title^="Abrir"]') && ![...box.querySelectorAll('section *')].some((e) => getComputedStyle(e).cursor === 'pointer' && e.tagName !== 'BUTTON' && !e.closest('button')) })()`)))
        console.log('  cabeçalho em duas linhas: o modelo da sessão (Opus) fica abaixo do título:', ok(await evaluate(`(() => { const title = [...document.querySelectorAll('.notch-remote section span')].find((e) => e.textContent.startsWith('Notch inteiro no celular')); const chip = [...document.querySelectorAll('.notch-remote section span')].find((e) => e.textContent.trim().startsWith('Opus')); return Boolean(title && chip) && chip.getBoundingClientRect().top >= title.getBoundingClientRect().bottom - 1 })()`)))
        for (const w of [360, 390, 412]) { await size(w); await sleep(300); console.log(`  ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)
        await shot('celular-agentes-tela')

        // 3. expandir uma linha mostra o pedido e o resultado
        await clickTitle('Ver o pedido e o resultado'); await sleep(350)
        const t3 = await bodyText()
        console.log('  expandir a linha do agente: Pedido e Resultado (ou o que ele faz) aparecem:', ok(/Pedido/.test(t3) && /Ache onde cada tipo/.test(t3)))
        console.log('  expandido ainda cabe e sem rolagem lateral:', ok((await fits()) && !(await overflow())))
        await shot('celular-agentes-expandido')

        // 4. ‹ Agora volta aos cartões; a linha "N agentes" do cartão do Claude também abre a tela
        await clickBtn('Agora'); await sleep(400)
        console.log('  ‹ Agora volta aos cartões:', ok(!/1\/2 rodando/.test(await bodyText()) && /1 rodando/.test(await bodyText())))
        await clickTitle('Ver os agentes'); await sleep(450)
        console.log('  a linha "2 agentes · 1 rodando" do cartão do Claude abre a mesma tela:', ok(/1\/2 rodando/.test(await bodyText())))

        // 5. trocar de aba e voltar: a Agora volta aos cartões (como o notch do PC ao trocar de aba)
        await world.goTab('Ajustes')
        await world.goTab('Agora')
        console.log('  trocar de aba e voltar: Agora volta aos cartões (não fica na tela Agentes):', ok(!/1\/2 rodando/.test(await bodyText()) && /1 rodando/.test(await bodyText())))

        // 6. módulo Agentes desligado no PC: o botão e a linha deixam de abrir a tela
        world.batch([{ type: 'notchConfig', ...settingsFor({ agents: false }) }])
        console.log('  módulo Agentes desligado no PC: o botão "Agentes" some:', ok(await until(async () => !(await hasBtn('Agentes', true)), 6000)))
        console.log('  sem rolagem lateral no fim:', ok(!(await overflow())))
      } finally {
        await world.stop()
      }
    },
  }
}
