# Teste da roda do mouse no volume (Invoke-VolumeStep, device.ps1): soma, limites de 0 e 100, mudo, `steps` inválido, falha do Core Audio e a ligação no host
# (mensagem, capacidade e ajuste rodaVolume). O áudio é FALSO (classe Notch2.Audio na memória): o volume do PC nunca muda.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\roda-volume.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:sent = New-Object System.Collections.Generic.List[object]
$script:logs = New-Object System.Collections.Generic.List[string]
$script:dockAsks = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Send-Controls { throw 'a roda não pode mandar controls' }
function Request-DockStatusSafe { $script:dockAsks++ }
function Get-FileText([string]$name) { [IO.File]::ReadAllText((Join-Path $HOST_DIR $name)) }

# ----- áudio falso, com a mesma cara do Notch2.Audio (system.cs). Offset: o que o "Windows" grava a mais do que foi pedido -----
Add-Type -TypeDefinition @'
namespace Notch2 {
    public static class Audio {
        public static int Level; public static bool Muted; public static bool Fail; public static int Offset; public static int Sets;
        static void Check() { if (Fail) throw new System.InvalidOperationException("sem saida de som"); }
        public static int GetVolume() { Check(); return Level; }
        public static bool GetMute() { Check(); return Muted; }
        public static void SetVolume(int pct) { Check(); Sets++; Level = pct + Offset; }
        public static void SetMute(bool mute) { Check(); Muted = mute; }
    }
}
'@

# ----- as funções reais do device.ps1 -----
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'device.ps1'), [ref]$null, [ref]$null)
$parts = @($ast.FindAll({ param($n)
    ($n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in 'Invoke-VolumeStep', 'Invoke-DeviceAction') -or
    ($n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -in '$VOLUME_STEP_POINTS', '$VOLUME_STEP_MAX') }, $true))
Check 'device.ps1 tem as duas funções e as duas constantes' $parts.Count 4
foreach ($p in $parts) { . ([scriptblock]::Create($p.Extent.Text)) }

function Reset-Audio([int]$level, [bool]$muted = $false) {
    [Notch2.Audio]::Level = $level; [Notch2.Audio]::Muted = $muted; [Notch2.Audio]::Fail = $false; [Notch2.Audio]::Offset = 0; [Notch2.Audio]::Sets = 0
    $script:sent.Clear(); $script:logs.Clear(); $script:dockAsks = 0
}
# A mensagem passa pelo ConvertFrom-Json, como no Invoke-UiMessage
function Step([string]$steps) { Invoke-DeviceAction ("{`"type`":`"volumeStep`",`"steps`":$steps}" | ConvertFrom-Json) }

# ---------- 1. Soma, com 2 pontos por passo ----------
Reset-Audio 40; Step '1'
Check 'um passo para cima: 40 vira 42' ([Notch2.Audio]::Level) 42
$m = $script:sent[0]
Check 'responde um keyOsd de volume com source wheel' @($script:sent.Count, $m.type, $m.kind, $m.value, $m.muted, $m.source) @(1, 'keyOsd', 'volume', 42, $false, 'wheel')
Check 'pede o status do dock uma vez' $script:dockAsks 1
Reset-Audio 40; Step '-3'
Check 'três passos para baixo: 40 vira 34' @([Notch2.Audio]::Level, $script:sent[0].value) @(34, 34)
Reset-Audio 40; Step '5'; Step '-5'
Check 'cinco passos nos dois sentidos valem' @($script:sent[0].value, $script:sent[1].value) @(50, 40)

# ---------- 2. Limites ----------
Reset-Audio 97; Step '5'
Check 'não passa de 100' @([Notch2.Audio]::Level, $script:sent[0].value) @(100, 100)
Reset-Audio 3; Step '-5'
Check 'não passa de 0' @([Notch2.Audio]::Level, $script:sent[0].value) @(0, 0)
Reset-Audio 100; Step '1'
Check 'já no 100: continua 100 e a barra aparece' @([Notch2.Audio]::Level, $script:sent.Count) @(100, 1)

# ---------- 3. Mudo e releitura ----------
Reset-Audio 30 $true; Step '1'
Check 'para cima tira do mudo' @([Notch2.Audio]::Muted, $script:sent[0].muted, $script:sent[0].value) @($false, $false, 32)
Reset-Audio 30 $true; Step '-1'
Check 'para baixo também tira do mudo (igual às teclas)' @([Notch2.Audio]::Muted, $script:sent[0].value) @($false, 28)
Reset-Audio 40; [Notch2.Audio]::Offset = 1; Step '1'
Check 'o valor mandado é o lido de volta, não o pedido' $script:sent[0].value 43

# ---------- 4. steps inválido: nada muda e nada é mandado ----------
foreach ($bad in '0', '6', '-6', '1.5', '2.0', '"2"', 'true', 'null', '[1]', '{"a":1}', '-2147483648', '99999999999') {
    Reset-Audio 40; Step $bad
    Check "steps $bad é ignorado" @([Notch2.Audio]::Level, [Notch2.Audio]::Sets, $script:sent.Count, $script:logs.Count) @(40, 0, 0, 0)
}
Reset-Audio 40; Invoke-DeviceAction ('{"type":"volumeStep"}' | ConvertFrom-Json)
Check 'sem steps é ignorado' @([Notch2.Audio]::Level, $script:sent.Count) @(40, 0)

# ---------- 5. Core Audio falhando ----------
Reset-Audio 40; [Notch2.Audio]::Fail = $true; Step '1'
Check 'falha do áudio: não lança, não manda barra e vai para o log' @($script:sent.Count, $script:dockAsks, $script:logs.Count, ($script:logs[0] -like 'Volume (roda):*')) @(0, 0, 1, $true)

# ---------- 6. Ligação no host ----------
$notchText = Get-FileText 'notch2.ps1'
Check "notch2.ps1: 'volumeStep' vai para o Invoke-DeviceAction" @($notchText -match "'volumeStep'[^\r\n]*\} \{ Invoke-DeviceAction \`$msg \}") @($true)
Check 'capabilities.ps1 tem o detector volumeStep' @((Get-FileText 'capabilities.ps1') -match 'volumeStep\s+=\s+\{ \[bool\]\(''Notch2\.Audio''') @($true)
$real = Get-FileText 'system.cs'
Check 'o Notch2.Audio de verdade tem os quatro métodos do falso' @('int GetVolume()', 'bool GetMute()', 'void SetVolume(int', 'void SetMute(bool' | ForEach-Object { $real.Contains("public static $_") }) @($true, $true, $true, $true)

# ---------- 7. Ajuste rodaVolume <-> wheelVolume ----------
$settingsText = Get-FileText 'settings.ps1'
. (Join-Path $HOST_DIR 'settings-extra.ps1')
$readLine = [regex]::Match($settingsText, 'rodaVolume = (ConvertTo-ExtraBool \(Get-ExtraProp \$cfg ''rodaVolume''\) \$true)').Groups[1].Value
$saveLine = [regex]::Match($settingsText, 'rodaVolume = (ConvertTo-ExtraBool \$msg\.wheelVolume \(ConvertTo-ExtraBool \$script:notchSettings\.rodaVolume \$true\))').Groups[1].Value
$sendLine = [regex]::Match($settingsText, 'wheelVolume\s+= (ConvertTo-ExtraBool \$s\.rodaVolume \$true)').Groups[1].Value
Check 'settings.ps1 lê, salva e manda o ajuste' @(($readLine -ne ''), ($saveLine -ne ''), ($sendLine -ne '')) @($true, $true, $true)
$readBool = { param($json) $cfg = $json | ConvertFrom-Json; & ([scriptblock]::Create($readLine)) }
Check 'ler: ausente e lixo valem ligado; false desliga' @((& $readBool '{}'), (& $readBool '{"rodaVolume":"x"}'), (& $readBool '{"rodaVolume":false}')) @($true, $true, $false)
$saveBool = { param($json, $saved) $msg = $json | ConvertFrom-Json; $script:notchSettings = @{ rodaVolume = $saved }; & ([scriptblock]::Create($saveLine)) }
Check 'salvar: o campo vale; sem ele mantém o salvo' @((& $saveBool '{"wheelVolume":false}' $true), (& $saveBool '{}' $false), (& $saveBool '{}' $true), (& $saveBool '{}' $null)) @($false, $false, $true, $true)

Write-Host ''
if ($script:failures -eq 0) { Write-Host 'Tudo passou.' -ForegroundColor Green; exit 0 }
Write-Host "$script:failures falha(s)." -ForegroundColor Red
exit 1
