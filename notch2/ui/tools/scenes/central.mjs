// Cenas do preview: Central › Organização (parte 1 de 3: uma regra só para os botões, e a 1b que devolve Modo avião e Projetar). PREVIEW_SLOT=110.
// O preview não tem host: as cenas mandam as mensagens (capabilities, controls, quick, tailscale, vpn, phone, network) e conferem o que a interface faz.
//  - central-folhas: cada folha (Hotspot, Projetar, VPN, confirmação do Tailscale) abre na coluna da direita e nunca cruza o slider de Brilho, o de Volume nem os blocos; só uma folha por vez.
//  - central-esc: nas telas Rede, Som e Bluetooth o Esc volta para a principal e o notch continua aberto; o 2º Esc fecha; com o campo de senha em foco o Esc volta só para a lista.
//  - central-grade: as 3 colunas dos blocos e as das pílulas (Avião, Hotspot, Projetar / Tailscale, VPN) têm as mesmas bordas (±1 px).
// Esc sempre por CDP (Input.dispatchKeyEvent): window.dispatchEvent fecharia o notch todo. Cada cena roda em M e G.
// Uso: PREVIEW_SLOT=110 node tools/preview.mjs <pasta> central-folhas,central-esc,central-grade
export default function scenes(ctx) {
  const { call, evaluate, host, click, clickText, shot, sleep, load, hoverOpen, CONTROLS, SETTINGS } = ctx

  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const has = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`)
  const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const center = (sel) => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  const press = async (sel) => { const at = await center(sel); if (!at) { console.log('  não achei:', sel); return false } await click(at[0], at[1]); await sleep(350); return true }
  const key = async (k) => { const code = k === 'Escape' ? 27 : 0; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(350) }
  // retângulo [esq, topo, dir, base] de um elemento (ou null)
  const box = (sel) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })()`)
  const cross = (a, b) => Boolean(a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])

  const CAPS = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'preview', caps: { quickSettings: true, tailscale: true, vpn: true, phone: true } }
  const quick = { type: 'quick', airplane: { available: true, on: false }, hotspot: { available: true, on: true, busy: false, reason: null, ssid: 'NOTE-DO-GUSTAVO', clients: 2, max: 8 }, display: { available: true, mode: 'extend', busy: false } }
  const ts = (state) => ({ type: 'tailscale', available: true, state, reason: null })
  const PHONE_ON = { type: 'phone', available: true, state: { tailscale: 'ok', serve: 'ok', url: 'https://maquina.falsa.ts.net', pairing: null, devices: [] } }
  const VPNS = { type: 'vpn', available: true, reason: null, items: [{ id: 'v1', name: 'FortiClient', kind: 'fortinet', state: 'on', control: 'none', error: null }, { id: 'v2', name: 'OpenVPN', kind: 'openvpn', state: 'off', control: 'none', error: null, profiles: 7 }] }
  const NET = {
    type: 'network',
    cable: { connected: true, ip: '192.168.1.93', speed: 1000, name: 'Controlador Ethernet' },
    tailscale: { installed: true, connected: true, ip: '100.101.7.12' },
    ping: { internet: 12, router: 2 },
    saved: ['Casa 5G'],
    wifi: { available: true, on: true, connected: true, ssid: 'Casa 5G', signal: 86, band: '5 GHz', ip: '192.168.1.94', speed: 866 },
    nearby: [
      { ssid: 'Casa 5G', signal: 86, saved: true, security: 'wpa2', connectable: true },
      { ssid: 'Vizinho_Wifi', signal: 52, saved: false, security: 'wpa2', connectable: true },
    ],
  }

  // Abre a aba da central ("Note" hoje, "Controle" depois da parte 3 das abas: acha a que existir) com tudo ligado, no tamanho pedido
  async function openControl(size) {
    await load({ settings: { ...SETTINGS, size } })
    await host({ type: 'capabilities', ...CAPS })
    await hoverOpen()
    const tab = await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith('Controle')) ? 'Controle' : 'Note'`)
    await clickText(tab); await sleep(300)
    await host({ type: 'controls', ...CONTROLS })
    await host(quick); await host(ts('running')); await host(PHONE_ON); await host(VPNS)
    await sleep(350)
  }

  // As caixas dos controles da esquerda que uma folha nunca pode cobrir
  const LEFT = {
    brilho: '[role="slider"][aria-label="Brilho"]',
    volume: '[role="slider"][aria-label="Volume"]',
    wifi: 'button[title^="Wi-Fi:"]',
    bluetooth: 'button[title^="Bluetooth:"]:not([title*="aparelhos"])',
    jogo: 'button[title^="Modo Jogo:"]',
    pilulas: '[data-part="quick-toggles"]',
  }
  // Folha aberta: está no suporte da coluna da direita, dentro do notch, e não cruza nenhum controle da esquerda
  async function checkSheet(label, title) {
    const sheet = await box('[data-panel-sheet]')
    const hostBox = await box('[data-part="sheet-host"]')
    const notch = await box('.notch')
    const leftCard = await evaluate(`document.querySelector('[data-part="quick-toggles"]').closest('section').getBoundingClientRect().right`)
    const crossed = []
    for (const [name, sel] of Object.entries(LEFT)) { if (cross(sheet, await box(sel))) crossed.push(name) }
    const inHost = sheet && hostBox && sheet[0] >= hostBox[0] - 1 && sheet[2] <= hostBox[2] + 1 && sheet[1] >= hostBox[1] - 1 && sheet[3] <= hostBox[3] + 1
    const inside = sheet && notch && sheet[0] >= notch[0] && sheet[2] <= notch[2] && sheet[1] >= notch[1] && sheet[3] <= notch[3]
    const heading = await evaluate(`document.querySelector('[data-panel-sheet] p')?.textContent.trim() ?? null`)
    console.log(`  ${label}: folha ${sheet ? Math.round(sheet[2] - sheet[0]) + 'x' + Math.round(sheet[3] - sheet[1]) : 'não abriu'}, título ${JSON.stringify(heading)}`,
      '| na coluna da direita:', ok(inHost), '| à direita do cartão de controles:', ok(sheet && sheet[0] >= leftCard - 1), '| dentro do notch:', ok(inside), '| cruza algum controle:', JSON.stringify(crossed), ok(crossed.length === 0), '| título certo:', ok(heading === title))
  }

  return {
    // Cada folha abre na coluna da direita, sem cobrir sliders nem blocos; uma folha por vez
    async 'central-folhas'() {
      for (const size of ['M', 'G']) {
        console.log(`== folhas (${size})`)
        await openControl(size)
        console.log('  suporte da folha existe e está vazio (não pega o mouse):', ok((await has('[data-part="sheet-host"]')) && (await count('[data-panel-sheet]')) === 0 && (await evaluate(`getComputedStyle(document.querySelector('[data-part="sheet-host"]')).pointerEvents === 'none'`))))

        await press('button[aria-label="Hotspot: detalhes"]')
        await checkSheet('Hotspot', 'Zona Wi-Fi')
        await shot(`central-1-hotspot-${size}`, 340)
        console.log('  Hotspot aberto: o corpo do botão liga/desliga e a seta fica marcada:', await evaluate(`document.querySelector('button[aria-label="Hotspot: detalhes"]').getAttribute('aria-expanded')`) === 'true' ? 'ok' : 'ERRADO')

        // Projetar: a lista de modos troca a folha do Hotspot, na mesma coluna
        await press('[data-part="display-toggle"] > button')
        console.log('  Projetar fecha a do Hotspot (só uma folha):', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="menu"][aria-label="Projetar"]')) && !(await has('[role="dialog"][aria-label="Hotspot"]'))))
        await checkSheet('Projetar', 'Projetar')
        await shot(`central-1b-projetar-${size}`, 340)

        // outra folha: a primeira fecha
        await press('[data-part="vpn-toggle"] > button')
        console.log('  VPN fecha a do Projetar (só uma folha):', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="dialog"][aria-label="VPNs"]')) && !(await has('[role="dialog"][aria-label="Hotspot"]'))))
        await checkSheet('VPN', 'VPNs')
        await shot(`central-2-vpn-${size}`, 340)

        await press('[data-part="tailscale-toggle"] > button')
        console.log('  Tailscale (celular ligado) troca a folha pela confirmação:', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="alertdialog"]')) && !(await has('[role="dialog"][aria-label="VPNs"]'))))
        await checkSheet('Tailscale', 'Desligar o Tailscale')
        await shot(`central-3-tailscale-${size}`, 340)

        await press('button[aria-label="Hotspot: detalhes"]')
        console.log('  abrir o Hotspot com a confirmação aberta: a confirmação sai:', ok((await count('[data-panel-sheet]')) === 1 && (await has('[role="dialog"][aria-label="Hotspot"]')) && !(await has('[role="alertdialog"]'))))

        // fechar: Esc (só a folha), ‹ e a mesma seta
        await key('Escape')
        console.log('  Esc fecha só a folha, o notch continua aberto:', ok(!(await has('[data-panel-sheet]')) && (await has('[data-part="quick-toggles"]'))))
        await press('button[aria-label="Hotspot: detalhes"]'); await press('[data-part="sheet-host"] button[aria-label="Voltar"]')
        console.log('  ‹ fecha a folha:', ok(!(await has('[data-panel-sheet]'))))
        await press('[data-part="vpn-toggle"] > button'); await press('[data-part="vpn-toggle"] > button')
        console.log('  apertar a pílula VPN de novo fecha:', ok(!(await has('[data-panel-sheet]'))))

        // a folha não fecha a coluna da direita para sempre: com ela fechada, o cartão Sistema responde ao mouse
        const sys = await evaluate(`(() => { const e = document.querySelector('[data-part="sheet-host"]'); const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && !e.contains(t) })()`)
        console.log('  sem folha, o clique chega no cartão Sistema:', ok(sys))

        // trocar de aba fecha a folha
        await press('button[aria-label="Hotspot: detalhes"]')
        await clickText('Agora'); await sleep(350)
        await clickText(await evaluate(`[...document.querySelectorAll('button')].some((b) => b.textContent.trim().startsWith('Controle')) ? 'Controle' : 'Note'`)); await sleep(350)
        console.log('  trocar de aba fecha a folha:', ok(!(await has('[data-panel-sheet]'))))
      }
    },

    // Esc nas telas de detalhe: volta para a principal; o 2º Esc fecha o notch; com o campo em foco o campo cuida
    async 'central-esc'() {
      for (const size of ['M', 'G']) {
        console.log(`== Esc nas telas (${size})`)
        await openControl(size)
        const telas = [
          ['Rede', 'button[title="Rede: cabo, Wi-Fi, ping e Tailscale"]'],
          ['Som', 'button[title="Som: saída, microfone e apps"]'],
          ['Bluetooth', 'button[title="Bluetooth: aparelhos pareados e bateria"]'],
          ['Modo Jogo', 'button[title="Configurar o Modo Jogo"]'],
        ]
        for (const [nome, sel] of telas) {
          await press(sel)
          if (nome === 'Rede') await host(NET)
          const dentro = !(await has('[data-part="quick-toggles"]'))
          await key('Escape')
          console.log(`  ${nome}: abriu a tela (${ok(dentro)}); Esc volta para a principal e o notch continua aberto:`, ok(await has('[data-part="quick-toggles"]')))
          if (nome === 'Rede') await shot(`central-4-esc-rede-${size}`, 340)
        }

        // o 2º Esc (já na principal) fecha o notch
        await press(telas[0][1]); await host(NET)
        await key('Escape'); await key('Escape'); await sleep(500)
        console.log('  Rede: Esc, Esc de novo: volta e depois fecha o notch:', ok(!(await has('[data-part="quick-toggles"]'))), '| altura do notch agora:', await evaluate(`Math.round(document.querySelector('.notch')?.getBoundingClientRect().height ?? 0)`))

        // campo de senha em foco: o Esc é do campo (volta só para a lista da Rede)
        await openControl(size)
        await press(telas[0][1]); await host(NET)
        await press('button[title^="Vizinho_Wifi"]')
        const formAberto = await has('input[aria-label="Senha da rede"]')
        await press('input[aria-label="Senha da rede"]')
        const focado = await evaluate(`document.activeElement?.getAttribute('aria-label') === 'Senha da rede'`)
        await key('Escape')
        console.log('  campo de senha em foco:', ok(formAberto && focado), '| Esc volta só para a lista (continua na Rede, sem o formulário):', ok(!(await has('input[aria-label="Senha da rede"]')) && !(await has('[data-part="quick-toggles"]')) && (await has('button[title="Buscar redes agora"]'))))
        await key('Escape')
        console.log('  sem o campo, o próximo Esc volta para a principal:', ok(await has('[data-part="quick-toggles"]')))
      }
    },

    // As 3 colunas dos blocos e as das pílulas têm as mesmas bordas
    async 'central-grade'() {
      for (const size of ['M', 'G']) {
        console.log(`== grade (${size})`)
        await openControl(size)
        const tiles = await evaluate(`['button[title^="Wi-Fi:"]', 'button[title="Bluetooth: Desligado"], button[title="Bluetooth: Ligado"]', 'button[title^="Modo Jogo:"]'].map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.height)] })`)
        const pills = await evaluate(`[...document.querySelectorAll('[data-part="quick-toggles"] > [data-part]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.part, Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10, Math.round(r.height), Math.round(r.top)] })`)
        console.log('  blocos (esq, dir, altura):', JSON.stringify(tiles))
        console.log('  pílulas (parte, esq, dir, altura):', JSON.stringify(pills))
        // 1ª fileira: Avião, Hotspot e Projetar sob os 3 blocos; 2ª fileira: Tailscale e VPN nas 2 primeiras colunas
        const col = [0, 1, 2, 0, 1]
        const lined = tiles.length === 3 && pills.length === 5 && tiles.every(Boolean) && pills.every((p, i) => Math.abs(tiles[col[i]][0] - p[1]) <= 1 && Math.abs(tiles[col[i]][1] - p[2]) <= 1)
        console.log('  bordas x iguais nas 2 fileiras (±1 px):', ok(lined))
        console.log('  duas alturas só: blocos 44 px e pílulas 30 px:', ok(tiles.every((t) => t && t[2] === 44) && pills.every((p) => p[3] === 30)))
        console.log('  ordem Avião, Hotspot, Projetar / Tailscale, VPN:', ok(pills.map((p) => p[0]).join() === 'airplane-toggle,hotspot-toggle,display-toggle,tailscale-toggle,vpn-toggle'))
        console.log('  duas fileiras: 3 pílulas em cima, 2 embaixo, com o mesmo espaço de uma para a outra:', ok(pills[0][4] === pills[1][4] && pills[1][4] === pills[2][4] && pills[3][4] === pills[4][4] && pills[3][4] - pills[0][4] === 38))
        const card = await evaluate(`(() => { const s = document.querySelector('[data-part="quick-toggles"]').closest('section'); return { overflow: s.scrollHeight > s.clientHeight + 1 } })()`)
        console.log('  o cartão de controles não rola:', ok(!card.overflow))
        await shot(`central-5-grade-${size}`, 340)
      }
    },
  }
}
