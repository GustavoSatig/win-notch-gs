# Teste das miniaturas do dock (dock-thumbs.ps1 e dock-thumbs.cs): conversão dos retângulos, quando pode haver miniatura,
# limpeza ao mudar a área clicável e o C# real (Fit, Show sem janela, composição). Funções reais do host com o DWM falso:
# nada de janela, miniatura de verdade nem config.json real. O C# real roda num powershell.exe separado, depois dos tipos do host.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\miniaturas.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[object]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add($obj) }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o DWM falso: guarda o que o host pediu (o tipo real é testado no powershell.exe separado, mais abaixo) -----
Add-Type -TypeDefinition @'
namespace Notch2.DockThumbs {
    public static class Live {
        public static int Clears;
        public static int Shows;
        public static string LastIds = "";
        public static string LastBoxes = "";
        public static long NoImage = 102; // esta janela "está minimizada sem imagem": fica de fora dos desenhados
        public static bool Boom;
        public static bool CompositionOn() { return true; }
        public static void Clear() { Clears++; }
        public static string[] Show(System.IntPtr dest, long[] ids, int[] ltrb) {
            if (Boom) throw new System.InvalidOperationException("falhou");
            Shows++;
            LastIds = string.Join(",", System.Array.ConvertAll(ids, delegate (long i) { return i.ToString(); }));
            LastBoxes = string.Join(",", System.Array.ConvertAll(ltrb, delegate (int i) { return i.ToString(); }));
            var shown = new System.Collections.Generic.List<string>();
            foreach (long id in ids) if (id != NoImage) shown.Add(id.ToString());
            return shown.ToArray();
        }
    }
}
'@
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'region.ps1') @('Test-HitNumber'))) { . $b }
foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'dock-thumbs.ps1') @('Test-DockThumbsAllowed', 'Test-DockThumbBoxInside', 'Test-DockThumbBoxesInside', 'ConvertTo-DockThumbRects', 'Send-DockThumbsShown', 'Clear-DockThumbs', 'Set-DockThumbs', 'Test-DockThumbsInRegion'))) { . $b }
# Get-SurfaceWindow (dock-window.ps1): aqui só existe a janela principal
function Get-SurfaceWindow([string]$surface = 'notch') { @{ surface = 'notch'; win = $null; wv = $null; hwnd = $script:hwnd; hitRects = $script:hitRects } }
$DOCK_THUMBS_MAX = 6
$script:dockThumbIds = @(); $script:dockThumbBoxes = @()

# ---------- 1. Quando pode haver miniatura ----------
$on = @{ dock = @{ miniaturas = $true } }; $off = @{ dock = @{ miniaturas = $false } }
$cases = @(
    @('tudo certo', $on, $true, $false, $false, $true),
    @('ajuste desligado', $off, $true, $false, $false, $false),
    @('dock sem observar (dockOn falso)', $on, $false, $false, $false, $false),
    @('Modo Jogo', $on, $true, $true, $false, $false),
    @('tela cheia', $on, $true, $false, $true, $false),
    @('Modo Jogo e tela cheia', $on, $true, $true, $true, $false),
    @('sem configuração', $null, $true, $false, $false, $false),
    @('sem seção dock', @{}, $true, $false, $false, $false),
    @('miniaturas com lixo ("sim") não liga', @{ dock = @{ miniaturas = 'sim' } }, $true, $false, $false, $false)
)
foreach ($c in $cases) { Check "permitido: $($c[0])" (Test-DockThumbsAllowed $c[1] $c[2] $c[3] $c[4]) $c[5] }

# ---------- 2. Retângulos: CSS x zoom x escala, validação e área clicável ----------
$REGION = , @(0, 0, 1350, 630)                       # janela 900 x 420 DIPs a 150%
$KNOWN = @{ '101' = $true; '102' = $true; '103' = $true; '104' = $true; '105' = $true; '106' = $true; '107' = $true; '108' = $true }
function Item($id, $x, $y, $w, $h) { @{ id = $id; x = $x; y = $y; w = $w; h = $h } }
function Box($r) { if ($r.Count -eq 0) { return 'vazio' }; ($r | ForEach-Object { "$($_.id):$($_.l),$($_.t),$($_.r),$($_.b)" }) -join ' ' }
function Rects($items, $region = $REGION, [double]$scale = 1.5, [double]$zoom = 1.0, [int]$cap = 6) { @(ConvertTo-DockThumbRects $items $KNOWN $scale $zoom $region $cap) }

Check 'rects: escala 1,5 e zoom 1' (Box (Rects @((Item '101' 10 20 168 105)))) '101:15,30,267,188'
Check 'rects: escala 1,5 x zoom 1,15 (G)' (Box (Rects @((Item '101' 10 21 168 105)) $REGION 1.5 1.15)) '101:17,36,307,217'
Check 'rects: escala 1 (AOC a 100%)' (Box (Rects @((Item '101' 10 20 168 105)) $REGION 1.0 1.0)) '101:10,20,178,125'
Check 'rects: dois itens na ordem' (Box (Rects @((Item '101' 10 20 100 60), (Item '102' 120 20 100 60)))) '101:15,30,165,120 102:180,30,330,120'
Check 'rects: id desconhecido fica de fora' (Box (Rects @((Item '999' 10 20 100 60), (Item '101' 10 20 100 60)))) '101:15,30,165,120'
Check 'rects: id repetido só entra uma vez' (Box (Rects @((Item '101' 10 20 100 60), (Item '101' 200 20 100 60)))) '101:15,30,165,120'
Check 'rects: id que não é texto (número)' (Box (Rects @((Item 101 10 20 100 60)))) 'vazio'
Check 'rects: x NaN' (Box (Rects @((Item '101' ([double]::NaN) 20 100 60)))) 'vazio'
Check 'rects: y infinito' (Box (Rects @((Item '101' 10 ([double]::PositiveInfinity) 100 60)))) 'vazio'
Check 'rects: valor em texto ("10")' (Box (Rects @((Item '101' '10' 20 100 60)))) 'vazio'
Check 'rects: valor nulo' (Box (Rects @((Item '101' $null 20 100 60)))) 'vazio'
Check 'rects: w = 0' (Box (Rects @((Item '101' 10 20 0 60)))) 'vazio'
Check 'rects: h negativo' (Box (Rects @((Item '101' 10 20 100 -5)))) 'vazio'
Check 'rects: item nulo' (Box (Rects @($null, (Item '101' 10 20 100 60)))) '101:15,30,165,120'
Check 'rects: sem itens ($null)' (Box (Rects $null)) 'vazio'
Check 'rects: lista vazia' (Box (Rects @())) 'vazio'
Check 'rects: passa 1 px da direita da região' (Box (Rects @((Item '101' 700 20 200.7 60)))) 'vazio'
Check 'rects: encosta exato na direita da região' (Box (Rects @((Item '101' 700 20 200 60)))) '101:1050,30,1350,120'
Check 'rects: inteiro fora da região' (Box (Rects @((Item '101' 1000 20 100 60)))) 'vazio'
Check 'rects: acima da região (y negativo)' (Box (Rects @((Item '101' 10 -4 100 60)))) 'vazio'
Check 'rects: sem região nenhuma nada passa' (Box (Rects @((Item '101' 10 20 100 60)) @())) 'vazio'
# Dock: a região é a união de duas peças (base e cartão); a miniatura tem de caber inteira numa delas
$TWO = @(@(300, 500, 1050, 630), @(150, 200, 1200, 480))
Check 'rects: caixa dentro do cartão (2ª peça)' (Box (Rects @((Item '101' 120 140 168 105)) $TWO)) '101:180,210,432,368'
Check 'rects: caixa que cruza o vão entre as peças' (Box (Rects @((Item '101' 120 250 168 105)) $TWO)) 'vazio'
$seven = @(1..7 | ForEach-Object { Item ('10' + $_) (10 + 30 * $_) 20 20 20 })
Check 'rects: 7 itens viram 6' (@(Rects $seven).Count) 6
Check 'rects: o sexto é o último que entra' ((Rects $seven)[-1].id) '106'
Check 'rects: cap menor (2)' (@(Rects $seven $REGION 1.5 1.0 2).Count) 2
$mixed = @((Item '999' 10 20 100 60), (Item '101' 10 20 100 60), (Item '102' 1000 20 100 60), (Item '103' 130 20 100 60))
Check 'rects: inválidos não gastam o limite' (Box (Rects $mixed $REGION 1.5 1.0 2)) '101:15,30,165,120 103:195,30,345,120'
# Como a interface manda (JSON lido pelo host)
$json = '{"items":[{"id":"101","x":10,"y":20,"w":168,"h":105},{"id":"102","x":186,"y":20,"w":168,"h":105}]}' | ConvertFrom-Json
Check 'rects: JSON da interface' (Box (Rects $json.items)) '101:15,30,267,188 102:279,30,531,188'
$empty = '{"items":[]}' | ConvertFrom-Json
Check 'rects: JSON com items vazio' (Box (Rects $empty.items)) 'vazio'

# ---------- 3. Caixas dentro da região ----------
Check 'dentro: caixa inteira' (Test-DockThumbBoxesInside @(, @(10, 10, 100, 100)) $REGION) $true
Check 'dentro: sem caixas' (Test-DockThumbBoxesInside @() $REGION) $true
Check 'dentro: uma das duas fora' (Test-DockThumbBoxesInside @(@(10, 10, 100, 100), @(10, 10, 100, 700)) $REGION) $false
Check 'dentro: região encolheu' (Test-DockThumbBoxesInside @(, @(10, 10, 100, 100)) (, @(50, 0, 1350, 630))) $false

# ---------- 4. Set-DockThumbs / Clear-DockThumbs / bounds, com o DWM falso ----------
$script:notchSettings = @{ dock = @{ miniaturas = $true } }
$script:dockOn = $true; $script:gameOn = $false; $script:fullscreen = $false
$script:hwnd = [IntPtr]4242; $script:scale = 1.5; $script:zoomFactor = 1.0; $script:hitRects = $REGION
$script:dockWindowIds = $KNOWN; $script:dockApps = @()
function Msg($items) { [pscustomobject]@{ type = 'dockThumbs'; items = $items } }
function Reset-Fake { [Notch2.DockThumbs.Live]::Clears = 0; [Notch2.DockThumbs.Live]::Shows = 0; [Notch2.DockThumbs.Live]::LastIds = ''; [Notch2.DockThumbs.Live]::Boom = $false; $script:sent.Clear(); $script:logged.Clear() }
function Shown { @($script:sent | Where-Object { $_.type -eq 'dockThumbsShown' } | ForEach-Object { '[' + (@($_.ids) -join ',') + ']' }) }

Reset-Fake
Set-DockThumbs (Msg @((Item '101' 10 20 168 105), (Item '102' 186 20 168 105)))
Check 'set: pediu as duas ao DWM, em pixels físicos' @([Notch2.DockThumbs.Live]::Shows, [Notch2.DockThumbs.Live]::LastIds, [Notch2.DockThumbs.Live]::LastBoxes) @(1, '101,102', '15,30,267,188,279,30,531,188')
Check 'set: avisou só o que foi desenhado (102 sem imagem fica de fora)' (Shown) @('[101]')
Check 'set: guardou as caixas para conferir a região' $script:dockThumbBoxes.Count 2
Set-DockThumbs (Msg @((Item '101' 10 20 168 105), (Item '102' 186 20 168 105)))
Check 'set: pedido igual não repete o aviso' (Shown) @('[101]')
Set-DockThumbs (Msg @())
Check 'set: lista vazia tira tudo e avisa []' (@([Notch2.DockThumbs.Live]::Clears) + @(Shown)) @(1, '[101]', '[]')
Check 'set: sem caixas guardadas depois de limpar' $script:dockThumbBoxes.Count 0
Clear-DockThumbs
Check 'limpar sem nada desenhado não manda aviso' (Shown) @('[101]', '[]')

# Não permitido: limpa em vez de desenhar
foreach ($case in @(
    @('Modo Jogo', { $script:gameOn = $true }, { $script:gameOn = $false }),
    @('tela cheia', { $script:fullscreen = $true }, { $script:fullscreen = $false }),
    @('dock fora da tela', { $script:dockOn = $false }, { $script:dockOn = $true }),
    @('ajuste desligado', { $script:notchSettings = $off }, { $script:notchSettings = $on }))) {
    Reset-Fake
    & $case[1]
    Set-DockThumbs (Msg @((Item '101' 10 20 168 105)))
    Check "set com $($case[0]): não desenha" @([Notch2.DockThumbs.Live]::Shows, [Notch2.DockThumbs.Live]::Clears) @(0, 1)
    & $case[2]
}
# Pedido inválido (id desconhecido, fora da região) também limpa
Reset-Fake
Set-DockThumbs (Msg @((Item '999' 10 20 168 105)))
Check 'set: só id desconhecido não desenha e limpa' @([Notch2.DockThumbs.Live]::Shows, [Notch2.DockThumbs.Live]::Clears) @(0, 1)
Reset-Fake
Set-DockThumbs (Msg @((Item '101' 1100 20 168 105)))
Check 'set: caixa fora da região não desenha' @([Notch2.DockThumbs.Live]::Shows, [Notch2.DockThumbs.Live]::Clears) @(0, 1)

# Modo Jogo ligando com miniatura na tela: o host limpa e avisa
Reset-Fake
Set-DockThumbs (Msg @((Item '101' 10 20 168 105)))
Clear-DockThumbs
Check 'limpar com miniatura na tela avisa []' (Shown) @('[101]', '[]')

# bounds: a região encolhe e a miniatura fica fora dela -> sai; região que continua cobrindo -> fica
Reset-Fake
Set-DockThumbs (Msg @((Item '101' 10 20 168 105)))
$script:hitRects = , @(0, 0, 1350, 700)
Test-DockThumbsInRegion
Check 'bounds: região continua cobrindo, a miniatura fica' @([Notch2.DockThumbs.Live]::Clears, $script:dockThumbBoxes.Count) @(0, 1)
$script:hitRects = , @(100, 0, 1350, 630)
Test-DockThumbsInRegion
Check 'bounds: região encolheu e deixou a miniatura fora, ela sai e avisa' (@([Notch2.DockThumbs.Live]::Clears, $script:dockThumbBoxes.Count) + @(Shown)) @(1, 0, '[101]', '[]')
Test-DockThumbsInRegion
Check 'bounds sem miniatura não faz nada' ([Notch2.DockThumbs.Live]::Clears) 1
$script:hitRects = $REGION

# Falha do DWM: loga só o app (sem título) e limpa
Reset-Fake
$script:dockApps = @(@{ key = 'exe:c:\apps\code.exe'; windows = @(@{ id = '101'; title = 'segredo.txt - Bloco de Notas' }) })
[Notch2.DockThumbs.Live]::Boom = $true
Set-DockThumbs (Msg @((Item '101' 10 20 168 105)))
Check 'falha: o log tem o .exe e não o título' @(($script:logged | Where-Object { $_ -like 'Miniatura: falhou*code.exe*' }).Count, ($script:logged | Where-Object { $_ -like '*segredo*' }).Count) @(1, 0)
Check 'falha: limpou' ([Notch2.DockThumbs.Live]::Clears -ge 1) $true
[Notch2.DockThumbs.Live]::Boom = $false

# ---------- 5. O C# real (num powershell.exe separado, depois dos tipos do host) ----------
$read = { param($f) [IO.File]::ReadAllText((Join-Path $HOST_DIR $f)) }
$child = @"
`$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText('$HOST_DIR\native.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\watchers.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\system.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\apps.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\taskbar.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\monitors.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\dock.cs')) -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\region.cs'))
Add-Type -TypeDefinition ([IO.File]::ReadAllText('$HOST_DIR\dock-thumbs.cs'))
function Out-Fit(`$name, `$w, `$h, `$l, `$t, `$r, `$b) { `$f = [Notch2.DockThumbs.Live]::Fit(`$w, `$h, `$l, `$t, `$r, `$b); "`$name=" + `$(if (`$null -eq `$f) { 'null' } else { `$f -join ',' }) }
'tipo=' + [bool]('Notch2.DockThumbs.Live' -as [type])
Out-Fit 'igual' 480 300 0 0 168 105
Out-Fit 'fisico150' 720 450 15 30 267 187
Out-Fit 'retrato' 200 400 10 20 110 120
Out-Fit 'larga' 1600 400 0 0 168 105
Out-Fit 'pequena' 50 40 0 0 168 105
Out-Fit 'fonte0' 0 0 0 0 168 105
Out-Fit 'fonteNeg' -5 300 0 0 168 105
Out-Fit 'caixaVazia' 480 300 10 10 10 50
Out-Fit 'caixaInvertida' 480 300 100 10 50 50
Out-Fit 'fina' 1000 1 0 0 168 105
'composicao=' + ([Notch2.DockThumbs.Live]::CompositionOn() -is [bool])
'showSemDestino=' + ([Notch2.DockThumbs.Live]::Show([IntPtr]::Zero, [long[]]@(1), [int[]]@(0, 0, 10, 10)).Count)
'showJanelaInexistente=' + ([Notch2.DockThumbs.Live]::Show([IntPtr]1, [long[]]@(987654321), [int[]]@(0, 0, 100, 100)).Count)
'showSemCaixas=' + ([Notch2.DockThumbs.Live]::Show([IntPtr]1, [long[]]@(1, 2), [int[]]@(0, 0, 10, 10)).Count)
'showSemIds=' + ([Notch2.DockThumbs.Live]::Show([IntPtr]1, `$null, `$null).Count)
[Notch2.DockThumbs.Live]::Clear()
'clear=ok'
"@
$childFile = Join-Path ([IO.Path]::GetTempPath()) ('notch-miniaturas-' + [guid]::NewGuid().ToString('n').Substring(0, 8) + '.ps1')
[IO.File]::WriteAllText($childFile, $child, (New-Object Text.UTF8Encoding($true)))
$ErrorActionPreference = 'Continue'
try {
    $out = & "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $childFile 2>&1 | ForEach-Object { [string]$_ }
} finally { Remove-Item $childFile -ErrorAction SilentlyContinue; $ErrorActionPreference = 'Stop' }
$res = @{}
foreach ($line in $out) { if ($line -match '^([A-Za-z0-9]+)=(.*)$') { $res[$Matches[1]] = $Matches[2] } else { Write-Host "      (saída) $line" } }
Check 'C#: dock-thumbs.cs compila depois dos tipos do host' $res.tipo 'True'
Check 'Fit: mesma proporção da caixa' $res.igual '0,0,168,105'
Check 'Fit: fonte de 720 x 450 (480 x 300 a 150%) na caixa física, 1 px de folga na largura' $res.fisico150 '15,30,266,187'
Check 'Fit: retrato centraliza na horizontal' $res.retrato '35,20,85,120'
Check 'Fit: janela larga centraliza na vertical' $res.larga '0,31,168,73'
Check 'Fit: janela pequena não é ampliada' $res.pequena '59,32,109,72'
Check 'Fit: fonte 0 x 0 devolve null' $res.fonte0 'null'
Check 'Fit: fonte negativa devolve null' $res.fonteNeg 'null'
Check 'Fit: caixa vazia devolve null' $res.caixaVazia 'null'
Check 'Fit: caixa invertida devolve null' $res.caixaInvertida 'null'
Check 'Fit: janela finíssima nunca chega a 0 de altura' $res.fina '0,52,168,53'
Check 'composição: devolve um booleano' $res.composicao 'True'
Check 'Show sem janela de destino: nada desenhado' $res.showSemDestino '0'
Check 'Show com janela que não existe: nada desenhado' $res.showJanelaInexistente '0'
Check 'Show com caixas faltando: nada desenhado' $res.showSemCaixas '0'
Check 'Show sem ids: nada desenhado' $res.showSemIds '0'
Check 'Clear não dá erro' $res.clear 'ok'

# ---------- 6. Arquivos ----------
$ps1 = Join-Path $HOST_DIR 'dock-thumbs.ps1'
$bytes = [IO.File]::ReadAllBytes($ps1)
Check 'dock-thumbs.ps1 tem BOM UTF-8 (tem acento)' ($bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) $true

if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
