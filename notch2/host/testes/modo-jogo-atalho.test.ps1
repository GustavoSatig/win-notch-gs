# Teste do atalho do Modo Jogo (mic-key.cs e game-key.ps1): a combinação Ctrl+Alt+J, os dois apertos (tempos, AltGr, pausas, conflito), o ajuste no config.json
# (game.ps1) e a mensagem gameConfig › hotkey.
# Tudo com REGISTRO, RELÓGIO E LIGAÇÃO FALSOS, numa pasta temporária: este teste nunca registra tecla no Windows, nunca roda o modo-jogo.ps1,
# nunca cria o modo-jogo.ativo e nunca escreve no config.json de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\modo-jogo-atalho.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-mjatalho-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Get-FileText([string]$name) { [IO.File]::ReadAllText((Join-Path $HOST_DIR $name)) }
function Reset-Sent { $script:sent.Clear() }
function Keys-Sent { (@($script:sent | Where-Object { $_.type -eq 'gameKey' } | ForEach-Object { "$($_.phase):$($_.apps)" }) -join '|') }   # "ask:3|start:3"; vazio = nada mandado

# ----- o host, com o Windows falso -----
$DATA = Join-Path $TMP 'dados'
$ROOT = Join-Path $TMP 'a\b'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$SCRIPTS = Join-Path $TMP 'scripts'
$HAS_AVELL = $true
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Update-FpsNeed { }
function Get-IconKey($n) { $null }
function Update-StartApps { }
$script:startAppIds = @{}; $script:startApps = @()
$script:uiReady = $true; $script:gameOn = $false; $script:fullscreen = $false; $script:anticheat = $false; $script:capable = $true
function Test-WinKeyAnticheat { $script:anticheat }
function Test-Capability([string]$name) { if ($name -ceq 'gameMode') { $script:capable } else { $true } }
function Test-Running($proc) { $proc -and -not $proc.HasExited }
# Armadilha: se algo chamar a ligação de verdade, o teste falha em vez de fechar os apps do Gustavo
function Invoke-DeviceAction($msg) { throw 'LIGOU O MODO JOGO DE VERDADE' }
function Start-NoteScript { throw 'RODOU UM SCRIPT DE VERDADE' }

Add-Type -AssemblyName WindowsBase
. (Join-Path $HOST_DIR 'config.ps1')   # o de verdade: ida e volta do JSON como no disco, na pasta temporária
. (Join-Path $HOST_DIR 'mic.ps1')      # compila o mic-key.cs (só o tipo; nada é registrado)
. (Join-Path $HOST_DIR 'game.ps1')
. (Join-Path $HOST_DIR 'game-key.ps1')
Check 'o mic-key.cs compilou sem erro no log' @(@($script:logs | Where-Object { $_ -like '*compilar*' }).Count, [bool]('Notch2.MicKey.Hotkey' -as [type])) @(0, $true)

# ---------- 1. A combinação (C# puro, sem registrar nada) ----------
function Parse-Combo([string]$name) {
    $mods = [uint32]0; $vk = [uint32]0
    $ok = [Notch2.MicKey.Spec]::TryParse($name, [ref]$mods, [ref]$vk)
    '{0}/{1}/{2}' -f $ok, $mods, $vk
}
Check 'Ctrl+Alt+J: Ctrl (2) + Alt (1) + NOREPEAT (0x4000) e a tecla J (0x4A)' (Parse-Combo 'ctrlAltJ') 'True/16387/74'
Check 'o nome é a constante Spec.GameMode e não é opção do microfone (fora de Names)' @([Notch2.MicKey.Spec]::GameMode, ([Notch2.MicKey.Spec]::Names -contains 'ctrlAltJ')) @('ctrlAltJ', $false)
Check 'as combinações antigas seguem iguais (M, Pause, Enter, Backspace, 1)' @((Parse-Combo 'ctrlAltM'), (Parse-Combo 'pause'), (Parse-Combo 'ctrlAltEnter'), (Parse-Combo 'ctrlAltBackspace'), (Parse-Combo 'ctrlAlt1')) @('True/16387/77', 'True/16384/19', 'True/16387/13', 'True/16387/8', 'True/16387/49')
Check 'outras letras e maiúscula errada não registram' @((Parse-Combo 'ctrlAltK'), (Parse-Combo 'CTRLALTJ'), (Parse-Combo 'ctrlJ'), (Parse-Combo '')) @('False/0/0', 'False/0/0', 'False/0/0', 'False/0/0')
$cs = Get-FileText 'mic-key.cs'
$ps = Get-FileText 'game-key.ps1'
Check 'RegisterHotKey e nenhum gancho de teclado (mic-key.cs e game-key.ps1)' @(($cs -match 'RegisterHotKey\('), ($cs -match 'SetWindowsHookEx'), ($ps -match 'SetWindowsHookEx|WH_KEYBOARD|GetAsyncKeyState')) @($true, $false, $false)

# ---------- 2. O ajuste (config.json, seção modoJogo › atalho) ----------
function Set-Config([string]$json) { [IO.File]::WriteAllText($CONFIG_FILE, $json, (New-Object Text.UTF8Encoding($false))) }
function Get-Saved { (Read-NoteConfig).modoJogo }
Check 'sem config.json: ligado' (Get-GameKeyOn) $true
Set-Config '{ "modoJogo": { "fecharApps": ["opera"] } }'
Check 'config sem a chave atalho: ligado' (Get-GameKeyOn) $true
Set-Config '{ "modoJogo": { "atalho": false } }'
Check 'atalho false: desligado' (Get-GameKeyOn) $false
Set-Config '{ "modoJogo": { "atalho": true } }'
Check 'atalho true: ligado' (Get-GameKeyOn) $true
foreach ($bad in '"nao"', '0', '1', 'null', '[]', '{}') {
    Set-Config ('{ "modoJogo": { "atalho": ' + $bad + ' } }')
    Check "atalho com outro tipo ($bad): ligado" (Get-GameKeyOn) $true
}
Set-Config '{ "modoJogo": { "fecharApps": ["opera", "obs64"], "encerrarSegundoPlano": ["OneDrive"], "atalho": true } }'

# ---------- 3. Registro, relógio e ligação falsos ----------
$script:accept = $true
$script:hooks = New-Object System.Collections.Generic.List[object]
function New-GameKeyHook {
    $ok = [bool]$script:accept
    $h = New-Object psobject -Property @{ Name = 'ctrlAltJ'; Registered = $ok; Error = $(if ($ok) { 0 } else { 1409 }); Alt = 1; Disposed = $false }
    $h | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }
    $script:hooks.Add($h)
    $h
}
$script:now = [DateTime]::UtcNow
$script:GAME_KEY_CLOCK = { $script:now }
$script:starts = 0
$script:GAME_KEY_START = { $script:starts++ }
$script:gameProc = $null
function Press([int]$ms, [int]$alt = 1) {
    $script:now = $script:now.AddMilliseconds($ms)
    if ($script:gameKeyHook) { $script:gameKeyHook.Alt = $alt }
    Receive-GameKey
}
function Live-Hooks { @($script:hooks | Where-Object { $_.Registered -and -not $_.Disposed }).Count }

Check 'tudo normal: sem pausa' (Get-GameKeyPause) $null
Sync-GameKey
Check 'liga: um atalho Ctrl+Alt+J registrado, nada mandado à interface' @($script:hooks.Count, (Live-Hooks), $script:hooks[0].Name, $script:sent.Count) @(1, 1, 'ctrlAltJ', 0)
Sync-GameKey
Check 'sincronizar de novo não registra outro' @($script:hooks.Count, (Live-Hooks)) @(1, 1)

Write-Host '--- os dois apertos ---'
Press 0
Check 'um aperto só avisa (2 da lista de fechar + 1 de segundo plano = 3) e não liga' @((Keys-Sent), $script:starts) @('ask:3', 0)
Reset-Sent
Press 200
Check 'segundo aperto em 200 ms (tecla que quicou): não liga, não avisa de novo' @((Keys-Sent), $script:starts) @('', 0)
Press 1800
Check 'e o 1º segue valendo: em 2 s do primeiro, liga uma vez' @((Keys-Sent), $script:starts) @('start:3', 1)
Check 'o aviso de ligar vai antes da ligação e o log diz "ligando"' @(@($script:logs | Where-Object { $_ -eq 'Atalho do Modo Jogo: ligando' }).Count) @(1)
Reset-Sent
Press 100
Check 'um aperto logo depois recomeça do 1º (não liga duas vezes por engano)' @((Keys-Sent), $script:starts) @('ask:3', 1)
Press 1000
Check 'e o segundo desse par liga de novo (cada par é um pedido)' @($script:starts) @(2)

Reset-Sent; $script:starts = 0
Press 10000
Press 6000
Check 'dois apertos com 6 s entre eles: o segundo vira um 1º e pergunta de novo' @((Keys-Sent), $script:starts) @('ask:3|ask:3', 0)
Reset-Sent
Press 5000
Check 'exatamente 5 s depois do 1º ainda vale' @((Keys-Sent), $script:starts) @('start:3', 1)
Reset-Sent; $script:starts = 0
Press 10000
Press 400
Check 'exatamente 400 ms depois já vale (menos que isso não)' @((Keys-Sent), $script:starts) @('ask:3|start:3', 1)

Write-Host '--- AltGr e sem Alt ---'
Reset-Sent; $script:starts = 0
Press 10000 2
Press 1000 2
Check 'AltGr (Alt da direita) não conta: nem pergunta nem liga' @((Keys-Sent), $script:starts) @('', 0)
Press 1000 0
Check 'sem Alt nenhum no instante (mensagem atrasada, janela de administrador na frente): ignora' @((Keys-Sent), $script:starts) @('', 0)
Press 1000 1
Press 1000 2
Check 'AltGr entre dois apertos do Alt da esquerda não liga (o AltGr não conta como 2º)' @((Keys-Sent), $script:starts) @('ask:3', 0)
Press 1000 1
Check '... e o Alt da esquerda depois dele liga' @((Keys-Sent), $script:starts) @('ask:3|start:3', 1)

Write-Host '--- pausas ---'
Reset-Sent; $script:starts = 0
Press 10000
$script:gameOn = $true
Press 1000
Check 'Modo Jogo ligado entre os dois apertos: solta o atalho e não liga' @((Keys-Sent), $script:starts, (Live-Hooks), ($null -eq $script:gameKeyHook)) @('ask:3', 0, 0, $true)
Check 'o log diz o motivo' @(@($script:logs | Where-Object { $_ -eq 'Atalho do Modo Jogo: solto (game)' }).Count) @(1)
$script:gameOn = $false
Sync-GameKey
Check 'saiu do Modo Jogo: o atalho volta' (Live-Hooks) 1
Reset-Sent
Press 1000
Check 'o 1º aperto de antes da pausa foi esquecido: este é um 1º' @((Keys-Sent), $script:starts) @('ask:3', 0)

foreach ($case in @(
    @{ name = 'tela cheia'; on = { $script:fullscreen = $true }; off = { $script:fullscreen = $false }; why = 'fullscreen' },
    @{ name = 'anti-cheat aberto'; on = { $script:anticheat = $true }; off = { $script:anticheat = $false }; why = 'anticheat' },
    @{ name = 'interface não pronta'; on = { $script:uiReady = $false }; off = { $script:uiReady = $true }; why = 'noUi' },
    @{ name = 'script do Modo Jogo ausente (capacidade gameMode)'; on = { $script:capable = $false }; off = { $script:capable = $true }; why = 'off' }
)) {
    & $case.on
    $why = Get-GameKeyPause
    Sync-GameKey
    Check "$($case.name): pausa $($case.why) e o atalho é solto" @($why, (Live-Hooks)) @($case.why, 0)
    & $case.off
    Sync-GameKey
    Check "$($case.name) acabou: o atalho volta" (Live-Hooks) 1
}

Write-Host '--- o segundo aperto confere tudo de novo ---'
Reset-Sent; $script:starts = 0
Press 10000
$script:uiReady = $false
Press 1000
Check 'interface caiu entre os dois: não liga' @($script:starts, (Live-Hooks)) @(0, 0)
$script:uiReady = $true; Sync-GameKey
Press 10000
$script:capable = $false
Press 1000
Check 'script do Modo Jogo sumiu entre os dois: não liga' @($script:starts, (Live-Hooks)) @(0, 0)
$script:capable = $true; Sync-GameKey
Press 10000
$running = New-Object psobject -Property @{ HasExited = $false }
$script:gameProc = $running
Reset-Sent
Press 1000
Check 'modo-jogo.ps1 já rodando ($script:gameProc): não liga de novo e não manda aviso' @((Keys-Sent), $script:starts) @('', 0)
Press 10000
Check 'rodando, nem o 1º aperto pergunta' (Keys-Sent) ''
$running.HasExited = $true
Press 10000
Press 1000
Check 'o script terminou (gameProc parado): volta a ligar' @($script:starts) @(1)
$script:gameProc = $null

Write-Host '--- conflito (outro programa já usa a combinação) ---'
Stop-GameKey
Check 'solto de vez: nada registrado e sem conflito anotado' @((Live-Hooks), (Get-GameKeyInfo).taken) @(0, $false)
$script:accept = $false
$script:logs.Clear()
Sync-GameKey
Sync-GameKey
Check 'o Windows recusou (1409): sem atalho, conflito anotado e o log diz uma vez só' @((Live-Hooks), (Get-GameKeyInfo).taken, @($script:logs | Where-Object { $_ -like '*recusou*1409*' }).Count) @(0, $true, 1)
Check 'gameConfig › hotkey leva on e taken' @((Get-GameKeyInfo).on, (Get-GameKeyInfo).taken) @($true, $true)
Reset-Sent; Press 1000
Check 'sem atalho registrado, um aperto atrasado não faz nada' @((Keys-Sent), $script:starts) @('', 1)
$script:accept = $true
Sync-GameKey
Check 'o outro programa largou a combinação: registra e o conflito some' @((Live-Hooks), (Get-GameKeyInfo).taken) @(1, $false)

Write-Host '--- ajuste desligado ---'
Set-Config '{ "modoJogo": { "atalho": false } }'
Check 'ajuste desligado: pausa off, atalho solto e gameConfig mostra on=false' @((Get-GameKeyPause), $(Sync-GameKey; Live-Hooks), (Get-GameKeyInfo).on) @('off', 0, $false)
Set-Config '{ "modoJogo": { "atalho": true, "fecharApps": [] } }'
Sync-GameKey
Reset-Sent; Press 10000
Check 'listas de fechar vazias: o aviso diz 0 apps' (Keys-Sent) @('ask:0')
Set-Config '{ "modoJogo": { "fecharApps": ["a"], "encerrarSegundoPlano": [], "atalho": true } }'
Reset-Sent; Press 10000
Check 'um app marcado: 1' (Keys-Sent) @('ask:1')
Set-Config '{ "modoJogo": { "fecharApps": ["a","b","c","d"], "encerrarSegundoPlano": ["e","f"], "atalho": true } }'
Reset-Sent; Press 10000
Check 'seis apps (as duas listas somadas): 6' (Keys-Sent) @('ask:6')
Set-Config '{ "modoJogo": { "fecharApps": "opera", "encerrarSegundoPlano": null, "atalho": true } }'
Reset-Sent; Press 10000
Check 'o PowerShell solta a lista de 1 item como o próprio item: conta 1' (Keys-Sent) @('ask:1')

# ---------- 4. Salvar e mandar (game.ps1) ----------
Write-Host '--- gameConfigSave e gameConfig ---'
function New-Msg([hashtable]$extra = @{}) {
    $o = [ordered]@{ type = 'gameConfigSave'; closeApps = @('opera'); killApps = @('OneDrive'); stopWsl = $true; avellTurbo = $true; anticheatPause = $true }
    foreach ($k in $extra.Keys) { $o[$k] = $extra[$k] }
    (ConvertTo-Json $o -Depth 5) | ConvertFrom-Json
}
Set-Config '{ "modoJogo": { "fecharApps": ["a"], "campoNovo": 7 } }'
Save-GameConfig (New-Msg)
Check 'salvar sem hotkey: a chave atalho não é criada e o campo desconhecido passa' @(($null -eq (Get-Saved).atalho), (Get-Saved).campoNovo, (Get-Saved).fecharApps[0]) @($true, 7, 'opera')
Set-Config '{ "modoJogo": { "atalho": false } }'
Save-GameConfig (New-Msg)
Check 'salvar sem hotkey mantém o atalho desligado que estava salvo' (Get-Saved).atalho $false
Save-GameConfig (New-Msg @{ hotkey = $true })
Check 'salvar com hotkey true liga' (Get-Saved).atalho $true
Save-GameConfig (New-Msg @{ hotkey = $false })
Check 'salvar com hotkey false desliga' (Get-Saved).atalho $false
Check '... e o atalho é solto na hora (Sync-GameKey no fim do salvar)' (Live-Hooks) 0
Save-GameConfig (New-Msg @{ hotkey = $true })
Check '... e ligar de novo registra o atalho' (Live-Hooks) 1
foreach ($bad in 'sim', 1, 0) {
    Save-GameConfig (New-Msg @{ hotkey = $bad })
    Check "hotkey que não é booleano ($bad) é ignorado: mantém o salvo" (Get-Saved).atalho $true
}
Save-GameConfig (New-Msg @{ hotkey = $false; openApps = @() })
Check 'salvar junto com "Abrir ao ligar" também leva a chave' @((Get-Saved).atalho, @((Get-Saved).abrirApps).Count) @($false, 0)
Save-GameConfig (New-Msg @{ hotkey = $true })

Reset-Sent
Send-GameConfig
$cfg = @($script:sent | Where-Object { $_.type -eq 'gameConfig' })[0]
Check 'gameConfig leva hotkey { on, taken }' @($cfg.hotkey.on, $cfg.hotkey.taken, $cfg.hotkey.Keys.Count) @($true, $false, 2)
$script:capable = $false
Reset-Sent; Send-GameConfig
$cfg = @($script:sent | Where-Object { $_.type -eq 'gameConfig' })[0]
Check 'sem a capacidade gameMode: gameConfig sai sem hotkey (a linha some)' @($cfg.ContainsKey('hotkey'), $cfg.canOpenApps) @($false, $false)
$script:capable = $true

# ---------- 5. Fiação (texto dos arquivos) ----------
Write-Host '--- fiação ---'
$notch = Get-FileText 'notch2.ps1'
Check 'notch2.ps1 carrega o game-key.ps1 e chama Sync-GameKey (ready e Modo Jogo/tela cheia) e Stop-GameKey (interface caiu e fim)' @(
    ([regex]::Matches($notch, 'Join-Path \$PSScriptRoot .game-key\.ps1.')).Count, ([regex]::Matches($notch, 'Sync-GameKey')).Count, ([regex]::Matches($notch, 'Stop-GameKey')).Count
) @(1, 2, 2)
$sleep = Get-FileText 'sleep.ps1'
Check "gameKey é evento no sono (ao lado do keyOsd), não estado" ($sleep -match "'keyOsd', 'gameKey'") $true
Check 'a ligação padrão é o mesmo pedido do botão do notch (gameMode on) e o game-key.ps1 não chama o Start-NoteScript' @(($ps -match "type = 'gameMode'; on = \`$true"), ($ps -match 'Start-NoteScript')) @($true, $false)

# ---------- fim ----------
Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:logs -contains 'LIGOU O MODO JOGO DE VERDADE' -or @($script:logs | Where-Object { $_ -like '*DE VERDADE*' }).Count) { Write-Host 'FALHA: algo chamou a ligação de verdade'; $script:failures++ }
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
