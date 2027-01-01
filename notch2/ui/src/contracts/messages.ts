// Mensagens da ponte entre a interface e o host, nos dois sentidos (JSON). Contrato completo: notch2/CONTRATOS.md
// O transporte (WebView2 hoje, Tauri no futuro) fica em lib/transport.ts; lib/bridge.ts só expõe send e onHostMessage
import type { QuestionAnswers } from '../lib/claude'
import type { RawLimit, RawRequest, RawSession } from './files'
import type { MediaAction, MediaSession } from '../lib/media'
import type { GameSummary, NotchSettings, Placement, RawNotchSettings } from '../lib/settings'
import type { QueueItem } from '../lib/queue'
import type { NoteItem, NoteFailure } from '../lib/notes'
import type { HabitItem, TaskItem, TasksFailure } from '../lib/tasks'
import type { PhoneSettingsPatch } from '../lib/remote-settings'
import type { AvellMode, DeviceControls, GameConfig, GameSettings, LaunchTarget, PowerMode, RadioKind, SystemStats } from '../lib/device'
import type { ProfileAutoState, ProfileIcon, ProfilesState, ProfileWhenChoice } from '../lib/profile-set'
import type { SettingsTransferState } from '../lib/transfer'
import type { DisplayMode, QuickState } from '../lib/quick-settings'
import type { AudioPeaks, AudioState, MicTestState } from '../lib/sound'
import type { NetworkState } from '../lib/network'
import type { AgendaColor, AgendaState } from '../lib/agenda'
import type { AppAction, AppInfo, AppUser, OpenWindow, PinnedApp, StartApp } from '../lib/apps'
import type { Accessory } from '../lib/accessories'
import type { TaskbarKey } from '../lib/taskbar'
import type { RunningApp, StartupItem } from '../lib/background'
import type { BluetoothState } from '../lib/bluetooth'
import type { BluetoothFound, BluetoothPairState } from '../lib/bluetooth-pair'
import type { ContainerAction, DockerState } from '../lib/docker'
import type { ScreensState } from '../lib/screens'
import type { StatusLineState } from '../lib/usage'
import type { UsageRefreshState } from '../lib/usage-refresh'
import type { RawAgentGroup, RawNekoPackError, RawNekoPackFile, RawUsageFile } from './files'
import type { ClaudeFixResult, ClaudeFixTarget, ClaudeHealth, ClaudeSessionOrigin } from '../lib/integration'
import type { DockApp, DockStatus, DockThumbSlot, DockWindowAction } from '../lib/dock'
import type { Capabilities } from '../lib/capabilities'
import type { DesktopLimit, OtherDock } from '../lib/linux-desktop'
import type { AboutInfo, MaintenanceAction } from '../lib/about'
import type { ShellAckPart, ShellPart } from '../lib/shell'
import type { TrayCloseState, TrayItem } from '../lib/tray'
import type { DriveEjectReason, DriveItem, PrivacyUse } from '../lib/system-icons'
import type { WinKeyReason, WinKeyState } from '../lib/winkey'
import type { MicKeyReason, MicKeyState, MicSource } from '../lib/mic'
import type { AskKeyAction, AskKeysState } from '../lib/ask-keys'
import type { WindowAction, WindowItem, WindowsViewReason } from '../lib/windows-view'
import type { ChatModel, ChatState } from '../lib/chat'
import type { WorkMark, WorkState } from '../lib/work'
import type { PrinterState } from '../lib/printer'
import type { PhoneBridgeState, PhoneReason } from '../lib/phone'
import type { PhoneInboxItem } from '../lib/phone-inbox'
import type { FileItem, FileSearchState } from '../lib/file-search'
import type { TailscaleLinkState, TailscaleReason } from '../lib/tailscale'
import type { VpnConnection, VpnItem, VpnReason } from '../lib/vpn'
import type { PowerAskAction, RemotePowerAction, RemotePowerOrigin } from '../lib/remote-power'

// Como as mensagens viajam (WebView2 hoje): lib/transport.ts

/** Janela de origem/destino no modo "Os dois": `notch` (a principal) ou `dock` (a segunda). Ausente = a principal, igual a hoje */
export type Surface = 'notch' | 'dock'

export type HostMessage =
  | { type: 'hello'; version: string; webview: string; dpi: number }
  | { type: 'pong'; id: number }
  | { type: 'stats'; hostMb: number; webviewMb: number }
  | { type: 'claude'; sessions: RawSession[]; requests: RawRequest[]; limit: RawLimit | null }
  /** `surface: 'dock'` = o mouse está na janela do dock (modo "Os dois"); ausente = janela principal */
  | { type: 'pointer'; inside: boolean; surface?: Surface }
  /** modo "Os dois" (capacidade dockWindow): `ready` = o host criou a segunda janela e espera a página abri-la com `window.open('', 'notch-dock', 'popup')` e responder `dockWindowOpened`; `off` = a janela do dock foi destruída (a página solta o portal). Não vai ao celular */
  | { type: 'dockWindow'; state: 'ready' | 'off' }
  /** o notch voltou depois de dormir (tela cheia, jogo): desenhe um quadro e responda `awake` com o mesmo `id`. O host só manda se o `ready` trouxe `wakeAck: true` e, sem o `awake` em 4 s, esconde e mostra a janela de novo e, na segunda falta, reinicia o host (Sono, CONTRATOS §2.1) */
  | { type: 'wake'; id: number }
  | { type: 'media'; sessions: MediaSession[] }
  /** nível geral do som da saída (0 a 100; null = sem medidor), 10 por segundo e só se mudou, enquanto algum painel pede `peakWatch`. Não vai ao celular */
  | { type: 'mediaPeak'; level: number | null }
  | { type: 'image'; key: string; data: string }
  /** vidro fosco (só com wallpaperWatch ligado): `image` = chave da mensagem `image` com o papel de parede da tela do notch (pequeno, JPEG em memória), null = sem arquivo; `w`,`h` = tamanho da tela e `x`,`y` = canto da janela do notch dentro dela, em px de CSS; `dock` = o canto da janela do dock de "Os dois". Só quando algo muda. Não vai ao celular */
  | { type: 'wallpaper'; image: string | null; w: number; h: number; x: number; y: number; dock?: { x: number; y: number } }
  | ({ type: 'controls' } & DeviceControls)
  /** fileira Avião, Hotspot e Projetar da aba Note: só enquanto a interface manda quickWatch on e só quando muda (capacidade quickSettings) */
  | ({ type: 'quick' } & QuickState)
  /** resposta ao hotspotPassword: a senha da rede do hotspot (null = o Windows não deu); só a pedido, nunca vai para o log */
  | { type: 'hotspotPassword'; value: string | null }
  | ({ type: 'system' } & SystemStats)
  | { type: 'game'; on: boolean }
  | ({ type: 'gameConfig' } & GameConfig)
  | ({ type: 'notchConfig' } & RawNotchSettings)
  /** perfis (só com a capacidade profiles): no ready, em resposta a todo pedido profile* e quando `changed` muda. Formato em lib/profile-set.ts. Não vai ao celular */
  | ({ type: 'profiles' } & ProfilesState)
  /** trocar de perfil sozinho (capacidade profilesAuto): o que dá para escolher agora, por que o atual foi ligado e o que segura a troca */
  | ({ type: 'profileAutoState' } & ProfileAutoState)
  /** levar os ajustes para outro PC (capacidade settingsTransfer): resposta a settingsTransfer, settingsExport e settingsImport*. Formato em lib/transfer.ts */
  | ({ type: 'settingsTransfer' } & SettingsTransferState)
  /** o app escolhido para Config., Tarefas ou Captura não abriu (sumiu do sistema ou deu erro); `fallback` = o host abriu o padrão no lugar. `app` = nome que o usuário escolheu (null se o host não sabe). Só vem depois de um `launch` */
  | { type: 'launchResult'; target: 'settings' | 'taskmgr' | 'snip'; ok: false; reason: 'missing' | 'failed'; app: string | null; fallback: boolean }
  /** só o Linux: programas conhecidos (lista fixa do host) que existem no PATH, por botão, junto com cada notchConfig; a falta vale `{}`. Formato em lib/button-apps.ts */
  | { type: 'launchOptions'; options: Partial<Record<'settings' | 'taskmgr' | 'snip', { id: string; name: string }[]>> }
  /** só o Linux, no `ready` e quando muda: gerenciador de janelas, outro dock aberto (Plank...) e o que ele não deixa fazer. Aviso em Ajustes › Modo; formato em lib/linux-desktop.ts */
  | { type: 'linuxDesktop'; name: string; otherDock: OtherDock | null; limits: DesktopLimit[] }
  | { type: 'miniSystem'; cpu: number; ram: number }
  | { type: 'miniPower'; pct: number; plugged: boolean; charging: boolean }
  | ({ type: 'placement' } & Placement)
  | { type: 'queue'; items: QueueItem[] }
  | { type: 'queueSent'; id: string; session: string; text: string }
  /** notas rápidas (capacidade notes): a lista, mais recente primeiro. `ok: false` = arquivo preso (não é o vazio). Só no PC: nunca vai ao celular */
  | { type: 'notes'; ok: boolean; items: NoteItem[] }
  /** resposta a noteSave e noteDelete (nunca a lista): `seq` é o do pedido; `updated` = hora da gravação em ms, 0 se falhou ou apagou */
  | { type: 'noteResult'; seq: number; id: string; ok: boolean; reason: NoteFailure | ''; updated: number }
  /** lista de hoje (capacidade tasks): as tarefas e os hábitos na ordem da tela. `ok: false` = arquivo preso (não é o vazio). Só no PC: nunca vai ao celular */
  | { type: 'tasks'; ok: boolean; tasks: TaskItem[]; habits: HabitItem[] }
  /** resposta a tasksSave (nunca a lista): `seq` é o do pedido */
  | { type: 'tasksResult'; seq: number; ok: boolean; reason: TasksFailure | '' }
  | { type: 'fps'; fps: number | null }
  | ({ type: 'gameSummary' } & GameSummary)
  | ({ type: 'audio' } & AudioState)
  | ({ type: 'audioPeaks' } & AudioPeaks)
  | ({ type: 'micTest' } & MicTestState)
  | ({ type: 'network' } & NetworkState)
  | ({ type: 'agenda' } & AgendaState)
  /** aba Apps: apps do Menu Iniciar (`isNew` = selo "Novo"), fixados e a conta do Windows (`user` ausente = Linux ou host antigo: a foto não aparece). Só no PC */
  | { type: 'appList'; apps: StartApp[]; pinned: PinnedApp[]; user?: AppUser }
  /** resposta ao appInfo (capacidade appActions): que linhas o menu do app mostra. Nunca leva o caminho */
  | ({ type: 'appInfo' } & AppInfo)
  /** resposta da busca de arquivos ("/" na aba Apps): até 12 itens; `seq` é o da pergunta (o de uma pergunta velha a interface descarta); o caminho nunca vem, só `id` (vale para o último resultado) */
  | { type: 'fileResults'; seq: number; state: FileSearchState; items: FileItem[] }
  | { type: 'windows'; windows: OpenWindow[] }
  | { type: 'battery'; devices: Accessory[] }
  | { type: 'bgStartup'; items: StartupItem[] }
  | { type: 'bgRunning'; apps: RunningApp[] }
  | ({ type: 'bluetooth' } & BluetoothState)
  | ({ type: 'btFound' } & BluetoothFound)
  | ({ type: 'btPairState' } & BluetoothPairState)
  | { type: 'dockerInstalled'; installed: boolean }
  | ({ type: 'docker' } & DockerState)
  | ({ type: 'screens' } & ScreensState)
  | { type: 'usage'; sources: RawUsageFile[] }
  /** bichos e enfeites da pasta neko/ (enfeite = tem slot); errors = arquivos que o host recusou */
  | { type: 'nekoSkins'; skins: RawNekoPackFile[]; accessories: RawNekoPackFile[]; errors: RawNekoPackError[] }
  | ({ type: 'usageStatus' } & StatusLineState)
  /** consulta do uso ao vivo (host: claude -p /usage a cada 30 min, sem gastar cota): só quando muda e na resposta ao usageStatus. Host antigo ou Linux: nunca chega e a interface esconde o bloco */
  | ({ type: 'usageRefreshState' } & UsageRefreshState)
  | { type: 'agents'; sessions: RawAgentGroup[] }
  | ({ type: 'claudeHealth' } & ClaudeHealth)
  | ({ type: 'claudeFixResult' } & ClaudeFixResult)
  | { type: 'dock'; apps: DockApp[]; foreground: string | null }
  /** app pedindo atenção (piscando) no Modo Dock com a barra do Windows escondida: id da janela; on false = parou (ganhou foco ou fechou) */
  | { type: 'dockAttention'; window: string; on: boolean }
  | ({ type: 'dockStatus' } & DockStatus)
  /** janelas com miniatura desenhada agora (a interface esconde o ícone dessas); o host manda [] quando tira tudo por conta própria */
  | { type: 'dockThumbsShown'; ids: string[] }
  /** visão de tarefas do notch (Win+Tab; capacidade windowsView): as janelas abertas, a mais recente primeiro (até 48), só enquanto a interface manda windowsWatch on e só quando muda. `available: false` = não abre agora (`reason`: anticheat, game ou fullscreen; a lista vai vazia). Título só para a tela; `icon` = chave 'app:*' (o ícone chega por 'image'); `screen` = "Tela N" só com 2 ou mais telas. Formato em lib/windows-view.ts */
  | { type: 'windowsView'; items: WindowItem[]; available: boolean; reason?: WindowsViewReason }
  /** janelas da visão de tarefas com miniatura desenhada agora (a interface esconde o ícone só dessas) */
  | { type: 'windowThumbsShown'; ids: string[] }
  /** faixa do Alt+Tab do notch (opção teclaWin.altTab, capacidades winKey + windowsView): quem decide é o host (o gancho de teclado, parte 2 de 2 das Janelas). `open: true` traz a lista (até 20 janelas, a mais recente primeiro, a mesma `WindowItem` da visão de tarefas) e a janela marcada (`index`); depois só `index` (Tab, Shift+Tab, setas); `open: false` fecha (soltou o Alt, Esc ou 15 s). A interface responde `altTabAck` na hora e só desenha a faixa 120 ms depois (Alt+Tab rápido não pisca). Título só para a tela */
  | { type: 'altTab'; open?: boolean; items?: WindowItem[]; index?: number }
  /** notificações pendentes por app do dock (só o número, lido do banco da Central de Notificações): chave do app → quantidade, só apps com número > 0; {} quando acabam */
  | { type: 'dockBadges'; counts: Record<string, number> }
  /** "Recentes" do menu do app `key` (jump list do Windows, só com a capacidade dockJump): até 5 itens, `id` opaco (só vale para dockJumpOpen), `icon` = chave 'app:jump:<tipo>' (ícone chega por 'image') ou null. `items: []` = sem lista (também em Modo Jogo, tela cheia, demora ou erro). Nomes só para a tela. Formato em lib/dock.ts (parseDockJumpItems) */
  | { type: 'dockJumpList'; key: string; items: unknown[] }
  /** abas do navegador (só Opera GX, capacidade browserTabs) do app `key`, resposta do último `dockTabs` (mesmo `key` e `seq`; a interface descarta outro par). Só janelas com pelo menos 1 aba (a privada nunca vem), no máximo 4 janelas e 60 abas no total; `id` da janela = o id da janela do dock; `id` da aba é opaco (só vale para dockTabOpen); `more` = abas cortadas daquela janela. Não vem quando não há o que mostrar (falha, demora, bloqueio, outro app). Títulos só para a tela. Formato em lib/dock-tabs.ts (parseDockTabs) */
  | { type: 'dockTabsList'; key: string; seq: number; windows: unknown[] }
  /** lista "Notificações por app" (Ajustes › Dock): apps com notificação pendente, mapa manual e apps do dock; só enquanto a interface manda dockNotifWatch on. Formato em lib/dock-notif-map.ts */
  | { type: 'dockNotifList'; available: boolean; full: boolean; apps: unknown[]; targets: unknown[] }
  /** notificações do Windows pendentes com título e texto (sino › Windows); só enquanto a interface manda notifFeedWatch on, só quando muda. Título e texto só para a tela. Formato em lib/notif-feed.ts */
  | { type: 'notifFeed'; available: boolean; reason?: 'off' | 'game' | 'fullscreen' | 'error'; items: unknown[]; apps: unknown[]; truncated: boolean; hidden: number }
  | ({ type: 'capabilities' } & Capabilities)
  | ({ type: 'about' } & AboutInfo)
  | { type: 'wifiJoinResult'; ssid: string; ok: boolean; reason: string | null }
  | { type: 'shellOpen'; part: ShellPart }
  /** Win+1…9 (Modo Dock, opção ligada): faz o mesmo que o clique na vaga `index` (1…9) do dock, na ordem que aparece. Pede shellAck com part 'slot' */
  | { type: 'shellOpen'; part: 'slot'; index: number }
  /** teclas de volume e mudo (capacidade keyOsd): o host engoliu a tecla, mudou o volume e conta o resultado; a interface mostra a barra por ~1,5 s. source 'wheel' = resposta ao volumeStep (roda do mouse); ausente = tecla */
  | { type: 'keyOsd'; kind: 'volume' | 'mute'; value: number; muted: boolean; source?: 'wheel' }
  /** atalho do Modo Jogo (Ctrl+Alt+J, dois apertos; só no Windows, game-key.ps1). ask = 1º aperto ("aperte de novo"), start = 2º aperto (ligando). apps = quantos apps o Modo Jogo fecha, no máximo (soma das duas listas salvas). Evento: atrasada não serve (entra em SLEEP_EVENT_TYPES do host). Não vai ao celular */
  | { type: 'gameKey'; phase: 'ask' | 'start'; apps: number }
  /** cartão "Vai jogar?" (só no Windows, game-ask.ps1): a janela da FACEIT veio para a frente com o Modo Jogo desligado. show true = mostrar (uma vez por abertura da FACEIT); false = sumir (começou uma pausa: Modo Jogo, anti-cheat, cs2, tela cheia, jogo minimizado, ajuste desligado). apps = quantos apps o Modo Jogo fecha, no máximo (a conta do Ctrl+Alt+J). O botão do cartão manda o mesmo gameMode on da aba Controle. Não vai ao celular */
  | { type: 'gameAsk'; show: boolean; apps: number }
  | { type: 'winKeyState'; state: WinKeyState; reason: WinKeyReason | null }
  /** mudo do microfone do sistema (capacidade micKey): o host leu o estado de verdade (depois de reler, se foi ele quem mudou). muted null = sem microfone; source key/command mostram o aviso, system só atualiza o chip */
  | { type: 'micState'; muted: boolean | null; source: MicSource }
  /** estado do atalho do mudo (capacidade micKey): mandado quando muda e ao abrir a interface. conflict = o Windows recusou, outro programa já usa a combinação */
  | { type: 'micKey'; state: MicKeyState; reason: MicKeyReason | null }
  /** Ctrl+Alt+Enter (allow) ou Ctrl+Alt+Backspace (deny) apertado com o cartão de permissão na tela (capacidade askKeys): o host só avisa, a interface confere de novo o que está na tela e decide */
  | { type: 'askKey'; id: string; action: AskKeyAction }
  /** Ctrl+Alt da esquerda + número (de 1 a 6) com uma pergunta na tela; nela, enviar a de várias escolhas chega como 'allow' */
  | { type: 'askKey'; id: string; action: 'option'; option: number }
  /** estado dos atalhos do cartão (capacidade askKeys): mandado quando muda e ao abrir a interface. conflict = o Windows recusou, outro programa já usa a combinação (reason diz qual tecla; taken, quais números) */
  | { type: 'askKeysState'; state: AskKeysState; reason: string | null; taken?: number[] }
  | { type: 'tray'; items: TrayItem[]; full?: boolean }
  /** como anda o "Fechar" de um item da bandeja (resposta ao trayClose e ao trayKill) */
  | { type: 'trayCloseState'; id: string; state: TrayCloseState }
  /** unidades removíveis (pendrive, cartão SD) agora; só com a capacidade drives, depois do sysIcons e a cada mudança */
  | { type: 'drives'; items: DriveItem[] }
  /** resposta ao driveEject: ok (pode remover) ou reason (inUse = algum app usa; failed = o Windows recusou); label = o nome da unidade */
  | { type: 'driveEjectResult'; id: string; ok: boolean; reason: DriveEjectReason; label: string }
  /** quem usa o microfone e a câmera agora; só com a capacidade privacyUse, depois do sysIcons e só quando muda */
  | { type: 'privacy'; mic: PrivacyUse[]; cam: PrivacyUse[] }
  /** área de trabalho virtual atual (index a partir de 1) e quantas existem; uma só, ou leitura ruim = 0, 0, null. blocked = por que não dá para trocar agora. Só com a capacidade virtualDesktops: mandada no ready e depois só quando algum campo muda */
  | { type: 'virtualDesktops'; index: number; count: number; name: string | null; blocked: WindowsViewReason | null }
  | ({ type: 'chatState' } & ChatState)
  | { type: 'chatStream'; turn: string; lines: string[] }
  /** aba Trabalho: mandada no ready, ao ligar e desligar o módulo e a cada mudança (só se mudou) */
  | ({ type: 'work' } & WorkState)
  /** Impressora 3D (OctoPrint): mandada no ready, ao ligar e desligar o módulo e a cada mudança (só se mudou). A chave de API nunca vem: só hasKey */
  | ({ type: 'printer' } & PrinterState)
  /** Celular (ponte local + Tailscale): mandada no ready, ao ligar e desligar e a cada mudança (só se mudou). Nunca leva token nem hash; pairing.url (com o código) só com phoneWatch ligado */
  | { type: 'phone'; available: boolean; reason?: PhoneReason; state: PhoneBridgeState | null }
  /** Chave do Tailscale (capacidade tailscale): só com tailscaleWatch ligado e só quando muda. Só o estado (BackendState) e o motivo da falha; nunca IP, e-mail nem nome de máquina. busy = ligando ou desligando */
  | { type: 'tailscale'; available: boolean; state: TailscaleLinkState; reason: TailscaleReason | null }
  /** VPNs de cliente (FortiClient, OpenVPN e outros; capacidade vpn): só com vpnWatch ligado, lida a cada 2 s e mandada só quando muda. `items`: até 20, ligadas primeiro. `id` opaco (v1, v2...); `name` só para a tela (nunca vai a log, disco, celular nem espelho); `control` = none | app (o notch abre o app do FortiClient) | toggle (OpenVPN com o openvpn-gui.exe: o notch liga e desliga) e `error` sempre null; `untracked` (só no OpenVPN, só quando > 0) = placas ligadas cujo perfil o notch não sabe ("fora do notch"); `profiles` só no OpenVPN (nº de perfis distintos: nomes de .ovpn pela regra do OpenVPN GUI); `active` = placas do cliente em Up. `connections`: até 60 (40 por cliente), cada uma { id c<N>, client (id do item), name (só para a tela), type ovpn | ssl | ipsec | nm, state on | off | connecting | disconnecting | unknown, error, last? (true na última conexão usada do cliente) }; o nome sai do arquivo .ovpn (sem a extensão) ou da subchave do registro do FortiClient, nunca do conteúdo. O Tailscale nunca entra. Só nome e estado: servidor, usuário, chave e certificado nunca são lidos */
  | { type: 'vpn'; available: boolean; reason: VpnReason | null; items: VpnItem[]; connections: VpnConnection[] }
  /** Aviso de VPN. Sem `reason` (ou com outro valor): o Modo Jogo acabou de ligar (desligado -> ligado; recarregar a interface não repete) com alguma VPN de cliente ligada (o Tailscale não conta): o ping pode subir. `count` = placas de VPN ligadas (1 a 99); `names` = até 3 RÓTULOS de cliente (FortiClient, OpenVPN, WireGuard), nunca nome de perfil ou de túnel (o sino grava em disco). Com `reason: 'dropped'`: uma VPN que estava ligada caiu sem a pessoa pedir (só FortiClient e OpenVPN); `count` = clientes que caíram, `names` = os rótulos deles. Vira um cartão de 6 s e uma linha no sino (ids `vpn-game` e `vpn-dropped`). Classe do espelho: `skip` */
  | { type: 'vpnNotice'; count: number; names: string[]; reason?: 'dropped' }
  /** Contagem de energia (suspender, reiniciar, desligar, sair) pedida pelo celular (15 s) ou pelo menu do notch (10 s, `powerAsk`). `action` null = não há contagem (o cartão some); `until` = fim da contagem em ms desde 1970 (UTC); `origin` = quem pediu (ausente em host antigo = celular; o "Agora" só existe com origem notch). Mandada ao começar, ao cancelar, ao terminar e no ready */
  | { type: 'remotePower'; action: RemotePowerAction | null; until?: number; origin?: RemotePowerOrigin }
  /** O celular está vendo a tela do PC (on) ou parou. until = fim da sessão (ms desde 1970), screen = tela vista (0 = principal), control = o celular também controla (mouse e teclado; ausente = só vendo). Mandada no ready e a cada mudança (só se mudou); nunca leva imagem */
  | { type: 'screenShare'; on: boolean; until?: number; screen?: number; control?: boolean }
  /** Um atalho do celular começou a rodar no PC (host/shortcuts.ps1): o notch mostra um cartão de 3 s com o nome. `total` = quantos passos tem */
  | { type: 'shortcutRun'; name: string; total: number }
  /** O celular pediu para fechar um app do PC (host/remote-apps.ps1): o notch mostra um cartão de 3 s. step 'close' = pediu para fechar; 'kill' = fechou de vez. `name` tem até 40 caracteres e só aparece no cartão */
  | { type: 'phoneAppClose'; name: string; step: 'close' | 'kill' }
  /** Aviso vindo de script (API local, `notice.show`): os últimos 10, do mais velho para o mais novo, a cada aviso aceito. `at` (ms) sempre cresce: a interface trata só os maiores que o último visto. `title` (até 60) e `text` (até 160) são texto puro de fora, sem link nem ação; `origin` = quem mandou ("?" = fora do padrão). Só no PC (`skip`) */
  | { type: 'scriptNotice'; items: { id: string; at: number; title: string; text: string; kind: 'info' | 'ok' | 'erro'; origin: string }[] }
  /** Print novo na pasta de prints do Windows (capacidade screenshots): vira cartão. `id` = 16 hex (só vale neste host, 10 min), `bytes` = tamanho do arquivo, `thumb` = data:image/jpeg;base64,... de até 192x120. `shot` null = o print do cartão foi apagado ou o vigia parou. Nome e caminho nunca vêm. Só no PC (`skip`) */
  | { type: 'screenshot'; shot: { id: string; at: number; w: number; h: number; bytes: number; thumb: string } | null }
  /** resposta ao screenshotAct: ok false = print desconhecido ou vencido, arquivo que já não existe ou ação que falhou */
  | { type: 'screenshotResult'; id: string; action: ScreenshotAction; ok: boolean }
  /** O Foco do Windows ligou ou desligou (só leitura, host/windows-focus.ps1): no ready e quando muda (até 15 s depois). Com o ajuste `quiet.windowsFocus` ligado o notch fica em silêncio junto. Só no PC (`skip`) */
  | { type: 'windowsFocus'; on: boolean }
  /** O celular está usando o PC como touchpad e teclado (on), sem ver a tela, ou parou. until = fim da sessão (ms desde 1970). Mandada no ready e a cada mudança (só se mudou); nunca leva o que foi digitado */
  | { type: 'inputShare'; on: boolean; until?: number }
  /** Área de transferência com o celular (só texto, sempre por botão): `out` = o texto que o PC mandou ao celular (reading = lendo a área; waiting = esperando o celular pegar; taken = o celular copiou, by = nome do aparelho; expired = venceu em 2 min; refused = o host não mandou, reason diz por quê). Com kind 'file', `out` é o arquivo que o PC mandou (name e size, nunca o caminho; waiting = link de 10 min esperando; downloading = o celular está baixando; taken = baixado; expired; canceled; refused); `inbox` = o que o celular mandou ao PC (até 10, só na memória: id, quando e quantos caracteres, nunca o texto). Mandada no ready, ao ligar e desligar e a cada mudança (só se mudou). Nunca leva o texto */
  | { type: 'phoneTransfer'; out: PhoneTransferOut | null; inbox: PhoneTransferInboxItem[] }
  /** Link e arquivo mandados pelo celular (Compartilhar do Android): a lista dos últimos itens (no máximo 10). Link: cartão "Abrir link do celular?" por 2 min (state asking); arquivo: guardado em Downloads\Do celular (state saved) ou falhou. Mandada no ready e a cada mudança; só no PC (nunca no espelho) */
  | { type: 'phoneInbox'; items: PhoneInboxItem[] }

/** Motivos de o host não mandar o texto copiado (phoneClipSend): vazio, grande (mais de 20 000 caracteres), sensivel (o app marcou como senha), sem-aparelho, desligada (celular desligado ou ponte parada).
 * Arquivo (kind 'file'): grande (mais de 100 MB), pasta, link (atalho, link simbólico ou arquivo só na nuvem), protegido (pasta de dados do notch ou .ssh), sem-leitura (não existe, sem permissão ou caminho de rede), ocupado (já há um arquivo esperando) */
export type PhoneTransferRefusal = 'vazio' | 'grande' | 'sensivel' | 'sem-aparelho' | 'desligada' | 'pasta' | 'link' | 'protegido' | 'sem-leitura' | 'ocupado'
/** O que o cartão do print pede ao host */
export type ScreenshotAction = 'copyPath' | 'open' | 'send'

export interface PhoneTransferOut {
  kind: 'clip' | 'file'
  /** reading só no texto; downloading e canceled só no arquivo */
  state: 'reading' | 'waiting' | 'downloading' | 'taken' | 'expired' | 'canceled' | 'refused'
  reason?: PhoneTransferRefusal
  by?: string
  /** arquivo: o nome (sem a pasta) e o tamanho em bytes. Nunca o caminho */
  name?: string
  size?: number
}
export interface PhoneTransferInboxItem {
  id: string
  kind: 'clip'
  /** quando chegou (ISO 8601, UTC) */
  at: string
  length: number
}

export type UiMessage =
  /** `wakeAck: true` = esta interface responde `awake` ao `wake` do host (sem ele o host não cobra a resposta; Electron e celular não mandam) */
  | { type: 'ready'; wakeAck?: boolean }
  /** o primeiro quadro depois do `wake` foi desenhado: devolve o `id` do `wake` */
  | { type: 'awake'; id: number }
  /** x, y, w, h = retângulo que contém tudo; rects (só no Modo Dock, 1 ou 2: base e cartão) = união, px de CSS */
  | { type: 'bounds'; x: number; y: number; w: number; h: number; rects?: { x: number; y: number; w: number; h: number }[]; surface?: Surface }
  /** a página abriu (ok) ou não conseguiu abrir (ok false) a janela do dock pedida por `dockWindow ready`. Só com `ok: true` o host esconde a barra do Windows; sem resposta em 5 s o host volta para o Modo Notch só na memória */
  | { type: 'dockWindowOpened'; ok: boolean }
  | { type: 'ping'; id: number }
  | { type: 'stats' }
  | { type: 'panel'; open: boolean; surface?: Surface }
  | { type: 'permission'; id: string; decision: 'terminal' }
  /** `always` = "Sempre": permite e não pergunta mais, só nesta sessão (o hook usa as regras que ele guardou; o host só repassa com `permitir`) */
  | { type: 'permission'; id: string; decision: 'permitir'; always?: true }
  /** `message` = motivo (em plano, o que mudar); o host só repassa com `negar` */
  | { type: 'permission'; id: string; decision: 'negar'; message?: string }
  /** `free` = perguntas cuja resposta em `answers` é texto livre */
  | { type: 'permission'; id: string; decision: 'responder'; answers: QuestionAnswers; free?: string[] }
  | { type: 'focus'; project: string; origin?: ClaudeSessionOrigin }
  | { type: 'media'; id: string; action: MediaAction }
  /** pula para `position` (segundos); o host limita entre 0 e a duração e só vale se a sessão tem `canSeek`. O celular nunca manda */
  | { type: 'media'; id: string; action: 'seek'; position: number }
  /** liga o medidor leve da música (`mediaPeak`) para a janela `surface` ('dock' = a segunda de "Os dois"; ausente = a principal): painel aberto, Agora ou Música à vista, tocando e no nível fluido */
  | { type: 'peakWatch'; on: boolean; surface?: Surface }
  /** liga o papel de parede do vidro fosco (`wallpaper`): só enquanto o Vidro está ligado nos Ajustes. Com `on: false` o host esquece tudo. O celular não manda */
  | { type: 'wallpaperWatch'; on: boolean }
  | { type: 'mediaFocus'; id: string }
  | { type: 'deviceWatch'; on: boolean }
  | { type: 'brightness'; value: number }
  | { type: 'volume'; value: number }
  /** roda do mouse em cima do notch (capacidade volumeStep): inteiro de -5 a 5, sem zero; cada passo vale 2 pontos. O host soma ao volume de agora, tira do mudo e responde keyOsd com source 'wheel' */
  | { type: 'volumeStep'; steps: number }
  | { type: 'mute'; on: boolean }
  | { type: 'radio'; kind: RadioKind; on: boolean }
  | { type: 'gameMode'; on: boolean }
  | { type: 'avell'; mode: AvellMode }
  | { type: 'powerMode'; mode: PowerMode }
  | { type: 'launch'; target: LaunchTarget }
  | { type: 'kbLayout'; id: string }
  /** a fileira Avião, Hotspot e Projetar está na tela (on) ou saiu: o host só lê enquanto estiver (a cada 3 s) */
  | { type: 'quickWatch'; on: boolean }
  /** liga/desliga o avião ou o hotspot, ou troca a projeção (lista fixa de modos no host); o host responde com quick */
  | { type: 'quickAction'; action: 'airplane' | 'hotspot'; on: boolean }
  | { type: 'quickAction'; action: 'display'; mode: DisplayMode }
  /** pede a senha do hotspot (a folha do hotspot está aberta e o usuário apertou "Mostrar senha") */
  | { type: 'hotspotPassword' }
  | { type: 'audioWatch'; on: boolean }
  | { type: 'audioDefault'; id: string }
  | { type: 'audioApp'; pid: number; volume?: number; muted?: boolean }
  | { type: 'micMute'; on: boolean }
  /** inverte o mudo do microfone do sistema (comando do launcher e chip "Mudo"); o host responde com micState */
  | { type: 'micToggle' }
  /** o pedido do Claude que está na tela e se permitir vale (`allow`): o host registra Ctrl+Alt+Backspace (nega) e, com allow, Ctrl+Alt+Enter (permite). `id` null solta tudo. O host confere que o pedido existe. `options` de 1 a 6 = pergunta: registra os números, não registra o negar, e `allow` = pode enviar */
  | { type: 'askKeys'; id: string | null; allow: boolean; options?: number }
  | { type: 'soundTest' }
  | { type: 'micTest'; on: boolean }
  | { type: 'micRecord' }
  | { type: 'netWatch'; on: boolean }
  | { type: 'wifiConnect'; name: string }
  | { type: 'wifiScan' }
  | { type: 'wifiJoin'; ssid: string; password?: string; hidden?: boolean; security: 'open' | 'wpa2' | 'wpa3' }
  | { type: 'wifiForget'; ssid: string }
  | { type: 'agenda' }
  | { type: 'agendaAdd'; name: string; color: AgendaColor; seq: number }
  | { type: 'agendaEdit'; id: string; name: string; color: AgendaColor }
  | { type: 'agendaRemove'; id: string }
  | { type: 'agendaRefresh' }
  | { type: 'meetingOpen'; url: string }
  | { type: 'appsWatch'; on: boolean }
  | { type: 'appIcons'; keys: string[] }
  | { type: 'appLaunch'; id: string }
  | { type: 'windowFocus'; id: string }
  | { type: 'appPin'; id: string; on: boolean }
  /** "Mover para o começo" (e afins): o fixado `id` vai para antes do fixado `before` (null = depois do último); o host responde com appList */
  | { type: 'appPinMove'; id: string; before: string | null }
  /** o menu do app abriu (capacidade appActions): o host responde com appInfo */
  | { type: 'appInfo'; id: string }
  /** linha do menu do app (capacidade appActions): o host só aceita id da lista do Iniciar; `uninstall` só abre a tela do Windows */
  | { type: 'appAction'; id: string; action: AppAction }
  /** busca de arquivos: `text` é o que vem depois da "/" (até 80 caracteres); `''` cancela a consulta pendente e esquenta a conexão com o índice. O texto só vai ao host e à consulta local */
  | { type: 'fileSearch'; seq: number; text: string }
  /** abre (`open`; programa e script o host só mostra na pasta) ou mostra na pasta (`reveal`) um item do último `fileResults` */
  | { type: 'fileOpen'; id: string; action: 'open' | 'reveal' }
  | { type: 'battery' }
  | { type: 'bgWatch'; on: boolean }
  | { type: 'bgStartup'; id: string; on: boolean }
  | { type: 'bgKill'; key: string }
  | { type: 'btWatch'; on: boolean }
  | { type: 'btLink'; id: string; on: boolean }
  | { type: 'btScan'; on: boolean }
  | { type: 'btPair'; id: string }
  | { type: 'btPairAnswer'; id: string; accept: boolean }
  | { type: 'btPairCancel' }
  | { type: 'dockerCheck' }
  | { type: 'dockerWatch'; on: boolean }
  | { type: 'dockerAction'; id: string; action: ContainerAction }
  | { type: 'dockerLogs'; id: string }
  | { type: 'dockerOpen'; id: string; url: string }
  | { type: 'dockerProject'; project: string; action: ContainerAction }
  | { type: 'gameConfig' }
  | ({ type: 'gameConfigSave' } & GameSettings)
  | { type: 'notchConfig' }
  | ({ type: 'notchConfigSave' } & NotchSettings)
  /** perfis (capacidade profiles): pede a lista; todo pedido daqui é respondido com `profiles` */
  | { type: 'profiles' }
  | { type: 'profileApply'; id: string }
  /** cria e liga; `settings` = de que ajustes partir (só as chaves do perfil valem); sem ele, como está agora */
  | { type: 'profileCreate'; name: string; icon: ProfileIcon; settings?: NotchSettings }
  | { type: 'profileRename'; id: string; name: string; icon: ProfileIcon }
  | { type: 'profileDelete'; id: string }
  /** volta os ajustes para como estavam ao ligar o perfil */
  | { type: 'profileRestore' }
  | { type: 'profileAutoAsk' }
  | { type: 'profileAuto'; id: string; when: ProfileWhenChoice; fallback: boolean }
  | { type: 'settingsTransfer' }
  | { type: 'settingsExport' }
  | { type: 'settingsImportPick' }
  | { type: 'settingsImportApply'; token: string; groups: string[]; turnOn: boolean }
  | { type: 'settingsImportCancel' }
  | { type: 'settingsImportUndo' }
  | { type: 'notchConfigPatch'; patch: PhoneSettingsPatch }
  | { type: 'dragStart' }
  | { type: 'dragEnd' }
  | { type: 'resetPlace' }
  | { type: 'screenMove'; key?: string }
  | { type: 'taskbarKey'; key: TaskbarKey }
  | { type: 'keyboard'; on: boolean; surface?: Surface }
  | { type: 'queue' }
  | { type: 'queueAdd'; text: string; session: string }
  | { type: 'queuePaste'; session: string }
  | { type: 'queueTarget'; id: string; session: string }
  | { type: 'queueRemove'; id: string }
  | { type: 'queueUp'; id: string }
  | { type: 'queueUse'; id: string; project: string; origin?: ClaudeSessionOrigin }
  /** notas rápidas: pede a lista; noteSave cria ou troca (mesmo id = mesma nota) e noteDelete apaga; os dois respondem só com noteResult */
  | { type: 'notes' }
  | { type: 'noteSave'; id: string; text: string; seq: number }
  | { type: 'noteDelete'; id: string; seq: number }
  /** lista de hoje: pede a lista; tasksSave troca as duas listas inteiras (repetir não duplica) e responde só com tasksResult */
  | { type: 'tasks' }
  | { type: 'tasksSave'; seq: number; tasks: TaskItem[]; habits: HabitItem[] }
  | { type: 'sound'; kind: 'done' | 'attention' | 'focus' }
  | { type: 'usageStatus' }
  | { type: 'usageInstall'; remove: boolean }
  /** "Atualizar agora": pede ao host uma consulta do uso na hora (não gasta cota); o host recusa no Modo Jogo e com anti-cheat aberto e espera 60 s entre duas */
  | { type: 'usageRefresh' }
  /** pede (ou relê) a pasta neko/; nekoSkinsFolder cria a pasta e abre no gerenciador de arquivos */
  | { type: 'nekoSkins' }
  | { type: 'nekoSkinsFolder' }
  | { type: 'claudeHealth' }
  | { type: 'claudeFix'; target: ClaudeFixTarget }
  | { type: 'vscodeTerminal'; action: 'copy' | 'enable' }
  | { type: 'dockWatch'; on: boolean }
  | { type: 'dockClick'; key: string }
  | { type: 'dockLaunch'; key: string }
  | { type: 'dockWindow'; id: string; action: DockWindowAction }
  /** miniaturas ao vivo das janelas: a caixa de cada miniatura em px de CSS (viewport); items vazio tira todas. Só com o cartão parado (máx. 6) */
  | { type: 'dockThumbs'; items: DockThumbSlot[]; surface?: Surface }
  /** a visão de tarefas do notch está aberta (on) ou fechou: o host observa as janelas e manda windowsView só enquanto estiver aberta */
  | { type: 'windowsWatch'; on: boolean }
  /** miniaturas ao vivo da visão de tarefas: caixas em px de CSS (como dockThumbs, ids da última windowsView, no máximo 8); items vazio tira todas */
  | { type: 'windowThumbs'; items: DockThumbSlot[]; surface?: Surface }
  /** ação sobre uma janela da última lista windowsView: traz à frente, minimiza ou pede para fechar (o app pode perguntar "Salvar?"). Id fora da lista é ignorado */
  | { type: 'windowAction'; id: string; action: WindowAction }
  /** a interface recebeu o `altTab` aberto e está viva: o host só deixa o Alt+Tab ser do notch enquanto isso chega (sem resposta em 1 s, o Alt+Tab volta a ser do Windows) */
  | { type: 'altTabAck' }
  /** clique numa janela da faixa do Alt+Tab: o host traz a janela `index` (da lista do último altTab) à frente e fecha a faixa */
  | { type: 'altTabPick'; index: number }
  /** o menu do app `key` abriu (capacidade dockJump): o host lê os recentes do app e responde com dockJumpList */
  | { type: 'dockJump'; key: string }
  /** abre o item `id` (o id que o dockJumpList do app `key` devolveu) com o próprio app. O host só aceita `key` e `id` da última lista que mandou; a interface nunca manda caminho */
  | { type: 'dockJumpOpen'; key: string; id: string }
  /** a prévia do app `key` abriu (capacidade browserTabs, ajuste dock.browserTabs): o host lê as abas do navegador uma vez e responde com dockTabsList (mesmo `key` e `seq`). `key: ''` = a prévia fechou: cancela a leitura e o host esquece a lista */
  | { type: 'dockTabs'; key: string; seq: number }
  /** ativa a aba `id` (o id que o dockTabsList do app `key` devolveu) e traz a janela dela para a frente. O host só aceita `key` e `id` da última lista que mandou; a interface nunca manda janela nem id da UI Automation */
  | { type: 'dockTabOpen'; key: string; id: string }
  /** a linha "Notificações no selo" (com o chip ou a folha) está na tela: o host manda dockNotifList enquanto estiver */
  | { type: 'dockNotifWatch'; on: boolean }
  /** ajuste do mapa de notificações: associar o app do banco a um app do dock (key), esquecer, desfazer ou fixar no dock; o host valida e responde com dockNotifList */
  | { type: 'dockNotifMap'; action: 'map' | 'forget' | 'reset' | 'pin'; id: string; key?: string }
  /** os Avisos estão abertos (a interface tem a seção Windows): o host lê o texto das notificações e manda notifFeed enquanto estiver (só com a capacidade notifList) */
  | { type: 'notifFeedWatch'; on: boolean }
  /** esconde no notch (nada é apagado da Central do Windows): `ids` (até 100, só dígitos) ou `app` (id do app: todas as dele); restore devolve todas. O host confere contra a última leitura e responde com notifFeed e dockBadges */
  | { type: 'notifHide'; action: 'hide'; ids?: string[]; app?: string }
  | { type: 'notifHide'; action: 'restore' }
  /** traz o app da notificação para a frente (janela no dock) ou o abre pelo Menu Iniciar; `app` = id do app que a última leitura devolveu */
  | { type: 'notifOpen'; app: string }
  | { type: 'dockPin'; key: string; on: boolean }
  /** reordena os fixados arrastando: o fixado `key` vai para antes do fixado `before` (null = depois do último). O host confere as duas chaves na última lista, grava o apps.json e responde com dock e appList */
  | { type: 'dockPinMove'; key: string; before: string | null }
  | { type: 'maintenance'; action: MaintenanceAction }
  | { type: 'shellAck'; part: ShellAckPart }
  /** quantas vagas de app do dock estão à vista agora (0 = dock fora da tela). O host só engole Win+N se N está dentro da conta; o resto passa para o Windows */
  | { type: 'dockSlots'; visible: number }
  | { type: 'trayWatch'; on: boolean; full?: boolean }
  /** `mode: 'app'` traz o app (janela ou abertura) sem mandar o clique ao ícone, mesmo que ele tenha menu ao vivo */
  | { type: 'trayOpen'; id: string; mode?: 'app' }
  /** abre o menu nativo do app do item, junto do mouse (só com `menu` na lista) */
  | { type: 'trayMenu'; id: string }
  /** pede ao app do item que feche (responde trayCloseState) */
  | { type: 'trayClose'; id: string }
  /** força o fim do app do item (só vale logo depois de um trayCloseState `stuck` desse id) */
  | { type: 'trayKill'; id: string }
  /** pede o estado das unidades removíveis e do microfone/câmera (o host responde drives e privacy) */
  | { type: 'sysIcons' }
  /** pede ao Windows para ejetar a unidade `id` da última lista (responde driveEjectResult) */
  | { type: 'driveEject'; id: string }
  /** troca para a área de trabalho anterior ou próxima (Ctrl+Win+seta); o host recusa com anti-cheat, Modo Jogo, tela cheia ou na ponta */
  | { type: 'virtualDesktopStep'; dir: 'prev' | 'next' }
  | { type: 'chat' }
  | { type: 'chatSend'; text: string; context: string; contextHash: string | null; model: ChatModel }
  | { type: 'chatCancel' }
  | { type: 'chatNew' }
  | { type: 'chatOpen'; id: string }
  | { type: 'chatDelete'; id: string }
  | { type: 'chatCopy'; id: string; index: number }
  /** aba Trabalho à mostra (on) ou escondida; com on, leitura de mais de 60 s vence na hora */
  | { type: 'workWatch'; on: boolean }
  | { type: 'workRefresh' }
  /** só abre/copia se url for um dos links daquele ticket na última leitura */
  | { type: 'workOpen'; id: string; url: string }
  | { type: 'workCopy'; id: string; url: string }
  /** copia o comando de login (help do erro de login) */
  | { type: 'workCopy'; help: true }
  | { type: 'workMark'; id: string; status: WorkMark }
  /** tela Note › Impressora à mostra (on) ou escondida; com on, leitura de mais de 5 s vence na hora e o host lê a cada 5 s */
  | { type: 'printerWatch'; on: boolean }
  /** cool só com confirm true literal (o host recusa imprimindo, sem leitura boa ou com outra ação rodando); copyTemplate copia o modelo do octoprint.json */
  | { type: 'printerAction'; action: 'cool'; confirm: true }
  | { type: 'printerAction'; action: 'refresh' | 'copyTemplate' }
  /** Ajustes › Celular à mostra (on) ou fechada; ao fechar o host cancela o pareamento aberto */
  | { type: 'phoneWatch'; on: boolean }
  /** start: gera o código de pareamento (128 bits, 5 min, uso único) e o QR volta em phone.state.pairing; cancel: descarta */
  | { type: 'phonePair'; action: 'start' | 'cancel' }
  /** Desconectar um aparelho (id de 16 hex) */
  | { type: 'phoneForget'; id: string }
  /** Chave do Tailscale à mostra (on) ou fechada: com on o host lê o estado a cada 5 s (a cada 1 s por 10 s depois de uma ação) */
  | { type: 'tailscaleWatch'; on: boolean }
  /** Liga (set --accept-dns=false e up) ou desliga (down) o Tailscale como o usuário, sem admin; um comando por vez */
  | { type: 'tailscaleSet'; on: boolean }
  /** A lista de VPNs está na tela (tela Rede ou pílula VPN da aba Note) ou saiu dela: com on o host lê as placas na hora e a cada 2 s; sem assinante não lê nada. A interface conta os assinantes (o primeiro liga, o último desliga) e o host zera no ready */
  | { type: 'vpnWatch'; on: boolean }
  /** Abre o app do FortiClient: `id` = cliente com `control: 'app'` ou uma conexão dele (da última lista `vpn`). O host ignora id desconhecido ou de cliente sem controle, e repetido em menos de 3 s. Nunca leva nome, usuário nem senha. Classe do espelho: `drop` */
  | { type: 'vpnOpenApp'; id: string }
  /** Liga um perfil do OpenVPN pelo OpenVPN GUI (`openvpn-gui.exe --command connect "<perfil>"`): `id` = conexão (`c<N>`) de cliente com `control: 'toggle'`, da última lista `vpn`. O nome nunca sai da interface: o host usa o que ele mesmo listou. Um pedido por cliente; ignora o resto. A senha e o OTP o GUI pede na janela dele. Classe do espelho: `drop` */
  | { type: 'vpnConnect'; id: string }
  /** Desliga: `id` de uma conexão (`--command disconnect "<perfil>"`) ou do cliente (`v<N>`: `--command disconnect_all`). Classe do espelho: `drop` */
  | { type: 'vpnDisconnect'; id: string }
  /** Cancela uma conexão que está conectando (`disconnect` do mesmo perfil e encerra a espera). Classe do espelho: `drop` */
  | { type: 'vpnCancel'; id: string }
  /** Cancelar na contagem de energia do celular (o host cancela e manda remotePower com action null; sem contagem, não faz nada) */
  | { type: 'remotePowerCancel' }
  /** Reiniciar…, Desligar… ou Sair da conta… no menu do notch (capacidade `powerCountdown`): o host começa a contagem de 10 s com origem notch e responde com `remotePower`. Já há contagem: ignora. Nunca sai do celular */
  | { type: 'powerAsk'; action: PowerAskAction }
  /** "Agora" no cartão da contagem: o host executa já, só se a contagem for de origem notch (a do celular ignora). Nunca sai do celular */
  | { type: 'powerNow' }
  /** [Parar] do aviso "Tela vista" ou "Tela controlada": encerra a sessão do celular na hora (o host apaga o tela.ativa e manda screenShare on:false) */
  | { type: 'screenShareStop' }
  /** [Parar] do aviso "Controle pelo celular": encerra a sessão de touchpad na hora (o host apaga o entrada.ativa e manda inputShare on:false) */
  | { type: 'inputShareStop' }
  /** [Mandar o texto copiado] (Note › Celular): o host lê o texto da área de transferência do PC e deixa para o celular pegar (2 min, uso único); responde com phoneTransfer. Sem conteúdo na mensagem */
  | { type: 'phoneClipSend' }
  /** Arquivo solto na pílula ou no dock (só no WebView2): a mensagem vai com o arquivo em AdditionalObjects (postMessageWithAdditionalObjects) e o host lê o caminho de lá; o caminho nunca passa pela interface. Responde com phoneTransfer (out.kind 'file') */
  | { type: 'phoneSendFile' }
  /** [Mandar arquivo…] (Note › Celular): o host abre a caixa de escolher arquivo do Windows e manda o que for escolhido (mesmas regras do arrasto). Sem conteúdo na mensagem */
  | { type: 'phoneSendPick' }
  /** [Cancelar] do arquivo que espera o celular (ou está sendo baixado): o host avisa a ponte, que apaga o link na hora */
  | { type: 'phoneSendCancel' }
  /** Resposta ao cartão do que o celular mandou: só o id da última lista phoneInbox. open (link: abre no navegador; arquivo comum: abre o arquivo), copy (link), dismiss, reveal (arquivo: mostra na pasta). open em arquivo de programa ou script é recusado pelo host */
  | { type: 'phoneInboxAct'; id: string; action: 'open' | 'copy' | 'dismiss' | 'reveal' }
  /** Botões do cartão do print: só o id da última mensagem screenshot. copyPath copia o caminho, open abre no programa padrão, send manda ao celular (o estado volta por phoneTransfer). Responde com screenshotResult */
  | { type: 'screenshotAct'; id: string; action: ScreenshotAction }
  | { type: 'quit' }
