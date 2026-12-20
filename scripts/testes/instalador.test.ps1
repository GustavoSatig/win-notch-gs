# Teste do instalador do Windows (scripts\instalar.ps1 + scripts\notch-pacote.ps1 + modo pacote do scripts\notch.ps1).
# Tudo isolado em %TEMP%: NOTCH_TESTE=1 (trava), pastas de instalação, dados, atalhos, settings do Claude e registro falsos,
# servidor local só em 127.0.0.1 (scripts\testes\servidor-release.js, serve tudo como application/octet-stream sem charset)
# e pacotes montados com montar-pacote.ps1 -VersaoFalsa. Nada de %LOCALAPPDATA%\Programs real, shell:startup, Menu Iniciar,
# registro ou ~/.claude reais, e o notch aberto não é tocado (todo teste roda com NOTCH_SEM_ABRIR=1).
# Precisa de notch2\ui\dist e notch2\host\lib prontos na raiz do repositório (num worktree: copie da main) e do Node na máquina.
# Parte "Aplicativos instalados e desinstalar": a entrada vai para o NOTCH_FAKE_REGISTRY (JSON), nunca para o HKCU de verdade
# (o teste compara a chave real antes e depois); o Desinstalar roda pelo QuietUninstallString gravado, como o Windows faria.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\instalador.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
$REPO = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$script:failures = 0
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

# ---------- o que não pode mudar no sistema real ----------
$real = @{
    prog = (Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch'))
    startup = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    programs = $(try { (Get-Item (Join-Path ([Environment]::GetFolderPath('Programs')) 'Notch.lnk') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    claude = $(try { (Get-FileHash (Join-Path $env:USERPROFILE '.claude\settings.json') -Algorithm SHA256 -ErrorAction Stop).Hash } catch { '' })
    instalacao = $(try { (Get-Item (Join-Path $env:LOCALAPPDATA 'gustavo-notch\instalacao.json') -ErrorAction Stop).LastWriteTimeUtc.Ticks } catch { 0 })
    registro = $(try { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch' -ErrorAction Stop) | ConvertTo-Json -Compress } catch { '' })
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
    Check 'p: DisplayName' $u.DisplayName 'Notch 2.0'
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
    Assert 'l: roda o Verificar do clone' ($r.out -match 'Notch 2\.0 - verifica') $r.out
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
    } finally { foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $salvo[$k]) } }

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
