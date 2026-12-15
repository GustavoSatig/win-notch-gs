// Cenas do preview: medidor de pico na tela Som (mensagem audioPeaks): linha fina embaixo de cada app e do Volume geral.
// Confere: a linha alinha com a barra do volume e não passa do cartão, o mudo zera a barra, sem audioPeaks (Linux) não há linha,
// lista longa rola sem a linha empurrar o "Volume geral" para fora. O preview não tem host: a cena manda o audio e os picos que o host mandaria.
// Recebe os ajudantes de tools/preview.mjs. Uso: PREVIEW_SLOT=55 node tools/preview.mjs <pasta> som-medidor-picos,som-medidor-mudo,som-medidor-linux,som-medidor-lista
export default function scenes(ctx) {
  const { load, hoverOpen, clickText, host, shot, evaluate, sleep, call, fs, path, OUT } = ctx

  const OUTPUTS = [
    { id: 'a', name: 'Alto-falantes (Realtek(R) Audio)', default: false },
    { id: 'c', name: 'Alto-falantes (Headset USB)', default: true },
  ]
  const INPUTS = [{ id: 'd', name: 'Microfone (Headset USB)', default: true }]
  const app = (pid, name, volume, muted = false, system = false) => ({ pid, name, volume, muted, system, icon: null })
  const FEW = [app(1, 'Spotify', 70), app(2, 'Discord', 100, true), app(3, 'Counter-Strike 2 com um nome comprido demais', 45), app(0, 'Sons do sistema', 100, false, true)]
  const MANY = [
    app(1, 'Spotify', 70), app(2, 'Discord', 100), app(3, 'Counter-Strike 2', 45), app(4, 'Navegador', 60), app(5, 'Claude', 80),
    app(6, 'Visual Studio Code', 30), app(7, 'Steam', 90), app(8, 'OBS Studio', 55), app(9, 'Notch', 100), app(0, 'Sons do sistema', 100, false, true),
  ]

  const openSom = async (apps, capsPlatform = null, settings = undefined) => {
    await load(settings ? { settings } : {}); await hoverOpen()
    // a primeira cena depois de subir o Edge às vezes abre devagar: tenta de novo até a aba Note aparecer
    for (let i = 0; i < 4 && !(await evaluate("document.body.innerText.includes('Controle')")); i++) { await load(settings ? { settings } : {}); await hoverOpen(); await sleep(300) }
    await clickText('Controle'); await sleep(300); await clickText('Som: saída, microfone e apps'); await sleep(200)
    if (capsPlatform) await host({ type: 'capabilities', platform: capsPlatform, shell: 'preview', hostVersion: 'preview', caps: {} })
    await host({ type: 'audio', outputs: OUTPUTS, inputs: INPUTS, mic: { volume: 83, muted: false }, apps })
    await sleep(300)
  }
  const peaks = (master, list) => host({ type: 'audioPeaks', master, apps: list.map(([pid, peak]) => ({ pid, peak })) })

  // Linhas de pico: posição em relação à barra de volume, tamanho e escala; e se algo passa do cartão da direita
  const geometry = () =>
    evaluate(`(() => {
      const card = [...document.querySelectorAll('section.card')][1]; const cb = card.getBoundingClientRect();
      const list = card.querySelector('.notch-scroll'); const lb = list.getBoundingClientRect();
      const lines = [...card.querySelectorAll('[data-part="peak"]')].map((e) => {
        const r = e.getBoundingClientRect(); const s = e.previousElementSibling.querySelector('[role="slider"]').getBoundingClientRect();
        const label = e.previousElementSibling.querySelector('[role="slider"]').getAttribute('aria-label');
        return { label: label.slice(0, 14), dLeft: +(r.left - s.left).toFixed(1), dWidth: +(r.width - s.width).toFixed(1), h: +r.height.toFixed(1), below: +(r.top - s.bottom).toFixed(1), scale: e.firstChild.style.transform };
      });
      const overflow = [];
      for (const e of card.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.right > cb.right + 0.5) overflow.push('passa da direita: ' + (e.textContent || e.tagName).trim().slice(0, 24));
        if (list.contains(e)) continue; // dentro da lista o vertical é rolagem (cortado de propósito); só a direita conta
        if (r.top < cb.top - 0.5) overflow.push('passa do topo: ' + (e.textContent || e.tagName).trim().slice(0, 24));
        if (r.bottom > cb.bottom + 0.5) overflow.push('passa da base: ' + (e.textContent || e.tagName).trim().slice(0, 24));
      }
      const master = card.querySelector('[role="slider"]').getBoundingClientRect();
      return { lines, overflow: [...new Set(overflow)].slice(0, 6), listScrolls: list.scrollHeight > list.clientHeight + 1, masterInsideCard: master.top >= cb.top && master.bottom <= cb.bottom, count: lines.length };
    })()`)
  const show = (title, g) => {
    console.log('==', title)
    console.log('  linhas:', g.count, '| rola:', g.listScrolls, '| "Volume geral" dentro do cartão:', g.masterInsideCard)
    for (const l of g.lines) console.log('   ', JSON.stringify(l))
    console.log('  passa do cartão:', g.overflow.length ? g.overflow.join('; ') : 'nada')
  }
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')

  return {
    // Com picos: barra geral e dos apps se mexendo; o app fora da mensagem fica parado
    async 'som-medidor-picos'() {
      await openSom(FEW)
      const before = await geometry()
      console.log('== antes do primeiro audioPeaks: linhas =', before.count, ok(before.count === 0))
      await peaks(62, [[1, 88], [3, 15], [0, 30]])
      await sleep(250)
      const g = await geometry()
      show('com picos (Spotify 88, CS2 15, sistema 30, geral 62; Discord mudo fora da lista)', g)
      const scale = (label) => g.lines.find((l) => l.label.startsWith(label))?.scale
      console.log('  Spotify 0.88:', ok(scale('Spotify') === 'scaleX(0.88)'), '| CS2 0.15:', ok(scale('Counter') === 'scaleX(0.15)'), '| geral 0.62:', ok(g.lines[0]?.scale === 'scaleX(0.62)'))
      console.log('  alinhada com a barra (dLeft e dWidth 0, 2 px de altura, 1 px abaixo):', ok(g.lines.every((l) => l.dLeft === 0 && l.dWidth === 0 && l.h === 2 && l.below === 1)), '| 4 apps cabem sem rolar:', ok(!g.listScrolls))
      await shot('som-medidor-picos', 400)
      // Muda os picos: a linha acompanha
      await peaks(10, [[1, 5], [3, 95], [0, 0]])
      await sleep(250)
      const g2 = await geometry()
      console.log('  depois: Spotify 0.05, CS2 0.95:', ok(g2.lines.find((l) => l.label.startsWith('Spotify'))?.scale === 'scaleX(0.05)' && g2.lines.find((l) => l.label.startsWith('Counter'))?.scale === 'scaleX(0.95)'))
      await shot('som-medidor-picos-2', 400)
    },

    // App mudo (Discord) e Volume geral no mudo: a barra fica zerada mesmo que o host mande pico
    async 'som-medidor-mudo'() {
      await openSom(FEW)
      await peaks(70, [[1, 80], [2, 75], [3, 40], [0, 10]])
      await sleep(250)
      const g = await geometry()
      show('Discord mudo com pico 75 vindo do host', g)
      const scale = (label) => g.lines.find((l) => l.label.startsWith(label))?.scale
      console.log('  Discord (mudo) zerado:', ok(scale('Discord') === 'scaleX(0)'), '| Spotify 0.8:', ok(scale('Spotify') === 'scaleX(0.8)'))
      await shot('som-medidor-mudo', 400)
      // Volume geral no mudo (controls.muted)
      await host({ type: 'controls', ...ctx.CONTROLS, muted: true })
      await sleep(250)
      const g2 = await geometry()
      console.log('  Volume geral no mudo: barra geral zerada:', ok(g2.lines[0]?.scale === 'scaleX(0)'), '| Spotify continua 0.8:', ok(g2.lines.find((l) => l.label.startsWith('Spotify'))?.scale === 'scaleX(0.8)'))
      await shot('som-medidor-mudo-geral', 400)
    },

    // Sem audioPeaks (host do Linux): nenhuma linha, tela igual à de antes
    async 'som-medidor-linux'() {
      await openSom(FEW, 'linux')
      const g = await geometry()
      show('plataforma linux, nenhum audioPeaks', g)
      console.log('  nenhuma linha de pico:', ok(g.count === 0), '| não passa do cartão:', ok(g.overflow.length === 0), '| lista sem rolagem com 4 apps:', ok(!g.listScrolls))
      await shot('som-medidor-linux', 400)
    },

    // Tamanho G do notch (janela 782 x 365): a tela Som com picos e 10 apps, nada cortado
    async 'som-medidor-g'() {
      const G = { w: 782, h: 365 }
      const setView = (v) => call('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1.5 * 1.15, mobile: false })
      try {
        await setView(G)
        await openSom(MANY, null, { ...ctx.SETTINGS, size: 'G' })
        await peaks(55, MANY.map((a, i) => [a.pid, (i * 37 + 11) % 100]))
        await sleep(250)
        const g = await geometry()
        show('tamanho G, 10 apps com picos', g)
        console.log('  "Volume geral" dentro do cartão:', ok(g.masterInsideCard), '| nada passa do cartão:', ok(g.overflow.length === 0))
        const { data } = await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: G.w, height: G.h, scale: 1.5 * 1.15 } })
        fs.writeFileSync(path.join(OUT, 'som-medidor-g.png'), Buffer.from(data, 'base64'))
      } finally { await call('Emulation.setDeviceMetricsOverride', { width: ctx.VW, height: ctx.VH, deviceScaleFactor: 1.5, mobile: false }) }
    },

    // Lista longa com rolagem: a linha de cada app rola junto e o Volume geral fica no lugar
    async 'som-medidor-lista'() {
      await openSom(MANY)
      await peaks(55, MANY.map((a, i) => [a.pid, (i * 37 + 11) % 100]))
      await sleep(250)
      const g = await geometry()
      show('10 apps com picos', g)
      console.log('  rola:', ok(g.listScrolls), '| uma linha por app + a geral (11):', ok(g.count === 11), '| "Volume geral" fixo no cartão:', ok(g.masterInsideCard))
      await shot('som-medidor-lista', 400)
      await evaluate(`document.querySelectorAll('section.card')[1].querySelector('.notch-scroll').scrollTop = 9999`)
      await sleep(200)
      const g2 = await geometry()
      console.log('  rolada até o fim: "Volume geral" no lugar:', ok(g2.masterInsideCard), '| não passa do cartão:', ok(g2.overflow.length === 0), g2.overflow.join('; '))
      await shot('som-medidor-lista-fim', 400)
    },
  }
}
