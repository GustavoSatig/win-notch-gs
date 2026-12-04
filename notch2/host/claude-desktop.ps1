# ---------- PERGUNTAS DO CLAUDE DESKTOP ----------
# As sessões do app Claude Desktop não rodam os hooks do ~/.claude: a pergunta com opções (AskUserQuestion)
# é lida da janela do app pela UI Automation (claude-desktop.cs) e vira um pedido claude\pedidos\desk-<hash>.json,
# que o notch mostra como as perguntas do Claude Code. Some sozinho quando o card some do app.
# Responder no notch: com "Responder no app" desligado (padrão) só traz o Claude para frente;
# ligado, clica na opção e no enviar do card (UIA Toggle/Invoke).
# Usa: $REQUESTS, $GAME_FLAG (notch2.ps1), $script:notchSettings.desktopClique
try { Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'claude-desktop.cs'))) }
catch { Write-NotchLog "Claude Desktop (compilar): $_" }

$DESKTOP_SCAN_MS = 2500   # intervalo da procura pelo card (só lê a árvore se a janela do app existir)
$script:desktopAsk = $null

# Liga a procura (uma vez; o 'ready' da interface pode vir de novo)
function Start-DesktopQuestions {
    if ($script:desktopAsk) { return }
    try { $script:desktopAsk = New-Object Notch2.ClaudeDesktop($REQUESTS, $GAME_FLAG, $DESKTOP_SCAN_MS, $win.Dispatcher, [Action]{ Complete-DesktopAnswer }) }
    catch { Write-NotchLog "Claude Desktop: $_" }
}

function Stop-DesktopQuestions {
    if (-not $script:desktopAsk) { return }
    try { $script:desktopAsk.Dispose() } catch {}
    $script:desktopAsk = $null
}

# Pedido vindo do app (e não de um hook)
function Test-DesktopRequest($id) { ([string]$id) -like 'desk-*' }

function Show-ClaudeDesktop {
    $h = if ($script:desktopAsk) { $script:desktopAsk.Window } else { [IntPtr]::Zero }
    if (-not [Notch2.Native]::FocusWindow($h)) { Write-NotchLog 'Claude Desktop: janela não encontrada' }
}

# Resposta do notch: 'responder' com as opções escolhidas ou 'terminal' (abrir o app)
function Invoke-DesktopAnswer($msg) {
    if (-not $script:desktopAsk) { return }
    $labels = @()
    if ($msg.decision -eq 'responder' -and $msg.answers) {
        foreach ($p in $msg.answers.PSObject.Properties) { if ($p.Value -is [string]) { $labels += ($p.Value -split ', ') } }
    }
    if ($labels.Count -and $script:notchSettings.desktopClique) { $script:desktopAsk.Answer([string]$msg.id, [string[]]$labels); return }
    Show-ClaudeDesktop
}

# Fim do clique (thread de fundo): se não deu para enviar, abre o app para terminar lá
function Complete-DesktopAnswer {
    if (-not $script:desktopAsk) { return }
    $result = $script:desktopAsk.LastAnswer
    Write-NotchLog "Claude Desktop: resposta $result"
    if ($result -ne 'clicado') { Show-ClaudeDesktop }
}
