# Apoio dos testes do instalador do Windows (instalador-progresso.test.ps1 e instalador-opcoes.test.ps1). Use com ". apoio-instalador.ps1".
# Tudo isolado em %TEMP%: NOTCH_TESTE=1 (trava), pastas de instalação, dados, atalhos, settings do Claude e registro falsos, e a
# "release" é um JSON local lido por file: (nada de servidor, nada de rede). Nada de %LOCALAPPDATA%\Programs real, shell:startup,
# Menu Iniciar, registro ou ~/.claude reais, e o notch aberto não é tocado (todo teste roda com NOTCH_SEM_ABRIR=1).
# O pacote falso é montado uma vez por execução com montar-pacote.ps1 -VersaoFalsa (precisa de notch2\ui\dist e notch2\host\lib na raiz;
# num worktree, copie da main). NOTCH_TESTE_ZIP=<notch-windows.zip> reaproveita um pacote já pronto (o .sha256 fica ao lado).
$ErrorActionPreference = 'Stop'
$REPO = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$script:failures = 0
$script:inicio = Get-Date
$BASE = Join-Path ([IO.Path]::GetTempPath()) ('notch-ji1-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $BASE

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Assert([string]$name, [bool]$cond, [string]$detail = '') {
    if ($cond) { Write-Host "ok    $name" } else { Write-Host "FALHA $name$(if ($detail) { "`n      $detail" })"; $script:failures++ }
}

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

function Get-Json([string]$f) { Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json }
function Get-Target([string]$link) { try { (Get-Item -LiteralPath $link -Force -ErrorAction Stop).Target | Select-Object -First 1 } catch { $null } }

# Começa um programa com variáveis de ambiente de teste e stdin fechado. Wait-Proc espera e devolve { code; out }
function Start-Proc([string]$exe, [string]$argLine, [hashtable]$envVars, [string[]]$semVars = @()) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe; $psi.Arguments = $argLine
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    foreach ($k in $envVars.Keys) { $psi.EnvironmentVariables[$k] = [string]$envVars[$k] }
    foreach ($k in $semVars) { if ($psi.EnvironmentVariables.ContainsKey($k)) { $psi.EnvironmentVariables.Remove($k) } }
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    @{ p = $p; o = $p.StandardOutput.ReadToEndAsync(); e = $p.StandardError.ReadToEndAsync() }
}
function Wait-Proc($h, [int]$timeoutMs = 420000) {
    if (-not $h.p.WaitForExit($timeoutMs)) { try { $h.p.Kill() } catch {}; return @{ code = -1; out = 'PASSOU DO TEMPO' } }
    @{ code = $h.p.ExitCode; out = ($h.o.Result + "`n" + $h.e.Result) }
}
function Invoke-Proc([string]$exe, [string]$argLine, [hashtable]$envVars, [string[]]$semVars = @()) { Wait-Proc (Start-Proc $exe $argLine $envVars $semVars) }

# Ambiente de teste de um cenário (cada um com as próprias pastas). $api = endereço da "release" (file:)
function New-TestEnv([string]$nome, [string]$api = '') {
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
        NOTCH_SEM_ABRIR = '1'; NOTCH_SIM = '1'; NOTCH_RELEASE_API = $api
        _raiz = $raiz
    }
}

# O pacote falso { zip; sha; versao; tag }. NOTCH_TESTE_ZIP reaproveita um já pronto; senão monta em $BASE\pacote
function Get-TestPackage([string]$versao = '0.6.0') {
    if ($env:NOTCH_TESTE_ZIP -and (Test-Path -LiteralPath $env:NOTCH_TESTE_ZIP)) {
        $z = (Resolve-Path -LiteralPath $env:NOTCH_TESTE_ZIP).Path
        if (-not (Test-Path -LiteralPath "$z.sha256")) { throw "NOTCH_TESTE_ZIP sem o .sha256 ao lado: $z" }
        $v = $(try { Add-Type -AssemblyName System.IO.Compression.FileSystem; $zz = [IO.Compression.ZipFile]::OpenRead($z); try { $e = $zz.GetEntry('pacote.json'); $rd = New-Object IO.StreamReader($e.Open()); try { (ConvertFrom-Json $rd.ReadToEnd()).versao } finally { $rd.Dispose() } } finally { $zz.Dispose() } } catch { $versao })
        return @{ zip = $z; sha = "$z.sha256"; versao = $v; tag = "v$v" }
    }
    foreach ($f in 'notch2\ui\dist\index.html', 'notch2\host\lib\WebView2Loader.dll') {
        if (-not (Test-Path (Join-Path $REPO $f))) { throw "faltou $f na raiz do repositório (rode o build / copie da main) antes deste teste" }
    }
    $out = Join-Path $BASE 'pacote'
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\montar-pacote.ps1') + '" -Plataforma windows -Tag v0.7.0 -VersaoFalsa ' + $versao + ' -Raiz "' + $REPO + '" -Saida "' + $out + '"') @{}
    if ($r.code -ne 0) { throw "montar-pacote $versao falhou: $($r.out)" }
    @{ zip = (Join-Path $out 'notch-windows.zip'); sha = (Join-Path $out 'notch-windows.zip.sha256'); versao = $versao; tag = "v$versao" }
}

# Escreve o JSON de uma "release" local (file:) e devolve o endereço para NOTCH_RELEASE_API. $assets = @{ zip; sha } ou $null (sem pacote)
function New-FileRelease([string]$nome, $pkg, [string]$shaArq = '', [bool]$comPacote = $true) {
    $dir = Join-Path $BASE "release-$nome"; $null = New-Item -ItemType Directory -Force -Path $dir
    $assets = @()
    if ($comPacote) {
        if (-not $shaArq) { $shaArq = $pkg.sha }
        $assets += @{ name = 'notch-windows.zip'; browser_download_url = ([Uri]$pkg.zip).AbsoluteUri }
        $assets += @{ name = 'notch-windows.zip.sha256'; browser_download_url = ([Uri]$shaArq).AbsoluteUri }
    }
    $json = Join-Path $dir 'latest.json'
    [IO.File]::WriteAllText($json, (ConvertTo-Json @{ tag_name = $pkg.tag; assets = $assets } -Depth 5), (New-Object Text.UTF8Encoding $false))
    ([Uri]$json).AbsoluteUri
}

function Start-InstallerFile($env_, [string]$args2 = '') {
    Start-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $REPO 'scripts\instalar.ps1') + '" ' + $args2) $env_
}
function Invoke-InstallerFile($env_, [string]$args2 = '') { Wait-Proc (Start-InstallerFile $env_ $args2) }
function Start-NotchFrom([string]$raizScripts, $env_, [string]$args2) {
    Start-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $raizScripts 'scripts\notch.ps1') + '" ' + $args2) $env_
}
function Invoke-NotchFrom([string]$raizScripts, $env_, [string]$args2) { Wait-Proc (Start-NotchFrom $raizScripts $env_ $args2) }

# Lê o arquivo de progresso: lista de { tipo; id; texto } (3 campos separados por TAB, UTF-8 sem BOM, uma linha por evento)
function Read-ProgressFile([string]$arq) {
    if (-not (Test-Path -LiteralPath $arq)) { return @() }
    $bytes = [IO.File]::ReadAllBytes($arq)
    $texto = (New-Object Text.UTF8Encoding $false).GetString($bytes)
    foreach ($l in ($texto -split "`n")) {
        if (-not $l) { continue }
        $c = $l -split "`t", 3
        [pscustomobject]@{ tipo = $c[0]; id = $c[1]; texto = $(if ($c.Count -gt 2) { $c[2] } else { $null }); campos = $c.Count }
    }
}

# Hooks do notch no settings.json falso do Claude?
function Test-HooksInSettings($env_) { (Get-Content -LiteralPath $env_.NOTCH_CLAUDE_SETTINGS -Raw).Contains('notch/claude/hook.js') }

function Write-TestDone {
    $seg = [int]((Get-Date) - $script:inicio).TotalSeconds
    if ($script:failures -eq 0) { Write-Host "`nTudo certo ($seg s)."; return 0 }
    Write-Host "`n$($script:failures) falha(s) ($seg s)."; 1
}
