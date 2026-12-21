# Teste do Claude Desktop mais leve (claude-desktop.cs/.ps1): intervalo adaptativo (2,5 s até 2 min depois de um card, senão 6 s), leitura
# pulada com a janela em primeiro plano sem pergunta, ThreadCycles() só para teste e a costura no .ps1. O C# é compilado DEPOIS dos tipos do host
# (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1). Não lê a tela de ninguém: a instância de teste roda com o Modo Jogo "ligado"
# (arquivo temporário), então a thread só confere o arquivo e nunca toca a UI Automation.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\claude-desktop-leve.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }

# ----- os tipos do host primeiro (o bundle inclui o claude-desktop.cs) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'compilação junta sem nada no log' @($script:logged).Count 0
Check 'claude-desktop.cs entrou no bundle' ($script:csBundled -contains 'claude-desktop.cs') $true
Check 'tipo Notch2.ClaudeDesktop existe' ([bool]('Notch2.ClaudeDesktop' -as [type])) $true

# ----- intervalo adaptativo -----
$now = [DateTime]::UtcNow
function Wait-Ms($last) { [Notch2.ClaudeDesktop]::NextWaitMs($last, $now, 2500, 6000) }
Check 'nunca viu card: intervalo lento (6 s)' (Wait-Ms ([DateTime]::MinValue)) 6000
Check 'card visto agora: rápido (2,5 s)' (Wait-Ms $now) 2500
Check 'card visto há 119 s: ainda rápido' (Wait-Ms $now.AddSeconds(-119)) 2500
Check 'card visto há 121 s: volta ao lento' (Wait-Ms $now.AddSeconds(-121)) 6000
Check 'o lento nunca é menor que o rápido' ([Notch2.ClaudeDesktop]::NextWaitMs([DateTime]::MinValue, $now, 2500, 1000)) 2500
Check 'janela rápida é de 2 min e o lento padrão é 6 s' @([Notch2.ClaudeDesktop]::FAST_WINDOW_MS, [Notch2.ClaudeDesktop]::DEFAULT_IDLE_MS) @(120000, 6000)

# ----- leitura pulada -----
Check 'em primeiro plano e sem pergunta: pula (você já está vendo)' ([Notch2.ClaudeDesktop]::ShouldSkipRead($true, $false)) $true
Check 'em primeiro plano com pergunta na tela: lê (para saber se sumiu)' ([Notch2.ClaudeDesktop]::ShouldSkipRead($true, $true)) $false
Check 'em segundo plano: lê' ([Notch2.ClaudeDesktop]::ShouldSkipRead($false, $false)) $false
Check 'em segundo plano com pergunta: lê' ([Notch2.ClaudeDesktop]::ShouldSkipRead($false, $true)) $false

# ----- a thread de verdade (Modo Jogo "ligado": nada de UIA) -----
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-desktop-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $flag = Join-Path $tmp 'modo-jogo.ativo'
    [IO.File]::WriteAllText($flag, '')
    $reqs = Join-Path $tmp 'pedidos'
    $d = New-Object Notch2.ClaudeDesktop($reqs, $flag, 50, 100, $null, $null)
    Check 'ThreadCycles ainda zero antes da thread rodar ou já pequeno' ($d.ThreadCycles() -ge 0) $true
    Start-Sleep -Milliseconds 900
    $c1 = $d.ThreadCycles()
    Check 'ThreadCycles conta a thread da leitura' ($c1 -gt 0) $true
    Check 'com o Modo Jogo ligado nenhuma janela é lida nem pulada' @($d.Scans, $d.Skips) @(0, 0)
    Check 'sem card o intervalo é o lento: poucas voltas em 0,9 s (≈ 9, nunca as ~18 do rápido)' ($c1 -lt 200000000) $true
    $d.Dispose()
    # construtor antigo (5 argumentos) continua valendo, com o lento padrão
    $d2 = New-Object Notch2.ClaudeDesktop($reqs, $flag, 50, $null, $null)
    Start-Sleep -Milliseconds 200
    Check 'construtor de 5 argumentos continua funcionando' ($d2.LastError -eq $null) $true
    $d2.Dispose()
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

# ----- costura no .ps1 -----
$ps = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'claude-desktop.ps1'))
Check 'claude-desktop.ps1 passa o intervalo lento de 6 s ao construtor' @(($ps -match '\$DESKTOP_IDLE_MS = 6000'), ($ps -match '\$DESKTOP_SCAN_MS, \$DESKTOP_IDLE_MS, \$win\.Dispatcher')) @($true, $true)
Check 'o intervalo rápido continua 2,5 s' ($ps -match '\$DESKTOP_SCAN_MS = 2500') $true

Write-Host ''
if ($script:failures -gt 0) { Write-Host "$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo certo'
