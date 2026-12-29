# ---------- ÁREAS DE TRABALHO VIRTUAIS ----------
# Mostra em qual área de trabalho do Windows você está ("2/3") e troca para a anterior ou a próxima com um clique. Com uma área só, nada aparece.
# - Leitura: do registro (HKCU\...\Explorer\VirtualDesktops), valores VirtualDesktopIDs (16 bytes por área) e CurrentVirtualDesktop (a atual). Sem os valores = uma área.
#   Nunca conta as subchaves de Desktops (sobram GUIDs antigos). Um vigia de registro (ConsentWatch, system-icons.cs) avisa quando muda: sem polling.
# - Troca: Ctrl+Win+seta (winkey.cs, Hook.StepDesktop; o gancho de teclado ignora o que o próprio notch injeta). Nunca usa a API interna do Windows (muda por versão).
# - Bloqueio: com anti-cheat aberto, Modo Jogo ou tela cheia a interface mostra só o número, e o host não injeta nenhuma tecla (confere de novo no clique,
#   inclusive os processos de anti-cheat na hora, porque a vigia só olha a cada 5 s). Também não injeta com Shift, Ctrl, Alt ou Win apertado de verdade.
# - O número é sempre o que o host leu: a interface não adianta a mudança.
# - Privacidade: o nome da área só vai para a tela (dica do mouse). O log nunca recebe nome, GUID nem a quantidade de áreas: só texto fixo e o tipo da exceção.
# Mensagens da interface:   virtualDesktopStep { dir: 'prev' | 'next' }   outro valor é ignorado; não há resposta própria (se trocou, chega virtualDesktops)
# Mensagens para a interface: virtualDesktops { index, count, name, blocked }   (uma área só ou leitura ruim: 0, 0, null, null; blocked: 'anticheat' | 'game' | 'fullscreen' | null)
#                             enviada no ready e depois só quando algum campo muda; troca recusada por bloqueio reenvia o estado
# Usa:   Get-WindowsViewBlockNow, Request-WindowsView (windows-view.ps1), Set-KeyboardMode (window.ps1), $ANTICHEATS (fps.ps1), Send-ToUi, Write-NotchLog, $win, $script:uiReady,
#        tipos Notch2.WinKey.Hook (winkey.cs) e Notch2.SysIcons.ConsentWatch (system-icons.cs)
# Expõe: Test-VirtualDesktopsAvailable, ConvertFrom-DesktopIds, ConvertTo-DesktopName, Send-VirtualDesktops, Sync-VirtualDesktops, Invoke-VirtualDesktopStep, Stop-VirtualDesktops
# Teste: $script:VDESK_READER, $script:VDESK_STEPPER e $script:VDESK_ANTICHEAT trocam a leitura, a injeção e a procura do anti-cheat (o teste nunca injeta tecla nem escreve no registro)

$VDESK_KEY      = 'Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops'   # dentro de HKCU
$VDESK_NAME_MAX = 40                                                                      # caracteres do nome que vão para a interface
$VDESK_DIRS     = 'prev', 'next'

# Lê o registro: @{ index; count; name } (nome ainda sem limpar). Uma área só ou leitura incoerente = 0, 0, $null
$script:VDESK_READER = {
    $result = @{ index = 0; count = 0; name = $null }
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($VDESK_KEY, $false)
    if (-not $key) { return $result }
    try {
        $ids = $key.GetValue('VirtualDesktopIDs')
        $current = $key.GetValue('CurrentVirtualDesktop')
        if ($ids -isnot [byte[]]) { $ids = $null }
        if ($current -isnot [byte[]]) { $current = $null }
        $found = ConvertFrom-DesktopIds $ids $current
        $result.index = $found.index; $result.count = $found.count
        if ($found.guid) {
            $sub = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($VDESK_KEY + '\Desktops\' + $found.guid, $false)
            if ($sub) { try { $result.name = $sub.GetValue('Name') } finally { $sub.Close() } }
        }
    } finally { $key.Close() }
    $result
}
$script:VDESK_STEPPER   = { param([bool]$right) [Notch2.WinKey.Hook]::StepDesktop($right) }
$script:VDESK_ANTICHEAT = { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) }

$script:vdeskWatch   = $null    # vigia do registro
$script:vdeskSig     = $null    # assinatura do último estado mandado
$script:vdeskIndex   = -1       # área e total do último envio (mudou = a grade de janelas relê)
$script:vdeskCount   = -1
$script:vdeskReadErr = ''       # tipo da última exceção de leitura logada (não repete a mesma)

# ---------- Funções puras ----------

# VirtualDesktopIDs (16 bytes por área) e CurrentVirtualDesktop (16 bytes) -> @{ index (a partir de 1); count; guid ('{...}' da atual) }.
# Vazio, tamanho que não é múltiplo de 16, atual com outro tamanho, atual fora da lista ou só uma área = 0, 0, $null
function ConvertFrom-DesktopIds([byte[]]$ids, [byte[]]$current) {
    $none = @{ index = 0; count = 0; guid = $null }
    if (-not $ids -or -not $current) { return $none }
    if (($ids.Length % 16) -ne 0 -or $current.Length -ne 16) { return $none }
    $count = [int]($ids.Length / 16)
    if ($count -lt 2) { return $none }
    $wanted = [BitConverter]::ToString($current)
    for ($i = 0; $i -lt $count; $i++) {
        if ([BitConverter]::ToString($ids, $i * 16, 16) -ceq $wanted) {
            return @{ index = $i + 1; count = $count; guid = ([guid]::new($current)).ToString('B') }
        }
    }
    $none
}

# Nome da área para a dica: sem caracteres de controle, cortado em 40; vazio ou não texto = $null
function ConvertTo-DesktopName($raw) {
    if ($raw -isnot [string]) { return $null }
    $text = ([regex]::Replace($raw, '\p{Cc}', '')).Trim()
    if ($text.Length -gt $VDESK_NAME_MAX) {
        $cut = $VDESK_NAME_MAX
        if ([char]::IsHighSurrogate($text[$cut - 1])) { $cut-- }   # não parte um par substituto ao meio
        $text = $text.Substring(0, $cut).TrimEnd()
    }
    if ($text) { $text } else { $null }
}

# ---------- Leitura e envio ----------

# A troca de área existe nesta máquina? (o tipo de teclado com StepDesktop, o vigia de registro e a chave)
function Test-VirtualDesktopsAvailable {
    if (-not ('Notch2.SysIcons.ConsentWatch' -as [type])) { return $false }
    $hook = 'Notch2.WinKey.Hook' -as [type]
    if (-not $hook -or -not $hook.GetMethod('StepDesktop')) { return $false }
    [bool](Test-Path ('HKCU:\' + $VDESK_KEY))
}

# Estado de agora, sem o bloqueio: @{ index; count; name }. Erro de leitura = 0, 0, $null (o controle some)
function Get-VirtualDesktopsState {
    $state = @{ index = 0; count = 0; name = $null }
    try {
        $raw = & $script:VDESK_READER
        $count = [int]$raw.count; $index = [int]$raw.index
        if ($count -ge 2 -and $index -ge 1 -and $index -le $count) {
            $state.index = $index; $state.count = $count
            $state.name = ConvertTo-DesktopName $raw.name
        }
        $script:vdeskReadErr = ''
    } catch {
        $type = $_.Exception.GetType().Name
        if ($type -ne $script:vdeskReadErr) { $script:vdeskReadErr = $type; Write-NotchLog "Áreas de trabalho (ler): $type" }
    }
    $state
}

# Por que não dá para trocar agora: 'anticheat' | 'game' | 'fullscreen' | $null. $Deep também procura os processos de anti-cheat na hora (no clique)
function Get-VirtualDesktopsBlock([switch]$Deep) {
    $block = $null
    try { $block = Get-WindowsViewBlockNow } catch { Write-NotchLog "Áreas de trabalho (bloqueio): $($_.Exception.GetType().Name)" }
    if (-not $block -and $Deep) {
        try { if (& $script:VDESK_ANTICHEAT) { $block = 'anticheat' } } catch { $block = 'anticheat' }   # sem conseguir olhar, trata como aberto: nunca injeta na dúvida
    }
    if ($block) { [string]$block } else { $null }
}

# Manda virtualDesktops se algo mudou (-Force manda sempre). Mudou de área: a grade de janelas (só lista a área atual) relê
function Send-VirtualDesktops([switch]$Force) {
    if (-not $Force -and -not $script:uiReady) { return }
    $state = Get-VirtualDesktopsState
    $index = [int]$state.index; $count = [int]$state.count
    $name = $state.name
    $blocked = $null
    if ($count -ge 2) { $blocked = Get-VirtualDesktopsBlock }
    $sig = "$index|$count|$name|$blocked"
    $moved = ($index -ne $script:vdeskIndex -or $count -ne $script:vdeskCount)
    $script:vdeskIndex = $index; $script:vdeskCount = $count
    if ($moved -and $count -ge 2 -and (Get-Command Request-WindowsView -ErrorAction SilentlyContinue)) { Request-WindowsView }
    if (-not $Force -and $null -ne $script:vdeskSig -and $sig -ceq $script:vdeskSig) { return }
    $script:vdeskSig = $sig
    Send-ToUi @{ type = 'virtualDesktops'; index = $index; count = $count; name = $name; blocked = $blocked }
}

# Cria o vigia do registro (se ainda não existe) e manda o estado se mudou. Chamado a cada Update-ScreenState; não faz nada antes da interface
function Sync-VirtualDesktops {
    if (-not $script:uiReady) { return }
    if (-not $script:vdeskWatch -and $win -and ('Notch2.SysIcons.ConsentWatch' -as [type])) {
        try {
            $watch = New-Object Notch2.SysIcons.ConsentWatch($win.Dispatcher, [Action]{ try { Send-VirtualDesktops } catch { Write-NotchLog "Áreas de trabalho: $($_.Exception.GetType().Name)" } }, [string[]]@($VDESK_KEY))
            if ($watch.Watching) { $script:vdeskWatch = $watch } else { $watch.Dispose() }   # chave ainda não existe: tenta no próximo
        } catch { Write-NotchLog "Áreas de trabalho (vigia): $($_.Exception.GetType().Name)" }
    }
    Send-VirtualDesktops
}

# ---------- Troca ----------

# Um passo para a área anterior ('prev') ou a próxima ('next'). Qualquer dúvida = não injeta
function Invoke-VirtualDesktopStep([string]$dir) {
    if ($dir -cnotin $VDESK_DIRS) { return }
    $block = Get-VirtualDesktopsBlock -Deep
    if ($block) {
        Write-NotchLog "Áreas de trabalho: troca recusada ($block)"
        Send-VirtualDesktops -Force
        return
    }
    $state = Get-VirtualDesktopsState
    if ($state.count -lt 2) { return }
    if ($dir -ceq 'prev' -and $state.index -le 1) { return }
    if ($dir -ceq 'next' -and $state.index -ge $state.count) { return }
    Set-KeyboardMode $false -NoRestore   # sem isto o notch poderia devolver o foco a uma janela da área antiga e puxar o Windows de volta
    try {
        if (-not [bool](& $script:VDESK_STEPPER ($dir -ceq 'next'))) { Write-NotchLog 'Áreas de trabalho: o Windows não aceitou a troca' }
    } catch { Write-NotchLog "Áreas de trabalho (trocar): $($_.Exception.GetType().Name)" }
}

function Stop-VirtualDesktops {
    if ($script:vdeskWatch) { try { $script:vdeskWatch.Dispose() } catch {} }
    $script:vdeskWatch = $null
}

if ($win) {
    $win.Add_Closed({ try { Stop-VirtualDesktops } catch {} })
}
