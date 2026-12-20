# Instalação por pacote do Notch 2.0 no Windows: uma pasta por versão, a junção "atual", a conferência do pacote e a trava dos testes.
# Só define funções (usado por notch.ps1). Layout (NOTCH_INSTALL_DIR, padrão %LOCALAPPDATA%\Programs\Notch):
#   atual\         junção -> versoes\<versão> (atalhos, hooks e registro apontam sempre para cá)
#   versoes\0.7.0\ conteúdo do zip (pacote.json na raiz)
#   node\          Node portátil (fora das versões)
# Regra de ouro: nunca Remove-Item -Recurse em junção nem em pasta que contenha uma (no 5.1 ele segue a junção e apaga o
# conteúdo do alvo). A junção sai só por "cmd /c rmdir", e toda remoção recursiva confere antes que o caminho está dentro
# de <pasta>\versoes\ e que não há ponto de nova análise (junção) lá dentro.

# Variáveis que a trava de teste (NOTCH_TESTE=1) exige: todas apontam para pastas ou nomes de teste
$NOTCH_TESTE_VARS = @('NOTCH_DATA_DIR', 'NOTCH_INSTALL_DIR', 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_CLAUDE_SETTINGS', 'NOTCH_FAKE_REGISTRY', 'NOTCH_TASK_NAME', 'NOTCH_MUTEX_NAME')

# ---------- pasta e trava de teste ----------

# Pasta da instalação por pacote
function Get-NotchInstallDir {
    if ($env:NOTCH_INSTALL_DIR) { return [IO.Path]::GetFullPath($env:NOTCH_INSTALL_DIR).TrimEnd('\') }
    Join-Path $env:LOCALAPPDATA 'Programs\Notch'
}

# O que falta para o teste ser isolado: lista vazia = pode seguir (ou NOTCH_TESTE não está ligado).
# Com NOTCH_TESTE=1 exige as variáveis de pasta e o "sem abrir" (o host usa o mutex fixo do notch real; abrir fecharia o dele).
# NOTCH_TESTE_ABRIR=1 libera o "sem abrir" só para o ensaio com o notch real fechado.
function Get-TestIsolationProblems([bool]$semAbrir) {
    if ($env:NOTCH_TESTE -ne '1') { return @() }
    $problemas = New-Object System.Collections.Generic.List[string]
    foreach ($v in $NOTCH_TESTE_VARS) {
        if (-not [Environment]::GetEnvironmentVariable($v)) { $problemas.Add("falta a variável $v") }
    }
    if (-not $semAbrir -and $env:NOTCH_TESTE_ABRIR -ne '1') { $problemas.Add('falta NOTCH_SEM_ABRIR=1 (ou -SemAbrir)') }
    if ($env:LOCALAPPDATA) {
        $real = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Notch')).TrimEnd('\')
        $dadosReal = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'gustavo-notch')).TrimEnd('\')
        if ($env:NOTCH_INSTALL_DIR -and [IO.Path]::GetFullPath($env:NOTCH_INSTALL_DIR).TrimEnd('\') -ieq $real) { $problemas.Add('NOTCH_INSTALL_DIR é a pasta real') }
        if ($env:NOTCH_DATA_DIR -and [IO.Path]::GetFullPath($env:NOTCH_DATA_DIR).TrimEnd('\') -ieq $dadosReal) { $problemas.Add('NOTCH_DATA_DIR é a pasta real') }
    }
    @($problemas)
}

# ---------- junção e remoção segura ----------

# O caminho existe (arquivo, pasta ou junção, mesmo com o alvo faltando)?
function Test-PathEntry([string]$path) {
    try { [void][IO.File]::GetAttributes($path); $true } catch { $false }
}

function Test-ReparsePoint([string]$path) {
    try { ([int]([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) -ne 0 } catch { $false }
}

# Alvo de uma junção ($null se não é junção)
function Get-JunctionTarget([string]$link) {
    if (-not (Test-ReparsePoint $link)) { return $null }
    try {
        $t = (Get-Item -LiteralPath $link -Force -ErrorAction Stop).Target
        if ($t) { return ([string](@($t)[0])) -replace '^\\\?\?\\', '' }
    } catch {}
    $null
}

# Roda "cmd /c <linha>" sem janela e devolve { code; out }
function Invoke-CmdLine([string]$linha) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $NOTCH_CMD
    $psi.Arguments = '/c ' + $linha
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    [void]$p.WaitForExit(30000)
    @{ code = $p.ExitCode; out = (($o.Result + ' ' + $e.Result).Trim()) }
}

# Cria a junção (sem admin)
function New-Junction([string]$link, [string]$target) {
    $r = Invoke-CmdLine ('mklink /J "' + $link + '" "' + $target + '"')
    if ($r.code -ne 0 -or -not (Test-ReparsePoint $link)) { throw "Não consegui criar a junção $link ($($r.out))" }
}

# Tira só o link (nunca o conteúdo do alvo). Recusa o que não é junção
function Remove-Junction([string]$link) {
    if (-not (Test-PathEntry $link)) { return }
    if (-not (Test-ReparsePoint $link)) { throw "$link não é uma junção: não apago" }
    $r = Invoke-CmdLine ('rmdir "' + $link + '"')
    if ($r.code -ne 0 -or (Test-PathEntry $link)) { throw "Não consegui tirar a junção $link ($($r.out))" }
}

# O caminho está dentro de <pasta>\versoes\ (e não é a própria pasta versoes)?
function Test-InsideVersions([string]$path, [string]$installDir) {
    $full = [IO.Path]::GetFullPath($path).TrimEnd('\')
    $base = [IO.Path]::GetFullPath((Join-Path $installDir 'versoes')).TrimEnd('\') + '\'
    $full.StartsWith($base, [StringComparison]::OrdinalIgnoreCase) -and $full.Length -gt $base.Length
}

# A pasta é ponto de nova análise ou tem algum lá dentro? (não desce dentro de um)
function Test-ContainsReparsePoint([string]$dir) {
    if (Test-ReparsePoint $dir) { return $true }
    $pilha = New-Object System.Collections.Generic.Stack[string]
    $pilha.Push($dir)
    while ($pilha.Count -gt 0) {
        $d = $pilha.Pop()
        foreach ($sub in [IO.Directory]::GetDirectories($d)) {
            if (Test-ReparsePoint $sub) { return $true }
            $pilha.Push($sub)
        }
    }
    $false
}

# Apaga uma pasta de versão com as conferências da regra de ouro. $true se apagou; $false se não deu
# (arquivo em uso, junção lá dentro): o que ficou fica para a próxima vez
function Remove-VersionDir([string]$path, [string]$installDir) {
    if (-not (Test-PathEntry $path)) { return $true }
    if (-not (Test-InsideVersions $path $installDir)) { throw "Recusei apagar fora de versoes\: $path" }
    if (Test-ContainsReparsePoint $path) { Write-Host "  não apaguei $path (tem ponto de nova análise)" -ForegroundColor Yellow; return $false }
    try { [IO.Directory]::Delete($path, $true); return $true }
    catch { Write-Host "  não consegui apagar $path agora (arquivo em uso?): fica para a próxima" -ForegroundColor Yellow; return $false }
}

# ---------- pacote: informações e conferência ----------

# SHA-256 (minúsculas) de um arquivo, por .NET
function Get-FileSha256Hex([string]$path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($path)
    try { ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLower() } finally { $fs.Dispose(); $sha.Dispose() }
}

# pacote.json de uma pasta ($null se não existe ou está quebrado)
function Read-PackageInfo([string]$dir) {
    $f = Join-Path $dir 'pacote.json'
    try { if ([IO.File]::Exists($f)) { return (Get-Content -LiteralPath $f -Raw -Encoding UTF8 | ConvertFrom-Json) } } catch {}
    $null
}

# Confere os arquivos da pasta contra o arquivos.sha256. Devolve { total; problemas[] } (vazio = íntegro)
function Test-PackageFiles([string]$dir) {
    $problemas = New-Object System.Collections.Generic.List[string]
    $total = 0
    $lista = Join-Path $dir 'arquivos.sha256'
    if (-not [IO.File]::Exists($lista)) { $problemas.Add('falta o arquivos.sha256'); return @{ total = 0; problemas = @($problemas) } }
    foreach ($linha in [IO.File]::ReadAllLines($lista)) {
        if (-not $linha.Trim()) { continue }
        if ($linha -notmatch '^([0-9a-fA-F]{64}) [ *](.+)$') { $problemas.Add("linha inválida no arquivos.sha256: $linha"); continue }
        $hash = $Matches[1].ToLower(); $rel = $Matches[2]
        if ([IO.Path]::IsPathRooted($rel) -or $rel -match '(^|/)\.\.(/|$)') { $problemas.Add("caminho suspeito no arquivos.sha256: $rel"); continue }
        $total++
        $arq = Join-Path $dir ($rel -replace '/', '\')
        if (-not [IO.File]::Exists($arq)) { $problemas.Add("faltando: $rel"); continue }
        if ((Get-FileSha256Hex $arq) -ne $hash) { $problemas.Add("mexido (hash diferente): $rel") }
    }
    @{ total = $total; problemas = @($problemas) }
}

# As 3 DLLs do WebView2 do pacote são da Microsoft e estão com a assinatura válida? Devolve a lista de problemas
function Test-PackageDllSignatures([string]$dir) {
    $lib = Join-Path $dir 'notch2\host\lib'
    foreach ($dll in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll') {
        $f = Join-Path $lib $dll
        if (-not [IO.File]::Exists($f)) { "$dll não está no pacote"; continue }
        $sig = Get-AuthenticodeSignature -LiteralPath $f
        if ($sig.Status -ne 'Valid') { "${dll}: assinatura $($sig.Status) (esperado Valid)"; continue }
        if ($sig.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') { "${dll}: assinada por $($sig.SignerCertificate.Subject) (esperado Microsoft Corporation)" }
    }
}

# ---------- versões e junção ----------

# Nome da pasta que vai receber a versão: <v>, ou <v>-2 se a <v> é a ativa (estragada) e não dá para tocar nela
function Get-VersionFolderName([string]$installDir, [string]$versao) {
    $ativa = $null
    $t = Get-JunctionTarget (Join-Path $installDir 'atual')
    if ($t) { $ativa = Split-Path $t -Leaf }
    if ($ativa -and $ativa -ieq $versao) { return "$versao-2" }
    $versao
}

# Troca a junção "atual" para versoes\<nome>. Devolve o nome da versão que estava ativa ($null se não havia)
function Set-ActiveVersion([string]$installDir, [string]$nome) {
    $alvo = Join-Path $installDir "versoes\$nome"
    if (-not [IO.File]::Exists((Join-Path $alvo 'pacote.json'))) { throw "A versão $nome não está em $alvo" }
    $atual = Join-Path $installDir 'atual'
    $novo = Join-Path $installDir 'atual.novo'
    $anterior = $null
    if (Test-PathEntry $atual) {
        if (-not (Test-ReparsePoint $atual)) { throw "$atual existe e não é uma junção: não mexo (apague ou renomeie à mão e rode de novo)" }
        $t = Get-JunctionTarget $atual
        if ($t) { $anterior = Split-Path $t -Leaf }
    }
    if (Test-PathEntry $novo) { Remove-Junction $novo }
    New-Junction $novo $alvo
    if (Test-PathEntry $atual) { Remove-Junction $atual }
    [IO.Directory]::Move($novo, $atual)
    if ($anterior -and $anterior -ieq $nome) { $anterior = $null }
    $anterior
}

# Apaga as versões que não são a ativa nem a anterior (e restos .novo). Devolve os nomes apagados
function Remove-OldVersions([string]$installDir, [string[]]$manter) {
    $versoes = Join-Path $installDir 'versoes'
    if (-not [IO.Directory]::Exists($versoes)) { return }
    foreach ($d in [IO.Directory]::GetDirectories($versoes)) {
        $nome = Split-Path $d -Leaf
        if ($manter -contains $nome) { continue }
        if (Test-ReparsePoint $d) { Write-Host "  deixei $d (é uma junção, não é do notch)" -ForegroundColor Yellow; continue }
        if (Remove-VersionDir $d $installDir) { $nome }
    }
}

# ---------- rodar o PowerShell 5.1 de fora ----------

# Roda um .ps1 no Windows PowerShell 5.1 SEM o PSModulePath do pwsh 7 (senão o 5.1 não acha os módulos dele).
# -Capture: lê a saída e repete aqui (para o transcript de quem chamou); sem ele, o filho usa este console (perguntas aparecem).
# Devolve o código de saída
function Invoke-Ps51File([string]$arquivo, [string[]]$argumentos, [switch]$Capture) {
    $todos = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $arquivo) + @($argumentos)
    $quoted = foreach ($a in $todos) { if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '"', '\"') + '"' } else { $a } }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $NOTCH_PS51
    $psi.Arguments = ($quoted -join ' ')
    $psi.UseShellExecute = $false
    if ($psi.EnvironmentVariables.ContainsKey('PSModulePath')) { $psi.EnvironmentVariables.Remove('PSModulePath') }
    if ($Capture) { $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.CreateNoWindow = $true }
    $p = [Diagnostics.Process]::Start($psi)
    if ($Capture) {
        $e = $p.StandardError.ReadToEndAsync()
        while ($null -ne ($linha = $p.StandardOutput.ReadLine())) { Write-Host $linha }
        $p.WaitForExit()
        if ($e.Result.Trim()) { Write-Host $e.Result.Trim() }
    } else { $p.WaitForExit() }
    $p.ExitCode
}
