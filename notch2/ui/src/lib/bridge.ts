// Ponte com o host (PowerShell + WebView2): mensagens JSON nos dois sentidos
import type { QuestionAnswers, RawLimit, RawRequest, RawSession } from './claude'
import type { MediaAction, MediaSession } from './media'
import type { GameSummary, NotchSettings, Placement, RawNotchSettings } from './settings'
import type { QueueItem } from './queue'
import type { AvellMode, DeviceControls, GameConfig, GameSettings, LaunchTarget, PowerMode, RadioKind, SystemStats } from './device'
import type { AudioState, MicTestState } from './sound'
import type { NetworkState } from './network'
import type { AgendaColor, AgendaState } from './agenda'
import type { OpenWindow, PinnedApp, StartApp } from './apps'
import type { Accessory } from './accessories'
import type { TaskbarKey } from './taskbar'
import type { RunningApp, StartupItem } from './background'
import type { BluetoothState } from './bluetooth'
import type { ContainerAction, DockerState } from './docker'
import type { ScreensState } from './screens'
import type { RawUsageFile, StatusLineState } from './usage'
import type { RawAgentGroup } from './agents'
import type { ClaudeFixResult, ClaudeFixTarget, ClaudeHealth, ClaudeSessionOrigin } from './integration'
import type { DockApp, DockStatus, DockWindowAction } from './dock'
import type { Capabilities } from './capabilities'
import type { AboutInfo, MaintenanceAction } from './about'
import type { ShellPart } from './shell'
import type { TrayItem } from './tray'
import type { WinKeyReason, WinKeyState } from './winkey'

// UI -> host: window.chrome.webview.postMessage(obj)
// host -> UI: CoreWebView2.PostWebMessageAsJson(json) -> evento 'message' com o objeto em event.data

export type HostMessage =
  | { type: 'hello'; version: string; webview: string; dpi: number }
  | { type: 'pong'; id: number }
  | { type: 'stats'; hostMb: number; webviewMb: number }
  | { type: 'claude'; sessions: RawSession[]; requests: RawRequest[]; limit: RawLimit | null }
  | { type: 'pointer'; inside: boolean }
  | { type: 'media'; sessions: MediaSession[] }
  | { type: 'image'; key: string; data: string }
  | ({ type: 'controls' } & DeviceControls)
  | ({ type: 'system' } & SystemStats)
  | { type: 'game'; on: boolean }
  | ({ type: 'gameConfig' } & GameConfig)
  | ({ type: 'notchConfig' } & RawNotchSettings)
  | { type: 'miniSystem'; cpu: number; ram: number }
  | ({ type: 'placement' } & Placement)
  | { type: 'queue'; items: QueueItem[] }
  | { type: 'queueSent'; id: string; session: string; text: string }
  | { type: 'fps'; fps: number | null }
  | ({ type: 'gameSummary' } & GameSummary)
  | ({ type: 'audio' } & AudioState)
  | ({ type: 'micTest' } & MicTestState)
  | ({ type: 'network' } & NetworkState)
  | ({ type: 'agenda' } & AgendaState)
  | { type: 'appList'; apps: StartApp[]; pinned: PinnedApp[] }
  | { type: 'windows'; windows: OpenWindow[] }
  | { type: 'battery'; devices: Accessory[] }
  | { type: 'bgStartup'; items: StartupItem[] }
  | { type: 'bgRunning'; apps: RunningApp[] }
  | ({ type: 'bluetooth' } & BluetoothState)
  | { type: 'dockerInstalled'; installed: boolean }
  | ({ type: 'docker' } & DockerState)
  | ({ type: 'screens' } & ScreensState)
  | { type: 'usage'; sources: RawUsageFile[] }
  | ({ type: 'usageStatus' } & StatusLineState)
  | { type: 'agents'; sessions: RawAgentGroup[] }
  | ({ type: 'claudeHealth' } & ClaudeHealth)
  | ({ type: 'claudeFixResult' } & ClaudeFixResult)
  | { type: 'dock'; apps: DockApp[]; foreground: string | null }
  | ({ type: 'dockStatus' } & DockStatus)
  | ({ type: 'capabilities' } & Capabilities)
  | ({ type: 'about' } & AboutInfo)
  | { type: 'wifiJoinResult'; ssid: string; ok: boolean; reason: string | null }
  | { type: 'shellOpen'; part: ShellPart }
  | { type: 'winKeyState'; state: WinKeyState; reason: WinKeyReason | null }
  | { type: 'tray'; items: TrayItem[] }

export type UiMessage =
  | { type: 'ready' }
  | { type: 'bounds'; x: number; y: number; w: number; h: number }
  | { type: 'ping'; id: number }
  | { type: 'stats' }
  | { type: 'panel'; open: boolean }
  | { type: 'permission'; id: string; decision: 'permitir' | 'negar' | 'terminal' }
  | { type: 'permission'; id: string; decision: 'responder'; answers: QuestionAnswers }
  | { type: 'focus'; project: string; origin?: ClaudeSessionOrigin }
  | { type: 'media'; id: string; action: MediaAction }
  | { type: 'mediaFocus'; id: string }
  | { type: 'deviceWatch'; on: boolean }
  | { type: 'brightness'; value: number }
  | { type: 'volume'; value: number }
  | { type: 'mute'; on: boolean }
  | { type: 'radio'; kind: RadioKind; on: boolean }
  | { type: 'gameMode'; on: boolean }
  | { type: 'avell'; mode: AvellMode }
  | { type: 'powerMode'; mode: PowerMode }
  | { type: 'launch'; target: LaunchTarget }
  | { type: 'kbLayout'; id: string }
  | { type: 'audioWatch'; on: boolean }
  | { type: 'audioDefault'; id: string }
  | { type: 'audioApp'; pid: number; volume?: number; muted?: boolean }
  | { type: 'micMute'; on: boolean }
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
  | { type: 'battery' }
  | { type: 'bgWatch'; on: boolean }
  | { type: 'bgStartup'; id: string; on: boolean }
  | { type: 'bgKill'; key: string }
  | { type: 'btWatch'; on: boolean }
  | { type: 'btLink'; id: string; on: boolean }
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
  | { type: 'dragStart' }
  | { type: 'dragEnd' }
  | { type: 'resetPlace' }
  | { type: 'barPlace' }
  | { type: 'screenMove'; key?: string }
  | { type: 'taskbarKey'; key: TaskbarKey }
  | { type: 'keyboard'; on: boolean }
  | { type: 'queue' }
  | { type: 'queueAdd'; text: string; session: string }
  | { type: 'queuePaste'; session: string }
  | { type: 'queueTarget'; id: string; session: string }
  | { type: 'queueRemove'; id: string }
  | { type: 'queueUp'; id: string }
  | { type: 'queueUse'; id: string; project: string; origin?: ClaudeSessionOrigin }
  | { type: 'sound'; kind: 'done' | 'attention' | 'focus' }
  | { type: 'usageStatus' }
  | { type: 'usageInstall'; remove: boolean }
  | { type: 'claudeHealth' }
  | { type: 'claudeFix'; target: ClaudeFixTarget }
  | { type: 'vscodeTerminal'; action: 'copy' | 'enable' }
  | { type: 'dockWatch'; on: boolean }
  | { type: 'dockClick'; key: string }
  | { type: 'dockLaunch'; key: string }
  | { type: 'dockWindow'; id: string; action: DockWindowAction }
  | { type: 'dockPin'; key: string; on: boolean }
  | { type: 'maintenance'; action: MaintenanceAction }
  | { type: 'shellAck'; part: ShellPart }
  | { type: 'trayWatch'; on: boolean }
  | { type: 'trayOpen'; id: string }
  | { type: 'quit' }

interface WebViewBridge {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

const webview = (window as unknown as { chrome?: { webview?: WebViewBridge } }).chrome?.webview

// true quando roda dentro do host; false no navegador (npm run dev)
export const isHosted = Boolean(webview)

export function send(message: UiMessage) {
  if (webview) webview.postMessage(message)
  else if (import.meta.env.DEV) console.debug('[bridge] ->', message)
}

export function onHostMessage(listener: (message: HostMessage) => void) {
  const handler = (event: MessageEvent) => listener(event.data as HostMessage)
  webview?.addEventListener('message', handler)
  return () => webview?.removeEventListener('message', handler)
}
