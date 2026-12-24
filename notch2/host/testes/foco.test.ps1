# Teste do Foco 25/5 no host: a faixa de foco e focoPausa e o ajuste silencio.focoWindows (ler, mandar à interface, salvar, campo ausente mantém o salvo)
# e o Sync-WindowsFocus com um leitor falso: só manda quando muda, -Force no ready, espera a interface, e a leitura que falha cala e anota uma vez.
# Funções reais do host (config.ps1, settings*.ps1, shortcuts.ps1, windows-focus.ps1); o config.json fica numa pasta temporária. Não lê nem mexe no Foco de verdade.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\foco.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-foco-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'   # nunca a pasta de dados de verdade
$DATA = $env:NOTCH_DATA_DIR
$ROOT = Join-Path $TMP 'repo\notch2'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $got = $actual -join ','; $want = $expected -join ','
    if ($got -ceq $want) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $want`n      veio:     $got"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Add-NotchScreens($s, $cfg) { }   # posição por tela: não entra neste teste
function Get-NotchMonitors { @{ key = 'TELA1'; primary = $true } }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
foreach ($name in 'config.ps1', 'settings-extra.ps1', 'shortcuts.ps1', 'settings.ps1', 'windows-focus.ps1') { . (Join-Path $HOST_DIR $name) }

try {
    # ---------- 1. Ajustes ----------
    function Open-Config([string]$text) {
        $script:noteConfigGood = $null
        [IO.File]::WriteAllText($CONFIG_FILE, $text, (New-Object System.Text.UTF8Encoding $false))
        $script:notchSettings = Get-NotchSettings
    }
    function Get-Focus($s) { @($s.foco, $s.focoPausa, $s.silencio.focoWindows) }
    function Save-Focus([string]$json) { Get-Focus (ConvertFrom-UiNotchSettings ($json | ConvertFrom-Json) $script:notchSettings) }

    Open-Config '{"notch":{"tamanho":"M"}}'
    Check 'config sem as chaves: 25, 5 e ligado' (Get-Focus $script:notchSettings) @(25, 5, $true)
    Open-Config '{"notch":{"foco":50}}'
    Check 'config de antes da pausa: mantém o 50' (Get-Focus $script:notchSettings) @(50, 5, $true)
    Open-Config '{"notch":{"foco":5,"focoPausa":1,"silencio":{"focoWindows":false}}}'
    Check 'mínimos e desligado' (Get-Focus $script:notchSettings) @(5, 1, $false)
    Open-Config '{"notch":{"foco":120,"focoPausa":30}}'
    Check 'máximos' (Get-Focus $script:notchSettings) @(120, 30, $true)
    foreach ($bad in '"foco":4,"focoPausa":0', '"foco":121,"focoPausa":31', '"foco":"50","focoPausa":"5"', '"foco":25.5,"focoPausa":2.5', '"foco":null,"focoPausa":null,"silencio":null', '"foco":true,"focoPausa":true,"silencio":"x"') {
        Open-Config "{`"notch`":{$bad}}"
        Check "fora da faixa vale o padrão: $bad" (Get-Focus $script:notchSettings) @(25, 5, $true)
    }

    Open-Config '{"notch":{"foco":35,"focoPausa":7,"silencio":{"focoWindows":false}}}'
    $script:sent.Clear(); Send-NotchSettings
    $ui = $script:sent | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.type -eq 'notchConfig' } | Select-Object -First 1
    Check 'notchConfig leva focusMinutes, focusBreak e quiet.windowsFocus' @($ui.focusMinutes, $ui.focusBreak, $ui.quiet.windowsFocus) @(35, 7, $false)
    Check 'salvar grava os três' (Save-Focus '{"focusMinutes":45,"focusBreak":9,"quiet":{"windowsFocus":true}}') @(45, 9, $true)
    Check 'campo ausente mantém o salvo' (Save-Focus '{"size":"M"}') @(35, 7, $false)
    Check 'valor inválido mantém o salvo' (Save-Focus '{"focusMinutes":500,"focusBreak":"9","quiet":{"windowsFocus":"sim"}}') @(35, 7, $false)
    Check 'o celular continua só com 25 e 50' $FOCUS_MINUTES @(25, 50)

    # ---------- 2. Foco do Windows ----------
    $script:sent.Clear(); $script:logged.Clear()
    $script:fakeFocus = $false; $script:reads = 0
    $script:WINDOWS_FOCUS_READ = { $script:reads++; if ('erro' -eq $script:fakeFocus) { throw 'sem o tipo' }; $script:fakeFocus }
    $script:uiReady = $false
    Sync-WindowsFocus
    Check 'antes do ready: nem lê' @($script:reads, $script:sent.Count) @(0, 0)
    $script:uiReady = $true
    Sync-WindowsFocus -Force
    Check 'ready: manda o estado mesmo desligado' $script:sent @('{"on":false,"type":"windowsFocus"}')
    Sync-WindowsFocus; Sync-WindowsFocus
    Check 'sem mudança: nada' $script:sent.Count 1
    $script:fakeFocus = $true; Sync-WindowsFocus; Sync-WindowsFocus
    Check 'ligou: uma mensagem' @($script:sent.Count, ($script:sent[1] | ConvertFrom-Json).on) @(2, $true)
    Sync-WindowsFocus -Force
    Check 'a página recarregou: manda de novo' @($script:sent.Count, ($script:sent[2] | ConvertFrom-Json).on) @(3, $true)
    $script:reads = 0; $script:fakeFocus = 'erro'; Sync-WindowsFocus; Sync-WindowsFocus; Sync-WindowsFocus -Force
    Check 'falhou com ele ligado: solta o silêncio, anota uma vez e não tenta mais' @($script:reads, $script:sent.Count, ($script:sent[3] | ConvertFrom-Json).on, $script:logged.Count) @(1, 4, $false, 1)
    Check 'o log não leva a mensagem do erro' ([bool]($script:logged[0] -match 'sem o tipo')) $false

    # ---------- 3. Ligação no host ----------
    $main = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
    $claude = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'claude.ps1'))
    Check 'notch2.ps1 carrega o arquivo e manda no ready' @(($main -match 'windows-focus\.ps1'), ($main -match 'Sync-WindowsFocus -Force')) @($true, $true)
    Check 'o $claudeTimer confere' ([bool]($claude -match 'Sync-WindowsFocus')) $true
    Check 'a mensagem não vai ao celular' ([bool]([IO.File]::ReadAllText((Join-Path $HOST_DIR 'phone-mirror.ps1')) -match "'windowsFocus'")) $false
} finally {
    Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
