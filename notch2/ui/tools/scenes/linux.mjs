// Cenas do host Linux (Electron, notch2/linux): a interface com as capacidades que o host Linux L1 manda.
// Tira os prints de cada tela e LISTA o que ainda fala de Windows (não conserta: isso é da AI-2, capacidades e módulos).
// Recebe os ajudantes de tools/preview.mjs e devolve { nomeDaCena: async () => {} }.
export default function scenes(ctx) {
  const { VW, evaluate, host, click, clickText, shot, sleep, load, hoverOpen, SETTINGS } = ctx

  // O que o host Linux L1 manda em `capabilities` (igual a notch2/linux/capabilities.js; gpu depende do nvidia-smi: aqui, sem GPU Nvidia)
  const LINUX_CAPS = {
    type: 'capabilities', platform: 'linux', shell: 'electron', hostVersion: '0.1.0',
    caps: { avell: false, fps: false, claudeDesktop: false, taskbar: false, appBar: true, dockTop: false, dockThumbs: false, dockBadges: false, startup: false, background: false, winKey: false, micKey: false, tray: false, docker: false, wifiJoin: true, perMonitorDpi: false, bluetooth: true, dock: true, gameMode: true, gpu: false, fileSearch: false },
  }
  // placement fixo do host Linux (notch2/linux/placement.js)
  const LINUX_PLACEMENT = { type: 'placement', dx: 0, floating: false, up: false, dragging: false, moved: false, bar: false, edgeGap: 30 }

  async function loadLinux(opts = {}) {
    await load(opts)
    await host(LINUX_CAPS)
    await host(LINUX_PLACEMENT)
    await host({ type: 'screens', screens: [{ key: 'primary', name: 'Tela principal', current: true, scale: 100 }], next: null })
    await sleep(500)
  }

  // Texto visível do notch que fala de coisa do Windows (lista, não conserta). Wi-Fi e Bluetooth existem no Linux desde a L2
  const WIN_WORDS = /windows|avell|modo jogo|\bfps\b|tecla win|\bwin\b|segundo plano|iniciar|bandeja|barra de tarefas|docker|powershell|webview/i
  async function windowsLeaks(view) {
    const found = await evaluate(`(() => {
      const re = ${WIN_WORDS.toString()};
      const n = document.querySelector('.notch'); if (!n) return [];
      const seen = new Set();
      for (const e of n.querySelectorAll('button, h1, h2, h3, p, span, label, div')) {
        if (e.children.length > 3) continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const t = (e.getAttribute('title') || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ');
        const m = t.match(re); if (m) seen.add(t.replace(/\s+/g, ' ').trim().slice(0, 70));
      }
      return [...seen];
    })()`)
    console.log(`  [${view}] ainda mostra coisa de Windows/Avell (${found.length}):${found.length ? '\n    - ' + found.join('\n    - ') : ' nada'}`)
  }

  return {
    async linuxFechado() { await loadLinux(); await shot('L1-fechado', 80) },
    async linuxAgora() { await loadLinux(); await hoverOpen(); await shot('L2-agora'); await windowsLeaks('Agora') },
    async linuxNote() { await loadLinux(); await hoverOpen(); await clickText('Controle'); await sleep(400); await shot('L3-note'); await windowsLeaks('Note') },
    async linuxApps() { await loadLinux(); await hoverOpen(); await clickText('Apps'); await sleep(400); await shot('L4-apps'); await windowsLeaks('Apps') },
    async linuxAjustes() {
      await loadLinux(); await hoverOpen(); await clickText('Ajustes (salvos na hora)'); await sleep(300)
      for (const [label, name] of [['Geral', 'L5-ajustes-geral'], ['Módulos', 'L8-ajustes-modulos'], ['Aparência', 'L6-ajustes-modo'], ['Dock', 'L6b-ajustes-dock'], ['Teclado', 'L7-ajustes-teclado'], ['Sobre', 'L9-ajustes-sobre']]) {
        // Módulos é a aba de Geral (vem logo depois dela); as outras vêm da coluna
        await clickText(label, label === 'Módulos' ? 'button' : '[class*="grid-cols-[120px"] > nav > button'); await sleep(250); await shot(name, 330); await windowsLeaks('Ajustes › ' + label)
      }
    },
    async linuxMenu() { await loadLinux(); await click(VW / 2, 15, 'right'); await sleep(500); await shot('L10-menu', 140); await windowsLeaks('Menu do botão direito') },
    async linuxPermissao() {
      await loadLinux({ requests: [{ id: 'r1', sessao: 's1', projeto: 'projeto-teste', ferramenta: 'Bash', titulo: 'Rodar comando', alvo: 'npm run build && npm run lint', tipo: 'bash', criado: new Date().toISOString() }] })
      await shot('L11-permissao', 120)
    },
  }
}
