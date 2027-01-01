// @ts-check
'use strict'
const path = require('node:path')
// O que este host sabe fazer. Chave ausente vale "sim" para a interface, então tudo que o Linux não faz vai como false.
// L2: bluetooth (BlueZ) e wifiJoin (NetworkManager). L3: dock (Modo Dock), appBar (reservar espaço na base) e gameMode (só o arquivo).
// Q2: aiChat (claude no PATH ou em ~/.local/bin; chat.js).
// N2a: work (módulo Trabalho) fica false: chave ausente valeria "sim".
// F2 do dock: dockThumbs (miniatura ao vivo das janelas pelo DWM) fica false: a prévia em lista continua; chave ausente valeria "sim".
// F5 do dock: dockBadges (contagem de toasts do banco da Central de Notificações do Windows) fica false pelo mesmo motivo.
// Central dos Avisos: notifList (lista com título e texto das notificações do Windows, lida do mesmo banco) também fica false.
// Recentes no menu dos apps do dock: dockJump (jump list do Windows) fica false pelo mesmo motivo.
// Energia pelo notch: powerCountdown true; hibernate pelo CanHibernate do logind.
// Modo "Os dois": dockWindow só com o X e a segunda janela habilitada (main.js); sem ela a opção some dos Ajustes (chave ausente na interface = false).

/**
 * O que este desktop deixa o notch fazer. No i3 e nos desktops conhecidos, tudo; num WM desconhecido, o que ele anuncia em _NET_SUPPORTED;
 * sem X, nada (não há como listar janelas, reservar espaço nem recortar a segunda janela).
 * @param {{ kind: import('./wm/detect').WmKind, hints: Set<string> | null, conn: boolean }} desktop hints null = o WM não publica a lista
 */
function desktopLimits({ kind, hints, conn }) {
  if (!conn) return { dock: false, appBar: false, dockWindow: false }
  if (kind !== 'other') return { dock: true, appBar: true, dockWindow: true }
  const has = (/** @type {string} */ hint) => Boolean(hints && hints.has(hint))
  return { dock: has('_NET_CLIENT_LIST') && has('_NET_ACTIVE_WINDOW'), appBar: has('_NET_WM_STRUT_PARTIAL'), dockWindow: true }
}

/**
 * @param {{ version: string, hasNvidiaSmi: boolean, hasClaude?: boolean, canHibernate?: boolean, dockWindow?: boolean, dock?: boolean, appBar?: boolean }} options
 *   dock e appBar: os limites do desktop (desktopLimits); appBar também vira false se o WM não aceitar a reserva (reserve.js)
 *   canHibernate: o logind respondeu "yes" a CanHibernate (power.js); "challenge", erro ou sem resposta = false
 *   dockWindow: dá para abrir a segunda janela do modo "Os dois" (conexão X e não desligada em linux.dockWindow ou NOTCH_DOCKWINDOW=0)
 */
function buildCapabilities({ version, hasNvidiaSmi, hasClaude = false, canHibernate = false, dockWindow = false, dock = true, appBar = true }) {
  return {
    type: 'capabilities',
    platform: 'linux',
    shell: 'electron',
    hostVersion: version,
    caps: {
      avell: false,
      fps: false,
      claudeDesktop: false,
      taskbar: false,
      appBar, // reservar espaço na base: false se o WM não reserva
      dockTop: false, // dock no topo da tela: só no Windows por enquanto (no topo ficaria a polybar do i3); chave ausente valeria "sim"
      windowsView: false, // visão de tarefas do notch (Win+Tab): só no Windows; no Linux o i3 cuida das janelas
      dockThumbs: false, // miniaturas ao vivo das janelas na prévia do dock: só no Windows (DWM); no Linux a prévia é em lista
      dockBadges: false, // selo de notificações pendentes por app: só no Windows (banco da Central de Notificações); no Linux o selo vem só do número no título
      notifList: false, // lista das notificações do Windows nos Avisos (lê o Payload do banco da Central): só no Windows; chave ausente valeria "sim"
      dockJump: false, // "Recentes" no menu dos apps (jump list do Windows, COM do shell): só no Windows; chave ausente valeria "sim"
      startup: false,
      background: false,
      winKey: false,
      keyOsd: false,
      volumeStep: false, // roda do mouse no volume em cima do notch: só no Windows por enquanto (host/device.ps1); chave ausente também vale "não"
      askKeys: false, // atalhos Ctrl+Alt+Enter e Ctrl+Alt+Backspace do cartão do Claude (RegisterHotKey): só no Windows por enquanto (host/ask-keys.ps1); chave ausente também vale "não"
      wallpaper: false, // vidro fosco (papel de parede da tela por baixo do fundo): só no Windows (host/wallpaper.ps1); chave ausente valeria "sim" para a interface antiga
      screenshots: false, // print novo vira cartão (vigia da pasta Imagens\Screenshots do Windows): só no Windows; chave ausente também vale "não" (host/screenshots.ps1)
      micKey: false, // atalho do mudo do microfone (RegisterHotKey) e chip "Mudo": só no Windows por enquanto (host/mic.ps1); chave ausente valeria "sim"
      tray: false,
      trayMenu: false, // menu do app e "Fechar" na bandeja (espião da bandeja do Windows): só no Windows; chave ausente valeria "sim"
      drives: false, // remover hardware com segurança (CM_Request_Device_Eject): só no Windows; chave ausente valeria "sim"
      privacyUse: false, // chip de microfone/câmera em uso (ConsentStore do registro): só no Windows; chave ausente valeria "sim"
      appActions: false, // botão direito nos apps (administrador, local do arquivo, desinstalar): só no Windows (host/app-actions.cs); o menu fica com Abrir e Fixar
      docker: false,
      work: false, // módulo Trabalho: só no Windows (host/work.ps1)
      printer: false, // módulo Impressora 3D (OctoPrint): só no Windows por enquanto (host/printer.ps1)
      phone: false, // Celular (ponte local + Tailscale): só no Windows por enquanto; a ponte é Node e o Electron pode abri-la depois
      tailscale: false, // chave do Tailscale (tailscale.exe, sem admin): só no Windows por enquanto (host/tailscale.ps1)
      vpn: true, // lista e liga/desliga de VPNs: NetworkManager pelo D-Bus e túneis fora dele (vpn.js); sem NetworkManager a mensagem vpn vem com available: false
      shortcuts: false, // atalhos do celular (sequências de ações): só no Windows por enquanto (host/shortcuts.ps1)
      profiles: false, // Perfis (guardar e trocar conjuntos de ajustes): só no Windows (host/profiles.ps1); chave ausente também vale "não"
      profilesAuto: false, // Perfis que trocam sozinhos: só no Windows (host/profiles-auto.ps1); idem
      settingsTransfer: false, // levar os ajustes para outro PC num arquivo: só no Windows (host/settings-transfer.ps1); idem
      notes: false, // notas rápidas (tela Notas e "> nota" na busca): só no Windows por enquanto (host/notes.ps1); o lado Linux seria linux/notes.js com o mesmo arquivo e mensagens. Chave ausente também vale "não"
      tasks: false, // lista de hoje (tarefas e hábitos): só no Windows por enquanto (host/tasks.ps1). Chave ausente também vale "não"
      virtualDesktops: false, // áreas de trabalho virtuais ("2/3" e setas): só no Windows (host/virtual-desktops.ps1); chave ausente também vale "não"
      api: false, // API local (comandos de fora por arquivo): só no Windows por enquanto (host/api.ps1)
      wifiJoin: true,
      perMonitorDpi: false,
      fileSearch: false, // busca de arquivos (prefixo "/" da aba Apps, índice do Windows Search): só no Windows; chave ausente valeria "sim"
      bluetooth: true,
      btPair: false, // parear aparelho novo pelo notch (WinRT no host do Windows); no Linux a tela abre as Configurações. Chave ausente valeria "sim"
      dock, // Modo Dock: false se o WM não informa as janelas abertas
      gameMode: true,
      quickSettings: false, // fileira Avião, Hotspot e Projetar da aba Note (IRadioManager, WinRT e SetDisplayConfig): só no Windows; chave ausente valeria "sim"
      gpu: hasNvidiaSmi,
      aiChat: hasClaude,
      powerCountdown: true, // contagem de 10 s para Reiniciar, Desligar e Sair (power.js); sem ela a interface volta aos dois cliques
      hibernate: canHibernate, // Hibernar no menu de energia: só com CanHibernate = yes no logind
      dockWindow, // modo "Os dois": segunda janela (Electron window.open) com o dock; sem o X ou desligada no config, a opção não aparece
    },
  }
}

/** Há nvidia-smi em algum lugar do PATH? @param {string | undefined} pathVar @param {(p: string) => boolean} exists */
function findOnPath(name, pathVar, exists) {
  return String(pathVar || '').split(path.delimiter).filter(Boolean).some((dir) => exists(path.join(dir, name)))
}

module.exports = { buildCapabilities, desktopLimits, findOnPath }
