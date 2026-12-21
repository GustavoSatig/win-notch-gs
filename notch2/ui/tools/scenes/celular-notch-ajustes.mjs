// Cena do Celular › Ajustes pelo celular (parte 1 de 2): na aba Ajustes do app do celular, o bloco "Notch do PC" (Geral, Aparência, Claude e uso, Módulos)
// manda só o que mudou (notchConfigPatch) e o host falso junta em cima do salvo e devolve o notchConfig; mais o atalho Normal | Fino na aba Agora.
// Montagem em tools/celular-notch-montagem.mjs (ponte real em 127.0.0.1 + host falso que guarda os ajustes).
// Rodar com o dist atual (npm run build antes): PREVIEW_SLOT=142 node tools/preview.mjs <pasta> celular-notch-ajustes.
// Recebe os ajudantes de tools/preview.mjs. ESCRITA SEM RODAR (modo leve): a orquestradora roda na junção.
import { montar } from '../celular-notch-montagem.mjs'

export default function scenes(ctx) {
  const { fs, evaluate, sleep, SETTINGS } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
  const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { phone: true, dock: true } }
  const S1 = 'a1b2c3d4-0001-4000-8000-000000000001'
  const sessions = [{ id: S1, estado: 'trabalhando', projeto: 'note-setup', titulo: 'Notch inteiro no celular', mensagem: 'Revisando', inicio: iso(120e3), atualizado: iso(1000), ferramentas: 4 }]

  return {
    'celular-notch-ajustes': async () => {
      console.log('PWA do celular: aba Ajustes › Notch do PC (ponte real em 127.0.0.1 + host falso que junta o patch nos ajustes)')
      // o que o "PC" tem salvo; o host falso aplica o patch chave por chave, como o Merge-PhoneSettings
      let pc = { ...SETTINGS, size: 'M', layout: 'notch', variant: { notch: 'neko', dock: 'full' }, thin: false, sound: true, openPanel: 'hover', focusMinutes: 25, meetingAlerts: true, autoQueue: true, phone: { enabled: true, screen: false, mirror: true }, modules: { ...SETTINGS.modules } }
      let answers = true
      const applyPatch = (patch) => {
        const next = { ...pc }
        for (const [k, v] of Object.entries(patch)) {
          if (k === 'modules' || k === 'closed') next[k] = { ...pc[k], ...v }
          else next[k] = v
        }
        pc = next
      }
      const snapshot = () => [{ type: 'capabilities', ...caps }, { type: 'notchConfig', ...pc }, { type: 'claude', sessions, requests: [], limit: null }, { type: 'media', sessions: [] }, { type: 'game', on: false }]
      const onInterface = (req, { batch }) => {
        const m = req.message
        if (m.type === 'notchConfigPatch') {
          if (!answers) return
          applyPatch(m.patch)
          batch([{ type: 'notchConfig', ...pc }])
        }
      }
      const world = await montar(ctx, { name: 'celular-notch-ajustes', snapshot, onInterface })
      if (!world) return console.log('  dist/phone não existe: rode npm run build')
      const { paths, host, size, bodyText, until, sentOf, shot, post, clickBtn, hasBtn, goTab, overflow, fits } = world
      const lastPatch = () => sentOf('notchConfigPatch').at(-1)
      try {
        // 1. espelho desligado no PC: só o texto
        host.mirror = false
        await goTab('Ajustes'); await sleep(900)
        console.log('  espelho desligado: só o texto "ligue Notch inteiro no celular" e nenhuma linha do bloco:', ok((await until(async () => /ligue "Notch inteiro no celular"/.test(await bodyText()), 12000)) && !(await hasBtn('Geral', true))))
        await shot('celular-ajustes-desligado')
        host.mirror = true

        // 2. ligado: as quatro linhas
        await until(async () => await hasBtn('Geral', true), 15000)
        const t2 = await bodyText()
        console.log('  4 linhas (Geral, Aparência, Claude e uso, Módulos) acima do Push e da Conexão:', ok(['Geral', 'Aparência', 'Claude e uso', 'Módulos'].every((l) => t2.includes(l))))
        await shot('celular-ajustes-bloco')
        for (const w of [360, 412]) { await size(w); await sleep(300); console.log(`  ${w} px: cabe e sem rolagem lateral:`, ok((await fits()) && !(await overflow()))) }
        await size(390); await sleep(250)

        // 3. Geral › Tamanho Grande: manda {size:'G'} e o host devolve o notchConfig
        await clickBtn('Geral', true); await sleep(300)
        await clickBtn('Grande'); await sleep(900)
        const p1 = lastPatch()?.message
        console.log('  Tamanho Grande manda só {size:"G"} (uma chave):', ok(p1 && JSON.stringify(p1.patch) === '{"size":"G"}' && Object.keys(p1).sort().join() === 'patch,type'))
        console.log('  o host guardou G e o botão segue marcado:', ok(pc.size === 'G' && (await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Grande' && b.getAttribute('aria-pressed') === 'true')`))))
        await shot('celular-ajustes-geral')

        // 4. Aparência: Dock pede a confirmação e só então manda layout com confirm
        await clickBtn('Notch do PC', true); await sleep(250)
        await clickBtn('Aparência', true); await sleep(300)
        const before = sentOf('notchConfigPatch').length
        await clickBtn('Dock'); await sleep(500)
        console.log('  tocar em Dock abre "Virar Dock no PC?" e ainda não manda nada:', ok(/Virar Dock no PC\?/.test(await bodyText()) && sentOf('notchConfigPatch').length === before))
        await shot('celular-ajustes-dock-confirma')
        await sleep(1200)
        await clickBtn('Virar Dock'); await sleep(900)
        const lay = lastPatch()
        console.log('  confirmar manda {layout:"dock"} com confirm:true:', ok(lay && JSON.stringify(lay.message.patch) === '{"layout":"dock"}' && lay.confirm === true && pc.layout === 'dock'))
        await clickBtn('Notch', false); await sleep(400)
        await sleep(1200)
        await clickBtn('Voltar ao Notch'); await sleep(900)
        console.log('  voltar ao Notch também pede confirmação e volta:', ok(pc.layout === 'notch'))

        // 5. Módulos: 11, sem Chat e Trabalho; desligar manda só aquele módulo
        await clickBtn('Notch do PC', true); await sleep(250)
        await clickBtn('Módulos', true); await sleep(300)
        const t5 = await bodyText()
        console.log('  Módulos sem "Chat" e sem "Trabalho":', ok(!/\bChat\b/.test(t5) && !/\bTrabalho\b/.test(t5) && /Docker/.test(t5)))
        await shot('celular-ajustes-modulos')
        await clickBtn('Docker', true); await sleep(900)
        const p5 = lastPatch()?.message
        console.log('  desligar o Docker manda {modules:{docker:false}} e o host guarda:', ok(p5 && JSON.stringify(p5.patch) === '{"modules":{"docker":false}}' && pc.modules.docker === false))

        // 6. rajada: três toques em 400 ms viram um pedido só
        await clickBtn('Notch do PC', true); await sleep(250)
        await clickBtn('Claude e uso', true); await sleep(300)
        const n6 = sentOf('notchConfigPatch').length
        await clickBtn('50%'); await clickBtn('75%'); await clickBtn('Som do Claude', true); await sleep(1200)
        console.log('  rajada de toques junta num pedido só com as chaves que mudaram:', ok(sentOf('notchConfigPatch').length === n6 + 1 && Object.keys(lastPatch().message.patch).sort().join() === 'sound,usageAlerts'))

        // 7. Normal | Fino na Agora
        await goTab('Agora'); await sleep(600)
        await clickBtn('Fino'); await sleep(900)
        console.log('  Agora › Fino manda {thin:true}:', ok(JSON.stringify(lastPatch()?.message.patch) === '{"thin":true}' && pc.thin === true))
        await shot('celular-ajustes-fino')
        await clickBtn('Normal'); await sleep(900)
        console.log('  Agora › Normal manda {thin:false}:', ok(JSON.stringify(lastPatch()?.message.patch) === '{"thin":false}' && pc.thin === false))

        // 8. Modo Jogo no PC: aviso e tudo desativado; a ponte dá 409 jogo
        await goTab('Ajustes'); await sleep(500)
        await clickBtn('Notch do PC', true)
        fs.writeFileSync(paths.gameFlag, '')
        world.batch([{ type: 'game', on: true }])
        console.log('  Modo Jogo: aviso "os ajustes voltam quando ele desligar":', ok(await until(async () => /os ajustes voltam quando ele desligar/.test(await bodyText()), 6000)))
        console.log('  Modo Jogo: a ponte recusa o patch (409):', ok((await post({ type: 'notchConfigPatch', patch: { thin: true } })) === 409))
        await shot('celular-ajustes-jogo')
        fs.rmSync(paths.gameFlag, { force: true })
        world.batch([{ type: 'game', on: false }])
        await sleep(500)

        // 9. host mudo: em 5 s a camada some, o valor volta e aparece "Não chegou ao PC"
        answers = false
        await clickBtn('Geral', true); await sleep(300)
        await clickBtn('Pequeno'); await sleep(700)
        console.log('  host mudo: o valor novo aparece na hora (Pequeno marcado):', ok(await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Pequeno' && b.getAttribute('aria-pressed') === 'true')`)))
        console.log('  em 5 s: "Não chegou ao PC. Tente de novo." e o valor volta (Grande marcado):', ok((await until(async () => /Não chegou ao PC\. Tente de novo\./.test(await bodyText()), 8000)) && (await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Grande' && b.getAttribute('aria-pressed') === 'true')`))))
        await shot('celular-ajustes-nao-chegou')
        answers = true

        // 10. a ponte não aceita o que só o PC muda
        console.log('  ponte: phone, api, __proto__, Chat e layout sem confirm dão 400:', ok((await post({ type: 'notchConfigPatch', patch: { phone: { mirror: false } } })) === 400 && (await post({ type: 'notchConfigPatch', patch: { api: {} } })) === 400 && (await post({ type: 'notchConfigPatch', patch: JSON.parse('{"__proto__":{"x":1}}') })) === 400 && (await post({ type: 'notchConfigPatch', patch: { modules: { chat: false } } })) === 400 && (await post({ type: 'notchConfigPatch', patch: { layout: 'dock' } })) === 400))
        console.log('  sem rolagem lateral no fim:', ok(!(await overflow())))
      } finally {
        await world.stop()
      }
    },
  }
}
