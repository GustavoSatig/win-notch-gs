# ---------- COMPILAÇÃO JUNTA DOS ARQUIVOS C# ----------
# Cada Add-Type separado gasta ~250 ms só para subir o compilador: 21 chamadas eram ~5,8 s da abertura do notch.
# Aqui os .cs que viram tipo são compilados numa chamada só (~0,3 s). Cada módulo continua com a sua linha de Add-Type, mas
# só compila o seu .cs se o nome dele não estiver em $script:csBundled (nos testes a lista não existe e cada módulo compila o seu).
# Se a compilação junta falhar (um .cs com erro), $script:csBundled fica vazio e cada módulo compila o seu, como antes:
# um arquivo quebrado derruba só o módulo dele.
# Usa:   Write-NotchLog (notch2.ps1); vem depois do native.cs (Notch2.Native) e antes dos módulos que usam os tipos
# Expõe: $script:csBundled (nomes dos .cs compilados juntos), Initialize-HostTypes
# Regra: todo .cs de tipo compilado por um módulo com Add-Type -TypeDefinition entra nesta lista, e a linha do módulo vem protegida
#        por "if ($script:csBundled -notcontains '<nome>.cs')" (testes/cs-bundle.test.ps1 confere)

# Em ordem alfabética: compilados juntos, a ordem não importa
$CS_BUNDLE = @(
    'apps.cs', 'audio.cs', 'background.cs', 'battery.cs', 'bluetooth.cs', 'claude-desktop.cs', 'claude-usage-cache.cs', 'dock-thumbs.cs',
    'notification-feed.cs',
    'jumplist.cs',
    'dock.cs', 'docker.cs', 'file-search.cs', 'fps.cs', 'gpu.cs', 'monitors.cs', 'notifications.cs', 'osd-keys.cs', 'printer.cs', 'region.cs', 'system.cs', 'taskbar.cs', 'tray-spy.cs', 'tray.cs',
    'system-icons.cs', 'watchers.cs', 'wifi.cs', 'winkey.cs'
)
# A união do que cada arquivo pedia sozinho (WindowsBase: dock, tecla Win e vigias; UI Automation: Claude Desktop; Web.Extensions: cache de uso)
$CS_BUNDLE_REFS = @('WindowsBase', 'UIAutomationClient', 'UIAutomationTypes', 'System.Web.Extensions')
$CS_BUNDLE_REFS += 'System.Xml'   # notification-feed.cs: XmlReader do texto dos toasts
$CS_BUNDLE += 'phone-inbox.cs'   # link e arquivo mandados pelo celular: cópia em segundo plano e marca da internet (phone-inbox.ps1)
$CS_BUNDLE += 'quick-settings.cs'   # modo avião e projetar a tela (quick-settings.ps1)
$CS_BUNDLE += 'running-apps.cs'   # apps abertos do celular: processos sem handle e janelas (remote-apps.ps1)
$CS_BUNDLE += 'mic-key.cs'   # atalho do mudo do microfone: RegisterHotKey numa janela de mensagens (mic.ps1)
$CS_BUNDLE += 'wallpaper.cs'   # papel de parede da tela do notch pelo IDesktopWallpaper: o vidro fosco (wallpaper.ps1)
$CS_BUNDLE += 'vpn.cs'   # linha de comando do openvpn.exe: qual perfil está ligado (vpn.ps1, leitura B)
$CS_BUNDLE += 'browser-tabs.cs'   # abas do Opera GX na prévia do dock: leitura e troca de aba pela UI Automation (browser-tabs.ps1)
$CS_BUNDLE_REFS += 'System.Data'   # file-search.cs: OleDb do índice do Windows
$CS_BUNDLE += 'screenshots.cs'   # vigia da pasta de prints: o print novo vira cartão (screenshots.ps1)
$CS_BUNDLE_REFS += 'System.Drawing'   # screenshots.cs: miniatura do print
$CS_BUNDLE += 'session-watch.cs'   # tela bloqueada e tela apagada numa janela de mensagens própria: o nível away do sono (sleep.ps1)
$CS_BUNDLE += 'app-actions.cs'   # menu do botão direito dos apps: programa do atalho e abrir como administrador (apps.ps1)

$script:csBundled = @()

function Initialize-HostTypes {
    $script:csBundled = @()
    try {
        $paths = @($CS_BUNDLE | ForEach-Object { Join-Path $PSScriptRoot $_ })
        Add-Type -Path $paths -ReferencedAssemblies $CS_BUNDLE_REFS
        $script:csBundled = @($CS_BUNDLE)
    } catch {
        $first = ([string]$_.Exception.Message -split "`n")[0]
        Write-NotchLog "Tipos do host: compilação junta falhou ($($first.Substring(0, [Math]::Min(160, $first.Length)))); compilando um por um"
    }
}
Initialize-HostTypes
