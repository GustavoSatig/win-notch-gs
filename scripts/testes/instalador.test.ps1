# Teste do instalador do Windows (scripts\instalar.ps1 + scripts\notch-pacote.ps1 + modo pacote do scripts\notch.ps1).
# Tudo isolado em %TEMP%: NOTCH_TESTE=1 (trava), pastas de instalação, dados, atalhos, settings do Claude e registro falsos,
# servidor local só em 127.0.0.1 (scripts\testes\servidor-release.js, serve tudo como application/octet-stream sem charset)
# e pacotes montados com montar-pacote.ps1 -VersaoFalsa. Nada de %LOCALAPPDATA%\Programs real, shell:startup, Menu Iniciar,
# registro ou ~/.claude reais, e o notch aberto não é tocado (todo teste roda com NOTCH_SEM_ABRIR=1).
# Precisa de notch2\ui\dist e notch2\host\lib prontos na raiz do repositório (num worktree: copie da main) e do Node na máquina.
# Parte "Aplicativos instalados e desinstalar": a entrada vai para o NOTCH_FAKE_REGISTRY (JSON), nunca para o HKCU de verdade
# (o teste compara a chave real antes e depois); o Desinstalar roda pelo QuietUninstallString gravado, como o Windows faria.
# Parte "Node portátil" (w e v): o servidor local serve um zip no formato do nodejs.org com uma CÓPIA do node.exe assinado da máquina
# (OpenJS Foundation, 20.19+; sem ele a parte v é pulada) e um zip com um "node.exe" de texto (nunca executado). O pacote.json de teste
# traz o sha256 desses zips; NOTCH_SEM_NODE=1 faz o instalador ignorar o Node do sistema. O PATH do usuário vai para a chave "path" do
# NOTCH_FAKE_REGISTRY (o teste compara o PATH de verdade antes e depois). NOTCH_NODE_RESPOSTA=s|n responde a pergunta (só com NOTCH_TESTE=1).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\instalador.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
$REPO = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$script:failures = 0
$script:inicio = Get-Date
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Assert([string]$name, [bool]$cond, [string]$detail = '') {
    if ($cond) { Write-Host "ok    $name" } else { Write-Host "FALHA $name$(if ($detail) { "`n      $detail" })"; $script:failures++ }
}

# ---------- apoio ----------
$BASE = Join-Path ([IO.Path]::GetTempPath()) ('notch-instalador-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $BASE
$SRV = Join-Path $BASE 'srv'; $null = New-Item -ItemType Directory -Force -Path $SRV
$script:server = $null

# Apaga uma pasta de teste sem nunca seguir junção: tira antes as junções (rmdir), depois o resto
function Remove-TestTree([string]$dir) {
    if (-not (Test-Path -LiteralPath $dir)) { return }
    $pilha = New-Object System.Collections.Generic.Stack[string]; $pilha.Push($dir)
    while ($pilha.Count -gt 0) {
        $d = $pilha.Pop()
        foreach ($s in [IO.Directory]::GetDirectories($d)) {
            if (([int]([IO.File]::GetAttributes($s) -band [IO.FileAttributes]::ReparsePoint)) -ne 0) { cmd /c rmdir "`"$s`"" | Out-Null } else { $pilha.Push($s) }
        }
    }
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
}

function New-Junction([string]$link, [string]$target) { cmd /c mklink /J "`"$link`"" "`"$target`"" | Out-Null; if (-not (Test-Path -LiteralPath $link)) { throw "mklink falhou: $link" } }
function Get-Target([string]$link) { try { (Get-Item -LiteralPath $link -Force -ErrorAction Stop).Target | Select-Object -First 1 } catch { $null } }

# Roda um programa com variáveis de ambiente de teste, stdin fechado, e devolve { code; out }
function Invoke-Proc([string]$exe, [string]$argLine, [hashtable]$envVars, [string[]]$semVars = @(), [string]$cwd = '') {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe; $psi.Arguments = $argLine
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    if ($cwd) { $psi.WorkingDirectory = $cwd }
    foreach ($k in $envVars.Keys) { $psi.EnvironmentVariables[$k] = [string]$envVars[$k] }
    foreach ($k in $semVars) { if ($psi.EnvironmentVariables.ContainsKey($k)) { $psi.EnvironmentVariables.Remove($k) } }
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit(420000)) { try { $p.Kill() } catch {}; return @{ code = -1; out = 'PASSOU DO TEMPO' } }
    @{ code = $p.ExitCode; out = ($o.Result + "`n" + $e.Result) }
}

# Ambiente de teste de um cenário (cada um com as próprias pastas). NOTCH_RELEASE_API vem depois (precisa da porta)
function New-TestEnv([string]$nome) {
    $raiz = Join-Path $BASE $nome
    foreach ($d in 'dados', 'inst', 'startup', 'programs') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $raiz $d) }
    $settings = Join-Path $raiz 'claude-settings.json'
    [IO.File]::WriteAllText($settings, "{}`n", (New-Object Text.UTF8Encoding $false))
    $tag = [guid]::NewGuid().ToString('N').Substring(0, 8)
    @{
        NOTCH_TESTE = '1'; NOTCH_DATA_DIR = (Join-Path $raiz 'dados'); NOTCH_INSTALL_DIR = (Join-Path $raiz 'inst')
        NOTCH_STARTUP_DIR = (Join-Path $raiz 'startup'); NOTCH_PROGRAMS_DIR = (Join-Path $raiz 'programs')
        NOTCH_CLAUDE_SETTINGS = $settings; NOTCH_FAKE_REGISTRY = (Join-Path $raiz 'registro.json')
        NOTCH_TASK_NAME = "NotchTeste-$tag"; NOTCH_MUTEX_NAME = "Local\notch-teste-$tag"
        NOTCH_SEM_ABRIR = '1'; NOTCH_SIM = '1'; NOTCH_RELEASE_API = "http://127.0.0.1:$($script:port)/latest.json"
        _raiz = $raiz
    }
}

# ---------- servidor ----------
function Start-TestServer {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'node'; $psi.Arguments = '"' + (Join-Path $PSScriptRoot 'servidor-release.js') + '" "' + $SRV + '" 0'
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
    $script:server = [Diagnostics.Process]::Start($psi)
    $linha = $script:server.StandardOutput.ReadLine()
    if ($linha -notmatch '127\.0\.0\.1:(\d+)') { throw "o servidor não subiu: $linha" }
    $script:port = [int]$Matches[1]
}

# latest.json: a release que o servidor oferece (zipDir = subpasta do SRV com o zip e o .sha256; assets = os que a release traz)
function Set-Latest([string]$versao, [string]$zipDir = '', [bool]$comPacote = $true) {
    if (-not $zipDir) { $zipDir = "v$versao" }
    $b = "http://127.0.0.1:$($script:port)"
    $assets = @(@{ name = 'instalar.ps1'; browser_download_url = "$b/instalar.ps1" })
    if ($comPacote) {
        $assets += @{ name = 'notch-windows.zip'; browser_download_url = "$b/$zipDir/notch-windows.zip" }
        $assets += @{ name = 'notch-windows.zip.sha256'; browser_download_url = "$b/$zipDir/notch-windows.zip.sha256" }
    }
    $json = ConvertTo-Json @{ tag_name = "v$versao"; assets = $assets } -Depth 5
    [IO.File]::WriteAllText((Join-Path $SRV 'latest.json'), $json, (New-Object Text.UTF8Encoding $false))
}

# A linha do plano (§0), com o endereço do servidor de teste, colada num powershell.exe 5.1
function Invoke-OneLiner($env_, [string]$extra = '') {
    $cmd = "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm http://127.0.0.1:$($script:port)/instalar.ps1 | iex"
    Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -Command "' + $cmd + '"') $env_
}
function Invoke-InstallerFile($env_, [string]$args2 = '') {
    Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\instalar.ps1') + '" ' + $args2) $env_
}
function Invoke-NotchFrom([string]$raizScripts, $env_, [string]$args2) {
    Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $raizScripts 'scripts\notch.ps1') + '" ' + $args2) $env_
}

# Roda o QuietUninstallString que está no registro falso, como o Windows rodaria
function Invoke-QuietUninstall($env_) {
    $reg = Get-Json $env_.NOTCH_FAKE_REGISTRY
    $q = [string]$reg.uninstall.QuietUninstallString
    if ($q -match '^"([^"]+)" (.*)$') { return (Invoke-Proc $Matches[1] $Matches[2] $env_) }
    throw "QuietUninstallString inesperada: $q"
}

function Get-Json([string]$f) { Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json }
function Get-Versions([string]$inst) { $d = Join-Path $inst 'versoes'; if (Test-Path -LiteralPath $d) { @([IO.Directory]::GetDirectories($d) | ForEach-Object { Split-Path $_ -Leaf } | Sort-Object) } else { @() } }

# ---------- apoio do Node portátil ----------
function Write-TestEntry($zip, [string]$nome, [string]$texto) {
    $e = $zip.CreateEntry($nome); $w = New-Object IO.StreamWriter($e.Open()); $w.Write($texto); $w.Dispose()
}
# Zip no formato do nodejs.org (node-v<x>-win-x64/...). $exeFonte = um node.exe de verdade (copiado); vazio = um "node.exe" de texto (nunca executado)
function New-NodeZip([string]$dest, [string]$versao, [string]$exeFonte) {
    $raiz = "node-v$versao-win-x64"
    $null = New-Item -ItemType Directory -Force -Path (Split-Path $dest -Parent)
    $z = [IO.Compression.ZipFile]::Open($dest, 'Create')
    try {
        if ($exeFonte) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $exeFonte, "$raiz/node.exe", [IO.Compression.CompressionLevel]::Fastest) }
        else { Write-TestEntry $z "$raiz/node.exe" 'isto nao e um executavel' }
        Write-TestEntry $z "$raiz/npm.cmd" 'echo npm'
        Write-TestEntry $z "$raiz/README.md" 'leia-me'
        Write-TestEntry $z "$raiz/evil.dll" 'nao extraia'
    } finally { $z.Dispose() }
}
# Release de teste: o pacote 0.6.0 com o Node do pacote.json trocado (o pacote.json não entra no arquivos.sha256; o zip é refeito)
function New-NodeRelease([string]$nome, [string]$nodeVersao, [string]$nodeUrl, [string]$nodeSha) {
    $dir = Join-Path $SRV $nome; $null = New-Item -ItemType Directory -Force -Path $dir
    $pkg = Join-Path $BASE "pkg-$nome"
    [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $SRV 'v0.6.0\notch-windows.zip'), $pkg)
    $pj = Join-Path $pkg 'pacote.json'
    $txt = [IO.File]::ReadAllText($pj)
    $txt = $txt -replace '"nodeVersao": "[^"]*"', ('"nodeVersao": "' + $nodeVersao + '"')
    $txt = $txt -replace '"nodeArquivo": "[^"]*"', ('"nodeArquivo": "node-v' + $nodeVersao + '-win-x64.zip"')
    $txt = $txt -replace '"nodeUrl": "[^"]*"', ('"nodeUrl": "' + $nodeUrl + '"')
    $txt = $txt -replace '"nodeSha256": "[^"]*"', ('"nodeSha256": "' + $nodeSha + '"')
    [IO.File]::WriteAllText($pj, $txt, (New-Object Text.UTF8Encoding $false))
    $zipOut = Join-Path $dir 'notch-windows.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($pkg, $zipOut, [IO.Compression.CompressionLevel]::Fastest, $false)
    $h = (Get-FileHash $zipOut -Algorithm SHA256).Hash.ToLower()
    [IO.File]::WriteAllText("$zipOut.sha256", "$h  notch-windows.zip`n", (New-Object Text.UTF8Encoding $false))
    Remove-TestTree $pkg
}
# PATH do usuário no registro falso: { valor, tipo }
function Set-FakeUserPath($env_, [string]$valor, [string]$tipo) {
    [IO.File]::WriteAllText($env_.NOTCH_FAKE_REGISTRY, (ConvertTo-Json @{ path = @{ valor = $valor; tipo = $tipo } } -Depth 5), (New-Object Text.UTF8Encoding $false))
}
function Get-FakeUserPath($env_) { $j = Get-Json $env_.NOTCH_FAKE_REGISTRY; if ($j.PSObject.Properties.Name -contains 'path') { $j.path } else { $null } }
# PATH do usuário de verdade, sem expandir (só para provar que o teste não mexeu nele)
function Get-RealUserPath {
    try {
        $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
        $v = $k.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        $t = $k.GetValueKind('Path').ToString(); $k.Dispose()
        "$t|$v"
    } catch { '' }
}

# ---------- o que não pode mudar no sistema real ----------
$real = @{
    prog = (Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch'))
    startup = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    programs = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Programs')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    claude = $(try { (Get-FileHash (Join-Path $env:USERPROFILE '.claude\settings.json') -Algorithm SHA256 -ErrorAction Stop).Hash } catch { '' })
    instalacao = $(try { (Get-Item (Join-Path $env:LOCALAPPDATA 'gustavo-notch\instalacao.json') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    registro = $(try { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch' -ErrorAction Stop) | ConvertTo-Json -Compress } catch { '' })
    userPath = (Get-RealUserPath)
}

try {
    foreach ($f in 'notch2\ui\dist\index.html', 'notch2\host\lib\WebView2Loader.dll') {
        if (-not (Test-Path (Join-Path $REPO $f))) { throw "faltou $f na raiz do repositório (rode o build / copie da main) antes deste teste" }
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    # ---------- sintaxe e lint ----------
    Write-Host '# sintaxe e ASCII'
    foreach ($s in 'instalar.ps1', 'notch-pacote.ps1', 'notch.ps1', 'testes\instalador.test.ps1', 'testes\pacote-windows.smoke.ps1') {
        $f = Join-Path $REPO "scripts\$s"
        if (-not (Test-Path $f)) { continue }
        $erros = $null; [void][Management.Automation.Language.Parser]::ParseFile($f, [ref]$null, [ref]$erros)
        Check "parser: scripts\$s" $erros.Count 0
    }
    $bytes = [IO.File]::ReadAllBytes((Join-Path $REPO 'scripts\instalar.ps1'))
    Assert 'instalar.ps1: sem BOM' (-not ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF))
    Check 'instalar.ps1: nenhum byte acima de 0x7F' @($bytes | Where-Object { $_ -gt 0x7F }).Count 0
    foreach ($s in 'notch-pacote.ps1', 'notch.ps1') {
        $b = [IO.File]::ReadAllBytes((Join-Path $REPO "scripts\$s"))
        Assert "$s tem BOM (tem acento)" ($b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
    }

    # ---------- pacotes 0.6.0, 0.6.1 e 0.6.2 (-VersaoFalsa) ----------
    Write-Host '# montando os pacotes de teste'
    foreach ($v in '0.6.0', '0.6.1', '0.6.2') {
        $out = Join-Path $SRV "v$v"
        $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\montar-pacote.ps1') + '" -Plataforma windows -Tag v0.7.0 -VersaoFalsa ' + $v + ' -Raiz "' + $REPO + '" -Saida "' + $out + '"') @{}
        if ($r.code -ne 0) { throw "montar-pacote $v falhou: $($r.out)" }
    }
    Copy-Item (Join-Path $REPO 'scripts\instalar.ps1') (Join-Path $SRV 'instalar.ps1')
    # .sha256 errado (caso d) e zip com "../x" (caso e)
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $SRV 'ruim')
    Copy-Item (Join-Path $SRV 'v0.6.1\notch-windows.zip') (Join-Path $SRV 'ruim\notch-windows.zip')
    [IO.File]::WriteAllText((Join-Path $SRV 'ruim\notch-windows.zip.sha256'), ('0' * 64) + "  notch-windows.zip`n")
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $SRV 'evil')
    $zEvil = Join-Path $SRV 'evil\notch-windows.zip'
    $z = [IO.Compression.ZipFile]::Open($zEvil, 'Create')
    foreach ($n in 'pacote.json', '../evil.txt') { $ent = $z.CreateEntry($n); $w = New-Object IO.StreamWriter($ent.Open()); $w.Write('{"versao":"0.6.1"}'); $w.Dispose() }
    $z.Dispose()
    $h = (Get-FileHash $zEvil -Algorithm SHA256).Hash.ToLower()
    [IO.File]::WriteAllText((Join-Path $SRV 'evil\notch-windows.zip.sha256'), "$h  notch-windows.zip`n")
    Start-TestServer
    Write-Host "servidor em 127.0.0.1:$($script:port)"

    # ---------- a: a linha do plano, de verdade ----------
    Write-Host '# a: instalar com a linha do plano (irm | iex)'
    $A = New-TestEnv 'a'
    Set-Latest '0.6.0'
    $r = Invoke-OneLiner $A
    Check 'a: código 0' $r.code 0
    Assert 'a: baixou e conferiu' ($r.out -match 'baixado e conferido') $r.out
    $instA = $A.NOTCH_INSTALL_DIR
    Check 'a: versoes\0.6.0' (Get-Versions $instA) @('0.6.0')
    Assert 'a: pacote.json na versão' (Test-Path (Join-Path $instA 'versoes\0.6.0\pacote.json'))
    Assert 'a: atual aponta para versoes\0.6.0' ((Get-Target (Join-Path $instA 'atual')) -like '*\versoes\0.6.0')
    $shell = New-Object -ComObject WScript.Shell
    $lnks = @{
        startup = (Join-Path $A.NOTCH_STARTUP_DIR 'Notch.lnk'); menu = (Join-Path $A.NOTCH_PROGRAMS_DIR 'Notch.lnk')
        manut = (Join-Path $A.NOTCH_PROGRAMS_DIR 'Notch - manutenção.lnk'); barra = (Join-Path $A.NOTCH_PROGRAMS_DIR 'Notch - devolver a barra.lnk')
    }
    foreach ($k in $lnks.Keys) { Assert "a: atalho $k existe" (Test-Path -LiteralPath $lnks[$k]) }
    $atualA = Join-Path $instA 'atual'
    Assert 'a: atalho de abrir aponta para atual' ($shell.CreateShortcut($lnks.startup).Arguments -like "*$atualA\notch2\host\notch2.ps1*")
    Assert 'a: atalho do menu aponta para atual' ($shell.CreateShortcut($lnks.menu).Arguments -like "*$atualA\notch2\host\notch2.ps1* -Reabrir")
    Assert 'a: manutenção aponta para atual\Notch.cmd' ($shell.CreateShortcut($lnks.manut).Arguments -like "*$atualA\Notch.cmd*")
    Assert 'a: devolver a barra aponta para atual\scripts\notch.ps1' ($shell.CreateShortcut($lnks.barra).Arguments -like "*$atualA\scripts\notch.ps1*")
    $infoA = Get-Json (Join-Path $A.NOTCH_DATA_DIR 'instalacao.json')
    Check 'a: instalacao.json tipo' $infoA.tipo 'pacote'
    Check 'a: instalacao.json versao' $infoA.versao '0.6.0'
    Check 'a: instalacao.json tag' $infoA.tag 'v0.6.0'
    Check 'a: instalacao.json raiz' $infoA.raiz $atualA
    Check 'a: instalacao.json pasta' $infoA.pasta $instA
    Check 'a: instalacao.json versaoPasta' $infoA.versaoPasta '0.6.0'
    Assert 'a: instalacao.json anterior é null' ($null -eq $infoA.anterior)
    Assert 'a: instalacao.json pacoteSha256 é o do zip' ($infoA.pacoteSha256 -eq ((Get-Content (Join-Path $SRV 'v0.6.0\notch-windows.zip.sha256') -Raw).Split(' ')[0]))
    Assert 'a: nodeOrigem preenchido' ($infoA.nodeOrigem -in 'sistema', 'sem')
    if ($infoA.nodeOrigem -eq 'sistema') {
        $set = Get-Content $A.NOTCH_CLAUDE_SETTINGS -Raw
        $atualFwd = ($atualA -replace '\\', '/')
        Assert 'a: hooks gravam o caminho da junção atual' ($set.Contains("$atualFwd/notch/claude/hook.js"))
        Assert 'a: hooks não gravam o caminho da versão' (-not $set.Contains('/versoes/'))
    }
    Assert 'a: nada em %LOCALAPPDATA%\Programs\Notch real' ((Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch')) -eq $real.prog)

    # ---------- p: entrada em Aplicativos instalados (registro falso) ----------
    Write-Host '# p: entrada em Aplicativos instalados'
    Assert 'p: registro falso criado' (Test-Path -LiteralPath $A.NOTCH_FAKE_REGISTRY)
    $u = (Get-Json $A.NOTCH_FAKE_REGISTRY).uninstall
    Check 'p: DisplayName' $u.DisplayName 'Notch'
    Check 'p: DisplayVersion' $u.DisplayVersion '0.6.0'
    Check 'p: Publisher' $u.Publisher 'GustavoSatig'
    Check 'p: InstallLocation' $u.InstallLocation $instA
    Check 'p: DisplayIcon' $u.DisplayIcon (Join-Path $atualA 'notch2\notch.ico')
    Assert 'p: o DisplayIcon existe (pelo atual)' (Test-Path -LiteralPath $u.DisplayIcon)
    $cmdDes = '"' + $PS51 + '" -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $atualA 'scripts\notch.ps1') + '" -Acao Desinstalar'
    Check 'p: UninstallString' $u.UninstallString $cmdDes
    Check 'p: QuietUninstallString' $u.QuietUninstallString ($cmdDes + ' -Sim')
    Check 'p: NoModify' $u.NoModify 1
    Check 'p: NoRepair' $u.NoRepair 1
    Assert 'p: EstimatedSize em KB (maior que 100)' ([int]$u.EstimatedSize -gt 100) "veio $($u.EstimatedSize)"
    Check 'p: InstallDate' $u.InstallDate (Get-Date).ToString('yyyyMMdd')
    Assert 'p: URLInfoAbout e HelpLink' ($u.URLInfoAbout -like 'https://github.com/GustavoSatig/*' -and $u.HelpLink -like '*/releases')
    Assert 'p: o instalar.ps1 mostra o registro da entrada' ($r.out -match 'Aplicativos instalados')

    # ---------- b: de novo ----------
    Write-Host '# b: rodar de novo (sem baixar)'
    Move-Item (Join-Path $SRV 'v0.6.0') (Join-Path $SRV 'v0.6.0-fora')   # se tentasse baixar, falharia
    $r = Invoke-OneLiner $A
    Check 'b: código 0' $r.code 0
    Assert 'b: nada a baixar' ($r.out -match 'nada a baixar') $r.out
    Assert 'b: não baixou' ($r.out -notmatch 'Baixando')
    Move-Item (Join-Path $SRV 'v0.6.0-fora') (Join-Path $SRV 'v0.6.0')

    # ---------- g: -SoVerificar ----------
    Write-Host '# g: -SoVerificar'
    Set-Latest '0.6.1'
    $r = Invoke-InstallerFile $A '-SoVerificar'
    Check 'g: código 0' $r.code 0
    $j = ($r.out -split "`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'g: atual' $j.atual '0.6.0'; Check 'g: nova' $j.nova '0.6.1'; Check 'g: tag' $j.tag 'v0.6.1'; Check 'g: temNova' $j.temNova $true; Assert 'g: erro null' ($null -eq $j.erro)
    Set-Latest '0.6.0'
    $r = Invoke-InstallerFile $A '-SoVerificar'
    $j = ($r.out -split "`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'g: mesma versão, temNova' $j.temNova $false
    Set-Latest '0.6.1' '' $false
    $r = Invoke-InstallerFile $A '-SoVerificar'
    $j = ($r.out -split "`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'g: release sem o pacote, temNova' $j.temNova $false
    $Aerr = New-TestEnv 'a-err'; $Aerr.NOTCH_RELEASE_API = "http://127.0.0.1:$($script:port)/nao-existe.json"
    $r = Invoke-InstallerFile $Aerr '-SoVerificar'
    $j = ($r.out -split "`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1) | ConvertFrom-Json
    Check 'g: erro de rede: código 0' $r.code 0
    Assert 'g: erro de rede: campo erro preenchido' ([bool]$j.erro) $r.out
    Check 'g: erro de rede: temNova' $j.temNova $false
    Assert 'g: -SoVerificar não cria a pasta de instalação' (-not (Test-Path (Join-Path $Aerr._raiz 'inst\versoes')))
    # sem o pacote na release, instalar diz que ainda está montando
    $B = New-TestEnv 'sem-pacote'; Set-Latest '0.6.1' '' $false
    $r = Invoke-OneLiner $B
    Assert 'sem pacote: falha' ($r.code -ne 0)
    Assert 'sem pacote: mensagem de montando' ($r.out -match 'ainda esta montando') $r.out
    Assert 'sem pacote: nada instalado' (-not (Test-Path (Join-Path $B.NOTCH_INSTALL_DIR 'atual')))

    # ---------- d: sha256 errado ----------
    Write-Host '# d: .sha256 errado'
    Set-Latest '0.6.1' 'ruim'
    $r = Invoke-OneLiner $A
    Assert 'd: recusa (código diferente de 0)' ($r.code -ne 0)
    Assert 'd: mensagem do sha256' ($r.out -match 'sha256 do pacote baixado nao bate') $r.out
    Assert 'd: atual continua na 0.6.0' ((Get-Target $atualA) -like '*\versoes\0.6.0')
    Check 'd: versões iguais, sem .novo' (Get-Versions $instA) @('0.6.0')

    # ---------- e: zip com ../ ----------
    Write-Host '# e: zip com ../x'
    Set-Latest '0.6.1' 'evil'
    $r = Invoke-OneLiner $A
    Assert 'e: recusa' ($r.code -ne 0)
    Assert 'e: caminho suspeito' ($r.out -match 'caminho suspeito') $r.out
    Assert 'e: nada gravado fora (versoes\evil.txt)' (-not (Test-Path (Join-Path $instA 'versoes\evil.txt')))
    Check 'e: versões iguais, sem .novo' (Get-Versions $instA) @('0.6.0')

    # ---------- f: arquivo mexido ----------
    Write-Host '# f: Verificar acusa arquivo mexido'
    $r = Invoke-NotchFrom $atualA $A '-Acao Verificar'
    Check 'f: Verificar íntegro, código' $r.code 0
    Assert 'f: Verificar mostra o pacote' ($r.out -match 'Arquivos do pacote' -and $r.out -match 'conferem com o arquivos.sha256') $r.out
    Assert 'f: Verificar mostra a junção' ($r.out -match 'Jun..o atual') $r.out
    $mexido = Join-Path $instA 'versoes\0.6.0\notch2\INSTALAR.md'
    $orig = [IO.File]::ReadAllBytes($mexido)
    [IO.File]::AppendAllText($mexido, "`nmexido pelo teste`n")
    $r = Invoke-NotchFrom $atualA $A '-Acao Verificar'
    Check 'f: Verificar com arquivo mexido, código' $r.code 1
    Assert 'f: acusa o arquivo' ($r.out -match 'mexido.*notch2/INSTALAR\.md') $r.out
    [IO.File]::WriteAllBytes($mexido, $orig)
    Assert 'f: Verificar mostra a entrada de Aplicativos instalados' ($r.out -match 'Aplicativos instalados') $r.out
    $r = Invoke-NotchFrom $atualA $A '-Acao Verificar'
    Assert 'f: entrada certa: [ok]' ($r.out -match '\[ok\]\s+Aplicativos instalados') $r.out
    $regF = $A.NOTCH_FAKE_REGISTRY; $regOrig = [IO.File]::ReadAllText($regF)
    $jf = Get-Json $regF; $jf.uninstall.DisplayVersion = '0.0.1'; [IO.File]::WriteAllText($regF, (ConvertTo-Json $jf -Depth 5))
    $r = Invoke-NotchFrom $atualA $A '-Acao Verificar'
    Assert 'f: entrada com versão errada: aviso' ($r.out -match '\[aviso\]\s+Aplicativos instalados.*0\.0\.1') $r.out
    Check 'f: entrada com versão errada: não é falha (código)' $r.code 0
    [IO.File]::WriteAllText($regF, "{}`n")
    $r = Invoke-NotchFrom $atualA $A '-Acao Verificar'
    Assert 'f: sem entrada: aviso' ($r.out -match '\[aviso\]\s+Aplicativos instalados.*n.o existe') $r.out
    [IO.File]::WriteAllText($regF, $regOrig)

    # ---------- o: versão ativa estragada vira <v>-2 ----------
    Write-Host '# o: ativa estragada, reinstalar'
    [IO.File]::AppendAllText($mexido, "`nmexido de novo`n")
    Set-Latest '0.6.0'
    $r = Invoke-OneLiner $A
    Check 'o: código 0' $r.code 0
    Assert 'o: avisa que vai baixar de novo' ($r.out -match 'vou baixar de novo') $r.out
    Check 'o: só a 0.6.0-2 (a estragada sai)' (Get-Versions $instA) @('0.6.0-2')
    Assert 'o: atual aponta para 0.6.0-2' ((Get-Target $atualA) -like '*\versoes\0.6.0-2')
    $infoO = Get-Json (Join-Path $A.NOTCH_DATA_DIR 'instalacao.json')
    Assert 'o: anterior não guarda a cópia estragada' ($null -eq $infoO.anterior)
    Check 'o: versaoPasta' $infoO.versaoPasta '0.6.0-2'

    # ---------- c: 0.6.1 e depois 0.6.2 ----------
    Write-Host '# c: troca de versão'
    Set-Latest '0.6.1'
    $r = Invoke-OneLiner $A
    Check 'c: 0.6.1 código 0' $r.code 0
    Assert 'c: atual -> 0.6.1' ((Get-Target $atualA) -like '*\versoes\0.6.1')
    Check 'c: versões depois da 0.6.1' (Get-Versions $instA) @('0.6.0-2', '0.6.1')
    Check 'c: anterior' (Get-Json (Join-Path $A.NOTCH_DATA_DIR 'instalacao.json')).anterior '0.6.0-2'
    Set-Latest '0.6.2'
    $r = Invoke-OneLiner $A
    Check 'c: 0.6.2 código 0' $r.code 0
    Assert 'c: atual -> 0.6.2' ((Get-Target $atualA) -like '*\versoes\0.6.2')
    Check 'c: a mais velha sai, a 0.6.1 fica' (Get-Versions $instA) @('0.6.1', '0.6.2')
    Check 'c: anterior' (Get-Json (Join-Path $A.NOTCH_DATA_DIR 'instalacao.json')).anterior '0.6.1'
    Assert 'c: hooks seguem apontando para atual (não para a versão)' ((Get-Content $A.NOTCH_CLAUDE_SETTINGS -Raw) -notmatch '/versoes/')
    Check 'c: a entrada acompanha a versão' (Get-Json $A.NOTCH_FAKE_REGISTRY).uninstall.DisplayVersion '0.6.2'

    # ---------- m: Atualizar pelo notch.ps1 do pacote ----------
    Write-Host '# m: Atualizar pelo pacote (notch.ps1 -Acao Atualizar)'
    $logM = Join-Path $A._raiz 'atualizar.log'
    $r = Invoke-NotchFrom $atualA $A "-Acao Atualizar -Sim -Log `"$logM`""
    Check 'm: código 0' $r.code 0
    $txt = if (Test-Path $logM) { Get-Content $logM -Raw } else { '' }
    Assert 'm: o log tem a saída do instalar.ps1 (nada a baixar)' ($txt -match 'nada a baixar') $txt
    Assert 'm: o log tem RESULTADO: ok' ($txt -match 'RESULTADO: ok')
    $logM2 = Join-Path $A._raiz 'atualizar2.log'
    $r = Invoke-InstallerFile $A "-Sim -Log `"$logM2`""
    Check 'm: instalar.ps1 -Log, código' $r.code 0
    $txt = if (Test-Path $logM2) { Get-Content $logM2 -Raw } else { '' }
    Assert 'm: instalar.ps1 -Log grava a saída do filho' ($txt -match 'Pronto' -and $txt -match 'RESULTADO: ok') $txt

    # ---------- i: sentinela ----------
    Write-Host '# i: junção para uma pasta com sentinela'
    $I = New-TestEnv 'i'; Set-Latest '0.6.0'
    $sent = Join-Path $I._raiz 'sentinela-dir'; $null = New-Item -ItemType Directory -Force -Path $sent
    [IO.File]::WriteAllText((Join-Path $sent 'sentinela.txt'), 'nao apague')
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $I.NOTCH_INSTALL_DIR 'versoes')
    New-Junction (Join-Path $I.NOTCH_INSTALL_DIR 'versoes\0.5.0') $sent      # "versão velha" que é uma junção
    New-Junction (Join-Path $I.NOTCH_INSTALL_DIR 'atual') $sent              # atual apontando para a sentinela
    $r = Invoke-OneLiner $I
    Check 'i: instala por cima (código 0)' $r.code 0
    Assert 'i: atual agora aponta para a 0.6.0' ((Get-Target (Join-Path $I.NOTCH_INSTALL_DIR 'atual')) -like '*\versoes\0.6.0')
    Assert 'i: a sentinela continua lá' (Test-Path (Join-Path $sent 'sentinela.txt'))
    Set-Latest '0.6.1'; $r = Invoke-OneLiner $I
    Set-Latest '0.6.2'; $r = Invoke-OneLiner $I
    Check 'i: depois de duas trocas, código' $r.code 0
    Assert 'i: a sentinela continua lá (depois das trocas e da limpeza)' (Test-Path (Join-Path $sent 'sentinela.txt'))
    Assert 'i: a junção 0.5.0 não foi seguida nem apagada' (Test-Path (Join-Path $I.NOTCH_INSTALL_DIR 'versoes\0.5.0'))

    # ---------- h: migração do clone ----------
    Write-Host '# h: migração (clone -> instalada)'
    $H = New-TestEnv 'h'; Set-Latest '0.6.0'
    $clone = Join-Path $H._raiz 'clone'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $clone '.git')
    [IO.File]::WriteAllText((Join-Path $H.NOTCH_DATA_DIR 'instalacao.json'), (ConvertTo-Json @{ versao = '0.5.0'; commit = $null; quando = '2026-12-01T00:00:00'; raiz = $clone; node = $null; claude = @{ hooks = 'ok'; statusline = 'ok' } }))
    # atalhos antigos, do clone, criados no processo com as pastas de teste
    $salvo = @{}; foreach ($k in 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_TASK_NAME') { $salvo[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $H[$k]) }
    . (Join-Path $REPO 'scripts\notch-atalhos.ps1')
    [void](Install-NotchShortcuts $clone)
    Assert 'h: atalho do clone criado' (Test-Path (Join-Path $H.NOTCH_STARTUP_DIR 'Notch.lnk'))
    $r = Invoke-OneLiner $H
    Check 'h: código 0' $r.code 0
    $atualH = Join-Path $H.NOTCH_INSTALL_DIR 'atual'
    $estados = @(Get-NotchShortcutStatus $atualH | ForEach-Object { $_.state })
    Check 'h: os 4 atalhos agora apontam para atual' ($estados -join ',') 'ok,ok,ok,ok'
    Assert 'h: aviso da pasta antiga' ($r.out -match 'n.o . mais usada pelo notch') $r.out
    $avisoH = @(($r.out -split "`r?`n") | Where-Object { $_ -match 'n.o . mais usada pelo notch' }) | Select-Object -First 1
    Assert 'h: o aviso diz que é um repositório git e que o instalador não mexeu' ($avisoH -match 'reposit.rio git' -and $avisoH -match 'n.o mexeu nela') $avisoH
    Assert 'h: o aviso nunca manda apagar a pasta' ($avisoH -notmatch '(?i)apag') $avisoH
    $opcH = (Get-Json (Join-Path $H.NOTCH_DATA_DIR 'instalacao.json')).opcoes
    Check 'h: opcoes gravadas, sem escolha (-Sim não escolhe nada)' "$($null -eq $opcH.iniciar)/$($null -eq $opcH.claude)" 'True/True'
    Check 'h: instalacao.json agora é pacote' (Get-Json (Join-Path $H.NOTCH_DATA_DIR 'instalacao.json')).tipo 'pacote'
    foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $salvo[$k]) }

    # ---------- n: pacote extraído à mão ----------
    Write-Host '# n: pacote extraído à mão (fora da pasta de instalação)'
    $N = New-TestEnv 'n'
    $extr = Join-Path $N._raiz 'extraido'
    [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $SRV 'v0.6.1\notch-windows.zip'), $extr)
    $r = Invoke-NotchFrom $extr $N '-Acao Instalar -Sim'
    Check 'n: código 0' $r.code 0
    Assert 'n: copiou para versoes\0.6.1 e ativou' ((Get-Target (Join-Path $N.NOTCH_INSTALL_DIR 'atual')) -like '*\versoes\0.6.1')
    Assert 'n: a pasta extraída continua (nada apagado)' (Test-Path (Join-Path $extr 'pacote.json'))
    $r = Invoke-NotchFrom $extr $N '-Acao Verificar'
    Assert 'n: Verificar da cópia de fora avisa' ($r.out -match 'fora da pasta de instala') $r.out

    # ---------- j: pwsh 7 com PSModulePath do 7 ----------
    Write-Host '# j: instalar.ps1 rodado do pwsh 7'
    $pwsh = Get-Command pwsh.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pwsh) {
        $J = New-TestEnv 'j'; Set-Latest '0.6.0'
        $r = Invoke-Proc $pwsh.Source ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\instalar.ps1') + '"') $J
        Check 'j: código 0' $r.code 0
        Assert 'j: o filho 5.1 conferiu a assinatura das DLLs sem erro' ($r.out -match 'DLLs do WebView2.*assinadas pela Microsoft') $r.out
        Assert 'j: instalou' ((Get-Target (Join-Path $J.NOTCH_INSTALL_DIR 'atual')) -like '*\versoes\0.6.0')
    } else { Write-Host 'pulado: j (não há pwsh 7 nesta máquina)' }

    # ---------- k: trava de teste ----------
    Write-Host '# k: NOTCH_TESTE=1 sem uma das variáveis'
    foreach ($v in 'NOTCH_DATA_DIR', 'NOTCH_INSTALL_DIR', 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_CLAUDE_SETTINGS', 'NOTCH_FAKE_REGISTRY', 'NOTCH_TASK_NAME', 'NOTCH_MUTEX_NAME', 'NOTCH_SEM_ABRIR') {
        $K = New-TestEnv "k-$v"; Set-Latest '0.6.0'
        # as pastas de teste ainda não existem: a trava tem de sair antes de criar qualquer uma
        Remove-TestTree (Join-Path $K._raiz 'inst'); Remove-TestTree (Join-Path $K._raiz 'dados')
        $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\instalar.ps1') + '"') $K @($v)
        Assert "k: instalar.ps1 sem $v recusa" ($r.code -ne 0 -and $r.out -match 'sem isolamento') $r.out
        Assert "k: instalar.ps1 sem $v não criou pasta" (-not (Test-Path (Join-Path $K._raiz 'inst')) -and -not (Test-Path (Join-Path $K._raiz 'dados')) -and -not (Test-Path (Join-Path $K._raiz 'inst\versoes')))
    }
    $K = New-TestEnv 'k-notch'
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\notch.ps1') + '" -Acao Verificar') $K @('NOTCH_MUTEX_NAME')
    Assert 'k: notch.ps1 sem NOTCH_MUTEX_NAME recusa' ($r.code -eq 3 -and $r.out -match 'sem isolamento') $r.out
    $K2 = New-TestEnv 'k-real'; $K2.NOTCH_INSTALL_DIR = (Join-Path $env:LOCALAPPDATA 'Programs\Notch')
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\instalar.ps1') + '"') $K2
    Assert 'k: NOTCH_INSTALL_DIR igual à pasta real recusa' ($r.code -ne 0 -and $r.out -match 'sem isolamento') $r.out
    Assert 'k: a pasta real continua como estava' ((Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch')) -eq $real.prog)

    # ---------- l: clone ----------
    Write-Host '# l: clone (Notch.cmd -Acao Verificar no repositório)'
    $L = New-TestEnv 'l'
    $r = Invoke-Proc "$env:WINDIR\System32\cmd.exe" ('/c "' + (Join-Path $REPO 'Notch.cmd') + '" -Acao Verificar') $L
    Assert 'l: roda o Verificar do clone' ($r.out -match 'Notch - verifica') $r.out
    Assert 'l: não mostra linhas de pacote' ($r.out -notmatch 'Arquivos do pacote' -and $r.out -notmatch 'Jun..o atual')
    Assert 'l: sem instalada, sem aviso' ($r.out -notmatch 'vers.o instalada')
    $L.NOTCH_INSTALL_DIR = $instA   # o 'a' tem atual\pacote.json
    $r = Invoke-Proc "$env:WINDIR\System32\cmd.exe" ('/c "' + (Join-Path $REPO 'Notch.cmd') + '" -Acao Verificar') $L
    Assert 'l: com instalada, mostra o aviso' ($r.out -match 'vers.o instalada em') $r.out
    Assert 'l: os atalhos do clone aparecem na seção Atalhos' ($r.out -match 'Atalhos')

    # ---------- q: Desinstalar pelo QuietUninstallString (o que o Windows roda) ----------
    Write-Host '# q: Desinstalar (-Sim) pelo comando gravado no registro'
    $dadosCfg = Join-Path $A.NOTCH_DATA_DIR 'config.json'
    [IO.File]::WriteAllText($dadosCfg, '{"meus":"dados"}')
    $sentQ = Join-Path $A._raiz 'sentinela-q'; $null = New-Item -ItemType Directory -Force -Path $sentQ
    [IO.File]::WriteAllText((Join-Path $sentQ 'sentinela.txt'), 'nao apague')
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $instA 'node\sub')
    [IO.File]::WriteAllText((Join-Path $instA 'node\node.exe'), 'falso')
    [IO.File]::WriteAllText((Join-Path $instA 'node\sub\x.txt'), 'falso')
    $comHooks = (Get-Content $A.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js')
    foreach ($k in $lnks.Keys) { Assert "q: antes, atalho $k existe" (Test-Path -LiteralPath $lnks[$k]) }
    $r = Invoke-QuietUninstall $A
    Check 'q: código 0' $r.code 0
    Assert 'q: diz que desinstalou' ($r.out -match 'Desinstalado') $r.out
    Assert 'q: RESULTADO: ok' ($r.out -match 'RESULTADO: ok') $r.out
    Assert 'q: a entrada saiu do registro falso' (-not ((Get-Json $A.NOTCH_FAKE_REGISTRY).PSObject.Properties.Name -contains 'uninstall'))
    foreach ($k in $lnks.Keys) { Assert "q: atalho $k apagado" (-not (Test-Path -LiteralPath $lnks[$k])) }
    Assert 'q: a pasta da instalação sumiu (atual, versoes, node)' (-not (Test-Path -LiteralPath $instA)) (($r.out -split "`n" | Select-Object -Last 12) -join ' | ')
    if ($comHooks) { Assert 'q: hooks tirados do settings.json' (-not (Get-Content $A.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js')) } else { Write-Host 'pulado: q hooks (sem Node nesta máquina)' }
    Assert 'q: os dados ficaram (config.json)' ((Test-Path -LiteralPath $dadosCfg) -and (Get-Content $dadosCfg -Raw) -match 'meus')
    Assert 'q: instalacao.json (descreve a instalação) saiu' (-not (Test-Path (Join-Path $A.NOTCH_DATA_DIR 'instalacao.json')))
    Assert 'q: sentinela fora da pasta intacta' (Test-Path -LiteralPath (Join-Path $sentQ 'sentinela.txt'))
    Assert 'q: nada de sobra na lista "apague depois"' ($r.out -notmatch 'apagar depois')

    # ---------- r: arquivo travado vai para a lista "apague depois" ----------
    Write-Host '# r: arquivo em uso no Desinstalar'
    $ENVR = New-TestEnv 'r'; Set-Latest '0.6.0'
    $r = Invoke-OneLiner $ENVR
    Check 'r: instalou (código 0)' $r.code 0
    $travado = Join-Path $ENVR.NOTCH_INSTALL_DIR 'versoes\0.6.0\LICENSE'
    Assert 'r: o pacote tem o LICENSE' (Test-Path -LiteralPath $travado)
    $lock = [IO.File]::Open($travado, 'Open', 'Read', 'None')
    try {
        $r = Invoke-QuietUninstall $ENVR
    } finally { $lock.Dispose() }
    Check 'r: código 0 mesmo com arquivo travado' $r.code 0
    Assert 'r: a entrada saiu' (-not ((Get-Json $ENVR.NOTCH_FAKE_REGISTRY).PSObject.Properties.Name -contains 'uninstall')) $r.out
    Assert 'r: atalhos apagados' (-not (Test-Path -LiteralPath (Join-Path $ENVR.NOTCH_STARTUP_DIR 'Notch.lnk')) -and -not (Test-Path -LiteralPath (Join-Path $ENVR.NOTCH_PROGRAMS_DIR 'Notch.lnk')))
    Assert 'r: a junção atual saiu' (-not (Test-Path -LiteralPath (Join-Path $ENVR.NOTCH_INSTALL_DIR 'atual')))
    Assert 'r: o resto da versão saiu (scripts)' (-not (Test-Path -LiteralPath (Join-Path $ENVR.NOTCH_INSTALL_DIR 'versoes\0.6.0\scripts')))
    Assert 'r: o arquivo travado ficou' (Test-Path -LiteralPath $travado)
    Assert 'r: a lista "apague depois" cita o arquivo' ($r.out -match 'apagar depois' -and $r.out -match 'LICENSE') $r.out
    Assert 'r: a pasta da instalação ficou (não está vazia)' (Test-Path -LiteralPath $ENVR.NOTCH_INSTALL_DIR)

    # ---------- s: junção de outro dono dentro de versoes\ ----------
    Write-Host '# s: Desinstalar com junção estranha em versoes\ (a da etapa i)'
    $r = Invoke-QuietUninstall $I
    Check 's: código 0' $r.code 0
    Assert 's: a sentinela continua lá' (Test-Path -LiteralPath (Join-Path $sent 'sentinela.txt'))
    Assert 's: a junção 0.5.0 não foi seguida: sentinela dentro dela intacta' (Test-Path -LiteralPath (Join-Path $I.NOTCH_INSTALL_DIR 'versoes\0.5.0\sentinela.txt'))
    Assert 's: avisa da junção que deixou' ($r.out -match '0\.5\.0' -and $r.out -match 'jun..o') $r.out
    Assert 's: as versões do notch saíram' (-not (Test-Path -LiteralPath (Join-Path $I.NOTCH_INSTALL_DIR 'versoes\0.6.2')) -and -not (Test-Path -LiteralPath (Join-Path $I.NOTCH_INSTALL_DIR 'atual')))
    cmd /c rmdir "`"$(Join-Path $I.NOTCH_INSTALL_DIR 'versoes\0.5.0')`"" | Out-Null   # o teste tira a junção estranha antes da limpeza geral

    # ---------- t: os atalhos do clone não saem junto ----------
    Write-Host '# t: Desinstalar a instalada não leva os atalhos do clone'
    $T = New-TestEnv 't'; Set-Latest '0.6.0'
    $r = Invoke-OneLiner $T
    Check 't: instalou (código 0)' $r.code 0
    $cloneT = Join-Path $T._raiz 'clone'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $cloneT '.git')
    $salvo = @{}; foreach ($k in 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR') { $salvo[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $T[$k]) }
    [void](Install-NotchShortcuts $cloneT)   # regrava os atalhos apontando para o clone
    foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $salvo[$k]) }
    $r = Invoke-QuietUninstall $T
    Check 't: código 0' $r.code 0
    Assert 't: os atalhos do clone ficaram' ((Test-Path -LiteralPath (Join-Path $T.NOTCH_STARTUP_DIR 'Notch.lnk')) -and (Test-Path -LiteralPath (Join-Path $T.NOTCH_PROGRAMS_DIR 'Notch.lnk')))
    Assert 't: a pasta instalada saiu' (-not (Test-Path -LiteralPath $T.NOTCH_INSTALL_DIR))

    # ---------- u: atalhos com o ícone do notch ----------
    Write-Host '# u: ícone dos atalhos (Get-NotchShortcutStatus com e sem o notch.ico)'
    $U = New-TestEnv 'u'
    $salvo = @{}; foreach ($k in 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR') { $salvo[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $U[$k]) }
    try {
        $semIco = Join-Path $U._raiz 'raiz-sem-ico'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $semIco 'notch2\host')
        $comIco = Join-Path $U._raiz 'raiz-com-ico'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $comIco 'notch2\host')
        Copy-Item (Join-Path $REPO 'notch2\notch.ico') (Join-Path $comIco 'notch2\notch.ico')
        Assert 'u: o notch2\notch.ico existe no repositório' (Test-Path (Join-Path $REPO 'notch2\notch.ico'))
        Assert 'u: ícone da raiz sem o arquivo é nulo' ($null -eq (Get-NotchShortcutIcon $semIco))
        Check 'u: ícone da raiz com o arquivo' (Get-NotchShortcutIcon $comIco) ((Join-Path $comIco 'notch2\notch.ico') + ',0')
        Check 'u: os 4 specs trazem o ícone' @(Get-NotchShortcutSpecs $comIco | Where-Object { $_.icon -eq ((Join-Path $comIco 'notch2\notch.ico') + ',0') }).Count 4
        [void](Install-NotchShortcuts $semIco)
        Check 'u: sem ícone na raiz: os 4 ok' (@(Get-NotchShortcutStatus $semIco | ForEach-Object { $_.state }) -join ',') 'ok,ok,ok,ok'
        $lnkU = Join-Path $U.NOTCH_STARTUP_DIR 'Notch.lnk'
        Assert 'u: sem ícone na raiz: o atalho fica sem o notch.ico' ($shell.CreateShortcut($lnkU).IconLocation -notlike '*notch.ico*')
        $res = @(Install-NotchShortcuts $comIco | ForEach-Object { $_.state })
        Check 'u: com ícone na raiz: os 4 regravados' ($res -join ',') 'atualizado,atualizado,atualizado,atualizado'
        Check 'u: com ícone na raiz: os 4 ok' (@(Get-NotchShortcutStatus $comIco | ForEach-Object { $_.state }) -join ',') 'ok,ok,ok,ok'
        Assert 'u: o atalho gravou o notch.ico' ($shell.CreateShortcut($lnkU).IconLocation -like '*raiz-com-ico\notch2\notch.ico*')
        # só o ícone diferente: o estado acusa e o Install regrava (é o que acontece uma vez no Avell)
        $l = $shell.CreateShortcut($lnkU); $l.IconLocation = "$env:WINDIR\System32\cmd.exe,0"; $l.Save()
        Check 'u: ícone diferente: errado só nesse atalho' (@(Get-NotchShortcutStatus $comIco | ForEach-Object { $_.state }) -join ',') 'errado,ok,ok,ok'
        $res = @(Install-NotchShortcuts $comIco | ForEach-Object { $_.state })
        Check 'u: Install regrava só o atalho de ícone diferente' ($res -join ',') 'atualizado,ok,ok,ok'
        Check 'u: depois, os 4 ok' (@(Get-NotchShortcutStatus $comIco | ForEach-Object { $_.state }) -join ',') 'ok,ok,ok,ok'
        # só a dica (descrição) diferente, como num atalho gravado por uma versão com outro nome: o estado acusa e o Install regrava só ele
        $lnkMenu = Join-Path $U.NOTCH_PROGRAMS_DIR 'Notch.lnk'
        $l = $shell.CreateShortcut($lnkMenu); $l.Description = 'Abre o Notch ' + '2.0 (texto antigo)'; $l.Save()
        Check 'u: dica diferente: errado só nesse atalho' (@(Get-NotchShortcutStatus $comIco | ForEach-Object { $_.state }) -join ',') 'ok,errado,ok,ok'
        $res = @(Install-NotchShortcuts $comIco | ForEach-Object { $_.state })
        Check 'u: Install regrava só o atalho de dica diferente' ($res -join ',') 'ok,atualizado,ok,ok'
        Check 'u: depois, os 4 ok (a dica com acento volta igual na leitura)' (@(Get-NotchShortcutStatus $comIco | ForEach-Object { $_.state }) -join ',') 'ok,ok,ok,ok'
        Assert 'u: a dica nova não traz o nome antigo' ($shell.CreateShortcut($lnkMenu).Description -notmatch '2\.0')
    } finally { foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $salvo[$k]) } }

    # ---------- w: funções do Node portátil (sem instalar nada) ----------
    Write-Host '# w: PATH, endereço oficial e Node velho na frente (funções puras, num escopo à parte)'
    $salvoEnv = @{}; foreach ($k in 'NOTCH_FAKE_REGISTRY', 'NOTCH_TESTE', 'PATH') { $salvoEnv[$k] = [Environment]::GetEnvironmentVariable($k) }
    try {
        $fakeW = Join-Path $BASE 'registro-w.json'
        & {
            . (Join-Path $REPO 'scripts\notch-pacote.ps1')
            $env:NOTCH_FAKE_REGISTRY = $fakeW
            # entrada do PATH
            $padrao = Join-Path $env:LOCALAPPDATA 'Programs\Notch'
            Check 'w: pasta padrão vai com %LOCALAPPDATA% literal' (Get-NodePathEntry $padrao) '%LOCALAPPDATA%\Programs\Notch\node'
            Check 'w: pasta padrão com barra no fim: igual' (Get-NodePathEntry ($padrao + '\')) '%LOCALAPPDATA%\Programs\Notch\node'
            Check 'w: pasta trocada vai por extenso' (Get-NodePathEntry 'D:\Meu Notch') 'D:\Meu Notch\node'
            # texto do PATH
            $r = Add-PathEntryText 'C:\a;%USERPROFILE%\bin' 'C:\n\node'
            Check 'w: acrescenta no fim' $r.texto 'C:\a;%USERPROFILE%\bin;C:\n\node'; Check 'w: acrescentou' $r.mudou $true
            $r = Add-PathEntryText 'C:\a;' 'C:\n\node'; Check 'w: PATH que termina em ; não duplica o ;' $r.texto 'C:\a;C:\n\node'
            $r = Add-PathEntryText '' 'C:\n\node'; Check 'w: PATH vazio' $r.texto 'C:\n\node'
            $r = Add-PathEntryText 'C:\a;C:\N\NODE\' 'C:\n\node'; Check 'w: já está (maiúsculas e barra final): não muda' $r.mudou $false
            $r = Add-PathEntryText ('C:\a;' + '%LOCALAPPDATA%\Programs\Notch\node') ((Join-Path $env:LOCALAPPDATA 'Programs\Notch') + '\node')
            Check 'w: já está (literal x por extenso): não muda' $r.mudou $false
            $r = Remove-PathEntryText 'C:\a;%USERPROFILE%\bin;C:\n\node;C:\z;' 'C:\n\node'
            Check 'w: tira só a entrada; o resto fica igual' $r.texto 'C:\a;%USERPROFILE%\bin;C:\z;'; Check 'w: tirou' $r.mudou $true
            $r = Remove-PathEntryText 'C:\a;C:\z' 'C:\n\node'; Check 'w: sem a entrada: não muda' $r.mudou $false
            # registro falso: o tipo é preservado
            $instW = Join-Path $BASE 'inst-w'
            Set-UserPathValue 'C:\Ferramentas;%USERPROFILE%\bin' 'ExpandString'
            $r = Add-NodeToUserPath $instW
            Check 'w: ExpandString: adicionado' $r.estado 'adicionado'; Check 'w: ExpandString: tipo' $r.tipo 'ExpandString'
            $g = Get-UserPathValue
            Check 'w: ExpandString: valor' $g.valor ('C:\Ferramentas;%USERPROFILE%\bin;' + (Join-Path $instW 'node')); Check 'w: ExpandString: tipo gravado' $g.tipo 'ExpandString'
            Check 'w: de novo: já estava' (Add-NodeToUserPath $instW).estado 'ja-estava'
            Check 'w: de novo: valor igual' (Get-UserPathValue).valor $g.valor
            Check 'w: tirar: tirou' (Remove-NodeFromUserPath $instW) $true
            Check 'w: tirar: valor de antes, igual' (Get-UserPathValue).valor 'C:\Ferramentas;%USERPROFILE%\bin'; Check 'w: tirar: tipo de antes' (Get-UserPathValue).tipo 'ExpandString'
            Check 'w: tirar de novo: nada' (Remove-NodeFromUserPath $instW) $false
            Set-UserPathValue 'C:\Ferramentas' 'String'
            $r = Add-NodeToUserPath $padrao
            Check 'w: REG_SZ não ganha %LOCALAPPDATA%: vai por extenso' $r.entrada ((Join-Path $padrao 'node')); Check 'w: REG_SZ: o tipo não muda' (Get-UserPathValue).tipo 'String'
            [void](Remove-NodeFromUserPath $padrao); Check 'w: REG_SZ: tirar volta ao de antes' (Get-UserPathValue).valor 'C:\Ferramentas'
            Set-UserPathValue 'C:\Ferramentas' 'ExpandString'
            $r = Add-NodeToUserPath $padrao
            Check 'w: pasta padrão em ExpandString: vai o literal' $r.entrada '%LOCALAPPDATA%\Programs\Notch\node'
            Check 'w: pasta padrão: o literal está no PATH gravado' (Get-UserPathValue).valor 'C:\Ferramentas;%LOCALAPPDATA%\Programs\Notch\node'
            [void](Remove-NodeFromUserPath $padrao)
            Remove-Item -LiteralPath $fakeW -ErrorAction SilentlyContinue
            $r = Add-NodeToUserPath $instW
            Check 'w: sem PATH no registro: cria ExpandString' (Get-UserPathValue).tipo 'ExpandString'; Check 'w: sem PATH no registro: só a pasta' (Get-UserPathValue).valor (Join-Path $instW 'node')
            # o registro falso guarda as outras chaves
            $reg = Read-FakeRegistry; $reg['uninstall'] = [ordered]@{ DisplayName = 'x' }; Write-FakeRegistry $reg
            [void](Remove-NodeFromUserPath $instW)
            Check 'w: mexer no PATH preserva a chave uninstall' (Read-FakeRegistry)['uninstall'].DisplayName 'x'

            # Node velho na frente do PATH
            $velhoDir = Join-Path $BASE 'velho-w'; $novoDir = Join-Path $BASE 'novo-w'; $portDir = Join-Path $BASE 'port-w'
            foreach ($d in $velhoDir, $novoDir, $portDir) { $null = New-Item -ItemType Directory -Force -Path $d; [IO.File]::WriteAllText((Join-Path $d 'node.exe'), 'x') }
            $v18 = { param($e) [version]'18.20.4' }; $v22 = { param($e) [version]'22.21.1' }; $vnada = { param($e) $null }
            $env:PATH = "$velhoDir;$portDir"
            $s = Find-ShadowingNode $portDir ([version]'20.19') $v18
            Check 'w: node 18 antes do portátil: vence' $s.caminho (Join-Path $velhoDir 'node.exe'); Check 'w: versão do que vence' $s.versao.ToString() '18.20.4'
            Assert 'w: node 22 antes do portátil: não é problema' ($null -eq (Find-ShadowingNode $portDir ([version]'20.19') $v22))
            $env:PATH = "$portDir;$velhoDir"
            # o instalador põe a pasta do portátil na frente do PATH do processo; num terminal novo ela fica no FIM do PATH do usuário
            # (por isso a função ignora a pasta do portátil onde quer que ela esteja e olha os outros node.exe)
            Assert 'w: portátil na frente do PATH do processo: o node velho de depois ainda é apontado' ($null -ne (Find-ShadowingNode $portDir ([version]'20.19') $v18))
            $env:PATH = "$portDir"
            Assert 'w: só o portátil no PATH: nada vence' ($null -eq (Find-ShadowingNode $portDir ([version]'20.19') $v18))
            $env:PATH = "$velhoDir;$novoDir;$portDir"
            $s = Find-ShadowingNode $portDir ([version]'20.19') { param($e) if ($e -like "$velhoDir*") { $null } else { [version]'22.1.0' } }
            Assert 'w: o que não roda é pulado; o seguinte (22) decide: sem problema' ($null -eq $s)
            Assert 'w: sem node nenhum no PATH: nada' ($null -eq (Find-ShadowingNode $portDir ([version]'20.19') $vnada))

            # endereço e dados do pacote.json
            $ok = [pscustomobject]@{ nodeVersao = '24.24.0'; nodeArquivo = 'node-v24.24.0-win-x64.zip'; nodeUrl = 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip'; nodeSha256 = ('a' * 64) }
            Check 'w: spec oficial: ok' (Get-PortableNodeSpec $ok).ok $true
            $x = $ok.PSObject.Copy(); $x.nodeUrl = 'https://example.com/dist/v24.24.0/node-v24.24.0-win-x64.zip'; Check 'w: spec: outro site recusado' (Get-PortableNodeSpec $x).ok $false
            $x = $ok.PSObject.Copy(); $x.nodeUrl = 'http://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip'; Check 'w: spec: http recusado' (Get-PortableNodeSpec $x).ok $false
            $x = $ok.PSObject.Copy(); $x.nodeUrl = 'https://nodejs.org.evil.com/dist/v24.24.0/node-v24.24.0-win-x64.zip'; Check 'w: spec: domínio parecido recusado' (Get-PortableNodeSpec $x).ok $false
            $x = $ok.PSObject.Copy(); $x.nodeUrl = 'http://127.0.0.1:9/node/node-v24.24.0-win-x64.zip'; $env:NOTCH_TESTE = ''
            Check 'w: spec: 127.0.0.1 fora do teste recusado' (Get-PortableNodeSpec $x).ok $false
            $env:NOTCH_TESTE = '1'; Check 'w: spec: 127.0.0.1 com NOTCH_TESTE=1 vale' (Get-PortableNodeSpec $x).ok $true
            $x = $ok.PSObject.Copy(); $x.nodeUrl = 'http://192.168.0.5:9/node/node-v24.24.0-win-x64.zip'; Check 'w: spec: outro IP, mesmo no teste, recusado' (Get-PortableNodeSpec $x).ok $false
            $env:NOTCH_TESTE = ''
            $x = $ok.PSObject.Copy(); $x.nodeSha256 = 'xyz'; Check 'w: spec: sha inválido' (Get-PortableNodeSpec $x).ok $false
            $x = $ok.PSObject.Copy(); $x.nodeArquivo = 'node-v24.0.0-win-x64.zip'; Check 'w: spec: arquivo de outra versão' (Get-PortableNodeSpec $x).ok $false
            $x = $ok.PSObject.Copy(); $x.nodeUrl = $null; Check 'w: spec: pacote sem o Node' (Get-PortableNodeSpec $x).ok $false
            Check 'w: spec: sem pacote.json' (Get-PortableNodeSpec $null).ok $false
            Check 'w: Test-IsPortableNode: dentro de node\' (Test-IsPortableNode 'D:\i\node\node.exe' 'D:\i') $true
            Check 'w: Test-IsPortableNode: nodejs do sistema' (Test-IsPortableNode 'C:\Program Files\nodejs\node.exe' 'D:\i') $false
            Check 'w: Test-IsPortableNode: pasta parecida (node2)' (Test-IsPortableNode 'D:\i\node2\node.exe' 'D:\i') $false
        }
    } finally { foreach ($k in $salvoEnv.Keys) { [Environment]::SetEnvironmentVariable($k, $salvoEnv[$k]) } }
    # o C# do aviso (WM_SETTINGCHANGE) compila no PowerShell 5.1 (C# 5), em processo separado; só compila, não manda aviso nenhum
    $cmdCs = "& { . '" + (Join-Path $REPO 'scripts\notch-pacote.ps1') + "'; Add-Type -TypeDefinition (Get-EnvBroadcastSource); if ([NotchInstall.EnvBroadcast]::Send) { 'compilou' } }"
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -Command "' + ($cmdCs -replace '"', '\"') + '"') @{}
    Assert 'w: o C# do WM_SETTINGCHANGE compila (C# 5)' ($r.code -eq 0 -and $r.out -match 'compilou') $r.out

    # ---------- v: Node portátil instalado de verdade (zip falso servido em 127.0.0.1) ----------
    Write-Host '# v: Node portátil (sem Node no sistema)'
    $nodeFonte = $null
    foreach ($c in @(Get-Command node.exe -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })) {
        $s = Get-AuthenticodeSignature -LiteralPath $c
        $vv = $null; try { $vv = [version]((& $c --version).Trim().TrimStart('v')) } catch {}
        if ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -match 'O=OpenJS Foundation' -and $vv -and $vv -ge [version]'20.19') { $nodeFonte = $c; $nodeVer = $vv.ToString(); break }
    }
    if (-not $nodeFonte) { Write-Host 'pulado: v (nenhum node.exe assinado pela OpenJS Foundation, 20.19+, nesta máquina)' }
    else {
        $bs = "http://127.0.0.1:$($script:port)"
        New-NodeZip (Join-Path $SRV "node\ok\node-v$nodeVer-win-x64.zip") $nodeVer $nodeFonte
        New-NodeZip (Join-Path $SRV "node\ruim\node-v$nodeVer-win-x64.zip") $nodeVer ''
        $shaOk = (Get-FileHash (Join-Path $SRV "node\ok\node-v$nodeVer-win-x64.zip") -Algorithm SHA256).Hash.ToLower()
        $shaRuim = (Get-FileHash (Join-Path $SRV "node\ruim\node-v$nodeVer-win-x64.zip") -Algorithm SHA256).Hash.ToLower()
        New-NodeRelease 'rel-node-ok' $nodeVer "$bs/node/ok/node-v$nodeVer-win-x64.zip" $shaOk
        New-NodeRelease 'rel-node-ruim' $nodeVer "$bs/node/ruim/node-v$nodeVer-win-x64.zip" $shaRuim
        New-NodeRelease 'rel-node-sha' $nodeVer "$bs/node/ok/node-v$nodeVer-win-x64.zip" ('a' * 64)
        $seedPath = 'C:\Ferramentas;%USERPROFILE%\bin'

        # v1: instala (sem Node no sistema)
        $V = New-TestEnv 'v'; $V.NOTCH_SEM_NODE = '1'; Set-FakeUserPath $V $seedPath 'ExpandString'
        Set-Latest '0.6.0' 'rel-node-ok'
        $r = Invoke-OneLiner $V
        Check 'v1: código 0' $r.code 0
        Write-Host ('      (passo do Node) ' + (($r.out -split "`n" | Where-Object { $_ -match 'Node|PATH|assinatura|sha256' } | ForEach-Object { $_.Trim() }) -join ' | '))
        Assert 'v1: baixou o Node e conferiu o sha256' ($r.out -match 'Baixando o Node\.js' -and $r.out -match 'sha256 conferido') $r.out
        Assert 'v1: conferiu a assinatura' ($r.out -match 'assinatura conferida \(OpenJS Foundation\)') $r.out
        $nodeDirV = Join-Path $V.NOTCH_INSTALL_DIR 'node'
        Assert 'v1: node\node.exe existe' (Test-Path -LiteralPath (Join-Path $nodeDirV 'node.exe'))
        Check 'v1: só o node.exe e o versao.txt (nada do resto do zip)' @([IO.Directory]::GetFileSystemEntries($nodeDirV) | ForEach-Object { Split-Path $_ -Leaf } | Sort-Object) @('node.exe', 'versao.txt')
        Check 'v1: versao.txt' ((Get-Content (Join-Path $nodeDirV 'versao.txt') -Raw).Trim()) $nodeVer
        Check 'v1: o node.exe é o do zip (tamanho)' (Get-Item (Join-Path $nodeDirV 'node.exe')).Length (Get-Item $nodeFonte).Length
        Check 'v1: o node.exe tem assinatura válida' (Get-AuthenticodeSignature -LiteralPath (Join-Path $nodeDirV 'node.exe')).Status.ToString() 'Valid'
        $pv = Get-FakeUserPath $V
        Check 'v1: PATH do usuário (falso): a pasta no fim' $pv.valor ($seedPath + ';' + $nodeDirV)
        Check 'v1: PATH do usuário (falso): o tipo REG_EXPAND_SZ continua' $pv.tipo 'ExpandString'
        Assert 'v1: pede para fechar e abrir os programas' ($r.out -match 'Feche e abra de novo o VS Code') $r.out
        $infoV = Get-Json (Join-Path $V.NOTCH_DATA_DIR 'instalacao.json')
        Check 'v1: instalacao.json nodeOrigem' $infoV.nodeOrigem 'portatil'
        Check 'v1: instalacao.json node' $infoV.node "v$nodeVer"
        Assert 'v1: os hooks foram instalados (o Node portátil rodou o instalador)' ((Get-Content $V.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js'))
        $hooksV1 = [regex]::Matches((Get-Content $V.NOTCH_CLAUDE_SETTINGS -Raw), 'notch/claude/hook\.js').Count
        Assert 'v1: sobrou nada da pasta temporária do Node' (@(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'notch-node-*' -ErrorAction SilentlyContinue | Where-Object { $_.CreationTime -gt $script:inicio }).Count -eq 0)
        Assert 'v1: o PATH de verdade do usuário não mudou' ((Get-RealUserPath) -eq $real.userPath)

        # v2: de novo (nada a baixar, PATH uma vez só)
        Move-Item (Join-Path $SRV 'node') (Join-Path $SRV 'node-fora')   # se tentasse baixar o Node, falharia
        $r = Invoke-OneLiner $V
        Check 'v2: código 0' $r.code 0
        Assert 'v2: não baixou o Node' ($r.out -notmatch 'Baixando o Node') $r.out
        Assert 'v2: diz que o portátil já está em uso' ($r.out -match 'Node\.js port.til v' -and $r.out -match 'nada a fazer') $r.out
        Assert 'v2: PATH: nada a fazer' ($r.out -match 'PATH do usu.rio: ok, nada a fazer') $r.out
        $pv2 = Get-FakeUserPath $V
        Check 'v2: PATH não duplicou' $pv2.valor ($seedPath + ';' + $nodeDirV)
        Check 'v2: PATH: a pasta aparece uma vez' @(($pv2.valor -split ';') | Where-Object { $_ -eq $nodeDirV }).Count 1
        Check 'v2: nodeOrigem continua portatil' (Get-Json (Join-Path $V.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'portatil'
        Check 'v2: hooks sem duplicar' ([regex]::Matches((Get-Content $V.NOTCH_CLAUDE_SETTINGS -Raw), 'notch/claude/hook\.js').Count) $hooksV1
        # Verificar mostra o portátil e acusa o PATH sem a pasta
        $atualV = Join-Path $V.NOTCH_INSTALL_DIR 'atual'
        $r = Invoke-NotchFrom $atualV $V '-Acao Verificar'
        Assert 'v2: Verificar: Node portátil [ok] e no PATH' ($r.out -match '\[ok\]\s+Node port.til.*no PATH do usu.rio') $r.out
        Set-FakeUserPath $V $seedPath 'ExpandString'
        $r = Invoke-NotchFrom $atualV $V '-Acao Verificar'
        Assert 'v2: Verificar: PATH sem a pasta: aviso' ($r.out -match '\[aviso\]\s+Node port.til.*n.o est. no PATH') $r.out
        Check 'v2: Verificar com aviso não é falha' $r.code 0
        # a instalação de novo recoloca no PATH
        $r = Invoke-OneLiner $V
        Check 'v2: PATH sem a pasta + instalar: volta uma vez' (Get-FakeUserPath $V).valor ($seedPath + ';' + $nodeDirV)
        Move-Item (Join-Path $SRV 'node-fora') (Join-Path $SRV 'node')

        # v3: node.exe sem assinatura
        $V3 = New-TestEnv 'v-ruim'; $V3.NOTCH_SEM_NODE = '1'; Set-FakeUserPath $V3 $seedPath 'ExpandString'
        Set-Latest '0.6.0' 'rel-node-ruim'
        $r = Invoke-OneLiner $V3
        Check 'v3: a instalação segue (código 0)' $r.code 0
        Write-Host ('      (passo do Node) ' + (($r.out -split "`n" | Where-Object { $_ -match 'Node|assinatura' } | ForEach-Object { $_.Trim() }) -join ' | '))
        Assert 'v3: recusa o node.exe sem assinatura válida' ($r.out -match 'assinatura') $r.out
        Assert 'v3: avisa que a integração fica desligada' ($r.out -match 'integra..o com o Claude Code e o celular fica desligada') $r.out
        Assert 'v3: nenhum node.exe ficou (nem .novo): a pasta node\ nem existe' (-not (Test-Path -LiteralPath (Join-Path $V3.NOTCH_INSTALL_DIR 'node')))
        Check 'v3: PATH do usuário (falso) não mudou' (Get-FakeUserPath $V3).valor $seedPath
        $iv3 = Get-Json (Join-Path $V3.NOTCH_DATA_DIR 'instalacao.json')
        Check 'v3: nodeOrigem sem' $iv3.nodeOrigem 'sem'; Check 'v3: hooks sem-node' $iv3.claude.hooks 'sem-node'
        Assert 'v3: nenhum hook gravado' (-not (Get-Content $V3.NOTCH_CLAUDE_SETTINGS -Raw).Contains('hook.js'))

        # v4: sha256 do pacote.json não bate com o zip do Node
        $V4 = New-TestEnv 'v-sha'; $V4.NOTCH_SEM_NODE = '1'; Set-FakeUserPath $V4 $seedPath 'ExpandString'
        Set-Latest '0.6.0' 'rel-node-sha'
        $r = Invoke-OneLiner $V4
        Check 'v4: a instalação segue (código 0)' $r.code 0
        Assert 'v4: recusa pelo sha256' ($r.out -match 'sha256 do Node\.js baixado n.o bate') $r.out
        Assert 'v4: nada instalado' (-not (Test-Path -LiteralPath (Join-Path $V4.NOTCH_INSTALL_DIR 'node')))
        Check 'v4: PATH não mudou' (Get-FakeUserPath $V4).valor $seedPath

        # v5: recusar (interativo simulado) e depois -Sim: não pergunta de novo; depois aceitar
        $V5 = New-TestEnv 'v-recusa'; $V5.NOTCH_SEM_NODE = '1'; Set-FakeUserPath $V5 $seedPath 'ExpandString'
        Set-Latest '0.6.0' 'rel-node-ok'
        $V5r = $V5.Clone(); $V5r.NOTCH_NODE_RESPOSTA = 'n'
        $r = Invoke-OneLiner $V5r
        Check 'v5: recusar: código 0' $r.code 0
        Assert 'v5: recusar: mensagem' ($r.out -match 'Mantive sem Node\.js') $r.out
        Assert 'v5: recusar: nada baixado' ($r.out -notmatch 'Baixando o Node' -and -not (Test-Path -LiteralPath (Join-Path $V5.NOTCH_INSTALL_DIR 'node')))
        Check 'v5: recusar: nodeOrigem recusado' (Get-Json (Join-Path $V5.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'recusado'
        Check 'v5: recusar: PATH não mudou' (Get-FakeUserPath $V5).valor $seedPath
        Move-Item (Join-Path $SRV 'node') (Join-Path $SRV 'node-fora')   # se perguntasse e aceitasse, o download falharia
        $r = Invoke-OneLiner $V5   # NOTCH_SIM=1, sem NOTCH_NODE_RESPOSTA: como o -Sim do botão de atualizar
        Check 'v5: -Sim depois de recusar: código 0' $r.code 0
        Assert 'v5: -Sim depois de recusar: não pergunta nem baixa' ($r.out -match 'n.o pergunto de novo' -and $r.out -notmatch 'Baixando o Node') $r.out
        Check 'v5: -Sim depois de recusar: continua recusado' (Get-Json (Join-Path $V5.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'recusado'
        $r = Invoke-NotchFrom (Join-Path $V5.NOTCH_INSTALL_DIR 'atual') $V5 '-Acao Verificar'
        Assert 'v5: Verificar mostra o recusado' ($r.out -match 'Node port.til.*recusado') $r.out
        Move-Item (Join-Path $SRV 'node-fora') (Join-Path $SRV 'node')
        $V5s = $V5.Clone(); $V5s.NOTCH_NODE_RESPOSTA = 's'
        $r = Invoke-OneLiner $V5s
        Check 'v5: mudou de ideia (S): código 0' $r.code 0
        Assert 'v5: mudou de ideia: instalou' (Test-Path -LiteralPath (Join-Path $V5.NOTCH_INSTALL_DIR 'node\node.exe'))
        Check 'v5: mudou de ideia: nodeOrigem portatil' (Get-Json (Join-Path $V5.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'portatil'
        Check 'v5: mudou de ideia: PATH' (Get-FakeUserPath $V5).valor ($seedPath + ';' + (Join-Path $V5.NOTCH_INSTALL_DIR 'node'))

        # v6: Node do sistema (22) não pede o portátil
        $V6 = New-TestEnv 'v-sistema'; Set-FakeUserPath $V6 $seedPath 'ExpandString'
        Set-Latest '0.6.0' 'rel-node-ok'
        $r = Invoke-OneLiner $V6
        Check 'v6: código 0' $r.code 0
        Assert 'v6: usa o Node do sistema, não baixa' ($r.out -match 'do sistema' -and $r.out -notmatch 'Baixando o Node') $r.out
        Check 'v6: nodeOrigem sistema' (Get-Json (Join-Path $V6.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'sistema'
        Check 'v6: PATH não mudou' (Get-FakeUserPath $V6).valor $seedPath
        Assert 'v6: sem pasta node\' (-not (Test-Path -LiteralPath (Join-Path $V6.NOTCH_INSTALL_DIR 'node')))

        # v7: Desinstalar tira o Node, a pasta e a entrada do PATH, e ainda remove os hooks com o Node portátil
        Assert 'v7: antes, o PATH tem a pasta' ((Get-FakeUserPath $V).valor.EndsWith($nodeDirV))
        Assert 'v7: antes, os hooks estão no settings' ((Get-Content $V.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js'))
        $r = Invoke-QuietUninstall $V
        Check 'v7: código 0' $r.code 0
        Assert 'v7: avisa que tirou do PATH' ($r.out -match 'tirei a pasta do Node port.til') $r.out
        $pvf = Get-FakeUserPath $V
        Check 'v7: PATH de antes, igual (sem a pasta)' $pvf.valor $seedPath
        Check 'v7: PATH: o tipo REG_EXPAND_SZ continua' $pvf.tipo 'ExpandString'
        Assert 'v7: a pasta node\ saiu (a instalação inteira saiu)' (-not (Test-Path -LiteralPath $V.NOTCH_INSTALL_DIR))
        Assert 'v7: os hooks saíram do settings (o Node portátil rodou antes de ser apagado)' (-not (Get-Content $V.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js')) $r.out
        Assert 'v7: a entrada de Aplicativos instalados saiu e a chave path ficou' (((Get-Json $V.NOTCH_FAKE_REGISTRY).PSObject.Properties.Name -notcontains 'uninstall') -and ((Get-Json $V.NOTCH_FAKE_REGISTRY).PSObject.Properties.Name -contains 'path'))
        Set-Latest '0.6.0'
    }

    # ---------- o sistema real não mudou ----------
    Write-Host '# sistema real intacto'
    Assert 'real: Programs\Notch' ((Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch')) -eq $real.prog)
    $ticks = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    Check 'real: atalho de Inicializar' $ticks $real.startup
    $ticks = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Programs')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    Check 'real: atalho do Menu Iniciar' $ticks $real.programs
    $hc = $(try { (Get-FileHash (Join-Path $env:USERPROFILE '.claude\settings.json') -Algorithm SHA256 -ErrorAction Stop).Hash } catch { '' })
    Check 'real: ~/.claude/settings.json' $hc $real.claude
    $ticks = $(try { (Get-Item (Join-Path $env:LOCALAPPDATA 'gustavo-notch\instalacao.json') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    Check 'real: instalacao.json' $ticks $real.instalacao
    $regAgora = $(try { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch' -ErrorAction Stop) | ConvertTo-Json -Compress } catch { '' })
    Check 'real: HKCU ...\Uninstall\GustavoSatig.Notch' $regAgora $real.registro
    Check 'real: HKCU\Environment\Path (valor e tipo)' (Get-RealUserPath) $real.userPath
} catch {
    Write-Host "FALHA inesperada: $($_.Exception.Message)`n$($_.ScriptStackTrace)"
    $script:failures++
} finally {
    if ($script:server -and -not $script:server.HasExited) { try { $script:server.Kill() } catch {} }
    Remove-TestTree $BASE
}

if ($script:failures -eq 0) { Write-Host "`nTudo certo."; exit 0 }
Write-Host "`n$($script:failures) falha(s)."
exit 1
