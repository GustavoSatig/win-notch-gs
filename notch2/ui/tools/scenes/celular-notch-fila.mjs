// Cena do Celular › O notch inteiro no celular (parte 3: Fila e Agentes) — a FILA: dentro da aba Agora do app do celular, o botão "Fila · N" abre a mesma
// tela do notch do PC (QueueTab com useRemote): uma coluna, adicionar / destino / subir / tirar pelo relay, sem Colar nem Usar, rascunho que só limpa
// quando o item volta na lista espelhada. Montagem em tools/celular-notch-montagem.mjs (ponte real em 127.0.0.1 + host falso que guarda a fila).
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=79 node tools/preview.mjs <pasta> celular-notch-fila.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR (modo leve): a orquestradora roda na junção.
import { montar } from '../celular-notch-montagem.mjs'

export default function scenes(ctx) {
  const { fs, evaluate, sleep, SETTINGS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true } }
  const settingsFor = (modules = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'neko', dock: 'full' }, phone: { enabled: true, screen: false, mirror: true }, modules })
  // ids de sessão do Claude Code são UUIDs (36 caracteres): precisam caber no limite de 64 da ponte e do host
  const S1 = 'a1b2c3d4-0001-4000-8000-000000000001'
  const S2 = 'a1b2c3d4-0002-4000-8000-000000000002'
  const sessions = [
    { id: S1, estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular', mensagem: 'Revisando o espelho', inicio: iso(120e3), atualizado: iso(1000), ferramentas: 14, atividade: { tipo: 'editar', texto: 'Editando notch-remote.tsx', arquivo: 'notch-remote.tsx' } },
    { id: S2, estado: 'pronto', projeto: 'lectio', titulo: 'Relatório de pagamento', mensagem: 'Terminou', inicio: iso(900e3), atualizado: iso(60e3), ferramentas: 6 },
  ]
  const SEGREDO = 'SEGREDO-FILA'

  return {
    'celular-notch-fila': async () => {
      console.log('PWA do celular: a Fila dentro da aba Agora (ponte real em 127.0.0.1 + host falso que guarda a fila)')
      // host falso da fila: o que o PC faria com queueAdd / queueRemove / queueUp / queueTarget e devolve como `queue`
      let queue = [
        { id: '0123456789ab', text: 'Rodar os testes e corrigir o que quebrar', session: S1 },
        { id: '0123456789ac', text: 'Atualizar o LOG.md com o que mudou', session: S1 },
        { id: '0123456789ad', text: 'Revisar o PLAN.md\ncom calma', session: '' },
      ]
      let answers = true
      let nextId = 0x100000000000
      const queueMsg = () => ({ type: 'queue', items: queue })
      const claudeMsg = { type: 'claude', sessions, requests: [], limit: null }
      let modules = {}
      const snapshot = () => [{ type: 'capabilities', ...caps }, { type: 'notchConfig', ...settingsFor(modules) }, claudeMsg, { type: 'media', sessions: [] }, { type: 'game', on: false }, queueMsg()]
      const onInterface = (req, { batch }) => {
        const m = req.message
        if (m.type === 'queue') return batch([queueMsg()])
        if (!answers) return
        if (m.type === 'queueAdd') queue = [...queue, { id: (nextId++).toString(16), text: m.text.trim(), session: m.session }]
        else if (m.type === 'queueRemove') queue = queue.filter((i) => i.id !== m.id)
        else if (m.type === 'queueTarget') queue = queue.map((i) => (i.id === m.id ? { ...i, session: m.session } : i))
        else if (m.type === 'queueUp') {
          const at = queue.findIndex((i) => i.id === m.id)
          const prev = queue.findIndex((i, n) => n < at && i.session === queue[at].session)
          if (at > 0 && prev >= 0) { const copy = [...queue]; [copy[prev], copy[at]] = [copy[at], copy[prev]]; queue = copy }
        } else return
        batch([queueMsg()])
      }
      const world = await montar(ctx, { name: 'celular-notch-fila', snapshot, onInterface })
      if (!world) return console.log('  dist/phone não existe: rode npm run build')
      const { paths, host, fromPhone, size, bodyText, until, sentOf, shot, post, clickBtn, hasBtn, clickTitle, hasTitle, overflow, fits } = world
      const field = (js) => evaluate(`(() => { const t = document.querySelector('.notch-remote textarea'); return ${js} })()`)
      // escreve no textarea do React (setter nativo + evento input)
      const typeInto = (text) => evaluate(`(() => { const t = document.querySelector('.notch-remote textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); return t.value.length })()`)
      const pickTarget = (label) => evaluate(`(() => { const b = [...document.querySelectorAll('.notch-remote button')].find((e) => e.textContent.includes(${JSON.stringify(label)}) && e.closest('[class*="absolute"]')); if (b) b.click(); return Boolean(b) })()`)
      try {
        // 1. Agora: o botão "Fila · 3" (e o dos Agentes) embaixo do cartão do Claude
        await until(async () => /Fila · 3/.test(await bodyText()), 12000)
        const t1 = await bodyText()
        console.log('  Agora: botões "Fila · 3" e "Agentes" embaixo do cartão do Claude:', ok(/Fila · 3/.test(t1) && /Agentes/.test(t1)))
        await shot('celular-fila-agora')

        // 2. a tela da Fila: ‹ Agora, uma coluna, seções por sessão, sem Colar e sem clique no item
        await clickBtn('Fila · 3', true); await sleep(500)
        const t2 = await bodyText()
        console.log('  tela Fila: campo, Na fila 3, seções "note-setup" e "Qualquer sessão" (e a sessão sem itens):', ok(/Na fila/.test(t2) && /Relatório de pagamento|lectio/.test(t2) && /Qualquer sessão/.test(t2) && /Rodar os testes/.test(t2) && /note-setup|Notch inteiro/.test(t2)))
        console.log('  sem o botão Colar (área de transferência do PC) e com o botão ‹ Agora:', ok(!(await hasBtn('Colar')) && (await hasBtn('Agora'))))
        console.log('  item da fila sem clique (Usar fica no PC): nenhum role=button na lista:', ok((await evaluate(`[...document.querySelectorAll('.notch-remote [role="button"]')].length`)) === 0))
        console.log('  campo com limite de 2000 caracteres e fonte de 16 px (sem zoom do navegador):', ok((await field('t.maxLength')) === 2000 && parseFloat(await field('getComputedStyle(t).fontSize')) >= 16))
        console.log('  ícones Destino, Subir e Tirar sempre à vista (sem hover):', ok((await hasTitle('Mudar a sessão de destino')) && (await hasTitle('Subir')) && (await hasTitle('Tirar da fila'))))
        for (const w of [360, 390, 412]) { await size(w); await sleep(300); console.log(`  ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)
        await shot('celular-fila-tela')
        // o notch do PC pediu a lista ao abrir a tela: o `queue` do relay chegou ao host
        console.log('  abrir a tela pede a lista ao host (queue):', ok(sentOf('queue').length >= 1))

        // 3. adicionar: o campo só limpa quando o item volta na lista espelhada
        await typeInto('Escrever o teste da fila no celular\nsegunda linha')
        await clickBtn('Adicionar'); await sleep(150)
        console.log('  Adicionar manda queueAdd só com type, text e session:', ok(await until(() => sentOf('queueAdd').length === 1, 4000)))
        const add = sentOf('queueAdd')[0]?.message
        console.log('  queueAdd exato (texto com quebra de linha, session vazia = qualquer):', ok(add && Object.keys(add).sort().join() === 'session,text,type' && add.text === 'Escrever o teste da fila no celular\nsegunda linha' && add.session === ''))
        console.log('  o item voltou na lista e o campo limpou:', ok(await until(async () => /Escrever o teste da fila/.test(await bodyText()) && (await field('t.value')) === '', 5000)))
        await shot('celular-fila-adicionado')

        // 4. destino: Mudar a sessão de destino abre a lista por cima; escolher manda queueTarget
        await clickTitle('Mudar a sessão de destino'); await sleep(350)
        console.log('  lista de destinos ("Mandar para") por cima da fila:', ok(/Mandar para/.test(await bodyText())))
        await shot('celular-fila-destino')
        await pickTarget('Relatório de pagamento'); await sleep(500)
        const tgt = sentOf('queueTarget').at(-1)?.message
        console.log('  escolher a sessão manda queueTarget (id de 12 hex e a sessão):', ok(tgt && /^[0-9a-f]{12}$/.test(tgt.id) && tgt.session === S2 && Object.keys(tgt).sort().join() === 'id,session,type'))
        console.log('  o item mudou de seção no espelho:', ok(await until(async () => (await bodyText()).includes('Relatório de pagamento'), 3000)))

        // 5. subir e tirar
        await clickTitle('Subir'); await sleep(500)
        const up = sentOf('queueUp').at(-1)?.message
        console.log('  Subir manda queueUp só com o id:', ok(up && /^[0-9a-f]{12}$/.test(up.id) && Object.keys(up).sort().join() === 'id,type'))
        const before = queue.length
        await clickTitle('Tirar da fila'); await sleep(600)
        const rm = sentOf('queueRemove').at(-1)?.message
        console.log('  Tirar manda queueRemove só com o id e a lista encolhe:', ok(rm && Object.keys(rm).sort().join() === 'id,type' && queue.length === before - 1))

        // 6. o host não responde: o texto fica no campo e avisa em 5 s
        answers = false
        await typeInto('Este texto não chega ao PC')
        await clickBtn('Adicionar'); await sleep(1000)
        console.log('  enquanto espera o botão mostra "Enviando…" e o texto continua no campo:', ok(/Enviando…/.test(await bodyText()) && (await field('t.value')) === 'Este texto não chega ao PC'))
        console.log('  em 5 s: "Não chegou ao PC. Tente de novo." e o texto fica:', ok(await until(async () => /Não chegou ao PC\. Tente de novo\./.test(await bodyText()), 7000) && (await field('t.value')) === 'Este texto não chega ao PC'))
        await shot('celular-fila-nao-chegou')
        answers = true
        await clickBtn('Adicionar'); await sleep(300)
        console.log('  tentar de novo (host responde): o item aparece, o campo limpa e o aviso some:', ok(await until(async () => /Este texto não chega ao PC/.test(await bodyText()) && (await field('t.value')) === '' && !/Não chegou ao PC/.test(await bodyText()), 6000)))

        // 7. Modo Jogo ligado no PC: a fila continua passando (só mexe no fila.json); o brilho continua recusado
        fs.writeFileSync(paths.gameFlag, '')
        await typeInto('Passa mesmo no Modo Jogo')
        await clickBtn('Adicionar')
        console.log('  Modo Jogo: adicionar na fila ainda passa:', ok(await until(async () => /Passa mesmo no Modo Jogo/.test(await bodyText()) && (await field('t.value')) === '', 6000)))
        console.log('  Modo Jogo: brilho continua 409 e fila 202 pelo pedido direto:', ok((await post({ type: 'brightness', value: 10 })) === 409 && (await post({ type: 'queue' })) === 202))
        fs.rmSync(paths.gameFlag, { force: true })
        console.log('  colar e usar não existem para o celular (queuePaste e queueUse dão 400 tipo):', ok((await post({ type: 'queuePaste', session: '' })) === 400 && (await post({ type: 'queueUse', id: '0123456789ab', project: 'x' })) === 400))

        // 8. voltar para a Agora e o módulo Fila desligado: o botão some
        await clickBtn('Agora'); await sleep(400)
        console.log('  ‹ Agora volta aos cartões:', ok(/Fila · \d+/.test(await bodyText())))
        modules = { queue: false }
        world.batch([{ type: 'notchConfig', ...settingsFor(modules) }])
        console.log('  módulo Fila desligado no PC: o botão "Fila" some (Agentes continua):', ok(await until(async () => !(await hasBtn('Fila', true)) && (await hasBtn('Agentes', true)), 6000)))
        modules = {}
        world.batch([{ type: 'notchConfig', ...settingsFor(modules) }])
        await until(() => hasBtn('Fila', true), 6000)

        // 9. notch fechado no PC: a faixa avisa; adicionar mostra "Não chegou ao PC" e o texto fica
        await clickBtn('Fila', true); await sleep(400)
        host.beat = false
        await until(async () => /Notch fechado no PC/.test(await bodyText()), 30000)
        await typeInto('Com o notch fechado')
        await clickBtn('Adicionar')
        console.log('  notch fechado: faixa no topo e, em 5 s, "Não chegou ao PC" com o texto no campo:', ok(/Notch fechado no PC/.test(await bodyText()) && (await until(async () => /Não chegou ao PC/.test(await bodyText()), 7000)) && (await field('t.value')) === 'Com o notch fechado'))
        host.beat = true
        await until(async () => !/Notch fechado no PC/.test(await bodyText()), 12000)

        // 10. o texto da fila nunca vai para o ponte.log (aceito ou recusado)
        await post({ type: 'queueAdd', text: `${SEGREDO} aceito`, session: '' })
        await post({ type: 'queueAdd', text: `${SEGREDO}\u0007recusado`, session: '' })
        await sleep(300)
        const log = fs.existsSync(paths.log) ? fs.readFileSync(paths.log, 'utf8') : ''
        console.log(`  ponte.log sem "${SEGREDO}" (só queueAdd ok / recusado):`, ok(!log.includes(SEGREDO) && !log.includes('Escrever o teste') && /queueAdd/.test(log)))
        console.log('  sem rolagem lateral no fim:', ok(!(await overflow())))
        console.log('  pedidos do celular: nenhum queueUse nem queuePaste chegou ao host:', ok(!fromPhone.some((m) => ['queueUse', 'queuePaste'].includes(m.message?.type))))
      } finally {
        await world.stop()
      }
    },
  }
}
