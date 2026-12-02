# Troca o modo de desempenho da Avell sem mexer na interface
# Faz sozinho o caminho do app: Home -> Performance -> Mode Selecting -> marca o modo -> fecha o app
# Usa UI Automation (acessibilidade do Windows, assinada pela Microsoft)
# Uso: avell-modo.ps1 -Modo Turbo     (Office | Balance | Turbo)  -- Balance = "Game Mode" no app
#      avell-modo.ps1 -Listar         -> salva os elementos da tela em avell-elementos.txt (diagnostico)
param(
    [ValidateSet('Office', 'Balance', 'Turbo')] [string]$Modo,
    [switch]$Listar
)

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms

# Clique de mouse numa posicao da tela (os quadradinhos do app nao aceitam automacao, so clique)
try {
    Add-Type -Namespace Avell -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, System.UIntPtr extra);
'@
} catch { Write-Host "Clique indisponivel (bloqueado pelo Windows): $_" -ForegroundColor Red }
$AE      = [System.Windows.Automation.AutomationElement]
$ESCOPO  = [System.Windows.Automation.TreeScope]
$TODOS   = [System.Windows.Automation.Condition]::TrueCondition
$WALKER  = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$PASTA   = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
New-Item -ItemType Directory -Force -Path $PASTA | Out-Null
$LOG     = Join-Path $PASTA 'avell.log'
$SAIDA   = Join-Path (Split-Path $PSScriptRoot -Parent) 'avell-elementos.txt'
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" | Add-Content $LOG; Write-Host $m }

# Nome do checkbox no app para cada modo
$NOME_MODO = @{ Office = 'Office Mode'; Balance = 'Game Mode'; Turbo = 'Turbo Mode' }

# Titulos possiveis da janela do app
$TITULO = 'Gaming Center|Control ?Center|Avell'

# ---------- 1. Abre o app e acha a janela ----------
Start-Process 'shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App'
$janela = $null
for ($i = 0; $i -lt 30 -and -not $janela; $i++) {
    Start-Sleep -Milliseconds 500
    foreach ($w in $AE::RootElement.FindAll($ESCOPO::Children, $TODOS)) {
        if ($w.Current.Name -match $TITULO) { $janela = $w; break }
    }
}
if (-not $janela) {
    $nomes = $AE::RootElement.FindAll($ESCOPO::Children, $TODOS) | ForEach-Object { $_.Current.Name }
    Log "Janela da Avell nao encontrada. Janelas abertas: $($nomes -join ' | ')"
    $nomes | Set-Content $SAIDA -Encoding utf8
    exit 1
}
Log "Janela encontrada: $($janela.Current.Name)"

# ---------- helpers ----------
# Espera ate 8 s por um elemento com esse nome dentro da janela
function Achar($nome) {
    for ($i = 0; $i -lt 16; $i++) {
        $e = $janela.FindAll($ESCOPO::Descendants, $TODOS) | Where-Object { $_.Current.Name -eq $nome } | Select-Object -First 1
        if ($e) { return $e }
        Start-Sleep -Milliseconds 500
    }
    $null
}

# Clica no elemento (ou no pai dele, se o texto nao for clicavel): Invoke, SelectionItem ou Expand
function Acionar($elemento) {
    $atual = $elemento
    for ($nivel = 0; $nivel -lt 4 -and $atual; $nivel++) {
        $p = $null
        if ($atual.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke(); return $true }
        if ($atual.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select(); return $true }
        if ($atual.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand(); return $true }
        $atual = $WALKER.GetParent($atual)
    }
    $false
}

# Marca um checkbox (so se estiver desmarcado; se ja estiver marcado, nao mexe)
function Marcar($elemento) {
    $atual = $elemento
    for ($nivel = 0; $nivel -lt 4 -and $atual; $nivel++) {
        $t = $null
        if ($atual.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$t)) {
            if ($t.Current.ToggleState -ne 'On') { $t.Toggle() }
            return $true
        }
        $atual = $WALKER.GetParent($atual)
    }
    Acionar $elemento
}

function Fechar-App {
    Start-Sleep -Milliseconds 800
    $w = $null
    if ($janela.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern, [ref]$w)) { $w.Close() }
}

# Clica no centro de um elemento e devolve o cursor para onde estava
function Clicar($elemento) {
    $r = $elemento.Current.BoundingRectangle
    if ($r.IsEmpty) { return $false }
    $antes = [System.Windows.Forms.Cursor]::Position
    [Avell.Mouse]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
    Start-Sleep -Milliseconds 80
    [Avell.Mouse]::mouse_event(0x2, 0, 0, 0, [UIntPtr]::Zero)   # botao esquerdo pressionado
    [Avell.Mouse]::mouse_event(0x4, 0, 0, 0, [UIntPtr]::Zero)   # botao esquerdo solto
    Start-Sleep -Milliseconds 80
    [Avell.Mouse]::SetCursorPos($antes.X, $antes.Y)
    $true
}

# Janela normal e na frente (para o clique cair nela)
$wp = $null
if ($janela.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern, [ref]$wp)) { $wp.SetWindowVisualState('Normal') }
try { $janela.SetFocus() } catch {}

# ---------- 2. Navega ate Mode Selecting ----------
# O app lembra a ultima tela; se estiver na Home, clica em "Performance" antes
$itemModos = $janela.FindAll($ESCOPO::Descendants, $TODOS) | Where-Object { $_.Current.Name -eq 'Mode Selecting' -and $_.Current.ControlType.ProgrammaticName -eq 'ControlType.ListItem' } | Select-Object -First 1
if (-not $itemModos) {
    $perf = Achar 'Performance'
    if ($perf) { [void](Clicar $perf); Start-Sleep -Milliseconds 1500 }
    $itemModos = Achar 'Mode Selecting'
}
if ($itemModos) { [void](Acionar $itemModos); Start-Sleep -Milliseconds 1000 } else { Log "Nao achei 'Mode Selecting'." }

# ---------- 3a. Diagnostico ----------
if ($Listar -or -not $Modo) {
    $janela.FindAll($ESCOPO::Descendants, $TODOS) | ForEach-Object {
        $tg = $null; $estado = ''
        if ($_.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$tg)) { $estado = " [$($tg.Current.ToggleState)]" }
        "{0,-28} | {1}{2}" -f $_.Current.ControlType.ProgrammaticName.Replace('ControlType.', ''), $_.Current.Name, $estado
    } | Set-Content $SAIDA -Encoding utf8
    Log "Elementos salvos em $SAIDA"
    exit 0
}

# ---------- 3b. Marca o modo e fecha o app ----------
# O quadradinho do modo e a imagem logo antes do texto (ex.: [ ] Turbo Mode)
$texto = Achar $NOME_MODO[$Modo]
if (-not $texto) { Log "Nao achei '$($NOME_MODO[$Modo])'. Rode com -Listar para diagnostico."; Fechar-App; exit 1 }
$caixa = $WALKER.GetPreviousSibling($texto)
if (-not $caixa -or $caixa.Current.ControlType.ProgrammaticName -ne 'ControlType.Image') { $caixa = $texto }   # sem imagem: clica no proprio texto
if (Clicar $caixa) {
    Log "Avell: $($NOME_MODO[$Modo]) ativado."
    # Guarda o modo atual (o notch le esse arquivo para mostrar qual esta ativo)
    Set-Content -Path (Join-Path $PASTA 'avell-modo.txt') -Value $Modo -Encoding ascii
} else { Log "Nao consegui clicar em '$($NOME_MODO[$Modo])'." }
Start-Sleep -Milliseconds 700
Fechar-App
