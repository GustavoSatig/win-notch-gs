# ---------- VER A TELA DO PC PELO CELULAR (lado do host) ----------
# O celular VÊ a tela e, só se o Gustavo deixar, também CONTROLA (mouse e teclado). Quem autoriza é o host: ele grava <dados>\celular\tela.ativa e a
# ponte só abre o capturador (phone\tela.ps1) enquanto esse arquivo for válido; para cortar, o host apaga o arquivo. Nada de imagem vai para o disco.
# Regras: precisa do ajuste "Deixar o celular ver a tela" (celular.verTela, desligado por padrão) e de uma sessão pedida pelo celular
# (API screen.start); 5 min por sessão por padrão, ou 15 / 30 min pelo ajuste celular.minutosTela ("Cada sessão dura"); "Continuar" = screen.renew, que renova
#   o prazo da MESMA sessão (mesmo id, tela e controle), conta no limite e mostra o cartão de novo; no máximo 6 sessões a cada 10 min;
# desligada no Modo Jogo, em tela cheia e com anti-cheat rodando (FACEIT, GCAC); o aviso "Tela vista" fica no notch o tempo todo, com Parar.
# Controle: ajuste próprio "Deixar o celular controlar a tela" (celular.controlarTela, desligado por padrão; só vale com verTela ligado). Toda sessão
#   começa SÓ VENDO; o celular liga o controle com screen.control (valor 1) e o host regrava o tela.ativa com controle: true (o capturador só injeta
#   com isso). O aviso vira "Tela controlada" (chip mais forte). Termina com a sessão (5 min), com screen.control 0, com o ajuste desligado, com Parar
#   no notch, e o capturador ainda corta com Esc no teclado físico e pausa 3 s quando o mouse ou o teclado do PC mexem. Nunca com anti-cheat.
# tela.ativa (só o host escreve, .tmp e rename): { v: 1, sessao: <16 hex>, tela: 0 a 3, inicio: ISO, ate: ISO, controle: true|false }; apagado no fim por
#   qualquer motivo (prazo, Parar no notch, celular parou, jogo, tela cheia, anti-cheat, ajuste desligado, notch fechando, interface caiu, Esc no PC).
# Telas: 0 = a principal; as outras da esquerda para a direita (a mesma ordem do capturador, phone\tela.cs).
# Mensagens: screenShare { on, until?, screen?, control? } (H->U, só quando muda); screenShareStop {} (U->H). Contrato: CONTRATOS.md §2.11, §3.1 e §9.
# API: screen.start (valor 0 a 3), screen.switch (valor 0 a 3), screen.control (valor 0 ou 1), screen.renew, screen.stop; as cinco chegam por Invoke-ScreenApi (api.ps1)
# Log: "Tela: sessão aberta (celular)", "Tela: controle ligado/desligado (<motivo>)", "Tela: encerrada (<motivo>)"; nunca imagem, texto digitado, nome de janela nem de tela
# Usa: $DATA, $ANTICHEATS (fps.ps1), $win, $script:uiReady, $script:gameOn, $script:fullscreen, $script:notchSettings, Send-ToUi, Write-NotchLog,
#      [Notch2.Monitors.Displays] (monitors.cs)

$SCREEN_DIR          = Join-Path $DATA 'celular'
$SCREEN_FILE         = Join-Path $SCREEN_DIR 'tela.ativa'
$SCREEN_SESSION_S    = 300      # duração padrão de uma sessão (o ajuste celular.minutosTela troca por 5, 15 ou 30 min: Get-ScreenSessionSeconds)
$SCREEN_MAX          = 4        # telas aceitas (índices 0 a 3)
$SCREEN_RATE_MAX     = 6        # sessões abertas...
$SCREEN_RATE_WINDOW_S = 600     # ... a cada tantos segundos
$SCREEN_ANTICHEAT_S  = 5        # confere o anti-cheat a cada tantos segundos
$SCREEN_COUNT_KEEP_S = 10       # quanto tempo vale a contagem de telas

$script:screenSession = $null                                              # @{ id; screen; control (bool); start (DateTime UTC); until (DateTime UTC) } ou $null
$script:screenStamps  = New-Object System.Collections.Generic.List[double]   # instantes (s) das últimas sessões abertas
$script:screenLastAnti = 0.0                                               # instante (s) da última conferência de anti-cheat
$script:screenCount   = @{ n = 1; at = -1000.0 }                          # contagem de telas e quando foi lida
$script:screenSent    = ''                                                 # última mensagem mandada à interface (só manda quando muda)

# Leituras e relógios trocáveis (os testes passam falsos)
$script:SCREEN_CLOCK    = { [DateTime]::UtcNow }
$script:SCREEN_MONO     = { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }
$script:SCREEN_MONITORS = { try { @([Notch2.Monitors.Displays]::List()).Count } catch { 1 } }
$script:SCREEN_ANTICHEAT = { [bool](Get-Process -Name $ANTICHEATS -ErrorAction SilentlyContinue) }

# ---------- funções puras ----------

function Format-ScreenTime([DateTime]$utc) { $utc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", [Globalization.CultureInfo]::InvariantCulture) }

# Instante UTC -> milissegundos desde 1970 (o que a interface espera em `until`)
function ConvertTo-ScreenMs([DateTime]$utc) { ([DateTimeOffset]$utc.ToUniversalTime()).ToUnixTimeMilliseconds() }

# Conteúdo do tela.ativa
function New-ScreenFileText($session) {
    @{ v = 1; sessao = [string]$session.id; tela = [int]$session.screen; inicio = (Format-ScreenTime $session.start); ate = (Format-ScreenTime $session.until); controle = [bool]$session.control } | ConvertTo-Json -Compress
}

# Limitador: no máximo $SCREEN_RATE_MAX sessões em $SCREEN_RATE_WINDOW_S segundos. Aceitar grava o instante; recusar não grava
function Test-ScreenRate($stamps, [double]$nowS) {
    while ($stamps.Count -gt 0 -and $stamps[0] -le ($nowS - $SCREEN_RATE_WINDOW_S)) { $stamps.RemoveAt(0) }
    if ($stamps.Count -ge $SCREEN_RATE_MAX) { return $false }
    $stamps.Add($nowS)
    $true
}

# O ajuste "Deixar o celular ver a tela" (celular.verTela) está ligado? Desligado por padrão
function Test-ScreenShareEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.celular -and [bool]$s.celular.verTela)
}

# O ajuste "Deixar o celular controlar a tela" (celular.controlarTela) está ligado? Desligado por padrão e só vale com o "ver a tela" ligado
function Test-ScreenControlEnabled {
    $s = $script:notchSettings
    [bool]((Test-ScreenShareEnabled) -and $s.celular -and [bool]$s.celular.controlarTela)
}

# A sessão aberta está sendo controlada pelo celular? (o chip do notch vira "Tela controlada")
function Test-ScreenControlOn { [bool]($script:screenSession -and $script:screenSession.control) }

# Quantas telas há (1 a $SCREEN_MAX); a contagem vale $SCREEN_COUNT_KEEP_S segundos (state.get chega a cada poucos segundos)
function Get-ScreenCount {
    $now = [double](& $script:SCREEN_MONO)
    if (($now - $script:screenCount.at) -ge $SCREEN_COUNT_KEEP_S -or $now -lt $script:screenCount.at) {
        $n = 1
        try { $n = [int](& $script:SCREEN_MONITORS) } catch { $n = 1 }
        $script:screenCount = @{ n = [math]::Max(1, [math]::Min($SCREEN_MAX, $n)); at = $now }
    }
    [int]$script:screenCount.n
}

# Quanto dura uma sessão, em segundos: o ajuste celular.minutosTela (5, 15 ou 30); ausente ou inválido = 5 min
function Get-ScreenSessionSeconds {
    $s = $script:notchSettings
    $m = 5
    if ($s -and $s.celular) { $v = $s.celular.minutosTela; if ($v -isnot [bool] -and $v -isnot [string] -and $null -ne $v -and ($v -eq 15 -or $v -eq 30)) { $m = [int]$v } }
    [int]$m * 60
}

# Tem uma sessão aberta?
function Test-ScreenShareOn { [bool]$script:screenSession }

# ---------- arquivo ----------

# Grava o tela.ativa inteiro de uma vez (.tmp e rename: o capturador nunca lê pela metade)
function Write-ScreenFile($session) {
    $null = [IO.Directory]::CreateDirectory($SCREEN_DIR)
    $tmp = "$SCREEN_FILE.tmp"
    [IO.File]::WriteAllText($tmp, (New-ScreenFileText $session), (New-Object Text.UTF8Encoding $false))
    if ([IO.File]::Exists($SCREEN_FILE)) { [IO.File]::Delete($SCREEN_FILE) }
    [IO.File]::Move($tmp, $SCREEN_FILE)
}

# Apaga o tela.ativa (e um .tmp esquecido). Devolve $false se não deu para apagar
function Remove-ScreenFile {
    $ok = $true
    foreach ($f in $SCREEN_FILE, "$SCREEN_FILE.tmp") {
        try { if ([IO.File]::Exists($f)) { [IO.File]::Delete($f) } } catch { $ok = $false; Write-NotchLog "Tela (apagar): $($_.Exception.GetType().Name)" }
    }
    $ok
}

# ---------- interface ----------

# Mensagem screenShare para a interface (só quando muda, ou com -Force)
function Send-ScreenShare([switch]$Force) {
    if (-not $script:uiReady) { return }
    $session = $script:screenSession
    $message = if ($session) { @{ type = 'screenShare'; on = $true; until = (ConvertTo-ScreenMs $session.until); screen = [int]$session.screen; control = [bool]$session.control } } else { @{ type = 'screenShare'; on = $false } }
    $json = $message | ConvertTo-Json -Compress
    if (-not $Force -and $json -eq $script:screenSent) { return }
    $script:screenSent = $json
    Send-ToUi $message
}

# ---------- sessão ----------

# Abre a sessão (ou troca por uma nova, com aviso novo). $screen = índice da tela (0 = principal).
# Devolve @{ ok; erro; resultado } (erro: modulo, falhou, jogo, limite); resultado = @{ sessao; ate; telas; tela }
function Start-ScreenShare([int]$screen, [string]$origin = 'celular') {
    if (-not (Test-ScreenShareEnabled)) { return @{ ok = $false; erro = 'modulo'; resultado = $null } }
    if (-not $script:uiReady) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }                # sem a interface não há aviso: não vê
    if ($script:gameOn -or $script:fullscreen) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    if (& $script:SCREEN_ANTICHEAT) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    $count = Get-ScreenCount
    if ($screen -lt 0 -or $screen -ge $count) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    $nowS = [double](& $script:SCREEN_MONO)
    if (-not (Test-ScreenRate $script:screenStamps $nowS)) { return @{ ok = $false; erro = 'limite'; resultado = $null } }
    $now = [DateTime](& $script:SCREEN_CLOCK)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $bytes = New-Object byte[] 8; $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $session = @{ id = (($bytes | ForEach-Object { $_.ToString('x2') }) -join ''); screen = $screen; control = $false; start = $now; until = $now.AddSeconds((Get-ScreenSessionSeconds)) }   # toda sessão começa só vendo
    try { Write-ScreenFile $session } catch {
        Write-NotchLog "Tela (gravar): $($_.Exception.GetType().Name)"
        [void](Remove-ScreenFile)
        return @{ ok = $false; erro = 'falhou'; resultado = $null }
    }
    $script:screenSession = $session
    $script:screenLastAnti = $nowS
    $script:screenTimer.Start()
    Write-NotchLog "Tela: sessão aberta ($origin)"
    Send-ScreenShare
    @{ ok = $true; erro = $null; resultado = @{ sessao = $session.id; ate = (Format-ScreenTime $session.until); telas = $count; tela = $screen; controle = $false } }
}

# Troca a tela da sessão aberta, mantendo o prazo. Devolve @{ ok; erro; resultado }
function Switch-ScreenShare([int]$screen) {
    $session = $script:screenSession
    if (-not $session) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    $count = Get-ScreenCount
    if ($screen -lt 0 -or $screen -ge $count) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    $changed = @{ id = $session.id; screen = $screen; control = [bool]$session.control; start = $session.start; until = $session.until }
    try { Write-ScreenFile $changed } catch { Write-NotchLog "Tela (trocar): $($_.Exception.GetType().Name)"; return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    $script:screenSession = $changed
    Send-ScreenShare
    @{ ok = $true; erro = $null; resultado = @{ sessao = $changed.id; ate = (Format-ScreenTime $changed.until); telas = $count; tela = $screen; controle = [bool]$changed.control } }
}

# Renova a sessão aberta (o "Continuar" do celular): mesmo id, tela e controle, `ate` = agora + minutos do ajuste. Mesmas regras de abrir (ajuste, jogo, tela cheia,
# anti-cheat) e conta no limite de sessões. O capturador relê o `ate` sozinho; o cartão "Tela vista" aparece de novo. Devolve @{ ok; erro; resultado }
# (erro: falhou = sem sessão, já vencida ou arquivo que não grava; modulo; jogo; limite). Recusada = a sessão continua com o prazo de antes
function Update-ScreenShareDeadline([string]$origin = 'celular') {
    $session = $script:screenSession
    if (-not $session) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    if (-not (Test-ScreenShareEnabled)) { return @{ ok = $false; erro = 'modulo'; resultado = $null } }
    if ($script:gameOn -or $script:fullscreen) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    if (& $script:SCREEN_ANTICHEAT) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    $nowS = [double](& $script:SCREEN_MONO)
    $now = [DateTime](& $script:SCREEN_CLOCK)
    if ($now -ge $session.until) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }   # já venceu: a volta do timer encerra; renovar não ressuscita
    if (-not (Test-ScreenRate $script:screenStamps $nowS)) { return @{ ok = $false; erro = 'limite'; resultado = $null } }
    $changed = @{ id = $session.id; screen = [int]$session.screen; control = [bool]$session.control; start = $session.start; until = $now.AddSeconds((Get-ScreenSessionSeconds)) }
    try { Write-ScreenFile $changed } catch { Write-NotchLog "Tela (renovar): $($_.Exception.GetType().Name)"; return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    $script:screenSession = $changed
    Write-NotchLog "Tela: sessão renovada ($origin)"
    Send-ScreenShare -Force
    @{ ok = $true; erro = $null; resultado = @{ sessao = $changed.id; ate = (Format-ScreenTime $changed.until); telas = (Get-ScreenCount); tela = [int]$changed.screen; controle = [bool]$changed.control } }
}

# Liga ou desliga o controle (mouse e teclado) da sessão aberta, mantendo o prazo: regrava o tela.ativa com controle true/false.
# Ligar exige o ajuste próprio, sessão aberta e nada de Modo Jogo, tela cheia nem anti-cheat. Desligar sempre pode. Devolve @{ ok; erro; resultado }
# (erro: falhou = sem sessão ou arquivo que não grava, controle = ajuste desligado, jogo)
function Set-ScreenControl([bool]$on, [string]$reason = 'celular') {
    $session = $script:screenSession
    if (-not $session) { return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    if ($on) {
        if (-not (Test-ScreenControlEnabled)) { return @{ ok = $false; erro = 'controle'; resultado = $null } }
        if ($script:gameOn -or $script:fullscreen) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
        if (& $script:SCREEN_ANTICHEAT) { return @{ ok = $false; erro = 'jogo'; resultado = $null } }
    }
    $changed = @{ id = $session.id; screen = $session.screen; control = $on; start = $session.start; until = $session.until }
    try { Write-ScreenFile $changed } catch { Write-NotchLog "Tela (controle): $($_.Exception.GetType().Name)"; return @{ ok = $false; erro = 'falhou'; resultado = $null } }
    if ([bool]$session.control -ne $on) {
        if ($on) { Write-NotchLog 'Tela: controle ligado' } else { Write-NotchLog "Tela: controle desligado ($reason)" }
    }
    $script:screenSession = $changed
    Send-ScreenShare
    @{ ok = $true; erro = $null; resultado = @{ sessao = $changed.id; ate = (Format-ScreenTime $changed.until); telas = (Get-ScreenCount); tela = [int]$changed.screen; controle = $on } }
}

# Encerra a sessão por qualquer motivo (texto curto fixo, vai ao log): apaga o tela.ativa, para o timer e avisa a interface
function Stop-ScreenShare([string]$reason = 'fim') {
    $had = [bool]$script:screenSession
    $script:screenSession = $null
    try { $script:screenTimer.Stop() } catch {}
    $removed = Remove-ScreenFile
    if ($had) { Write-NotchLog "Tela: encerrada ($reason)$(if (-not $removed) { ' - não consegui apagar o tela.ativa' })" }
    Send-ScreenShare
}

# Uma volta do timer (1 s): prazo, jogo, tela cheia, ajuste desligado e, a cada 5 s, o anti-cheat
function Update-ScreenShare {
    $session = $script:screenSession
    if (-not $session) { $script:screenTimer.Stop(); return }
    try {
        if (([DateTime](& $script:SCREEN_CLOCK)) -ge $session.until) { Stop-ScreenShare 'prazo'; return }
        if ($script:gameOn -or $script:fullscreen) { Stop-ScreenShare 'jogo'; return }
        if (-not (Test-ScreenShareEnabled)) { Stop-ScreenShare 'ajuste'; return }
        if ($session.control -and -not (Test-ScreenControlEnabled)) { [void](Set-ScreenControl $false 'ajuste'); $session = $script:screenSession; if (-not $session) { return } }   # só o controle acaba; a visão continua
        if (-not [IO.File]::Exists($SCREEN_FILE)) { Stop-ScreenShare 'arquivo'; return }   # alguém apagou o tela.ativa por fora
        $nowS = [double](& $script:SCREEN_MONO)
        if (($nowS - $script:screenLastAnti) -ge $SCREEN_ANTICHEAT_S -or $nowS -lt $script:screenLastAnti) {
            $script:screenLastAnti = $nowS
            if (& $script:SCREEN_ANTICHEAT) { Stop-ScreenShare 'anticheat'; return }
        }
    } catch { Write-NotchLog "Tela (volta): $($_.Exception.GetType().Name)"; Stop-ScreenShare 'erro' }
}

# Chamado pela API local (api.ps1): ação + valor já validados -> @{ ok; erro; resultado }
function Invoke-ScreenApi([string]$action, $value) {
    switch -CaseSensitive ($action) {
        'screen.start'  { return Start-ScreenShare ([int]$value) 'celular' }
        'screen.switch' { return Switch-ScreenShare ([int]$value) }
        'screen.control' { return Set-ScreenControl ([int]$value -eq 1) 'celular' }
        'screen.renew'  { return Update-ScreenShareDeadline 'celular' }
        'screen.stop'   { Stop-ScreenShare 'celular'; return @{ ok = $true; erro = $null; resultado = $null } }
    }
    @{ ok = $false; erro = 'acao'; resultado = $null }
}

# screenShareStop { } (U->H): o botão Parar do notch
function Invoke-ScreenShareAction($msg) {
    if ([string]$msg.type -eq 'screenShareStop') { Stop-ScreenShare 'notch' }
}

$script:screenTimer = New-Object System.Windows.Threading.DispatcherTimer
$script:screenTimer.Interval = [TimeSpan]::FromSeconds(1)
$script:screenTimer.Add_Tick({ Update-ScreenShare })

# O notch recém-aberto não tem sessão: um tela.ativa esquecido (queda do host) não pode autorizar nada
[void](Remove-ScreenFile)
