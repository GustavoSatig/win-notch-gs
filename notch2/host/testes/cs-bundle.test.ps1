# Teste da compilação junta dos .cs do host (cs-bundle.ps1): a lista e as linhas de Add-Type dos módulos não podem se desencontrar,
# o bundle compila sem log de erro, o módulo se pula quando o tipo já existe e, se um .cs quebrar, cada módulo volta a compilar o seu.
# Não abre janela nem mexe no sistema (o plano B roda num PowerShell filho, com uma cópia dos arquivos numa pasta temporária).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\cs-bundle.test.ps1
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

# ----- o bundle de verdade (mesma ordem do notch2.ps1: WPF, native.cs, cs-bundle.ps1) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'compilação junta sem nada no log' (@($script:logged).Count) 0
Check 'todos os arquivos da lista entraram' (@($script:csBundled).Count) (@($CS_BUNDLE).Count)
Check 'a lista não repete arquivo' (@($CS_BUNDLE | Select-Object -Unique).Count) (@($CS_BUNDLE).Count)
foreach ($t in 'Notch2.Dock.AppBar', 'Notch2.StateWatch', 'Notch2.Region.Rgn', 'Notch2.DockThumbs.Live') {
    Check "tipo $t existe" ([bool]($t -as [type])) $true
}

# ----- painel do Windows na frente não é tela cheia nova (o Windows responde "tela cheia" com ele aberto) -----
Check 'donos dos painéis do Windows' @('ShellHost', 'ShellExperienceHost', 'StartMenuExperienceHost', 'SearchHost' | ForEach-Object { [Notch2.StateWatch]::IsShellPanelName($_) }) @($true, $true, $true, $true)
Check 'jogo, app comum e vazio não são painel' @('cs2', 'explorer', $null | ForEach-Object { [Notch2.StateWatch]::IsShellPanelName($_) }) @($false, $false, $false)
Check 'painel sem jogo atrás: não vira tela cheia' ([Notch2.StateWatch]::FullscreenBehindPanel($true, $false, $true)) $false
Check 'painel por cima do jogo: continua tela cheia' ([Notch2.StateWatch]::FullscreenBehindPanel($true, $true, $true)) $true
Check 'jogo na frente: tela cheia' ([Notch2.StateWatch]::FullscreenBehindPanel($true, $false, $false)) $true
Check 'saiu da tela cheia com o painel aberto: saiu' ([Notch2.StateWatch]::FullscreenBehindPanel($false, $true, $true)) $false

# ----- a lista e os módulos: todo .cs de tipo tem uma linha protegida, e só uma -----
$sites = @()
foreach ($f in (Get-ChildItem $HOST_DIR -Filter *.ps1 | Where-Object { $_.Name -ne 'cs-bundle.ps1' })) {
    foreach ($line in [IO.File]::ReadAllLines($f.FullName)) {
        if ($line -match 'Add-Type' -and $line -match '-TypeDefinition' -and $line -match "'([a-z0-9-]+\.cs)'") {
            $cs = $Matches[1]
            $sites += [pscustomobject]@{ file = $f.Name; cs = $cs; guarded = ($line -match [regex]::Escape("`$script:csBundled -notcontains '$cs'")) }
        }
    }
}
foreach ($cs in $CS_BUNDLE) {
    $mine = @($sites | Where-Object { $_.cs -eq $cs })
    Check "$cs tem exatamente uma linha de Add-Type nos módulos" $mine.Count 1
    Check "${cs}: a linha do módulo está protegida pelo csBundled" (@($mine | Where-Object { $_.guarded }).Count) 1
    Check "$cs existe na pasta do host" (Test-Path (Join-Path $HOST_DIR $cs)) $true
}
foreach ($s in $sites) { Check "$($s.file): $($s.cs) (protegido) está na lista do bundle" (($CS_BUNDLE -contains $s.cs) -or -not $s.guarded) $true }
$unbundled = @(Get-ChildItem $HOST_DIR -Filter *.cs | Where-Object { $CS_BUNDLE -notcontains $_.Name } | ForEach-Object { $_.Name })
Check 'só o native.cs (compilado como MemberDefinition) fica fora da lista' $unbundled @('native.cs')

# ----- o módulo se pula quando o tipo já existe (region.ps1 tem só a linha de compilação e uma constante) -----
. (Join-Path $HOST_DIR 'region.ps1')
$copies = @([AppDomain]::CurrentDomain.GetAssemblies() | ForEach-Object { try { $_.GetType('Notch2.Region.Rgn') } catch { $null } } | Where-Object { $_ })
Check 'region.ps1 não compilou o tipo de novo (uma definição só)' $copies.Count 1
Check 'nada no log depois de carregar o módulo' (@($script:logged).Count) 0

# ----- plano B: um .cs com erro derruba só a compilação junta; cada módulo compila o seu -----
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-bundle-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    foreach ($n in (@($CS_BUNDLE) + 'native.cs')) { Copy-Item (Join-Path $HOST_DIR $n) (Join-Path $tmp $n) }
    Copy-Item (Join-Path $HOST_DIR 'cs-bundle.ps1') (Join-Path $tmp 'cs-bundle.ps1')
    Add-Content -LiteralPath (Join-Path $tmp 'apps.cs') -Value 'esta linha nao compila }}}'   # estraga um arquivo
    $child = Join-Path $tmp 'filho.ps1'
    [IO.File]::WriteAllText($child, @'
$ErrorActionPreference = 'Stop'
$logged = New-Object System.Collections.Generic.List[string]
function Write-NotchLog($msg) { $logged.Add([string]$msg) }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'native.cs')))
. (Join-Path $PSScriptRoot 'cs-bundle.ps1')
'bundled=' + @($script:csBundled).Count
'logs=' + $logged.Count
foreach ($l in $logged) { 'log=' + $l }
'region-ainda-nao-existe=' + (-not [bool]('Notch2.Region.Rgn' -as [type]))
'@, (New-Object System.Text.UTF8Encoding($true)))
    $out = @(& "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $child 2>&1 | ForEach-Object { [string]$_ })
    Check 'plano B: nenhum arquivo entra na lista quando um .cs quebra' ($out | Where-Object { $_ -like 'bundled=*' }) 'bundled=0'
    Check 'plano B: o log diz que a compilação junta falhou' (@($out | Where-Object { $_ -like 'log=Tipos do host: compilação junta falhou*compilando um por um' }).Count) 1
    Check 'plano B: nenhum tipo ficou pela metade (os módulos compilam o seu depois)' ($out | Where-Object { $_ -like 'region-ainda-nao-existe=*' }) 'region-ainda-nao-existe=True'
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'tudo ok' -ForegroundColor Green
exit 0
