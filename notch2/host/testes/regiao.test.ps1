# Teste da área clicável em retângulos (region.ps1 e region.cs): conversão dos rects e união de regiões do GDI
# Carrega antes os tipos do host (native.cs e os .cs de apps, taskbar, dock, monitors, watchers, system), como no notch real,
# para pegar conflito de nome entre os C# em memória. Não abre janela nem mexe no sistema.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\regiao.test.ps1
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
$read = { param($f) [IO.File]::ReadAllText((Join-Path $HOST_DIR $f)) }

# ----- tipos do host antes (mesma ordem do notch2.ps1) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition (& $read 'native.cs')
Add-Type -TypeDefinition (& $read 'watchers.cs') -ReferencedAssemblies WindowsBase
Add-Type -TypeDefinition (& $read 'system.cs')
Add-Type -TypeDefinition (& $read 'apps.cs')
Add-Type -TypeDefinition (& $read 'taskbar.cs')
Add-Type -TypeDefinition (& $read 'monitors.cs')
Add-Type -TypeDefinition (& $read 'dock.cs') -ReferencedAssemblies WindowsBase
. (Join-Path $HOST_DIR 'region.ps1')
Check 'region.cs compilou depois dos tipos do host' ([bool]('Notch2.Region.Rgn' -as [type])) $true
Check 'nenhum "Região (compilar)" no log' (@($script:logged | Where-Object { $_ -like 'Região (compilar)*' }).Count) 0

# ----- ConvertTo-HitRects -----
function New-HitCss($x, $y, $w, $h) { [pscustomobject]@{ x = $x; y = $y; w = $w; h = $h } }
function Flat($list) { @($list | ForEach-Object { '[' + ($_ -join ' ') + ']' }) -join '' }
$BOX = @(10, 300, 600, 120)   # contém tudo (px de CSS)
$single = '[10 300 610 420]'

Check 'sem rects: o retângulo de sempre' (Flat (ConvertTo-HitRects $BOX $null 1 1 900 420)) $single
Check 'válido (2): base e cartão' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 50 374 600 46), (New-HitCss 200 100 380 274)) 1 1 900 420)) '[50 374 650 420][200 100 580 374]'
$one = ConvertTo-HitRects $BOX @((New-HitCss 50 374 600 46)) 1 1 900 420   # atribuído como no Set-HitRegion
Check '1 item continua lista de 1' $one.Count 1
Check '1 item: o próprio retângulo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 50 374 600 46)) 1 1 900 420)) '[50 374 650 420]'
$five = @((New-HitCss 0 0 10 10), (New-HitCss 0 0 10 10), (New-HitCss 0 0 10 10), (New-HitCss 0 0 10 10), (New-HitCss 0 0 10 10))
Check '5 itens: só o que contém tudo' (Flat (ConvertTo-HitRects $BOX $five 1 1 900 420)) $single
$four = ConvertTo-HitRects $BOX @($five[0..3]) 1 1 900 420
Check '4 itens: aceita' $four.Count 4
Check 'lista vazia: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @() 1 1 900 420)) $single
Check 'NaN: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 50 374 600 46), (New-HitCss ([double]::NaN) 0 10 10)) 1 1 900 420)) $single
Check 'texto no lugar de número: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss '50' 374 600 46)) 1 1 900 420)) $single
Check 'largura negativa: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 50 374 -600 46)) 1 1 900 420)) $single
Check 'altura zero: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 50 374 600 0)) 1 1 900 420)) $single
Check 'fora da janela: o que contém tudo' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 950 10 40 40)) 1 1 900 420)) $single
Check 'cortado à janela' (Flat (ConvertTo-HitRects $BOX @((New-HitCss (-30) (-30) 100 100), (New-HitCss 850 400 100 100)) 1 1 900 420)) '[0 0 70 70][850 400 900 420]'
# 150% x G (1,15): px de CSS x 1,725; janela 900 x 420 DIPs = 1350 x 630 px
Check 'escala 1,5 x zoom 1,15' (Flat (ConvertTo-HitRects $BOX @((New-HitCss 100 200 300 43.5), (New-HitCss 0 300 900 200)) 1.5 1.15 900 420)) '[172 345 690 420][0 518 1350 630]'   # 517,5 vira 518 ([int] arredonda para o par)
Check 'decimal do JSON (ConvertFrom-Json)' (Flat (ConvertTo-HitRects $BOX (ConvertFrom-Json '[{"x":10.5,"y":20,"w":30,"h":40}]') 1 1 900 420)) '[10 20 40 60]'

# ----- União, caixa e ponto dentro (GDI de verdade, sem janela) -----
$base = @(138, 374, 762, 420)    # dock
$menu = @(260, 100, 640, 374)    # menu do app em cima, encostado
$rgn = [Notch2.Region.Rgn]::Union([int[]]($base + $menu))
try {
    Check 'Union devolve região' ($rgn -ne [IntPtr]::Zero) $true
    Check 'Box = o que contém os dois' ([Notch2.Region.Rgn]::Box($rgn)) @(138, 100, 762, 420)
    Check 'dentro do dock' ([Notch2.Region.Rgn]::Contains($rgn, 150, 400)) $true
    Check 'dentro do menu' ([Notch2.Region.Rgn]::Contains($rgn, 300, 150)) $true
    Check 'na emenda menu/dock' ([Notch2.Region.Rgn]::Contains($rgn, 400, 374)) $true
    Check 'ao lado do menu (acima do dock): fora' ([Notch2.Region.Rgn]::Contains($rgn, 150, 300)) $false
    Check 'acima de tudo: fora' ([Notch2.Region.Rgn]::Contains($rgn, 400, 50)) $false
} finally { [Notch2.Region.Rgn]::Delete($rgn) }
Check 'Union de lista vazia' ([Notch2.Region.Rgn]::Union([int[]]@())) ([IntPtr]::Zero)
Check 'Contains em região nula' ([Notch2.Region.Rgn]::Contains([IntPtr]::Zero, 1, 1)) $false

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
