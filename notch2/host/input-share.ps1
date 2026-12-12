# ---------- TOUCHPAD E TECLADO DO CELULAR (lado do host) ----------
# O celular vira touchpad e teclado do PC, SEM ver a tela (para usar o note de longe, ex.: vídeo em tela cheia). Quem autoriza é o host: ele grava
# <dados>\celular\entrada.ativa e a ponte só abre o injetor (phone\entrada.ps1) enquanto esse arquivo for válido; para cortar, o host apaga o arquivo.
# Regras: precisa do ajuste "Usar o celular como touchpad e teclado" (celular.touchpad, desligado por padrão) e de uma sessão pedida pelo celular
# (API input.start); 10 min por sessão (continuar = sessão nova com aviso novo); no máximo 6 sessões a cada 10 min; recusa e corta no Modo Jogo e com
# anti-cheat rodando (FACEIT, GCAC). Tela cheia NÃO corta (é o caso do vídeo): o notch some nela e o aviso volta ao sair. O aviso "Controle pelo celular"
# fica no notch o tempo todo, com Parar. O injetor ainda corta sozinho se o mouse ou o teclado do PC mexerem, com 60 s sem comando e com o PC bloqueado ele recusa.
# entrada.ativa (só o host escreve, .tmp e rename): { v: 1, sessao: <16 hex>, inicio: ISO, ate: ISO, modo: "touchpad" }; apagado no fim por qualquer motivo.
# Mensagens: inputShare { on, until? } (H->U, só quando muda); inputShareStop {} (U->H). Contrato: CONTRATOS.md §2.11, §3.1 e §9.
# API: input.start, input.stop (Invoke-InputApi, chamado por api.ps1). Log: "Toque: sessão aberta (celular)", "Toque: encerrada (<motivo>)"; nunca texto digitado nem teclas
# Usa: $DATA, $ANTICHEATS (fps.ps1), $script:uiReady, $script:gameOn, $script:notchSettings, Send-ToUi, Write-NotchLog

$INPUT_DIR            = Join-Path $DATA 'celular'
$INPUT_FILE           = Join-Path $INPUT_DIR 'entrada.ativa'
$INPUT_SESSION_S      = 600     # duração de uma sessão
$INPUT_RATE_MAX       = 6       # sessões abertas...
$INPUT_RATE_WINDOW_S  = 600     # ... a cada tantos segundos
$INPUT_ANTICHEAT_S    = 5       # confere o anti-cheat a cada tantos segundos

$script:inputSession   = $null                                              # @{ id; start (DateTime UTC); until (DateTime UTC) } ou $null
$script:inputStamps    = New-Object System.Collections.Generic.List[double]   # instantes (s) das últimas sessões abertas
$script:inputLastAnti  = 0.0                                                # instante (s) da última conferência de anti-cheat
$script:inputSent      = ''                                                 # última mensagem mandada à interface (só manda quando muda)

# Leituras e relógios trocáveis (os testes passam falsos)
$script:INPUT_CLOCK     = { [DateTime]::UtcNow }
$script:INPUT_MONO      = { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }
$script:INPUT_ANTICHEAT = { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) }

# ---------- funções puras ----------

function Format-InputTime([DateTime]$utc) { $utc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }

# Instante UTC -> milissegundos desde 1970 (o que a interface espera em `until`)
function ConvertTo-InputMs([DateTime]$utc) { ([DateTimeOffset]$utc.ToUniversalTime()).ToUnixTimeMilliseconds() }

# Conteúdo do entrada.ativa
function New-InputFileText($session) {
    @{ v = 1; sessao = [string]$session.id; inicio = (Format-InputTime $session.start); ate = (Format-InputTime $session.until); modo = 'touchpad' } | ConvertTo-Json -Compress
}

# Limitador: no máximo $INPUT_RATE_MAX sessões em $INPUT_RATE_WINDOW_S segundos. Aceitar grava o instante; recusar não grava
function Test-InputRate($stamps, [double]$nowS) {
    while ($stamps.Count -gt 0 -and $stamps[0] -le ($nowS - $INPUT_RATE_WINDOW_S)) { $stamps.RemoveAt(0) }
    if ($stamps.Count -ge $INPUT_RATE_MAX) { return $false }
    $stamps.Add($nowS)
    $true
}

# O ajuste "Usar o celular como touchpad e teclado" (celular.touchpad) está ligado? Desligado por padrão
function Test-InputShareEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.celular -and [bool]$s.celular.touchpad)
}

# Tem uma sessão aberta?
function Test-InputShareOn { [bool]$script:inputSession }

# ---------- arquivo ----------

# Grava o entrada.ativa inteiro de uma vez (.tmp e rename: o injetor nunca lê pela metade)
function Write-InputFile($session) {
    $null = [IO.Directory]::CreateDirectory($INPUT_DIR)
    $tmp = "$INPUT_FILE.tmp"
    [IO.File]::WriteAllText($tmp, (New-InputFileText $session), (New-Object Text.UTF8Encoding $false))
    if ([IO.File]::Exists($INPUT_FILE)) { [IO.File]::Delete($INPUT_FILE) }
    [IO.File]::Move($tmp, $INPUT_FILE)
}

# Apaga o entrada.ativa (e um .tmp esquecido). Devolve $false se não deu para apagar
function Remove-InputFile {
    $ok = $true
    foreach ($f in $INPUT_FILE, "$INPUT_FILE.tmp") {
        try { if ([IO.File]::Exists($f)) { [IO.File]::Delete($f) } } catch { $ok = $false; Write-NotchLog "Toque (apagar): $($_.Exception.GetType().Name)" }
    }
    $ok
}

# ---------- interface ----------

# Mensagem inputShare para a interface (só quando muda, ou com -Force)
function Send-InputShare([switch]$Force) {
    if (-not $script:uiReady) { return }
    $session = $script:inputSession
    $message = if ($session) { @{ type = 'inputShare'; on = $true; until = (ConvertTo-InputMs $session.until) } } else { @{ type = 'inputShare'; on = $false } }
    $json = $message | ConvertTo-Json -Compress
    if (-not $Force -and $json -eq $script:inputSent) { return }
    $script:inputSent = $json
    Send-ToUi $message
}

# ---------- sessão ----------

# Abre a sessão (ou troca por uma nova, com aviso novo). Devolve @{ ok; erro; resultado } (erro: modulo, falhou, jogo, limite); resultado = @{ sessao; ate }
function Start-InputShare([string]$origin = 'celular') {
    if (-not (Test-InputShareEnabled)) { return @{ ok = $false; erro = 'modulo'; resultado = $null } }
    if (-not $script:uiReady) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }                # sem a interface não há aviso: não controla
    if ($script:gameOn) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }                        # tela cheia vale (vídeo); Modo Jogo não
    if (& $script:INPUT_ANTICHEAT) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    $nowS = [double](& $script:INPUT_MONO)
    if (-not (Test-InputRate $script:inputStamps $nowS)) { return @{ ok = $false; erro = 'limite'; resultado = $null } }
    $now = [DateTime](& $script:INPUT_CLOCK)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $bytes = New-Object byte[] 8; $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $session = @{ id = (($bytes | ForEach-Object { $_.ToString('x2') }) -join ''); start = $now; until = $now.AddSeconds($INPUT_SESSION_S) }
    try { Write-InputFile $session } catch {
        Write-NotchLog "Toque (gravar): $($_.Exception.GetType().Name)"
        [void](Remove-InputFile)
        return @{ ok = $false; erro = 'falhou'; resultado = $null }
    }
    $script:inputSession = $session
    $script:inputLastAnti = $nowS
    $script:inputTimer.Start()
    Write-NotchLog "Toque: sessão aberta ($origin)"
    Send-InputShare
    @{ ok = $true; erro = $null; resultado = @{ sessao = $session.id; ate = (Format-InputTime $session.until) } }
}

# Encerra a sessão por qualquer motivo (texto curto fixo, vai ao log): apaga o entrada.ativa, para o timer e avisa a interface
function Stop-InputShare([string]$reason = 'fim') {
    $had = [bool]$script:inputSession
    $script:inputSession = $null
    try { $script:inputTimer.Stop() } catch {}
    $removed = Remove-InputFile
    if ($had) { Write-NotchLog "Toque: encerrada ($reason)$(if (-not $removed) { ' - não consegui apagar o entrada.ativa' })" }
    Send-InputShare
}

# Uma volta do timer (1 s): prazo, Modo Jogo, ajuste desligado, arquivo apagado por fora e, a cada 5 s, o anti-cheat
function Update-InputShare {
    $session = $script:inputSession
    if (-not $session) { $script:inputTimer.Stop(); return }
    try {
        if (([DateTime](& $script:INPUT_CLOCK)) -ge $session.until) { Stop-InputShare 'prazo'; return }
        if ($script:gameOn) { Stop-InputShare 'jogo'; return }
        if (-not (Test-InputShareEnabled)) { Stop-InputShare 'ajuste'; return }
        if (-not [IO.File]::Exists($INPUT_FILE)) { Stop-InputShare 'mouse ou teclado do PC'; return }   # o injetor apaga o entrada.ativa quando o PC é mexido (ou alguém apagou por fora)
        $nowS = [double](& $script:INPUT_MONO)
        if (($nowS - $script:inputLastAnti) -ge $INPUT_ANTICHEAT_S -or $nowS -lt $script:inputLastAnti) {
            $script:inputLastAnti = $nowS
            if (& $script:INPUT_ANTICHEAT) { Stop-InputShare 'anticheat'; return }
        }
    } catch { Write-NotchLog "Toque (volta): $($_.Exception.GetType().Name)"; Stop-InputShare 'erro' }
}

# Chamado pela API local (api.ps1): ação já validada -> @{ ok; erro; resultado }
function Invoke-InputApi([string]$action) {
    switch -CaseSensitive ($action) {
        'input.start' { return Start-InputShare 'celular' }
        'input.stop'  { Stop-InputShare 'celular'; return @{ ok = $true; erro = $null; resultado = $null } }
    }
    @{ ok = $false; erro = 'acao'; resultado = $null }
}

# inputShareStop { } (U->H): o botão Parar do notch
function Invoke-InputShareAction($msg) {
    if ([string]$msg.type -eq 'inputShareStop') { Stop-InputShare 'notch' }
}

$script:inputTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:inputTimer.Interval = [TimeSpan]::FromSeconds(1)
$script:inputTimer.Add_Tick({ Update-InputShare })

# O notch recém-aberto não tem sessão: um entrada.ativa esquecido (queda do host) não pode autorizar nada
[void](Remove-InputFile)
