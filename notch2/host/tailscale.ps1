# ---------- TAILSCALE (ligar e desligar pelo notch) ----------
# Chave no notch (Configurações rápidas da aba Note e Ajustes › Celular) que liga e desliga o Tailscale como o usuário, sem admin
# (a CLI fala com o serviço pela LocalAPI, o mesmo caminho do ícone da bandeja). Só existe se o tailscale.exe existir (capacidade tailscale).
# Ligar  = "tailscale set --accept-dns=false" e depois "tailscale up" sem flags (up com flag revalida todas as preferências; sem flag só reconecta).
#          --accept-dns=false preserva o DNS da máquina (VPNs da empresa e de clientes).
# Desligar = "tailscale down" (fica gravado entre reinícios).
# Só estas quatro linhas de comando existem ($TS_ARGS, lista fixa, sem shell): nada de exit node, rotas, advertise, Funnel, serve, firewall, reset nem login.
# Estado = só o BackendState de "status --json" (Running, Stopped, NeedsLogin...). O resto da saída (IPs, e-mail, nomes de máquina) nunca é guardado,
# mostrado nem gravado em log; a saída de erro só é comparada com padrões fixos.
# Um comando por vez, 20 s de limite (encerra só a CLI). Com NeedsLogin não roda "up": o notch só orienta a entrar uma vez pelo app do Tailscale.
# Os comandos rodam sem travar a janela: um timer de 200 ms acompanha o processo.
# Mensagens: tailscaleWatch { on } | tailscaleSet { on, delayMs?, origin? } (U->H); tailscale { available, state, reason } (H->U). Contrato: CONTRATOS.md §2.11
# Usa: $DATA, Send-ToUi, Write-NotchLog (notch2.ps1), Send-PhoneRequest e Test-PhoneRunning (phone.ps1; opcionais), Test-Capability (capabilities.ps1)

$TS_TIMEOUT_MS   = 20000    # um comando da CLI que passa disto é encerrado (reason timeout)
$TS_WATCH_MS     = 5000     # leitura com a tela à mostra
$TS_FAST_MS      = 1000     # depois de uma ação: leitura a cada 1 s...
$TS_FAST_FOR_MS  = 10000    # ... por até 10 s
$TS_DELAY_MAX_MS = 3000     # espera máxima do pedido que vem com delayMs (a ponte do celular responde antes de desligar)
$TS_ARGS = @{               # linhas de comando permitidas (tipo do passo -> argumentos)
    status = @('status', '--json')
    prefs  = @('set', '--accept-dns=false')
    up     = @('up')
    down   = @('down')
}
$TS_STATE_PATTERN  = '"BackendState"\s*:\s*"([A-Za-z]+)"'
$TS_OTHER_USER     = 'another user|access denied|permission denied'   # texto de erro da CLI quando outro usuário do Windows controla o Tailscale
$TS_FLAGS_REFUSED  = 'non-default flags|without mentioning all'        # "up" recusado porque há preferência fora do padrão

$script:tsJob          = $null     # passo em andamento: @{ kind; job; started }
$script:tsPlan         = @()       # passos que faltam depois do atual
$script:tsPlanOn       = $null     # o que o plano faz: $true liga, $false desliga, $null só lê
$script:tsFailReason   = $null     # motivo de um passo que falhou (vale quando o plano acaba)
$script:tsOrigin       = 'notch'
$script:tsState        = 'error'
$script:tsReason       = $null
$script:tsStateSeen    = ''        # último estado registrado no log
$script:tsLastJson     = ''
$script:tsWatching     = $false
$script:tsLastRead     = [DateTime]::MinValue
$script:tsEverRead     = $false    # já houve uma leitura (até lá a interface mostra "Lendo…", não "Sem resposta")
$script:tsFastUntil    = [DateTime]::MinValue
$script:tsDelayTimer   = $null
$script:tsDelayOn      = $false   # o que o pedido com espera vai fazer quando o timer disparar
$script:tsDelayOrigin  = 'notch'

# tailscale.exe no PATH ou na pasta padrão do instalador ($null = não achou)
function Find-TailscaleExe {
    foreach ($dir in ($env:PATH -split ';')) {
        try {
            $dir = $dir.Trim().Trim('"')
            if ($dir) { $file = Join-Path $dir 'tailscale.exe'; if ([IO.File]::Exists($file)) { return $file } }
        } catch {}
    }
    if ($env:ProgramFiles) { $file = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'; if ([IO.File]::Exists($file)) { return $file } }
    $null
}

# A capacidade tailscale
function Test-TailscaleAvailable { [bool](Find-TailscaleExe) }

# ----- funções puras -----

# Saída de "status --json" -> estado da interface. Só o BackendState é lido; o resto do texto é ignorado
function ConvertTo-TailscaleState([string]$json) {
    $m = [regex]::Match($json, $TS_STATE_PATTERN)
    if (-not $m.Success) { return 'error' }
    switch -CaseSensitive ($m.Groups[1].Value) {
        'Running'          { return 'running' }
        'Stopped'          { return 'stopped' }
        'NeedsLogin'       { return 'needsLogin' }
        'NeedsMachineAuth' { return 'needsLogin' }
        'Starting'         { return 'starting' }
    }
    'error'
}

# Resultado de um comando que não deu certo -> motivo para a interface (otherUser | timeout | failed)
function ConvertTo-TailscaleReason($result) {
    if ($result.timedOut) { return 'timeout' }
    if ([string]$result.stderr -match $TS_OTHER_USER -or [string]$result.stdout -match $TS_OTHER_USER) { return 'otherUser' }
    'failed'
}

# Mensagem tailscale para a interface
function Get-TailscaleMessage {
    if (-not (Test-Capability 'tailscale')) { return @{ type = 'tailscale'; available = $false; state = 'error'; reason = $null } }
    if ($script:tsJob -or $script:tsPlan.Count -gt 0) { return @{ type = 'tailscale'; available = $true; state = 'busy'; reason = $null } }
    if (-not $script:tsEverRead) { return @{ type = 'tailscale'; available = $false; state = 'error'; reason = $null } }
    @{ type = 'tailscale'; available = $true; state = $script:tsState; reason = $script:tsReason }
}

# Manda a mensagem (só quando mudou, ou com -Force)
function Send-Tailscale([switch]$Force) {
    if (-not $script:uiReady) { return }
    $message = Get-TailscaleMessage
    $json = $message | ConvertTo-Json -Compress
    if (-not $Force -and $json -eq $script:tsLastJson) { return }
    $script:tsLastJson = $json
    Send-ToUi $message
}

# ----- execução da CLI -----

# Quem roda a CLI de verdade (os testes trocam por um falso: nunca ligar nem desligar o Tailscale em teste).
# Recebe o caminho do exe e a lista de argumentos; devolve @{ Poll; Kill }: Poll = $null enquanto roda, depois @{ exitCode; stdout; stderr }
$script:TS_RUNNER = {
    param([string]$exe, [string[]]$cmdArgs)
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $exe
    $psi.Arguments = ($cmdArgs -join ' ')   # lista fixa ($TS_ARGS): sem espaço, sem aspas, nada de fora
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    $proc = [Diagnostics.Process]::Start($psi)
    $out = $proc.StandardOutput.ReadToEndAsync()
    $err = $proc.StandardError.ReadToEndAsync()
    @{
        Poll = { if (-not $proc.HasExited) { return $null }; $proc.WaitForExit(); @{ exitCode = $proc.ExitCode; stdout = [string]$out.Result; stderr = [string]$err.Result } }.GetNewClosure()
        Kill = { try { if (-not $proc.HasExited) { $proc.Kill() } } catch {}; try { $proc.Dispose() } catch {} }.GetNewClosure()
    }
}

# Acompanha o passo em andamento (200 ms)
$script:tsPoll = New-Object System.Windows.Threading.DispatcherTimer
$script:tsPoll.Interval = [TimeSpan]::FromMilliseconds(200)
$script:tsPoll.Add_Tick({ Step-Tailscale })

# Começa um passo da lista fixa. Devolve $false se não deu para começar
function Start-TailscaleStep([string]$kind) {
    $exe = Find-TailscaleExe
    $argKind = $(if ($kind -eq 'check') { 'status' } else { $kind })   # 'check' é a leitura que antecede o ligar
    if (-not $exe -or -not $TS_ARGS.ContainsKey($argKind)) { Complete-TailscaleStep $kind @{ exitCode = -1; stdout = ''; stderr = ''; timedOut = $false; failed = $true }; return }
    try {
        $job = & $script:TS_RUNNER $exe ([string[]]$TS_ARGS[$argKind])
        $script:tsJob = @{ kind = $kind; job = $job; started = [DateTime]::UtcNow }
        $script:tsPoll.Start()
    } catch {
        Write-NotchLog "Tailscale ($kind): $($_.Exception.GetType().Name)"
        $script:tsJob = $null
        Complete-TailscaleStep $kind @{ exitCode = -1; stdout = ''; stderr = ''; timedOut = $false; failed = $true }
    }
}

# Passo terminou (ou estourou o tempo)
function Step-Tailscale {
    $step = $script:tsJob
    if (-not $step) { $script:tsPoll.Stop(); return }
    $result = $null
    try { $result = & $step.job.Poll } catch { $result = @{ exitCode = -1; stdout = ''; stderr = ''; failed = $true } }
    if ($null -eq $result) {
        if (([DateTime]::UtcNow - $step.started).TotalMilliseconds -lt $TS_TIMEOUT_MS) { return }
        try { & $step.job.Kill } catch {}   # encerra só a CLI
        $result = @{ exitCode = -1; stdout = ''; stderr = ''; timedOut = $true }
    }
    $script:tsPoll.Stop()
    $script:tsJob = $null
    Complete-TailscaleStep ([string]$step.kind) $result
}

# Próximo passo do plano, ou o fim dele
function Next-TailscaleStep {
    if ($script:tsPlan.Count -eq 0) { Complete-TailscalePlan; return }
    $kind = [string]$script:tsPlan[0]
    $script:tsPlan = @($script:tsPlan | Select-Object -Skip 1)
    Start-TailscaleStep $kind
}

# Plano acabou: grava o estado final e avisa a ponte para reler
function Complete-TailscalePlan {
    $wasAction = ($null -ne $script:tsPlanOn)
    $script:tsPlanOn = $null
    if ($script:tsFailReason) { $script:tsReason = $script:tsFailReason }
    $script:tsFailReason = $null
    if ($script:tsState -ne $script:tsStateSeen) { Write-NotchLog "Tailscale: estado $($script:tsState)"; $script:tsStateSeen = $script:tsState }
    if ($wasAction) {
        $script:tsFastUntil = [DateTime]::UtcNow.AddMilliseconds($TS_FAST_FOR_MS)
        if ((Get-Command Test-PhoneRunning -ErrorAction SilentlyContinue) -and (Test-PhoneRunning)) { Send-PhoneRequest @{ action = 'tailscale-refresh' } }   # a ponte relê o Tailscale na hora
    }
    Send-Tailscale
}

# Resultado de um passo -> estado e próximo passo
function Complete-TailscaleStep([string]$kind, $result) {
    $ok = (-not $result.timedOut) -and (-not $result.failed) -and ([int]$result.exitCode -eq 0)
    switch ($kind) {
        { $_ -in 'status', 'check' } {
            $script:tsLastRead = [DateTime]::UtcNow
            $script:tsEverRead = $true
            if ($ok) { $script:tsState = ConvertTo-TailscaleState ([string]$result.stdout); $script:tsReason = $null }
            else { $script:tsState = 'error'; $script:tsReason = ConvertTo-TailscaleReason $result }
            $result = $null   # a saída inteira (IPs, e-mail, nomes) é descartada aqui
            # Conferência antes de ligar: já ligado, sem login ou erro = nada a fazer; parado ou iniciando = segue com set e up
            if ($kind -eq 'check' -and $script:tsState -in 'stopped', 'starting') { Next-TailscaleStep; return }
            if ($kind -eq 'check') { $script:tsPlan = @() }
        }
        'prefs' { if (-not $ok) { $script:tsFailReason = ConvertTo-TailscaleReason $result; $script:tsPlan = @('status') } }
        'up' {
            if (-not $ok) {
                if ([string]$result.stderr -match $TS_FLAGS_REFUSED -or [string]$result.stdout -match $TS_FLAGS_REFUSED) { Write-NotchLog 'Tailscale: up recusado (flags)'; $script:tsFailReason = 'failed' }
                else { $script:tsFailReason = ConvertTo-TailscaleReason $result }
                $script:tsPlan = @('status')
            }
        }
        'down' { if (-not $ok) { $script:tsFailReason = ConvertTo-TailscaleReason $result; $script:tsPlan = @('status') } }
    }
    Next-TailscaleStep
}

# ----- ações -----

# Lê o estado agora (sem plano)
function Start-TailscaleRead {
    if ($script:tsJob -or $script:tsPlan.Count -gt 0) { return }
    $script:tsPlanOn = $null
    $script:tsPlan = @()
    Start-TailscaleStep 'status'
}

# Liga ou desliga. Um de cada vez: pedido com algo em andamento é ignorado
function Start-TailscaleSet([bool]$on, [string]$origin) {
    if (-not (Test-Capability 'tailscale')) { return }
    if ($script:tsJob -or $script:tsPlan.Count -gt 0) { return }
    $script:tsOrigin = $origin
    $script:tsPlanOn = $on
    $script:tsFailReason = $null
    Write-NotchLog "Tailscale: $(if ($on) { 'ligar' } else { 'desligar' }) ($origin)"
    if ($on) { $script:tsPlan = @('prefs', 'up', 'status'); Send-Tailscale; Start-TailscaleStep 'check' }   # 'check' decide se segue (parado) ou para (ligado, sem login)
    else { $script:tsPlan = @('status'); Send-Tailscale; Start-TailscaleStep 'down' }
}

# Leitura periódica com a tela à mostra: a cada 5 s, ou a cada 1 s por 10 s depois de uma ação
function Update-Tailscale {
    if (-not $script:tsWatching -or $script:tsJob -or $script:tsPlan.Count -gt 0) { return }
    if (-not (Test-Capability 'tailscale')) { Send-Tailscale; return }
    $now = [DateTime]::UtcNow
    $every = $(if ($now -lt $script:tsFastUntil) { $TS_FAST_MS } else { $TS_WATCH_MS })
    if (($now - $script:tsLastRead).TotalMilliseconds -lt $every - 50) { return }
    Start-TailscaleRead
}

$script:tsWatchTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:tsWatchTimer.Interval = [TimeSpan]::FromSeconds(1)
$script:tsWatchTimer.Add_Tick({ try { Update-Tailscale } catch { Write-NotchLog "Tailscale (ler): $($_.Exception.GetType().Name)" } })

# Parar de vez (janela fechando): encerra só a CLI que estiver rodando
function Stop-Tailscale {
    try { $script:tsWatchTimer.Stop(); $script:tsPoll.Stop() } catch {}
    if ($script:tsDelayTimer) { try { $script:tsDelayTimer.Stop() } catch {}; $script:tsDelayTimer = $null }
    $step = $script:tsJob
    $script:tsJob = $null
    $script:tsPlan = @()
    if ($step) { try { & $step.job.Kill } catch {} }
}

# tailscaleWatch { on } | tailscaleSet { on, delayMs?, origin? }
function Invoke-TailscaleAction($msg) {
    switch ([string]$msg.type) {
        'tailscaleWatch' {
            $script:tsWatching = [bool]$msg.on
            if ($script:tsWatching) {
                if (-not $script:tsWatchTimer.IsEnabled) { $script:tsWatchTimer.Start() }
                $script:tsLastRead = [DateTime]::MinValue
                Send-Tailscale -Force
                Update-Tailscale
            } else { $script:tsWatchTimer.Stop() }
        }
        'tailscaleSet' {
            if ($msg.on -isnot [bool]) { return }
            $origin = $(if ([string]$msg.origin -cmatch '^[a-z0-9-]{1,24}$') { [string]$msg.origin } else { 'notch' })
            $delay = 0
            if ($msg.delayMs -is [ValueType] -and $msg.delayMs -isnot [bool]) { $delay = [int][math]::Max(0.0, [math]::Min([double]$msg.delayMs, [double]$TS_DELAY_MAX_MS)) }
            if ($delay -le 0) { Start-TailscaleSet ([bool]$msg.on) $origin; return }
            # a ponte do celular já respondeu; o "down" sai um instante depois, para a resposta chegar antes de a rede cair
            if ($script:tsDelayTimer) { $script:tsDelayTimer.Stop() }
            $script:tsDelayTimer = New-Object System.Windows.Threading.DispatcherTimer
            $script:tsDelayTimer.Interval = [TimeSpan]::FromMilliseconds($delay)
            $script:tsDelayOn = [bool]$msg.on
            $script:tsDelayOrigin = $origin
            $script:tsDelayTimer.Add_Tick({ $script:tsDelayTimer.Stop(); Start-TailscaleSet $script:tsDelayOn $script:tsDelayOrigin })
            $script:tsDelayTimer.Start()
        }
    }
}
