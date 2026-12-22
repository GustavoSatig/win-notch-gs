# Instalação por pacote do Notch 2.0 no Windows: uma pasta por versão, a junção "atual", a conferência do pacote e a trava dos testes.
# Só define funções (usado por notch.ps1). Layout (NOTCH_INSTALL_DIR, padrão %LOCALAPPDATA%\Programs\Notch):
#   atual\         junção -> versoes\<versão> (atalhos, hooks e registro apontam sempre para cá)
#   versoes\0.7.0\ conteúdo do zip (pacote.json na raiz)
#   node\          Node portátil (fora das versões)
# Regra de ouro: nunca Remove-Item -Recurse em junção nem em pasta que contenha uma (no 5.1 ele segue a junção e apaga o
# conteúdo do alvo). A junção sai só por "cmd /c rmdir", e toda remoção recursiva confere antes que o caminho está dentro
# de <pasta>\versoes\ e que não há ponto de nova análise (junção) lá dentro.
# Também aqui: a entrada em Configurações > Aplicativos instalados (HKCU, ou o arquivo NOTCH_FAKE_REGISTRY nos testes) e a
# remoção do programa no Desinstalar (arquivo em uso não derruba o resto: vai para a lista "apague depois").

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

# ---------- Aplicativos instalados (Configurações) ----------
# Entrada em HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch (só do usuário, sem admin).
# Nos testes (NOTCH_FAKE_REGISTRY = arquivo JSON) nada vai para o registro de verdade: o arquivo guarda { "uninstall": { Nome: valor } }
# (e a chave "path", do PATH do usuário, que o Node portátil usa).

$NOTCH_UNINSTALL_KEY = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\GustavoSatig.Notch'
$NOTCH_REPO_URL = 'https://github.com/GustavoSatig/win-notch-gs'

# Conteúdo do registro falso como tabela (vazia se o arquivo não existe)
function Read-FakeRegistry {
    $r = [ordered]@{}
    try {
        if ([IO.File]::Exists($env:NOTCH_FAKE_REGISTRY)) {
            $j = Get-Content -LiteralPath $env:NOTCH_FAKE_REGISTRY -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($p in $j.PSObject.Properties) { $r[$p.Name] = $p.Value }
        }
    } catch {}
    $r
}

function Write-FakeRegistry($dados) {
    $pasta = Split-Path $env:NOTCH_FAKE_REGISTRY -Parent
    if ($pasta) { $null = New-Item -ItemType Directory -Force -Path $pasta }
    [IO.File]::WriteAllText($env:NOTCH_FAKE_REGISTRY, ((ConvertTo-Json $dados -Depth 6) + "`n"), (New-Object System.Text.UTF8Encoding $false))
}

# Antes de tocar no registro de verdade: teste (NOTCH_TESTE=1) sem o registro falso nunca chega aqui
function Assert-RealRegistryAllowed {
    if ($env:NOTCH_TESTE -eq '1' -and -not $env:NOTCH_FAKE_REGISTRY) { throw 'NOTCH_TESTE=1 sem NOTCH_FAKE_REGISTRY: não mexo no registro de verdade' }
}

# Tamanho em KB da versão ativa (o que a junção "atual" aponta) mais o node\ (sem seguir junção lá dentro)
function Get-InstallSizeKb([string]$installDir) {
    $total = [long]0
    $raizes = New-Object System.Collections.Generic.List[string]
    $alvo = Get-JunctionTarget (Join-Path $installDir 'atual')
    if ($alvo -and [IO.Directory]::Exists($alvo)) { $raizes.Add($alvo) }
    $node = Join-Path $installDir 'node'
    if ([IO.Directory]::Exists($node) -and -not (Test-ReparsePoint $node)) { $raizes.Add($node) }
    foreach ($r in $raizes) {
        $pilha = New-Object System.Collections.Generic.Stack[string]
        $pilha.Push($r)
        while ($pilha.Count -gt 0) {
            $d = $pilha.Pop()
            try {
                foreach ($f in [IO.Directory]::GetFiles($d)) { try { $total += ([IO.FileInfo]$f).Length } catch {} }
                foreach ($s in [IO.Directory]::GetDirectories($d)) { if (-not (Test-ReparsePoint $s)) { $pilha.Push($s) } }
            } catch {}
        }
    }
    [long][Math]::Ceiling($total / 1024.0)
}

# Os valores da entrada (§4.6 do plano), como lista de { nome; valor; tipo }
function Get-UninstallEntryValues([string]$installDir, [string]$versao, [long]$sizeKb) {
    $atual = Join-Path $installDir 'atual'
    $ps1 = Join-Path $atual 'scripts\notch.ps1'
    $comando = '"' + $NOTCH_PS51 + '" -NoProfile -ExecutionPolicy Bypass -File "' + $ps1 + '" -Acao Desinstalar'
    @(
        @{ nome = 'DisplayName'; valor = 'Notch 2.0'; tipo = 'String' }
        @{ nome = 'DisplayVersion'; valor = $versao; tipo = 'String' }
        @{ nome = 'Publisher'; valor = 'GustavoSatig'; tipo = 'String' }
        @{ nome = 'InstallLocation'; valor = $installDir; tipo = 'String' }
        @{ nome = 'DisplayIcon'; valor = (Join-Path $atual 'notch2\notch.ico'); tipo = 'String' }
        @{ nome = 'UninstallString'; valor = $comando; tipo = 'String' }
        @{ nome = 'QuietUninstallString'; valor = ($comando + ' -Sim'); tipo = 'String' }
        @{ nome = 'NoModify'; valor = 1; tipo = 'DWord' }
        @{ nome = 'NoRepair'; valor = 1; tipo = 'DWord' }
        @{ nome = 'EstimatedSize'; valor = [int]$sizeKb; tipo = 'DWord' }
        @{ nome = 'InstallDate'; valor = (Get-Date).ToString('yyyyMMdd'); tipo = 'String' }
        @{ nome = 'URLInfoAbout'; valor = $NOTCH_REPO_URL; tipo = 'String' }
        @{ nome = 'HelpLink'; valor = "$NOTCH_REPO_URL/releases"; tipo = 'String' }
    )
}

# Lê a entrada: tabela nome -> valor, ou $null se não existe
function Get-UninstallEntry {
    if ($env:NOTCH_FAKE_REGISTRY) {
        $reg = Read-FakeRegistry
        if (-not $reg.Contains('uninstall') -or -not $reg['uninstall']) { return $null }
        $r = [ordered]@{}
        foreach ($p in $reg['uninstall'].PSObject.Properties) { $r[$p.Name] = $p.Value }
        return $r
    }
    Assert-RealRegistryAllowed
    $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($NOTCH_UNINSTALL_KEY)
    if (-not $k) { return $null }
    try {
        $r = [ordered]@{}
        foreach ($n in $k.GetValueNames()) { $r[$n] = $k.GetValue($n) }
        $r
    } finally { $k.Dispose() }
}

# Grava ou atualiza a entrada (a cada Instalar ou Atualizar). Devolve a tabela gravada
function Set-UninstallEntry([string]$installDir, [string]$versao) {
    $valores = Get-UninstallEntryValues $installDir $versao (Get-InstallSizeKb $installDir)
    if ($env:NOTCH_FAKE_REGISTRY) {
        $reg = Read-FakeRegistry
        $u = [ordered]@{}
        foreach ($v in $valores) { $u[$v.nome] = $v.valor }
        $reg['uninstall'] = $u
        Write-FakeRegistry $reg
        return $u
    }
    Assert-RealRegistryAllowed
    $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($NOTCH_UNINSTALL_KEY)
    try {
        $u = [ordered]@{}
        foreach ($v in $valores) { $k.SetValue($v.nome, $v.valor, [Microsoft.Win32.RegistryValueKind]$v.tipo); $u[$v.nome] = $v.valor }
        $u
    } finally { $k.Dispose() }
}

# Apaga só a entrada do notch (nenhuma outra chave). Devolve $true se existia
function Remove-UninstallEntry {
    if ($env:NOTCH_FAKE_REGISTRY) {
        $reg = Read-FakeRegistry
        if (-not $reg.Contains('uninstall')) { return $false }
        $reg.Remove('uninstall')
        Write-FakeRegistry $reg
        return $true
    }
    Assert-RealRegistryAllowed
    $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($NOTCH_UNINSTALL_KEY)
    if (-not $k) { return $false }
    $k.Dispose()
    [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($NOTCH_UNINSTALL_KEY, $false)
    $true
}

# O que está errado na entrada ($null = certa): versão, comando de desinstalar e pasta
function Get-UninstallEntryProblem([string]$installDir, [string]$versao) {
    $e = Get-UninstallEntry
    if (-not $e) { return 'não existe' }
    $esperado = @{}
    foreach ($v in (Get-UninstallEntryValues $installDir $versao 0)) { $esperado[$v.nome] = $v.valor }
    if ([string]$e['DisplayVersion'] -ne $versao) { return "diz versão $($e['DisplayVersion']); o pacote é $versao" }
    if ([string]$e['UninstallString'] -ine [string]$esperado['UninstallString']) { return 'o comando de desinstalar aponta para outro lugar' }
    if ([string]$e['InstallLocation'] -ine $installDir) { return "a pasta registrada ($($e['InstallLocation'])) não é $installDir" }
    $null
}

# ---------- remover o programa (Desinstalar) ----------

# Apaga uma pasta e tudo dentro, arquivo por arquivo, sem nunca seguir junção. O que não deu (arquivo em uso, junção, sem
# permissão) entra em $left (lista "apague depois") e o resto segue. Devolve $true se a pasta sumiu
function Remove-TreeBestEffort([string]$path, $left) {
    if (-not (Test-PathEntry $path)) { return $true }
    if (Test-ReparsePoint $path) { $left.Add("$path (é uma junção: deixei, só tirei o que é do notch)"); return $false }
    $dirs = New-Object System.Collections.Generic.List[string]
    $pilha = New-Object System.Collections.Generic.Stack[string]
    $pilha.Push($path)
    while ($pilha.Count -gt 0) {
        $d = $pilha.Pop()
        $dirs.Add($d)
        try {
            foreach ($f in [IO.Directory]::GetFiles($d)) {
                try { [IO.File]::SetAttributes($f, [IO.FileAttributes]::Normal); [IO.File]::Delete($f) } catch { $left.Add($f) }
            }
            foreach ($s in [IO.Directory]::GetDirectories($d)) {
                if (Test-ReparsePoint $s) { $left.Add("$s (é uma junção: deixei)"); continue }
                $pilha.Push($s)
            }
        } catch { $left.Add("$d (não consegui ler a pasta)") }
    }
    for ($i = $dirs.Count - 1; $i -ge 0; $i--) { try { [IO.Directory]::Delete($dirs[$i], $false) } catch {} }
    -not (Test-PathEntry $path)
}

# Tira o programa da pasta da instalação: a junção atual, versoes\ e node\ (nada mais: o que a pessoa pôs ali fica).
# A própria pasta só sai se ficar vazia. Devolve { removidos[]; sobras[]; pastaSaiu }
function Remove-InstallProgram([string]$installDir) {
    $sobras = New-Object System.Collections.Generic.List[string]
    $removidos = New-Object System.Collections.Generic.List[string]
    if (-not (Test-PathEntry $installDir)) { return @{ removidos = @(); sobras = @(); pastaSaiu = $true } }
    if (Test-ReparsePoint $installDir) { throw "$installDir é uma junção: não apago" }
    foreach ($nome in 'atual', 'atual.novo') {
        $j = Join-Path $installDir $nome
        if (-not (Test-PathEntry $j)) { continue }
        if (-not (Test-ReparsePoint $j)) { $sobras.Add("$j (não é uma junção: não mexi)"); continue }
        try { Remove-Junction $j; $removidos.Add($nome) } catch { $sobras.Add("$j ($($_.Exception.Message))") }
    }
    $versoes = Join-Path $installDir 'versoes'
    if (Test-PathEntry $versoes) {
        if (Test-ReparsePoint $versoes) { $sobras.Add("$versoes (é uma junção: não mexi)") }
        else {
            foreach ($d in [IO.Directory]::GetDirectories($versoes)) {
                if (-not (Test-InsideVersions $d $installDir)) { $sobras.Add($d); continue }
                [void](Remove-TreeBestEffort $d $sobras)
            }
            foreach ($f in [IO.Directory]::GetFiles($versoes)) { try { [IO.File]::SetAttributes($f, [IO.FileAttributes]::Normal); [IO.File]::Delete($f) } catch { $sobras.Add($f) } }
            try { [IO.Directory]::Delete($versoes, $false) } catch {}
            if (-not (Test-PathEntry $versoes)) { $removidos.Add('versoes') }
        }
    }
    $node = Join-Path $installDir 'node'
    if (Test-PathEntry $node) { if (Remove-TreeBestEffort $node $sobras) { $removidos.Add('node') } }
    try { [IO.Directory]::Delete($installDir, $false) } catch {}
    @{ removidos = @($removidos); sobras = @($sobras); pastaSaiu = (-not (Test-PathEntry $installDir)) }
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

# ---------- Node portátil ----------
# Sem Node 20.19+ no sistema, o instalador baixa o zip oficial do nodejs.org (endereço e sha256 vêm do pacote.json), extrai SÓ o
# node.exe para <instalação>\node e só o usa se o sha256 do zip bate e a assinatura (Authenticode) é válida e da OpenJS Foundation.
# A pasta node\ entra no PATH do usuário (HKCU\Environment\Path, sem expandir e sem mudar o tipo; nos testes, a chave "path" do
# NOTCH_FAKE_REGISTRY: { valor, tipo }). Desinstalar tira a entrada.

$NODE_ASSINANTE = '(^|, )O=(OpenJS Foundation|Node\.js Foundation)(,|$)'

# O node.exe é o do Node portátil desta instalação (está dentro de <instalação>\node\)?
function Test-IsPortableNode([string]$exe, [string]$installDir) {
    if (-not $exe) { return $false }
    try {
        $base = [IO.Path]::GetFullPath([IO.Path]::Combine($installDir, 'node')).TrimEnd('\') + '\'
        return [IO.Path]::GetFullPath($exe).StartsWith($base, [StringComparison]::OrdinalIgnoreCase)
    } catch { return $false }
}

# Texto que vai no PATH: a pasta padrão da instalação vai como %LOCALAPPDATA%\Programs\Notch\node (literal, o Windows expande);
# pasta trocada (NOTCH_INSTALL_DIR) vai por extenso
function Get-NodePathEntry([string]$installDir) {
    $cheio = [IO.Path]::GetFullPath($installDir).TrimEnd('\')
    if ($env:LOCALAPPDATA) {
        $padrao = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Notch')).TrimEnd('\')
        if ($cheio -ieq $padrao) { return '%LOCALAPPDATA%\Programs\Notch\node' }
    }
    [IO.Path]::Combine($cheio, 'node')   # Join-Path falha numa unidade que não existe
}

# Uma entrada do PATH como chave de comparação: sem aspas, variáveis expandidas, sem barra no fim, minúsculas
function ConvertTo-PathKey([string]$entrada) {
    $e = [Environment]::ExpandEnvironmentVariables($entrada.Trim().Trim('"')).TrimEnd('\', '/')
    $e.ToLowerInvariant()
}

# Acrescenta a entrada ao fim do texto do PATH, se ainda não está (literal ou expandida). Devolve { texto; mudou }
function Add-PathEntryText([string]$path, [string]$entrada) {
    $chave = ConvertTo-PathKey $entrada
    if ($path) {
        foreach ($p in ($path -split ';')) { if ($p.Trim() -and (ConvertTo-PathKey $p) -eq $chave) { return @{ texto = $path; mudou = $false } } }
    }
    $base = ([string]$path).TrimEnd(';')
    $texto = $entrada
    if ($base) { $texto = "$base;$entrada" }
    @{ texto = $texto; mudou = $true }
}

# Tira do texto do PATH as entradas iguais à informada (literal ou expandida); o resto fica byte a byte. Devolve { texto; mudou }
function Remove-PathEntryText([string]$path, [string]$entrada) {
    if (-not $path) { return @{ texto = ''; mudou = $false } }
    $chave = ConvertTo-PathKey $entrada
    $fica = New-Object System.Collections.Generic.List[string]
    $mudou = $false
    foreach ($p in ($path -split ';')) {
        if ($p.Trim() -and (ConvertTo-PathKey $p) -eq $chave) { $mudou = $true } else { $fica.Add($p) }
    }
    @{ texto = ($fica -join ';'); mudou = $mudou }
}

# PATH do usuário SEM expandir as variáveis: { existe; valor; tipo } (tipo: String ou ExpandString)
function Get-UserPathValue {
    if ($env:NOTCH_FAKE_REGISTRY) {
        $reg = Read-FakeRegistry
        if ($reg.Contains('path') -and $reg['path']) {
            $tipoFalso = [string]$reg['path'].tipo
            if (-not $tipoFalso) { $tipoFalso = 'ExpandString' }
            return @{ existe = $true; valor = [string]$reg['path'].valor; tipo = $tipoFalso }
        }
        return @{ existe = $false; valor = ''; tipo = 'ExpandString' }
    }
    Assert-RealRegistryAllowed
    $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
    if (-not $k) { return @{ existe = $false; valor = ''; tipo = 'ExpandString' } }
    try {
        $v = $k.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        if ($null -eq $v) { return @{ existe = $false; valor = ''; tipo = 'ExpandString' } }
        @{ existe = $true; valor = [string]$v; tipo = $k.GetValueKind('Path').ToString() }
    } finally { $k.Dispose() }
}

# Grava o PATH do usuário com o tipo dado (nunca por [Environment]::SetEnvironmentVariable: ele vira REG_SZ e expande tudo)
function Set-UserPathValue([string]$valor, [string]$tipo) {
    if ($env:NOTCH_FAKE_REGISTRY) {
        $reg = Read-FakeRegistry
        $reg['path'] = [ordered]@{ valor = $valor; tipo = $tipo }
        Write-FakeRegistry $reg
        return
    }
    Assert-RealRegistryAllowed
    $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    try { $k.SetValue('Path', $valor, [Microsoft.Win32.RegistryValueKind]$tipo) } finally { $k.Dispose() }
}

# Avisa os programas abertos de que o ambiente mudou (WM_SETTINGCHANGE "Environment"). Nos testes (registro falso) não faz nada
function Send-EnvironmentChange {
    if ($env:NOTCH_FAKE_REGISTRY) { return }
    try {
        if (-not ('NotchInstall.EnvBroadcast' -as [type])) { Add-Type -TypeDefinition (Get-EnvBroadcastSource) -ErrorAction Stop }
        [NotchInstall.EnvBroadcast]::Send()
    } catch {}
}

# C# 5 (o Add-Type do PowerShell 5.1 compila C# 5)
function Get-EnvBroadcastSource {
@'
using System;
using System.Runtime.InteropServices;
namespace NotchInstall {
    public static class EnvBroadcast {
        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
        static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
        // HWND_BROADCAST, WM_SETTINGCHANGE, SMTO_ABORTIFHUNG, 5 s por janela
        public static void Send() {
            UIntPtr resultado;
            SendMessageTimeout(new IntPtr(0xffff), 0x001A, UIntPtr.Zero, "Environment", 2, 5000, out resultado);
        }
    }
}
'@
}

# Acrescenta a pasta do Node portátil ao PATH do usuário (uma vez só) e ao PATH deste processo. Devolve { estado; entrada; tipo }
# estado: 'adicionado' | 'ja-estava'
function Add-NodeToUserPath([string]$installDir) {
    $atual = Get-UserPathValue
    $tipo = $atual.tipo
    if ($tipo -notin 'String', 'ExpandString') { $tipo = 'ExpandString' }
    $entrada = Get-NodePathEntry $installDir
    # REG_SZ não expande %VAR%: com esse tipo vai o caminho por extenso (o tipo do que a pessoa tinha não muda)
    if ($tipo -eq 'String' -and $entrada.Contains('%')) { $entrada = [Environment]::ExpandEnvironmentVariables($entrada) }
    $r = Add-PathEntryText $atual.valor $entrada
    $estado = 'ja-estava'
    if ($r.mudou) {
        Set-UserPathValue $r.texto $tipo
        Send-EnvironmentChange
        $estado = 'adicionado'
    }
    $dir = [IO.Path]::Combine([IO.Path]::GetFullPath($installDir).TrimEnd('\'), 'node')
    $chaveDir = ConvertTo-PathKey $dir
    if (@(($env:PATH -split ';') | Where-Object { $_.Trim() -and (ConvertTo-PathKey $_) -eq $chaveDir }).Count -eq 0) { $env:PATH = "$dir;$env:PATH" }
    @{ estado = $estado; entrada = $entrada; tipo = $tipo }
}

# Tira a pasta do Node portátil do PATH do usuário (o resto do PATH e o tipo ficam como estão). $true se tirou
function Remove-NodeFromUserPath([string]$installDir) {
    $atual = Get-UserPathValue
    if (-not $atual.existe) { return $false }
    $tipo = $atual.tipo
    if ($tipo -notin 'String', 'ExpandString') { $tipo = 'ExpandString' }
    $r = Remove-PathEntryText $atual.valor (Get-NodePathEntry $installDir)
    if (-not $r.mudou) { return $false }
    Set-UserPathValue $r.texto $tipo
    Send-EnvironmentChange
    $true
}

# Primeiro node.exe do PATH (fora a pasta do portátil): é o que "node" acha num terminal novo. Se for velho demais, ele vence o
# portátil. Devolve { caminho; versao } ou $null. $versaoDe recebe o caminho e devolve [version] ($null = não rodou: pula)
function Find-ShadowingNode([string]$portableDir, [version]$minimo, [scriptblock]$versaoDe) {
    $chavePortatil = ConvertTo-PathKey $portableDir
    foreach ($d in ($env:PATH -split ';')) {
        if (-not $d.Trim()) { continue }
        $exe = $null
        try {
            if ((ConvertTo-PathKey $d) -eq $chavePortatil) { continue }
            $exe = [IO.Path]::Combine([Environment]::ExpandEnvironmentVariables($d.Trim().Trim('"')), 'node.exe')
        } catch { continue }
        if (-not [IO.File]::Exists($exe)) { continue }
        $v = $null
        try { $v = & $versaoDe $exe } catch {}
        if ($null -eq $v) { continue }
        if ($v -lt $minimo) { return @{ caminho = $exe; versao = $v } }
        return $null
    }
    $null
}

# Confere o que o pacote.json diz do Node portátil. Devolve { ok; motivo; versao; arquivo; url; sha256 }
# Só vale o endereço oficial (https://nodejs.org/dist/v<x>/node-v<x>-win-x64.zip); nos testes (NOTCH_TESTE=1), também http://127.0.0.1:<porta>/...zip
function Get-PortableNodeSpec($pi) {
    $versao = $(if ($pi) { [string]$pi.nodeVersao } else { '' })
    $arquivo = $(if ($pi) { [string]$pi.nodeArquivo } else { '' })
    $url = $(if ($pi) { [string]$pi.nodeUrl } else { '' })
    $sha = $(if ($pi) { [string]$pi.nodeSha256 } else { '' })
    $ruim = { param($m) @{ ok = $false; motivo = $m; versao = $versao; arquivo = $arquivo; url = $url; sha256 = $sha } }
    if (-not $versao -or -not $url -or -not $sha) { return (& $ruim 'o pacote.json não traz o Node portátil (nodeVersao, nodeUrl e nodeSha256)') }
    if ($versao -notmatch '^\d+\.\d+\.\d+$') { return (& $ruim "nodeVersao inválida: $versao") }
    if ($arquivo -ne "node-v$versao-win-x64.zip") { return (& $ruim "nodeArquivo inesperado: $arquivo") }
    if ($sha -notmatch '^[0-9a-fA-F]{64}$') { return (& $ruim 'nodeSha256 inválido') }
    $oficial = ($url -ceq "https://nodejs.org/dist/v$versao/$arquivo")
    $teste = ($env:NOTCH_TESTE -eq '1' -and $url -match '^http://127\.0\.0\.1:\d+/[A-Za-z0-9._/-]+\.zip$')
    if (-not $oficial -and -not $teste) { return (& $ruim "o endereço do Node não é o oficial do nodejs.org: $url") }
    @{ ok = $true; motivo = ''; versao = $versao; arquivo = $arquivo; url = $url; sha256 = $sha.ToLower() }
}

# Baixa o zip do Node, confere o sha256, extrai SÓ node-v<x>-win-x64/node.exe para <instalação>\node\node.exe.novo, confere a
# assinatura (Authenticode Valid, OpenJS Foundation) e troca pelo node.exe de lá. Nada é executado antes de passar nas conferências.
# Devolve { ok; motivo }. Falha deixa o que já havia como estava (e apaga o .novo e a pasta temporária)
function Install-PortableNode($spec, [string]$installDir) {
    $nodeDir = Join-Path $installDir 'node'
    if ((Test-PathEntry $nodeDir) -and (Test-ReparsePoint $nodeDir)) { return @{ ok = $false; motivo = "$nodeDir é uma junção: não mexo" } }
    $work = Join-Path ([IO.Path]::GetTempPath()) ('notch-node-' + [guid]::NewGuid().ToString('N'))
    $novo = Join-Path $nodeDir 'node.exe.novo'
    $destino = Join-Path $nodeDir 'node.exe'
    try {
        $null = New-Item -ItemType Directory -Force -Path $work
        $zipFile = Join-Path $work $spec.arquivo
        Write-Host "  Baixando o Node.js $($spec.versao) ($($spec.url))"
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $spec.url -OutFile $zipFile -UseBasicParsing -Headers @{ 'User-Agent' = 'notch-installer' } -TimeoutSec 600
        } catch { return @{ ok = $false; motivo = "não consegui baixar o Node.js: $($_.Exception.Message). Se a rede é de empresa, o proxy pode estar barrando o nodejs.org" } }
        if ((Get-FileSha256Hex $zipFile) -ne $spec.sha256) { return @{ ok = $false; motivo = 'o sha256 do Node.js baixado não bate com o do pacote: arquivo descartado, nada foi instalado' } }
        Write-Host '  sha256 conferido' -ForegroundColor Green

        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $entradaNome = ($spec.arquivo -replace '\.zip$', '') + '/node.exe'
        $zip = [IO.Compression.ZipFile]::OpenRead($zipFile)
        try {
            $entrada = @($zip.Entries | Where-Object { ($_.FullName -replace '\\', '/') -ieq $entradaNome }) | Select-Object -First 1
            if (-not $entrada) { return @{ ok = $false; motivo = "o zip do Node não tem $entradaNome" } }
            $null = New-Item -ItemType Directory -Force -Path $nodeDir
            if (Test-PathEntry $novo) { [IO.File]::Delete($novo) }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entrada, $novo, $true)
        } finally { $zip.Dispose() }

        $sig = Get-AuthenticodeSignature -LiteralPath $novo
        if ($sig.Status -ne 'Valid') { return @{ ok = $false; motivo = "o node.exe baixado está com a assinatura $($sig.Status) (esperado Valid): apaguei, nada foi instalado" } }
        if ($sig.SignerCertificate.Subject -notmatch $NODE_ASSINANTE) { return @{ ok = $false; motivo = "o node.exe baixado é assinado por $($sig.SignerCertificate.Subject) (esperado OpenJS Foundation): apaguei, nada foi instalado" } }
        Write-Host '  assinatura conferida (OpenJS Foundation)' -ForegroundColor Green

        if (Test-PathEntry $destino) {
            try { [IO.File]::Delete($destino) }
            catch { return @{ ok = $false; motivo = 'o node.exe que já está em node\ está em uso e não serve (velho ou quebrado): ficou ele. Feche o que o usa e rode de novo' } }
        }
        [IO.File]::Move($novo, $destino)
        [IO.File]::WriteAllText((Join-Path $nodeDir 'versao.txt'), $spec.versao + "`n", (New-Object System.Text.UTF8Encoding $false))
        @{ ok = $true; motivo = '' }
    } finally {
        if (Test-PathEntry $novo) { try { [IO.File]::Delete($novo) } catch {} }
        try { [IO.Directory]::Delete($nodeDir, $false) } catch {}   # só sai se ficou vazia
        if ((Test-PathEntry $work) -and (Split-Path $work -Leaf) -like 'notch-node-*') { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

# ---------- progresso e escolhas da janela de instalação ----------
# NOTCH_PROGRESSO = arquivo que recebe uma linha por evento (veja notch2\CONTRATOS.md 10.11); sem a variável nada muda.
# NOTCH_OPCAO_INICIAR (sim|nao) e NOTCH_OPCAO_CLAUDE (sim|nao|auto) trazem a escolha da janela; sem elas vale a escolha lembrada
# no instalacao.json (campo "opcoes") e, sem ela, o que o instalador fazia antes.

# Acrescenta uma linha "tipo<TAB>id<TAB>texto" ao arquivo de NOTCH_PROGRESSO (UTF-8 sem BOM). TAB e quebra de linha viram espaço.
# Falha ao gravar (arquivo preso pelo leitor, pasta sumiu) é ignorada: o progresso nunca derruba a instalação.
function Send-NotchProgress([string]$tipo, [string]$id, [string]$texto = '') {
    $arq = $env:NOTCH_PROGRESSO
    if (-not $arq) { return }
    $limpa = { param($s) ([string]$s) -replace '[\t\r\n]+', ' ' }
    $linha = (& $limpa $tipo) + "`t" + (& $limpa $id) + "`t" + (& $limpa $texto) + "`n"
    for ($i = 0; $i -lt 4; $i++) {
        try {
            $pasta = Split-Path $arq -Parent
            if ($pasta -and -not [IO.Directory]::Exists($pasta)) { $null = [IO.Directory]::CreateDirectory($pasta) }
            [IO.File]::AppendAllText($arq, $linha, (New-Object System.Text.UTF8Encoding $false))
            return
        } catch { Start-Sleep -Milliseconds 30 }
    }
}

# Escolhas guardadas no instalacao.json: { iniciar; claude }, cada uma $true, $false ou $null (nunca escolheu).
# Arquivo antigo sem o campo "opcoes" e com claude.hooks = "recusado" conta como claude = $false
function Read-StoredOptions($instalacao) {
    $r = @{ iniciar = $null; claude = $null }
    if (-not $instalacao) { return $r }
    $temOpcoes = (@($instalacao.PSObject.Properties.Name) -contains 'opcoes') -and $instalacao.opcoes
    if ($temOpcoes) {
        foreach ($n in 'iniciar', 'claude') {
            if (@($instalacao.opcoes.PSObject.Properties.Name) -contains $n -and $instalacao.opcoes.$n -is [bool]) { $r[$n] = [bool]$instalacao.opcoes.$n }
        }
    } elseif ($instalacao.claude -and [string]$instalacao.claude.hooks -eq 'recusado') { $r.claude = $false }
    $r
}

# Escolha de uma opção ('iniciar' ou 'claude'): primeiro a variável de ambiente, depois a lembrada, senão vazio.
# Devolve { valor = 'sim'|'nao'|'auto'|''; origem = 'ambiente'|'lembrada'|'' }. 'auto' só existe para o Claude (PC sem ~/.claude)
function Get-InstallChoice([string]$nome, $instalacao) {
    $validos = $(if ($nome -eq 'claude') { @('sim', 'nao', 'auto') } else { @('sim', 'nao') })
    $env_ = [Environment]::GetEnvironmentVariable($(if ($nome -eq 'claude') { 'NOTCH_OPCAO_CLAUDE' } else { 'NOTCH_OPCAO_INICIAR' }))
    if ($env_) {
        $v = $env_.Trim().ToLower()
        if ($validos -contains $v) { return @{ valor = $v; origem = 'ambiente' } }
    }
    $guardada = (Read-StoredOptions $instalacao)[$nome]
    if ($guardada -is [bool]) { return @{ valor = $(if ($guardada) { 'sim' } else { 'nao' }); origem = 'lembrada' } }
    @{ valor = ''; origem = '' }
}

# Texto sobre a pasta do clone que o instalador deixou para trás. Nunca sugere apagar. A presença do .git (pasta, ou arquivo no
# caso de worktree) basta: não roda git
function Get-OldFolderMessage([string]$pasta) {
    $git = Join-Path $pasta '.git'
    if ([IO.Directory]::Exists($git) -or [IO.File]::Exists($git)) {
        return "A pasta do clone ($pasta) não é mais usada pelo notch. Ela é um repositório git: o instalador não mexeu nela, continue usando para desenvolver."
    }
    "A pasta antiga ($pasta) não é mais usada pelo notch. O instalador não mexeu nela."
}
