// Celular › Fechar apps do PC (parte 4 de 5): aviso no notch do PC quando o celular fecha um app. Escrita sem rodar: a orquestradora roda com PREVIEW_SLOT=115.
//   notch-celular-fechou   cartão de 3 s "Celular pediu para fechar <app>" (step close) e "Celular fechou <app> de vez" (step kill) nos modos Notch, Dock e fino;
//                          nome que não é texto e step inválido não mostram nada; nome longo é cortado em 40; o cartão some sozinho
// Uso (em notch2/ui, depois do build): PREVIEW_SLOT=115 node tools/preview.mjs <pasta-saida> notch-celular-fechou
// Dados inventados. Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, VH, call, evaluate, host, shot, shotBottom, sleep, load, SETTINGS, SESSIONS } = ctx
  const IDLE = [SESSIONS[1]] // Claude parado
  const NOTCH = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const DOCK = { dx: 0, floating: true, up: true, dragging: false, moved: false, layout: 'dock', edgeGap: 6, edge: 'bottom' }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const cardText = () => evaluate(`document.querySelector('[data-phone-app-close]')?.innerText ?? null`)
  const hasCard = async () => (await cardText()) !== null
  const notchBox = () => evaluate(`(() => { const n = document.querySelector('.notch'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } })()`)
  const lastBounds = async () => (await evaluate(`window.__sent.filter((m) => m.type === 'bounds').slice(-1)`))[0]
  const boot = async (settings, placement) => {
    await load({ settings, sessions: IDLE, placement })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    await sleep(500)
  }

  return {
    async 'notch-celular-fechou'() {
      console.log('Notch: cartão "Celular fechou app" (Notch, Dock e fino)')
      try {
        // ---- Modo Notch ----
        await boot({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' } }, NOTCH)
        await host({ type: 'phoneAppClose', name: 'WhatsApp', step: 'close' }); await sleep(500)
        let t = await cardText()
        console.log('  Notch, pediu para fechar:', ok(/Celular pediu para fechar WhatsApp/.test(t ?? '')), JSON.stringify(t), JSON.stringify(await notchBox()))
        await shot('celular-fechou-notch-close', 90)
        await host({ type: 'phoneAppClose', name: 'WhatsApp', step: 'kill' }); await sleep(500)
        t = await cardText()
        console.log('  Notch, fechou de vez (troca o texto e reinicia os 3 s):', ok(/Celular fechou WhatsApp de vez/.test(t ?? '')), JSON.stringify(t))
        await shot('celular-fechou-notch-kill', 90)
        const b = await lastBounds()
        console.log('  área clicável acompanha o cartão (tem largura e altura):', ok(b && b.w > 200 && b.h > 30), JSON.stringify([b?.x, b?.y, b?.w, b?.h]))
        // some sozinho depois de 3 s
        await sleep(3600)
        console.log('  some sozinho depois de 3 s:', ok(!(await hasCard())))

        // entradas que não podem mostrar nada
        await host({ type: 'phoneAppClose', name: {}, step: 'close' }); await sleep(400)
        console.log('  nome que não é texto ({} do PowerShell 5.1) não mostra nada:', ok(!(await hasCard())))
        await host({ type: 'phoneAppClose', name: 'WhatsApp', step: 'force' }); await sleep(400)
        console.log('  step inválido não mostra nada:', ok(!(await hasCard())))
        const long = 'Aplicativo com um nome absurdamente comprido que passa de quarenta letras'
        await host({ type: 'phoneAppClose', name: long, step: 'close' }); await sleep(500)
        t = await cardText()
        console.log('  nome longo cortado em 40 caracteres:', ok(t !== null && t.includes(long.slice(0, 40)) && !t.includes(long.slice(0, 41))), JSON.stringify(t))
        await shot('celular-fechou-notch-longo', 90)
        await sleep(3600)

        // ---- Modo Dock ----
        await boot({ ...SETTINGS, layout: 'dock', variant: { notch: 'strip', dock: 'full' } }, DOCK)
        await host({ type: 'phoneAppClose', name: 'Steam', step: 'close' }); await sleep(500)
        t = await cardText()
        console.log('  Dock, pediu para fechar:', ok(/Celular pediu para fechar Steam/.test(t ?? '')), JSON.stringify(t))
        await shotBottom('celular-fechou-dock-close', 130)
        await host({ type: 'phoneAppClose', name: 'Steam', step: 'kill' }); await sleep(500)
        console.log('  Dock, fechou de vez:', ok(/Celular fechou Steam de vez/.test((await cardText()) ?? '')))
        await shotBottom('celular-fechou-dock-kill', 130)
        await sleep(3600)
        console.log('  Dock, some sozinho:', ok(!(await hasCard())))

        // ---- Modo fino (só o Modo Notch) ----
        await boot({ ...SETTINGS, layout: 'notch', thin: true, variant: { notch: 'strip', dock: 'full' } }, NOTCH)
        const before = await notchBox()
        await host({ type: 'phoneAppClose', name: 'WhatsApp', step: 'close' }); await sleep(600)
        t = await cardText()
        const grown = await notchBox()
        console.log('  fino, o cartão aparece e o notch cresce da linha:', ok(/Celular pediu para fechar WhatsApp/.test(t ?? '') && grown && before && grown.w > before.w), JSON.stringify([before, grown]))
        await shot('celular-fechou-fino', 90)
        await sleep(3600)
        console.log('  fino, volta à linha depois de 3 s:', ok(!(await hasCard())))
      } finally {
        await call('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1.5, mobile: false })
      }
    },
  }
}
