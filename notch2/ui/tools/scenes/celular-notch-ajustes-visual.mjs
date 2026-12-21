// Cena do Celular › Ajustes pelo celular (parte 2 de 2): na aba Ajustes › Notch do PC, as telas Indicadores, Estilo e Neko mandam só o que mudou
// (notchConfigPatch) e o host falso junta em cima do salvo e devolve o notchConfig. Montagem em tools/celular-notch-montagem.mjs.
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=143 node tools/preview.mjs <pasta> celular-notch-ajustes-visual.
import { montar } from '../celular-notch-montagem.mjs'

export default function scenes(ctx) {
  const { evaluate, sleep, SETTINGS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true, dock: true } }
  const S1 = 'a1b2c3d4-0001-4000-8000-000000000001'
  const sessions = [{ id: S1, estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular', mensagem: 'Revisando', inicio: iso(120e3), atualizado: iso(1000), ferramentas: 4 }]
  const pressed = (label) => `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === ${JSON.stringify(label)} && b.getAttribute('aria-pressed') === 'true')`
  const switchOn = (label) => `[...document.querySelectorAll('button[role=switch]')].some((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}) && b.getAttribute('aria-checked') === 'true')`
  const disabledBtn = (label) => `[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith(${JSON.stringify(label)}) && b.disabled)`

  return {
    'celular-notch-ajustes-visual': async () => {
      console.log('PWA do celular: aba Ajustes › Notch do PC › Indicadores, Estilo e Neko (ponte real em 127.0.0.1 + host falso que junta o patch nos ajustes)')
      let pc = { ...SETTINGS, phone: { enabled: true, screen: false, mirror: true } }
      let capsNow = caps
      const applyPatch = (patch) => {
        const next = { ...pc }
        for (const [k, v] of Object.entries(patch)) next[k] = k === 'modules' || k === 'closed' ? { ...pc[k], ...v } : v
        pc = next
      }
      const snapshot = () => [{ type: 'capabilities', ...capsNow }, { type: 'notchConfig', ...pc }, { type: 'claude', sessions, requests: [], limit: null }, { type: 'media', sessions: [] }, { type: 'game', on: false }]
      const onInterface = (req, { batch }) => {
        if (req.message.type !== 'notchConfigPatch') return
        applyPatch(req.message.patch)
        batch([{ type: 'notchConfig', ...pc }])
      }
      const world = await montar(ctx, { name: 'celular-notch-ajustes-visual', snapshot, onInterface })
      if (!world) return console.log('  dist/phone não existe: rode npm run build')
      const { size, bodyText, until, sentOf, shot, clickBtn, hasBtn, goTab, overflow, fits } = world
      const lastPatch = () => sentOf('notchConfigPatch').at(-1)?.message.patch
      const open = async (label) => { await clickBtn('Notch do PC', true); await sleep(250); await clickBtn(label, true); await sleep(350) }
      try {
        await goTab('Ajustes')
        await until(async () => await hasBtn('Geral', true), 15000)
        const t = await bodyText()
        console.log('  sete linhas (Geral, Aparência, Indicadores, Estilo, Neko, Claude e uso, Módulos):', ok(['Geral', 'Aparência', 'Indicadores', 'Estilo', 'Neko', 'Claude e uso', 'Módulos'].every((l) => t.includes(l))))
        await shot('celular-ajustes-sete-linhas')

        // 1. Indicadores
        await open('Indicadores')
        const tInd = await bodyText()
        console.log('  Indicadores: 11 itens e o Modo fino:', ok(['Neko', 'Hora', 'Segundos', 'Música', 'Limite', 'CPU e RAM', 'Bateria', 'Fila', 'FPS', 'Uso da IA', 'Agentes', 'Modo fino'].every((l) => tInd.includes(l))))
        await shot('celular-ajustes-indicadores')
        await clickBtn('Hora', true); await sleep(900)
        console.log('  desligar a Hora manda só {closed:{time:false}}:', ok(JSON.stringify(lastPatch()) === '{"closed":{"time":false}}' && pc.closed.time === false))
        console.log('  sem a Hora, "Segundos" fica desativado e avisa:', ok((await evaluate(disabledBtn('Segundos'))) && /Ligue a Hora para usar/.test(await bodyText())))
        await clickBtn('Hora', true); await sleep(900)
        console.log('  religar a Hora manda {closed:{time:true}}:', ok(JSON.stringify(lastPatch()) === '{"closed":{"time":true}}'))
        await clickBtn('Música', true); await sleep(900)
        console.log('  Música desliga e fica ligada de novo no PC ao voltar:', ok(pc.closed.media === false))
        await clickBtn('Música', true); await sleep(900)
        // módulo desligado trava o item
        world.batch([{ type: 'notchConfig', ...pc, modules: { ...pc.modules, queue: false } }])
        await sleep(600)
        console.log('  Fila desativada com o módulo desligado ("Ligue o módulo Fila"):', ok((await evaluate(disabledBtn('Fila'))) && /Ligue o módulo Fila para usar/.test(await bodyText())))
        world.batch([{ type: 'notchConfig', ...pc }])
        // FPS só com a capacidade real
        capsNow = { ...caps, caps: { ...caps.caps, fps: false } }
        world.batch([{ type: 'capabilities', ...capsNow }])
        await sleep(600)
        console.log('  sem a capacidade fps: FPS "Indisponível" e desativado:', ok((await evaluate(disabledBtn('FPS'))) && /Indisponível: este PC não lê o FPS/.test(await bodyText())))
        capsNow = caps
        world.batch([{ type: 'capabilities', ...capsNow }])
        await clickBtn('Modo fino', true); await sleep(900)
        console.log('  Modo fino aqui manda {thin:true}:', ok(JSON.stringify(lastPatch()) === '{"thin":true}'))
        await clickBtn('Modo fino', true); await sleep(900)
        for (const w of [360, 412]) { await size(w); await sleep(300); console.log(`  Indicadores a ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)

        // 2. Estilo
        await open('Estilo')
        await shot('celular-ajustes-estilo')
        await clickBtn('Neon'); await sleep(900)
        const neon = lastPatch()
        console.log('  tema Neon manda só {style} com o notch Neon (borda de 2 px, brilho forte):', ok(neon && Object.keys(neon).join() === 'style' && neon.style.notch.border.width === 2 && neon.style.notch.glow.strength === 'strong' && pc.style.notch.border.width === 2))
        console.log('  o tema Neon fica marcado:', ok(await evaluate(pressed('Neon'))))
        await clickBtn('Vinho', false)
        await evaluate(`(() => { const b = document.querySelector('button[aria-label="Vinho"]'); if (b) b.click() })()`); await sleep(900)
        console.log('  amostra Vinho muda o fundo (#2A1418) e o tema vira Personalizado:', ok(lastPatch()?.style?.notch.background.color === '#2A1418' && /Personalizado/.test(await bodyText())))
        await clickBtn('Forte'); await sleep(300)
        await clickBtn('Média'); await sleep(900)
        console.log('  brilho Média manda glow.strength "medium":', ok(lastPatch()?.style?.notch.glow.strength === 'medium'))
        await clickBtn('Dock igual ao notch', true); await sleep(900)
        console.log('  desligar "Dock igual ao notch": dockSameAsNotch false e o dock começa igual ao notch:', ok(lastPatch()?.style?.dockSameAsNotch === false && JSON.stringify(lastPatch().style.dock) === JSON.stringify(lastPatch().style.notch)))
        console.log('  aparece a escolha Notch | Dock do estilo:', ok(/Editando o estilo do/.test(await bodyText())))
        await clickBtn('Dock'); await sleep(300)
        await clickBtn('Ameixa', false)
        await evaluate(`(() => { const b = document.querySelector('button[aria-label="Ameixa"]'); if (b) b.click() })()`); await sleep(900)
        console.log('  com o lado Dock escolhido, a cor muda só o dock (notch segue Vinho):', ok(pc.style.dock.background.color === '#22152A' && pc.style.notch.background.color === '#2A1418'))
        await clickBtn('Limite do Claude na borda', true); await sleep(900)
        console.log('  "Limite do Claude na borda" manda limitOnEdge false:', ok(lastPatch()?.style?.limitOnEdge === false))
        await evaluate(`document.querySelector('.notch-remote').scrollIntoView(); window.scrollTo(0, document.body.scrollHeight)`); await sleep(300)
        await shot('celular-ajustes-estilo-fim')
        // sem compositor: sem brilho, sem degradê
        capsNow = { ...caps, caps: { ...caps.caps, transparency: false } }
        world.batch([{ type: 'capabilities', ...capsNow }])
        await sleep(700)
        console.log('  sem compositor: "Sem compositor neste PC" e Degradê/Brilho desativados:', ok(/Sem compositor neste PC/.test(await bodyText()) && (await evaluate(disabledBtn('Brilho'))) && (await evaluate(disabledBtn('Degradê')))))
        await shot('celular-ajustes-estilo-solido')
        capsNow = caps
        world.batch([{ type: 'capabilities', ...capsNow }])
        for (const w of [360, 412]) { await size(w); await sleep(300); console.log(`  Estilo a ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)

        // 3. Neko
        await open('Neko')
        await shot('celular-ajustes-neko')
        await clickBtn('Curioso', true); await sleep(900)
        const n1 = lastPatch()
        console.log('  desligar o humor Curioso manda {neko} com waiting.on false e o resto igual:', ok(n1 && Object.keys(n1).join() === 'neko' && n1.neko.moods.waiting.on === false && n1.neko.moods.working.on === true))
        console.log('  "De boa" fica sempre ligado e desativado:', ok((await evaluate(disabledBtn('De boa'))) && /Sempre ligado/.test(await bodyText())))
        await clickBtn('Todos'); await sleep(900)
        console.log('  gestos "Todos" manda gestures "all":', ok(lastPatch()?.neko?.gestures === 'all'))
        await clickBtn('Raposa'); await sleep(900)
        console.log('  bicho Raposa manda species "raposa" e fica marcado:', ok(lastPatch()?.neko?.species === 'raposa' && (await evaluate(pressed('Raposa')))))
        await clickBtn('Brilho do Neko', true); await sleep(900)
        console.log('  Brilho do Neko manda glow:', ok(typeof lastPatch()?.neko?.glow === 'boolean' && lastPatch().neko.glow === pc.neko.glow))
        world.batch([{ type: 'notchConfig', ...pc, neko: { ...pc.neko, species: 'meu-bicho' } }])
        await sleep(600)
        console.log('  bicho importado no PC aparece como "Do PC (meu-bicho)":', ok(/Do PC \(meu-bicho\)/.test(await bodyText())))
        console.log('  nota "Enfeites e a cor de cada humor ficam no PC":', ok(/Enfeites e a cor de cada humor ficam no PC/.test(await bodyText())))
        await shot('celular-ajustes-neko-importado')
        for (const w of [360, 412]) { await size(w); await sleep(300); console.log(`  Neko a ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)
        console.log('  nenhum patch levou chave de fora (só closed, thin, style, neko):', ok(sentOf('notchConfigPatch').every((r) => Object.keys(r.message.patch).every((k) => ['closed', 'thin', 'style', 'neko'].includes(k)))))
      } finally {
        await world.stop()
      }
    },
  }
}
