// Cena (slot 125) do Notch fechado › Bateria fora da tomada (lib/closed-battery.ts, closed-pill.tsx, host miniPower).
// Casos: fora da tomada (cinza, ícone conforme a carga); 20% ou menos (vermelho); na tomada (some); carregando (some); ajuste desligado;
// sem leitura; leitura que muda ao vivo; clique abre a aba Note; dock com os ícones de status ligados (nunca o chip) e desligados (chip);
// com o chip de CPU/RAM e o de uso ao lado (cabe no notch); página Ajustes › O que aparece com a linha "Bateria".
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { OUT, fs, path, call, evaluate, host, click, load, dockLoad, mouse, sleep, shotBottom, openAjustes, SETTINGS, SESSIONS, DOCK_SETTINGS, DOCK_PLACEMENT, VW, VH } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const IDLE = [SESSIONS[1]]
  const NOTCH_PLACEMENT = { dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
  const CLOSED = { mascot: true, time: true, seconds: false, media: false, limit: true, system: false, queue: true, fps: true, usage: true, agents: true, battery: true }
  const settings = (closed = {}) => ({ ...SETTINGS, layout: 'notch', variant: { notch: 'strip', dock: 'full' }, openPanel: 'click', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, closed: { ...CLOSED, ...closed } })
  const dockSettings = (status, closed = {}) => ({ ...DOCK_SETTINGS, closed: { ...CLOSED, ...closed }, openPanel: 'hover', usageAlerts: { on: false, levels: [50, 75, 90, 95] }, dock: { ...DOCK_SETTINGS.dock, status } })
  const power = (pct, plugged = false, charging = false) => host({ type: 'miniPower', pct, plugged, charging })

  // O chip de bateria: dentro do notch? texto, cor, ícone (as barras do ícone mudam com a carga: cheia, no meio, fraca), fundo vermelho
  const probe = () =>
    evaluate(`(() => {
      const n = document.querySelector('.notch'); if (!n) return null;
      const chip = [...n.querySelectorAll('span[title^="Bateria em"]')][0] || null;
      const nb = n.getBoundingClientRect(); const r = chip?.getBoundingClientRect();
      const btn = n.querySelector('[aria-label="Bateria: abrir a aba Note"]');
      const svg = chip?.querySelector('svg');
      return {
        has: Boolean(chip), text: chip?.textContent.trim() ?? null, title: chip?.title ?? '', color: chip ? getComputedStyle(chip).color : null,
        bg: chip ? getComputedStyle(chip).backgroundColor : null, icon: svg ? [...svg.classList].find((c) => c.startsWith('lucide-battery')) ?? null : null,
        inside: r ? r.left >= nb.left && r.right <= nb.right : null, h: r ? Math.round(r.height) : null, btn: Boolean(btn),
        statusBtn: Boolean(n.querySelector('[aria-label="Rede, som e bateria"]')), width: Math.round(nb.width),
      };
    })()`)
  const shotTop = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 90, scale: 1.5 } })).data, 'base64'))

  async function open(closed = {}, { reading = power.bind(null, 62), cfg } = {}) {
    await load({ settings: cfg ?? settings(closed), sessions: IDLE, placement: NOTCH_PLACEMENT })
    await host({ type: 'capabilities', platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: {} })
    if (reading) await reading()
    await mouse('mouseMoved', 5, VH - 5)
    await sleep(700)
  }

  return {
    async 'bateria-fechada'() {
      // 1) fora da tomada, 62%: chip cinza ao lado do resto
      console.log('== 1) fora da tomada, 62%')
      await open({})
      let p = await probe()
      console.log('  chip "62%":', ok(p.has && p.text === '62%'), '| cinza (não vermelho):', ok(p.has && p.bg === 'rgba(0, 0, 0, 0)'), p.color, '| ícone cheio:', ok(p.icon === 'lucide-battery-full'), p.icon, '| cabe no notch:', ok(p.inside), '| uma linha (altura < 22):', ok(p.h > 0 && p.h < 22), p.h)
      console.log('  dica:', ok(/62%.*fora da tomada/.test(p.title) && !/carregador/.test(p.title)), '| botão (Painel: clicar) abre a aba Note:', ok(p.btn))
      await shotTop('bateria-fechada-1-62')

      // 2) ícone conforme a carga: 40% no meio, 61% cheia
      console.log('== 2) ícone por carga')
      await power(40); await sleep(300); p = await probe()
      console.log('  40%: ícone do meio:', ok(p.icon === 'lucide-battery-medium' && p.text === '40%'), p.icon)
      await power(61); await sleep(300); p = await probe()
      console.log('  61%: ícone cheio:', ok(p.icon === 'lucide-battery-full' && p.text === '61%'), p.icon)

      // 3) 20% ou menos: vermelho com fundo, ícone fraco, dica pede o carregador
      console.log('== 3) bateria baixa')
      await power(20); await sleep(300); p = await probe()
      console.log('  20%: vermelho:', ok(p.has && /^oklch\(\S+ \S+ (1\d|2\d)(\.|\)|$)/.test(p.color)), p.color, '| fundo vermelho:', ok(p.bg !== 'rgba(0, 0, 0, 0)'), p.bg, '| ícone fraco:', ok(p.icon === 'lucide-battery-low'), p.icon)
      console.log('  dica pede o carregador:', ok(/ligue o carregador/.test(p.title)), '| cabe e numa linha:', ok(p.inside && p.h < 22), p.h)
      await shotTop('bateria-fechada-3-baixa')
      await power(21); await sleep(300); p = await probe()
      console.log('  21%: volta ao cinza:', ok(p.has && p.bg === 'rgba(0, 0, 0, 0)' && p.icon === 'lucide-battery-medium'))

      // 4) ao vivo: pluga o carregador e o chip some; despluga e ele volta; carregando também some
      console.log('== 4) tomada')
      await power(18, true, true); await sleep(300); p = await probe()
      console.log('  na tomada carregando: sem chip:', ok(!p.has))
      await power(100, true, false); await sleep(300); p = await probe()
      console.log('  na tomada cheia: sem chip:', ok(!p.has))
      await power(97, false, false); await sleep(300); p = await probe()
      console.log('  desplugou: chip "97%" volta:', ok(p.has && p.text === '97%'))

      // 5) clique abre o painel na aba Note
      console.log('== 5) clique')
      const box = await evaluate(`(() => { const b = document.querySelector('.notch [aria-label="Bateria: abrir a aba Note"]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
      await click(box[0], box[1]); await sleep(900)
      const o = await evaluate(`(() => { const n = document.querySelector('.notch'); return { h: Math.round(n.getBoundingClientRect().height), note: /Brilho|Volume|Wi-?Fi/i.test(n.textContent) } })()`)
      console.log('  painel aberto na aba Note (brilho, volume, rádios):', ok(o.h > 120 && o.note), JSON.stringify(o))
      await shotTop('bateria-fechada-5-aberto')
    },

    async 'bateria-fechada-ajustes'() {
      // 6) ajuste desligado: nunca
      console.log('== 6) "Bateria" desligada nos Ajustes')
      await open({ battery: false })
      let p = await probe()
      console.log('  sem chip, mesmo fora da tomada:', ok(!p.has))
      // 7) sem leitura (desktop ou Linux: o host não manda): nada
      console.log('== 7) sem leitura')
      await open({}, { reading: null })
      p = await probe()
      console.log('  sem chip:', ok(!p.has))
      // 8) config sem a chave (de antes do ajuste): continua ligada
      console.log('== 8) config antiga sem a chave')
      const { battery: _drop, ...old } = CLOSED
      await open({}, { cfg: { ...settings(), closed: old } })
      p = await probe()
      console.log('  ligada por padrão:', ok(p.has && p.text === '62%'))
      // 9) com CPU/RAM e uso ao lado: cabe e fica numa linha
      console.log('== 9) junto de CPU/RAM e uso')
      await open({ system: true })
      await host({ type: 'usage', sources: [{ versao: 1, fonte: 'claude', nome: 'Claude', via: 'cache', atualizado: new Date().toISOString(), janelas: [{ id: '5h', rotulo: '5 h', uso: 42, volta: new Date(Date.now() + 7200000).toISOString() }, { id: 'semana', rotulo: 'Semana', uso: 18, volta: new Date(Date.now() + 3 * 86400000).toISOString() }] }] })
      await power(18); await sleep(600)
      p = await probe()
      console.log('  chip vermelho presente, cabe e numa linha:', ok(p.has && p.inside && p.h < 22), 'largura do notch:', p.width)
      await shotTop('bateria-fechada-9-junto')

      // 10) página Ajustes › Aparência › O que aparece: a linha "Bateria" existe, ligada, e cabe sem rolar
      console.log('== 10) Ajustes › O que aparece')
      await open({})
      await openAjustes(); await sleep(600)
      const goTab = await evaluate(`(() => { const b = [...document.querySelectorAll('.notch button')].find((x) => x.textContent.trim() === 'O que aparece'); if (!b) return false; b.click(); return true })()`)
      if (!goTab) {
        const nav = await evaluate(`(() => { const b = [...document.querySelectorAll('.notch nav button')].find((x) => /Aparência/.test(x.textContent)); if (!b) return false; b.click(); return true })()`)
        await sleep(400)
        await evaluate(`(() => { const b = [...document.querySelectorAll('.notch button')].find((x) => x.textContent.trim() === 'O que aparece'); b && b.click() })()`)
        void nav
      }
      await sleep(600)
      const page = await evaluate(`(() => {
        const n = document.querySelector('.notch'); const nb = n.getBoundingClientRect();
        const row = [...n.querySelectorAll('[data-setting-id], [id]')].find((e) => (e.dataset.settingId || e.id) === 'closed.battery');
        const rows = [...n.querySelectorAll('[role="switch"]')];
        const label = [...n.querySelectorAll('*')].find((e) => !e.children.length && e.textContent.trim().startsWith('Bateria'));
        const r = label?.getBoundingClientRect();
        let pass = false; if (label) { for (let a = label.parentElement; a && a !== n; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight + 1) pass = true } }
        return { found: Boolean(label), inside: r ? r.bottom <= nb.bottom - 10 && r.top >= nb.top : null, switches: rows.length, on: rows.filter((s) => s.getAttribute('aria-checked') === 'true').length, rolls: pass, rowFound: Boolean(row) };
      })()`)
      console.log('  linha "Bateria" na página:', ok(page.found), JSON.stringify(page), '| dentro do painel:', ok(page.inside))
      await call('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: VW, height: 420, scale: 1.5 } }).then((r) => fs.writeFileSync(path.join(OUT, 'bateria-fechada-10-ajustes.png'), Buffer.from(r.data, 'base64')))
    },

    // Dock: com os ícones de status ligados o chip nunca aparece (a bateria já está no botão de status); com eles desligados aparece
    async 'bateria-fechada-dock'() {
      console.log('== Dock com os ícones de status ligados')
      await dockLoad({ settings: dockSettings(true), sessions: IDLE })
      await power(62); await sleep(600)
      let p = await probe()
      console.log('  sem chip de bateria:', ok(!p.has), '| botão de status (rede, som e bateria) presente:', ok(p.statusBtn))
      await power(15); await sleep(400); p = await probe()
      console.log('  bateria baixa também não duplica:', ok(!p.has))
      await shotBottom('bateria-fechada-dock-status', 120)
      console.log('== Dock com os ícones de status desligados')
      await dockLoad({ settings: dockSettings(false), sessions: IDLE })
      await power(62); await sleep(600)
      p = await probe()
      console.log('  chip "62%":', ok(p.has && p.text === '62%'), '| sem botão de status:', ok(!p.statusBtn), '| cabe:', ok(p.inside))
      await power(15); await sleep(400); p = await probe()
      console.log('  15%: vermelho:', ok(p.has && p.bg !== 'rgba(0, 0, 0, 0)'))
      await shotBottom('bateria-fechada-dock-sem-status', 120)
      await power(60, true, true); await sleep(400); p = await probe()
      console.log('  na tomada: sem chip:', ok(!p.has))
    },
  }
}
