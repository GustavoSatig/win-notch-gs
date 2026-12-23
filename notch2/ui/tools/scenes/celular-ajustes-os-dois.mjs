// Cena do Notch e Dock › Celular e Linux (parte 6 de 6), lado do celular: na aba Ajustes › Notch do PC › Aparência, "Os dois" é a terceira opção do Modo,
// só quando o PC diz que sabe abrir a segunda janela (capacidade dockWindow). Tocar pede a confirmação; só então sai {layout:"both"} com confirm.
// Montagem em tools/celular-notch-montagem.mjs (ponte real em 127.0.0.1 + host falso que guarda os ajustes).
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=186 node tools/preview.mjs <pasta> celular-ajustes-os-dois.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR em modo leve: a orquestradora roda na junção.
import { montar } from '../celular-notch-montagem.mjs'

export default function scenes(ctx) {
  const { evaluate, sleep, SETTINGS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const capsWith = (dockWindow) => ({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true, dock: true, dockWindow } })

  return {
    'celular-ajustes-os-dois': async () => {
      console.log('PWA do celular: Ajustes › Notch do PC › Aparência com as três opções (Notch, Dock, Os dois)')
      let pc = { ...SETTINGS, size: 'M', layout: 'notch', variant: { notch: 'neko', dock: 'full' }, thin: false, phone: { enabled: true, screen: false, mirror: true }, modules: { ...SETTINGS.modules } }
      let withDockWindow = true
      const snapshot = () => [capsWith(withDockWindow), { type: 'notchConfig', ...pc }, { type: 'claude', sessions: [], requests: [], limit: null }, { type: 'media', sessions: [] }, { type: 'game', on: false }]
      const onInterface = (req, { batch }) => {
        const m = req.message
        if (m.type === 'notchConfigPatch') {
          pc = { ...pc, ...m.patch }
          batch([{ type: 'notchConfig', ...pc }])
        }
      }
      const world = await montar(ctx, { name: 'celular-ajustes-os-dois', snapshot, onInterface })
      if (!world) return console.log('  dist/phone não existe: rode npm run build')
      const { host, size, bodyText, until, sentOf, shot, post, clickBtn, hasBtn, goTab, overflow, fits } = world
      const lastPatch = () => sentOf('notchConfigPatch').at(-1)
      const pressed = (label) => evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === ${JSON.stringify(label)} && b.getAttribute('aria-pressed') === 'true')`)
      const openLook = async () => {
        await goTab('Ajustes'); await sleep(500)
        await until(async () => (await hasBtn('Notch do PC', true)) || (await hasBtn('Aparência', true)), 8000)
        await clickBtn('Notch do PC', true); await sleep(250)
        await clickBtn('Aparência', true); await sleep(350)
      }
      try {
        host.mirror = true
        await openLook()
        // 1. com a capacidade: as três opções, Notch marcado, e uma linha de repouso só
        console.log('  três opções (Notch, Dock, Os dois) com a capacidade dockWindow:', ok((await hasBtn('Notch')) && (await hasBtn('Dock')) && (await hasBtn('Os dois'))))
        console.log('  Notch marcado e uma linha "Em repouso":', ok((await pressed('Notch')) && /Em repouso/.test(await bodyText()) && !/Notch em repouso/.test(await bodyText())))
        await shot('celular-os-dois-opcoes')
        for (const w of [360, 412]) { await size(w); await sleep(300); console.log(`  ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)

        // 2. tocar em Os dois abre a confirmação e ainda não manda nada
        const before = sentOf('notchConfigPatch').length
        await clickBtn('Os dois'); await sleep(500)
        console.log('  tocar em Os dois abre "Usar os dois no PC?" e ainda não manda nada:', ok(/Usar os dois no PC\?/.test(await bodyText()) && sentOf('notchConfigPatch').length === before))
        await shot('celular-os-dois-confirma')
        // 3. cancelar não manda nada e volta na tela
        await clickBtn('Cancelar'); await sleep(400)
        console.log('  cancelar volta para a tela sem mandar nada:', ok(sentOf('notchConfigPatch').length === before && (await hasBtn('Os dois'))))
        // 4. confirmar manda {layout:"both"} com confirm
        await clickBtn('Os dois'); await sleep(1300) // o botão de confirmar só vale depois de uma pausa
        await clickBtn('Usar os dois'); await sleep(900)
        const p = lastPatch()
        console.log('  confirmar manda {layout:"both"} com confirm:true e o PC guarda:', ok(p && JSON.stringify(p.message.patch) === '{"layout":"both"}' && p.confirm === true && pc.layout === 'both'))
        console.log('  Os dois marcado e duas linhas de repouso (Notch e Dock):', ok((await pressed('Os dois')) && /Notch em repouso/.test(await bodyText()) && /Dock em repouso/.test(await bodyText())))
        await shot('celular-os-dois-ligado')
        // 5. trocar o repouso do dock em Os dois manda só a variante
        const neko = await evaluate(`(() => { const g = [...document.querySelectorAll('[role="group"]')].find((e) => e.getAttribute('aria-label') === 'Dock em repouso'); const b = g && [...g.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Neko'); if (b) b.click(); return Boolean(b) })()`)
        await sleep(900)
        console.log('  Dock em repouso › Neko manda só {variant}:', ok(neko && Object.keys(lastPatch().message.patch).join() === 'variant' && pc.variant.dock === 'neko'))
        // 6. voltar ao Notch pede confirmação e volta
        await clickBtn('Notch'); await sleep(500)
        console.log('  tocar em Notch pede "Voltar para o Notch no PC?":', ok(/Voltar para o Notch no PC\?/.test(await bodyText())))
        await sleep(1200)
        await clickBtn('Voltar ao Notch'); await sleep(900)
        console.log('  voltar ao Notch manda {layout:"notch"} com confirm:', ok(JSON.stringify(lastPatch().message.patch) === '{"layout":"notch"}' && lastPatch().confirm === true && pc.layout === 'notch'))

        // 7. a ponte: both só com a confirmação; ambos (pt) e lixo não passam
        console.log('  ponte: both sem confirm dá 400, com confirm 202, ambos/lixo 400:', ok((await post({ type: 'notchConfigPatch', patch: { layout: 'both' } })) === 400 && (await post({ type: 'notchConfigPatch', patch: { layout: 'both' } }, true)) === 202 && (await post({ type: 'notchConfigPatch', patch: { layout: 'ambos' } }, true)) === 400 && (await post({ type: 'notchConfigPatch', patch: { layout: 'x' } }, true)) === 400))
        await sleep(600)
        pc = { ...pc, layout: 'notch' }
        world.batch([{ type: 'notchConfig', ...pc }])

        // 8. PC sem a capacidade (Linux sem o X, host antigo): a opção não aparece
        withDockWindow = false
        world.batch([capsWith(false)])
        await sleep(700)
        console.log('  sem a capacidade dockWindow: só Notch e Dock, sem "Os dois":', ok((await hasBtn('Notch')) && (await hasBtn('Dock')) && !(await hasBtn('Os dois'))))
        await shot('celular-os-dois-sem-capacidade')
        // 9. já ligado no PC sem a capacidade (config antiga): a escolha não some
        pc = { ...pc, layout: 'both' }
        world.batch([{ type: 'notchConfig', ...pc }])
        await sleep(700)
        console.log('  já em Os dois no PC: a opção continua e fica marcada:', ok((await hasBtn('Os dois')) && (await pressed('Os dois'))))
        console.log('  sem rolagem lateral no fim:', ok(!(await overflow())))
      } finally {
        await world.stop()
      }
    },
  }
}
