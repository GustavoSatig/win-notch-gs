# Notch 2.0 - instalar e atualizar no Windows com um comando, sem admin e sem clonar o repositorio.
#
# Cole no cmd, no PowerShell 5.1, no PowerShell 7 ou no Win+R (uma linha so):
#   powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
#
# O que faz: baixa o pacote da release (notch-windows.zip), confere o sha256 e os arquivos, guarda em
#   %LOCALAPPDATA%\Programs\Notch\versoes\<versao> e entrega para o scripts\notch.ps1 do pacote, que troca a juncao "atual",
#   cria os atalhos, instala os hooks do Claude Code e abre o notch. Rodar de novo na mesma versao nao baixa nada.
# Parametros (o iex nao recebe parametro: NOTCH_SIM=1 e NOTCH_SEM_ABRIR=1 no ambiente valem o mesmo):
#   -Versao <x>      instala essa versao (ex.: 0.7.0 ou v0.7.0) em vez da ultima
#   -Sim             nao pergunta nada
#   -SoVerificar     so confere se ha versao nova e imprime uma linha JSON (usado pelo Sobre do notch)
#   -SemAbrir        nao abre o notch no fim
#   -SemClaude       nao mexe nos hooks nem na status line do Claude Code
#   -Log <arquivo>   grava a saida num arquivo (usado pelo botao de atualizar do notch)
# Variaveis de ambiente de teste: NOTCH_INSTALL_DIR (pasta da instalacao), NOTCH_RELEASE_API (endereco do JSON da release; aceita file:),
#   NOTCH_TESTE=1 (trava: exige as pastas de teste, veja notch2/CONTRATOS.md secao 10).
# Janela de instalacao (notch2/CONTRATOS.md secao 10.11): NOTCH_PROGRESSO=<arquivo> recebe uma linha "tipo<TAB>id<TAB>texto" por etapa e por erro
#   (sem a variavel nada muda; o texto impresso e o codigo de saida sao os mesmos). NOTCH_OPCAO_INICIAR e NOTCH_OPCAO_CLAUDE valem no notch.ps1 do pacote.
# IMPORTANTE: este arquivo e lido pelo iex como texto sem charset: so ASCII, sem BOM e sem acento. As mensagens com acento ficam no scripts\notch.ps1.
param([string]$Versao = '', [switch]$Sim, [switch]$SoVerificar, [switch]$SemAbrir, [switch]$SemClaude, [string]$Log = '')

# Progresso para a janela de instalacao: com NOTCH_PROGRESSO=<arquivo>, acrescenta uma linha "tipo<TAB>id<TAB>texto" (UTF-8 sem BOM).
# Sem a variavel nao faz nada. Falha ao gravar e ignorada: o progresso nunca derruba a instalacao.
function Send-NotchProgress([string]$tipo, [string]$id, [string]$texto = '') {
    $arq = $env:NOTCH_PROGRESSO
    if (-not $arq) { return }
    $linha = (([string]$tipo) -replace '[\t\r\n]+', ' ') + "`t" + (([string]$id) -replace '[\t\r\n]+', ' ') + "`t" + (([string]$texto) -replace '[\t\r\n]+', ' ') + "`n"
    for ($i = 0; $i -lt 4; $i++) {
        try {
            $pasta = Split-Path $arq -Parent
            if ($pasta -and -not [IO.Directory]::Exists($pasta)) { $null = [IO.Directory]::CreateDirectory($pasta) }
            [IO.File]::AppendAllText($arq, $linha, (New-Object System.Text.UTF8Encoding $false))
            return
        } catch { Start-Sleep -Milliseconds 30 }
    }
}

# Erro com codigo para a janela (github, montando, hash, pacote, sistema, politica, em-uso, geral). A mensagem impressa e a mesma de sempre
function New-NotchError([string]$codigo, [string]$mensagem) {
    $e = New-Object System.Exception $mensagem
    $e.Data['codigo'] = $codigo
    $e
}

# Texto ASCII -> linha de comando de uma lista de argumentos
function ConvertTo-NotchArgLine([string[]]$lista) {
    $q = foreach ($a in $lista) { if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '"', '\"') + '"' } else { $a } }
    $q -join ' '
}

# SHA-256 (minusculas) de um arquivo, por .NET
function Get-NotchFileSha256([string]$path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($path)
    try { ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLower() } finally { $fs.Dispose(); $sha.Dispose() }
}

# Baixa uma URL para um arquivo (file: copia direto, para testes)
function Save-NotchUrl([string]$url, [string]$dest) {
    if ($url -match '^file:') { [IO.File]::Copy(([Uri]$url).LocalPath, $dest, $true); return }
    $headers = @{ 'User-Agent' = 'notch-instalador' }
    if ($url -match '^https://api\.github\.com/') { $headers['Accept'] = 'application/vnd.github+json' }
    Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -Headers $headers -TimeoutSec 600
}

function Test-NotchReparse([string]$path) {
    try { ([int]([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) -ne 0 } catch { $false }
}

function Test-NotchEntry([string]$path) {
    try { [void][IO.File]::GetAttributes($path); $true } catch { $false }
}

# A pasta tem ponto de nova analise (juncao) dentro ou e um? Nao desce dentro de um
function Test-NotchHasReparse([string]$dir) {
    if (Test-NotchReparse $dir) { return $true }
    $pilha = New-Object System.Collections.Generic.Stack[string]
    $pilha.Push($dir)
    while ($pilha.Count -gt 0) {
        $d = $pilha.Pop()
        foreach ($sub in [IO.Directory]::GetDirectories($d)) {
            if (Test-NotchReparse $sub) { return $true }
            $pilha.Push($sub)
        }
    }
    $false
}

# Apaga uma pasta so se ela esta dentro de <instalacao>\versoes\ e nao tem juncao dentro. $true se apagou
function Remove-NotchVersionDir([string]$path, [string]$instDir) {
    if (-not (Test-NotchEntry $path)) { return $true }
    $full = [IO.Path]::GetFullPath($path).TrimEnd('\')
    $base = [IO.Path]::GetFullPath((Join-Path $instDir 'versoes')).TrimEnd('\') + '\'
    if (-not $full.StartsWith($base, [StringComparison]::OrdinalIgnoreCase) -or $full.Length -le $base.Length) { throw (New-NotchError 'geral' "Recusei apagar fora de versoes: $path") }
    if (Test-NotchHasReparse $path) { Write-Host "  nao apaguei $path (tem juncao dentro)" -ForegroundColor Yellow; return $false }
    try { [IO.Directory]::Delete($path, $true); return $true } catch { Write-Host "  nao consegui apagar $path (arquivo em uso?)" -ForegroundColor Yellow; return $false }
}

# Confere os arquivos de uma pasta contra o arquivos.sha256. Devolve a lista de problemas (vazia = integro)
function Test-NotchPackageDir([string]$dir) {
    $lista = Join-Path $dir 'arquivos.sha256'
    if (-not [IO.File]::Exists($lista)) { return @('falta o arquivos.sha256') }
    $problemas = New-Object System.Collections.Generic.List[string]
    foreach ($linha in [IO.File]::ReadAllLines($lista)) {
        if (-not $linha.Trim()) { continue }
        if ($linha -notmatch '^([0-9a-fA-F]{64}) [ *](.+)$') { $problemas.Add("linha invalida: $linha"); continue }
        $hash = $Matches[1].ToLower(); $rel = $Matches[2]
        if ([IO.Path]::IsPathRooted($rel) -or $rel -match '(^|/)\.\.(/|$)') { $problemas.Add("caminho suspeito: $rel"); continue }
        $arq = Join-Path $dir ($rel -replace '/', '\')
        if (-not [IO.File]::Exists($arq)) { $problemas.Add("faltando: $rel"); continue }
        if ((Get-NotchFileSha256 $arq) -ne $hash) { $problemas.Add("mexido: $rel") }
    }
    @($problemas)
}

# Le o pacote.json de uma pasta ($null se nao existe ou esta quebrado)
function Read-NotchPackageJson([string]$dir) {
    $f = Join-Path $dir 'pacote.json'
    try { if ([IO.File]::Exists($f)) { return (ConvertFrom-Json ([IO.File]::ReadAllText($f, [Text.Encoding]::UTF8))) } } catch {}
    $null
}

# Alvo de uma juncao ($null se nao e juncao)
function Get-NotchJunctionTarget([string]$link) {
    if (-not (Test-NotchReparse $link)) { return $null }
    try { $t = (Get-Item -LiteralPath $link -Force -ErrorAction Stop).Target; if ($t) { return ([string](@($t)[0])) -replace '^\\\?\?\\', '' } } catch {}
    $null
}

# Extrai o zip em uma pasta nova, recusando antes de gravar qualquer entrada que saia dela
function Expand-NotchZip([string]$zipPath, [string]$destDir) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $null = New-Item -ItemType Directory -Force -Path $destDir
    $destFull = [IO.Path]::GetFullPath($destDir).TrimEnd('\') + '\'
    $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
        foreach ($e in $zip.Entries) {
            $d = [IO.Path]::GetFullPath([IO.Path]::Combine($destDir, ($e.FullName -replace '/', '\')))
            if ([IO.Path]::IsPathRooted($e.FullName) -or -not $d.StartsWith($destFull, [StringComparison]::OrdinalIgnoreCase)) { throw (New-NotchError 'pacote' "O zip tem um caminho suspeito ($($e.FullName)): nada foi instalado.") }
        }
        foreach ($e in $zip.Entries) {
            $d = [IO.Path]::GetFullPath([IO.Path]::Combine($destDir, ($e.FullName -replace '/', '\')))
            if (-not $e.Name) { $null = New-Item -ItemType Directory -Force -Path $d; continue }
            $null = New-Item -ItemType Directory -Force -Path (Split-Path $d -Parent)
            [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $d, $true)
        }
    } finally { $zip.Dispose() }
}

# Versao "0.7.0" ou "v0.7.0" -> "0.7.0" (so aceita X.Y.Z: o texto vira nome de pasta)
function ConvertTo-NotchVersion([string]$texto) {
    if ($texto -match '^v?(\d+\.\d+\.\d+)$') { return $Matches[1] }
    $null
}

function Invoke-NotchInstaller([string]$Versao, [bool]$Sim, [bool]$SoVerificar, [bool]$SemAbrir, [bool]$SemClaude, [string]$Log) {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $REPO = 'GustavoSatig/win-notch-gs'
    $ZIP = 'notch-windows.zip'
    $ps51 = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    if ($env:NOTCH_SIM -eq '1') { $Sim = $true }
    if ($env:NOTCH_SEM_ABRIR -eq '1') { $SemAbrir = $true }

    # Trava de teste: NOTCH_TESTE=1 exige as pastas de teste ANTES de criar qualquer coisa (nunca tocar na instalacao real)
    if ($env:NOTCH_TESTE -eq '1') {
        $faltam = @()
        foreach ($v in 'NOTCH_DATA_DIR', 'NOTCH_INSTALL_DIR', 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_CLAUDE_SETTINGS', 'NOTCH_FAKE_REGISTRY', 'NOTCH_TASK_NAME', 'NOTCH_MUTEX_NAME') {
            if (-not [Environment]::GetEnvironmentVariable($v)) { $faltam += $v }
        }
        if (-not $SemAbrir -and $env:NOTCH_TESTE_ABRIR -ne '1') { $faltam += 'NOTCH_SEM_ABRIR=1' }
        if ($env:LOCALAPPDATA -and $env:NOTCH_INSTALL_DIR -and [IO.Path]::GetFullPath($env:NOTCH_INSTALL_DIR).TrimEnd('\') -ieq [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Notch')).TrimEnd('\')) { $faltam += 'NOTCH_INSTALL_DIR nao pode ser a pasta real' }
        if ($faltam.Count -gt 0) {
            Write-Host ('[FALHA] NOTCH_TESTE=1 sem isolamento: ' + ($faltam -join ', ') + '. Nada foi criado.') -ForegroundColor Red
            Write-Host 'RESULTADO: falha'
            return 3
        }
    }

    $transcript = $false
    if ($Log) { try { Start-Transcript -Path $Log -Force | Out-Null; $transcript = $true } catch {} }
    $work = $null; $novoDir = $null; $instalou = $false
    try {
        if (-not $SoVerificar) { Send-NotchProgress 'etapa' 'verificar' }
        # 1. Windows 64 bits, PowerShell liberado, TLS 1.2
        if (-not [Environment]::Is64BitOperatingSystem) { throw (New-NotchError 'sistema' 'O Notch 2.0 precisa de Windows 64 bits.') }
        if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { throw (New-NotchError 'politica' ('O PowerShell esta em modo ' + $ExecutionContext.SessionState.LanguageMode + ': a politica da empresa bloqueia. Fale com o TI.')) }
        try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

        # 2. Pasta da instalacao e versao instalada
        $instDir = $(if ($env:NOTCH_INSTALL_DIR) { [IO.Path]::GetFullPath($env:NOTCH_INSTALL_DIR).TrimEnd('\') } else { Join-Path $env:LOCALAPPDATA 'Programs\Notch' })
        $atualDir = Join-Path $instDir 'atual'
        $atualInfo = Read-NotchPackageJson $atualDir
        $atualVersao = $null
        if ($atualInfo) { $atualVersao = [string]$atualInfo.versao }

        # 3. Release
        $api = $env:NOTCH_RELEASE_API
        if (-not $api) {
            if ($Versao) {
                $vv = ConvertTo-NotchVersion $Versao
                if (-not $vv) { throw (New-NotchError 'geral' "Versao invalida: '$Versao' (esperado 0.7.0 ou v0.7.0).") }
                $api = "https://api.github.com/repos/$REPO/releases/tags/v$vv"
            } else { $api = "https://api.github.com/repos/$REPO/releases/latest" }
        }
        $work = Join-Path ([IO.Path]::GetTempPath()) ('notch-inst-' + [guid]::NewGuid().ToString('N'))
        $null = New-Item -ItemType Directory -Force -Path $work
        $release = $null; $erroRelease = $null; $codigoRelease = 'geral'
        try {
            $jsonFile = Join-Path $work 'release.json'
            Save-NotchUrl $api $jsonFile
            $release = ConvertFrom-Json ([IO.File]::ReadAllText($jsonFile, [Text.Encoding]::UTF8))
        } catch {
            $erroRelease = "Nao consegui falar com o GitHub ($api): $($_.Exception.Message)"
            $codigoRelease = 'github'
        }
        $nova = $null; $tag = $null; $zipAsset = $null; $shaAsset = $null
        if ($release) {
            $tag = [string]$release.tag_name
            $nova = ConvertTo-NotchVersion $tag
            if (-not $nova) { $erroRelease = "A release tem uma tag estranha: '$tag'."; $codigoRelease = 'geral' }
            $zipAsset = @($release.assets | Where-Object { $_.name -eq $ZIP }) | Select-Object -First 1
            $shaAsset = @($release.assets | Where-Object { $_.name -eq "$ZIP.sha256" }) | Select-Object -First 1
        }

        # 4. So verificar: uma linha JSON e para (erro vira "erro", codigo 0)
        if ($SoVerificar) {
            $tem = $false
            if ($nova -and $zipAsset -and $shaAsset) {
                if (-not $atualVersao) { $tem = $true }
                else {
                    try { $tem = ([version]$nova) -gt ([version]$atualVersao) } catch { $tem = ($nova -ne $atualVersao) }
                }
            }
            $erro = $erroRelease
            $novaOut = $nova; $tagOut = $tag
            $o = [ordered]@{ atual = $atualVersao; nova = $novaOut; tag = $tagOut; temNova = [bool]$tem; erro = $erro }
            Write-Host (ConvertTo-Json $o -Compress)
            return 0
        }
        if ($erroRelease) { throw (New-NotchError $codigoRelease $erroRelease) }
        if (-not $zipAsset -or -not $shaAsset) { throw (New-NotchError 'montando' "A release $tag ainda esta montando o pacote do Windows. Tente de novo em alguns minutos.") }

        # 5. Mesma versao, ativa e integra: nao baixa nada
        $verDir = $null
        if ($atualVersao -and $atualVersao -eq $nova) {
            $alvo = Get-NotchJunctionTarget $atualDir
            if ($alvo -and (Test-NotchEntry $alvo)) {
                $problemas = @(Test-NotchPackageDir $alvo)
                if ($problemas.Count -eq 0) { $verDir = $alvo; Write-Host "Notch 2.0 v$nova ja esta instalado e integro: nada a baixar." -ForegroundColor Green }
                else { Write-Host "A versao instalada ($nova) esta com arquivos faltando ou mexidos (ex.: $($problemas[0])): vou baixar de novo." -ForegroundColor Yellow }
            }
        }

        if (-not $verDir) {
            # 6. Baixar e conferir
            Send-NotchProgress 'etapa' 'baixar'
            Write-Host "Baixando o pacote do Notch 2.0 $tag ..."
            $zipFile = Join-Path $work $ZIP
            $shaFile = Join-Path $work "$ZIP.sha256"
            Save-NotchUrl ([string]$zipAsset.browser_download_url) $zipFile
            Save-NotchUrl ([string]$shaAsset.browser_download_url) $shaFile
            Send-NotchProgress 'etapa' 'conferir'
            $expected = $null
            if (([IO.File]::ReadAllText($shaFile)) -match '(?i)\b([0-9a-f]{64})\b') { $expected = $Matches[1].ToLower() }
            if (-not $expected) { throw (New-NotchError 'hash' 'A release nao traz o hash sha256 do pacote: nao instalo sem conferir.') }
            if ($zipAsset.digest -and ([string]$zipAsset.digest) -match '^sha256:([0-9a-fA-F]{64})$' -and $Matches[1].ToLower() -ne $expected) { throw (New-NotchError 'hash' 'O hash do .sha256 nao bate com o que o GitHub informa para o pacote: nada foi instalado.') }
            $hashZip = Get-NotchFileSha256 $zipFile
            if ($hashZip -ne $expected) { throw (New-NotchError 'hash' 'O sha256 do pacote baixado nao bate com o da release: arquivo descartado, nada foi instalado.') }
            Write-Host 'sha256 conferido.' -ForegroundColor Green

            $null = New-Item -ItemType Directory -Force -Path (Join-Path $instDir 'versoes')
            $novoDir = Join-Path $instDir "versoes\$nova.novo"
            if (Test-NotchEntry $novoDir) { if (-not (Remove-NotchVersionDir $novoDir $instDir)) { throw (New-NotchError 'em-uso' "Sobrou $novoDir de uma tentativa anterior e nao deu para apagar.") } }
            Expand-NotchZip $zipFile $novoDir
            $info = Read-NotchPackageJson $novoDir
            if (-not $info) { throw (New-NotchError 'pacote' 'O pacote nao tem um pacote.json valido: nada foi instalado.') }
            if ([string]$info.plataforma -ne 'windows') { throw (New-NotchError 'pacote' "Este pacote e para '$($info.plataforma)', nao para o Windows.") }
            if ([string]$info.versao -ne $nova) { throw (New-NotchError 'pacote' "O pacote diz versao $($info.versao), a release e ${nova}: nada foi instalado.") }
            $problemas = @(Test-NotchPackageDir $novoDir)
            if ($problemas.Count -gt 0) { throw (New-NotchError 'pacote' "O pacote esta com arquivos faltando ou diferentes do arquivos.sha256 (ex.: $($problemas[0])): nada foi instalado.") }
            try { Get-ChildItem -LiteralPath $novoDir -Recurse -File -Force | Unblock-File } catch {}
            [IO.File]::WriteAllText((Join-Path $novoDir '.pacote-sha256'), $hashZip + "`n", (New-Object System.Text.UTF8Encoding $false))

            # a pasta da versao: <v>; se a <v> e a ativa (estragada), <v>-2
            $nome = $nova
            $ativaAgora = Get-NotchJunctionTarget $atualDir
            if ($ativaAgora -and (Split-Path $ativaAgora -Leaf) -ieq $nova) { $nome = "$nova-2" }
            $destino = Join-Path $instDir "versoes\$nome"
            if (Test-NotchEntry $destino) { if (-not (Remove-NotchVersionDir $destino $instDir)) { throw (New-NotchError 'em-uso' "Nao consegui apagar a pasta antiga $destino (arquivo em uso). Feche o notch e tente de novo.") } }
            [IO.Directory]::Move($novoDir, $destino)
            $novoDir = $null
            $verDir = $destino
            Write-Host "Notch 2.0 v$nova baixado e conferido." -ForegroundColor Green
        }

        # 8. Entrega para o notch.ps1 do pacote (Windows PowerShell 5.1, sem o PSModulePath do pwsh 7, no mesmo console)
        $notchPs1 = Join-Path $verDir 'scripts\notch.ps1'
        if (-not [IO.File]::Exists($notchPs1)) { throw (New-NotchError 'pacote' "O pacote nao tem scripts\notch.ps1 ($notchPs1).") }
        $args2 = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $notchPs1, '-Acao', 'Instalar')
        if ($Sim) { $args2 += '-Sim' }
        if ($SemAbrir) { $args2 += '-SemAbrir' }
        if ($SemClaude) { $args2 += '-SemClaude' }
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $ps51
        $psi.Arguments = ConvertTo-NotchArgLine $args2
        $psi.UseShellExecute = $false
        if ($psi.EnvironmentVariables.ContainsKey('PSModulePath')) { $psi.EnvironmentVariables.Remove('PSModulePath') }
        if ($transcript) { $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.CreateNoWindow = $true }
        $p = [Diagnostics.Process]::Start($psi)
        if ($transcript) {
            $e = $p.StandardError.ReadToEndAsync()
            while ($null -ne ($linha = $p.StandardOutput.ReadLine())) { Write-Host $linha }
            $p.WaitForExit()
            if ($e.Result.Trim()) { Write-Host $e.Result.Trim() }
        } else { $p.WaitForExit() }
        $instalou = ($p.ExitCode -eq 0)
        return [int]$p.ExitCode
    } catch {
        Write-Host ''
        Write-Host "[FALHA] $($_.Exception.Message)" -ForegroundColor Red
        Write-Host 'RESULTADO: falha'
        $codigoErro = [string]$_.Exception.Data['codigo']
        if (-not $codigoErro) { $codigoErro = 'geral' }
        Send-NotchProgress 'erro' $codigoErro $_.Exception.Message
        return 1
    } finally {
        if ($novoDir -and (Test-NotchEntry $novoDir)) { try { [void](Remove-NotchVersionDir $novoDir $instDir) } catch {} }
        if ($work -and (Test-Path -LiteralPath $work) -and (Split-Path $work -Leaf) -like 'notch-inst-*') { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
        if ($transcript) { try { Stop-Transcript | Out-Null } catch {} }
    }
}

$codigoNotch = [int](@(Invoke-NotchInstaller $Versao ($Sim -or $env:NOTCH_SIM -eq '1') $SoVerificar.IsPresent ($SemAbrir -or $env:NOTCH_SEM_ABRIR -eq '1') $SemClaude.IsPresent $Log)[-1])
# Por -File: sai com o codigo. Por iex: nunca "exit" (fecharia o terminal de quem colou a linha); falha vira erro do comando
if ($PSCommandPath) { exit $codigoNotch }
if ($codigoNotch -ne 0) { throw 'A instalacao do Notch nao terminou (veja as mensagens acima).' }
