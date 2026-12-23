# Teste de fumaça do pacote do Windows, para o CI (release-ui.yml, job "windows"): instala o notch-windows.zip e o instalar.ps1
# que o workflow acabou de montar, tudo isolado em %TEMP% (NOTCH_TESTE=1), sem servidor: a "release" é um JSON local lido por file:.
#   NOTCH_PACOTE_DIR  pasta com notch-windows.zip, notch-windows.zip.sha256 e instalar.ps1 (a que o workflow anexa)
#   TAG               a tag da release (confere com o pacote.json do zip)
# Casos: a) a linha do plano (irm | iex) instala, com NOTCH_PROGRESSO (etapas na ordem e o campo opcoes do instalacao.json, que a janela usa); b) de novo, nada a baixar; k) NOTCH_TESTE=1 sem uma variável recusa antes de criar pasta.
# Rodar: $env:NOTCH_PACOTE_DIR='<pasta>'; $env:TAG='v0.7.0'; powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\pacote-windows.smoke.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$script:failures = 0
function Assert([string]$name, [bool]$cond, [string]$detail = '') {
    if ($cond) { Write-Host "ok    $name" } else { Write-Host "FALHA $name$(if ($detail) { "`n      $detail" })"; $script:failures++ }
}

function Invoke-Proc([string]$exe, [string]$argLine, [hashtable]$envVars, [string[]]$semVars = @()) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe; $psi.Arguments = $argLine
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    foreach ($k in $envVars.Keys) { $psi.EnvironmentVariables[$k] = [string]$envVars[$k] }
    foreach ($k in $semVars) { if ($psi.EnvironmentVariables.ContainsKey($k)) { $psi.EnvironmentVariables.Remove($k) } }
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit(420000)) { try { $p.Kill() } catch {}; return @{ code = -1; out = 'PASSOU DO TEMPO' } }
    @{ code = $p.ExitCode; out = ($o.Result + "`n" + $e.Result) }
}

# Apaga uma pasta de teste sem seguir junção: tira antes as junções (rmdir), depois o resto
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

$pacoteDir = $env:NOTCH_PACOTE_DIR
if (-not $pacoteDir -or -not (Test-Path (Join-Path $pacoteDir 'notch-windows.zip'))) { Write-Host 'FALHA: NOTCH_PACOTE_DIR não tem o notch-windows.zip'; exit 1 }
foreach ($f in 'notch-windows.zip.sha256', 'instalar.ps1') { if (-not (Test-Path (Join-Path $pacoteDir $f))) { Write-Host "FALHA: NOTCH_PACOTE_DIR não tem o $f"; exit 1 } }

$BASE = Join-Path ([IO.Path]::GetTempPath()) ('notch-fumaca-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $BASE
$realProg = Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch')
try {
    # a versão e a tag vêm do próprio pacote (e conferem com TAG, se o workflow passou)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [IO.Compression.ZipFile]::OpenRead((Join-Path $pacoteDir 'notch-windows.zip'))
    try { $e = $z.GetEntry('pacote.json'); $sr = New-Object IO.StreamReader($e.Open()); $info = $sr.ReadToEnd() | ConvertFrom-Json; $sr.Dispose() } finally { $z.Dispose() }
    $tag = [string]$info.tag; $versao = [string]$info.versao
    Assert 'pacote.json do zip: plataforma windows' ($info.plataforma -eq 'windows')
    if ($env:TAG) { Assert "TAG ($env:TAG) bate com o pacote.json ($tag)" ($env:TAG -eq $tag) }

    # a "release": copia dos anexos + um JSON com endereços file:
    $rel = Join-Path $BASE 'rel'; $null = New-Item -ItemType Directory -Force -Path $rel
    Copy-Item (Join-Path $pacoteDir 'notch-windows.zip') $rel
    Copy-Item (Join-Path $pacoteDir 'notch-windows.zip.sha256') $rel
    $uri = { param($f) ([Uri](Join-Path $rel $f)).AbsoluteUri }
    $json = ConvertTo-Json @{ tag_name = $tag; assets = @(
        @{ name = 'notch-windows.zip'; browser_download_url = (& $uri 'notch-windows.zip') }
        @{ name = 'notch-windows.zip.sha256'; browser_download_url = (& $uri 'notch-windows.zip.sha256') }
    ) } -Depth 5
    $jsonFile = Join-Path $BASE 'latest.json'
    [IO.File]::WriteAllText($jsonFile, $json, (New-Object Text.UTF8Encoding $false))

    $raiz = Join-Path $BASE 'a'
    foreach ($d in 'dados', 'startup', 'programs') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $raiz $d) }
    $settings = Join-Path $raiz 'claude-settings.json'
    [IO.File]::WriteAllText($settings, "{}`n", (New-Object Text.UTF8Encoding $false))
    $sufixo = [guid]::NewGuid().ToString('N').Substring(0, 8)
    $env_ = @{
        NOTCH_TESTE = '1'; NOTCH_DATA_DIR = (Join-Path $raiz 'dados'); NOTCH_INSTALL_DIR = (Join-Path $raiz 'inst')
        NOTCH_STARTUP_DIR = (Join-Path $raiz 'startup'); NOTCH_PROGRAMS_DIR = (Join-Path $raiz 'programs')
        NOTCH_CLAUDE_SETTINGS = $settings; NOTCH_FAKE_REGISTRY = (Join-Path $raiz 'registro.json')
        NOTCH_TASK_NAME = "NotchFumaca-$sufixo"; NOTCH_MUTEX_NAME = "Local\notch-fumaca-$sufixo"
        NOTCH_SEM_ABRIR = '1'; NOTCH_SIM = '1'; NOTCH_RELEASE_API = ([Uri]$jsonFile).AbsoluteUri
        NOTCH_PROGRESSO = (Join-Path $raiz 'progresso.txt')
    }
    $inst = $env_.NOTCH_INSTALL_DIR
    $linha = "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm '" + ([Uri](Join-Path $pacoteDir 'instalar.ps1')).AbsoluteUri + "' | iex"

    # a) a linha do plano instala
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -Command "' + $linha + '"') $env_
    Assert 'a: código 0' ($r.code -eq 0) $r.out
    Assert "a: versoes\$versao" (Test-Path (Join-Path $inst "versoes\$versao\pacote.json"))
    $alvo = $(try { (Get-Item -LiteralPath (Join-Path $inst 'atual') -Force).Target | Select-Object -First 1 } catch { '' })
    Assert 'a: atual aponta para a versão' ([bool]$alvo -and $alvo -like "*\versoes\$versao")
    $shell = New-Object -ComObject WScript.Shell
    foreach ($l in (Join-Path $env_.NOTCH_STARTUP_DIR 'Notch.lnk'), (Join-Path $env_.NOTCH_PROGRAMS_DIR 'Notch.lnk')) {
        Assert "a: atalho $(Split-Path (Split-Path $l -Parent) -Leaf)\Notch.lnk aponta para atual" ((Test-Path $l) -and $shell.CreateShortcut($l).Arguments -like '*\atual\notch2\host\notch2.ps1*')
    }
    $dados = $(try { Get-Content (Join-Path $env_.NOTCH_DATA_DIR 'instalacao.json') -Raw | ConvertFrom-Json } catch { $null })
    Assert 'a: instalacao.json é de pacote' ($dados -and $dados.tipo -eq 'pacote' -and $dados.versao -eq $versao)
    # progresso da janela: 3 campos por linha, etapas principais na ordem, nenhum erro
    $linhas = @($(try { [IO.File]::ReadAllLines($env_.NOTCH_PROGRESSO) } catch { @() }) | Where-Object { $_ })
    Assert 'a: progresso gravado, 3 campos por linha' ($linhas.Count -gt 0 -and @($linhas | Where-Object { ($_ -split "`t").Count -ne 3 }).Count -eq 0) ($linhas -join ' | ')
    $etapas = @($linhas | Where-Object { $_ -like "etapa`t*" } | ForEach-Object { ($_ -split "`t")[1] })
    $esperadas = 'verificar', 'baixar', 'conferir', 'requisitos', 'pacote', 'webview2', 'ativar', 'atalhos', 'registro', 'limpeza'
    $pos = -1; $naOrdem = $true
    foreach ($id in $esperadas) { $i = [Array]::IndexOf($etapas, $id, $pos + 1); if ($i -lt 0) { $naOrdem = $false; break }; $pos = $i }
    Assert 'a: etapas do progresso na ordem' $naOrdem ($etapas -join ',')
    Assert 'a: nenhum erro no progresso' (@($linhas | Where-Object { $_ -like "erro`t*" }).Count -eq 0) ($linhas -join ' | ')
    Assert 'a: instalacao.json tem o campo opcoes (iniciar e claude)' ($dados -and $dados.PSObject.Properties.Name -contains 'opcoes' -and $dados.opcoes -and $dados.opcoes.PSObject.Properties.Name -contains 'iniciar' -and $dados.opcoes.PSObject.Properties.Name -contains 'claude')
    Assert 'a: nada no Programs\Notch real' ((Test-Path (Join-Path $env:LOCALAPPDATA 'Programs\Notch')) -eq $realProg)

    # b) de novo: nada a baixar (o zip da "release" sai do ar)
    Remove-Item (Join-Path $rel 'notch-windows.zip') -Force
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -Command "' + $linha + '"') $env_
    Assert 'b: código 0' ($r.code -eq 0) $r.out
    Assert 'b: nada a baixar' ($r.out -match 'nada a baixar') $r.out

    # k) NOTCH_TESTE=1 sem uma das variáveis recusa antes de criar pasta
    $K = Join-Path $BASE 'k'
    $envK = @{} + $env_; $envK.NOTCH_INSTALL_DIR = (Join-Path $K 'inst'); $envK.NOTCH_DATA_DIR = (Join-Path $K 'dados')
    $r = Invoke-Proc $PS51 ('-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $pacoteDir 'instalar.ps1') + '"') $envK @('NOTCH_PROGRAMS_DIR')
    Assert 'k: sem NOTCH_PROGRAMS_DIR recusa' ($r.code -ne 0 -and $r.out -match 'sem isolamento') $r.out
    Assert 'k: não criou pasta nenhuma' (-not (Test-Path $K))
} catch {
    Write-Host "FALHA inesperada: $($_.Exception.Message)`n$($_.ScriptStackTrace)"
    $script:failures++
} finally {
    Remove-TestTree $BASE
}
if ($script:failures -eq 0) { Write-Host "`nTudo certo."; exit 0 }
Write-Host "`n$($script:failures) falha(s)."
exit 1
