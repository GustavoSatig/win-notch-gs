# Monta o pacote do Notch 2.0 para Windows (notch-windows.zip + .sha256), o que a release anexa.
# Uso: powershell -File scripts\montar-pacote.ps1 -Plataforma windows -Tag v0.7.0 -Saida <pasta> [-Raiz <repo>]
#   -Tag          tag da release (a versão do pacote é a tag sem o "v")
#   -Saida        pasta que recebe notch-windows.zip e notch-windows.zip.sha256 (criada se faltar)
#   -Raiz         repositório de onde copiar (padrão: o deste script); precisa de notch2\ui\dist e notch2\host\lib prontos
#   -VersaoFalsa  só para teste: troca a versão (e a tag) do pacote, ex.: 9.9.9
#   -NodeUrl      só para teste: troca o endereço do Node portátil gravado no pacote.json
# O que entra no pacote vem de scripts\pacote-conteudo.json (lista do git + interface pronta + DLLs do WebView2).
# Copia da árvore de trabalho (git ls-files -co), não do commit: assim o que ainda não foi commitado também entra.
param(
    [Parameter(Mandatory)][ValidateSet('windows')][string]$Plataforma,
    [Parameter(Mandatory)][string]$Tag,
    [Parameter(Mandatory)][string]$Saida,
    [string]$Raiz = '',
    [string]$VersaoFalsa = '',
    [string]$NodeUrl = ''
)

$ErrorActionPreference = 'Stop'
if (-not $Raiz) { $Raiz = Split-Path $PSScriptRoot -Parent }
$Raiz = (Resolve-Path -LiteralPath $Raiz).Path.TrimEnd('\')
$UTF8SEMBOM = New-Object System.Text.UTF8Encoding($false)
$TAR = Join-Path $env:SystemRoot 'System32\tar.exe'

function Write-Passo([string]$texto) { Write-Host "== $texto" }

# Roda o git na raiz e devolve as linhas (UTF-8, sem escapar acentos)
function Invoke-Git([string[]]$gitArgs) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.WorkingDirectory = $Raiz
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.Arguments = (@('-c', 'core.quotepath=false') + $gitArgs | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }) -join ' '
    $p = [System.Diagnostics.Process]::Start($psi)
    $out = $p.StandardOutput.ReadToEnd()
    $err = $p.StandardError.ReadToEnd()
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "git $($gitArgs -join ' ') falhou: $err" }
    @($out -split "`n" | ForEach-Object { $_.TrimEnd("`r") } | Where-Object { $_ })
}

# Glob simples para regex: ** = qualquer coisa (inclusive /), * = qualquer coisa menos /, ? = um caractere menos /
function ConvertTo-GlobRegex([string]$glob) {
    $sb = New-Object System.Text.StringBuilder
    $i = 0
    while ($i -lt $glob.Length) {
        $c = $glob[$i]
        if ($c -eq '*' -and $i + 1 -lt $glob.Length -and $glob[$i + 1] -eq '*') {
            if ($i + 2 -lt $glob.Length -and $glob[$i + 2] -eq '/') { [void]$sb.Append('(?:.*/)?'); $i += 3 } else { [void]$sb.Append('.*'); $i += 2 }
        } elseif ($c -eq '*') { [void]$sb.Append('[^/]*'); $i++ }
        elseif ($c -eq '?') { [void]$sb.Append('[^/]'); $i++ }
        else { [void]$sb.Append([regex]::Escape([string]$c)); $i++ }
    }
    '^' + $sb.ToString() + '$'
}

# SHA-256 (minúsculas) de um arquivo, por .NET
function Get-Sha256([string]$caminho) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $fs = [System.IO.File]::OpenRead($caminho)
    try { ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose(); $sha.Dispose() }
}

# "\n" solto vira CRLF (para .cmd/.bat); mexe só nos bytes de fim de linha, o resto fica igual
function Convert-ToCrlf([string]$caminho) {
    $latin1 = [System.Text.Encoding]::GetEncoding(28591)
    $bytes = [System.IO.File]::ReadAllBytes($caminho)
    $txt = $latin1.GetString($bytes)
    $novo = [regex]::Replace($txt, '(?<!\r)\n', "`r`n")
    if ($novo -ne $txt) { [System.IO.File]::WriteAllBytes($caminho, $latin1.GetBytes($novo)) }
}

# Escapa um texto para JSON (só o que pode aparecer aqui)
function ConvertTo-JsonText($valor) {
    if ($null -eq $valor) { return 'null' }
    '"' + (([string]$valor) -replace '\\', '\\' -replace '"', '\"') + '"'
}

# --- Conteúdo e parâmetros ---------------------------------------------------------------------
$conteudoArq = Join-Path $Raiz 'scripts\pacote-conteudo.json'
if (-not (Test-Path -LiteralPath $conteudoArq)) { throw "faltou $conteudoArq" }
$conteudo = (Get-Content -LiteralPath $conteudoArq -Raw -Encoding UTF8 | ConvertFrom-Json).$Plataforma
if (-not $conteudo) { throw "pacote-conteudo.json não tem a plataforma '$Plataforma'" }

$nodeArq = Join-Path $Raiz 'notch2\host\node-portatil.json'
if (-not (Test-Path -LiteralPath $nodeArq)) { throw "faltou $nodeArq" }
$node = Get-Content -LiteralPath $nodeArq -Raw -Encoding UTF8 | ConvertFrom-Json
if ($node.sha256 -notmatch '^[0-9a-f]{64}$') { throw 'node-portatil.json: sha256 inválido' }

if ($Tag -notmatch '^v\d+\.\d+\.\d+$') { throw "tag inválida: '$Tag' (esperado vX.Y.Z)" }
if ($VersaoFalsa) {
    if ($VersaoFalsa -notmatch '^\d+\.\d+\.\d+$') { throw "versão falsa inválida: '$VersaoFalsa'" }
    $versao = $VersaoFalsa
    $tagFinal = "v$VersaoFalsa"
} else {
    $versao = $Tag.Substring(1)
    $tagFinal = $Tag
}

if (-not (Test-Path -LiteralPath $TAR)) { throw "faltou o tar do Windows: $TAR" }

$tmpBase = [System.IO.Path]::GetTempPath()
$stage = Join-Path $tmpBase ("notch-pacote-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $stage | Out-Null
New-Item -ItemType Directory -Force -Path $Saida | Out-Null
$Saida = (Resolve-Path -LiteralPath $Saida).Path.TrimEnd('\')

try {
    # --- 1. Arquivos do git ---------------------------------------------------------------------
    Write-Passo 'Arquivos do repositório (git ls-files -co)'
    $todos = Invoke-Git @('ls-files', '-co', '--exclude-standard')
    $excluir = @($conteudo.excluir | ForEach-Object { [regex](ConvertTo-GlobRegex $_) })
    $escolhidos = New-Object System.Collections.Generic.List[string]
    foreach ($entrada in $conteudo.incluir) {
        $achou = 0
        foreach ($f in $todos) {
            if ($f -ceq $entrada -or $f.StartsWith($entrada + '/', [System.StringComparison]::Ordinal)) {
                $fora = $false
                foreach ($re in $excluir) { if ($re.IsMatch($f)) { $fora = $true; break } }
                if ($fora) { continue }
                if (-not (Test-Path -LiteralPath (Join-Path $Raiz $f) -PathType Leaf)) { continue }   # apagado e ainda no índice
                if (-not $escolhidos.Contains($f)) { $escolhidos.Add($f) }
                $achou++
            }
        }
        if ($achou -eq 0) { throw "pacote-conteudo.json: '$entrada' não tem nenhum arquivo no repositório" }
    }
    foreach ($f in $escolhidos) {
        $destino = Join-Path $stage ($f -replace '/', '\')
        New-Item -ItemType Directory -Force -Path (Split-Path $destino -Parent) | Out-Null
        Copy-Item -LiteralPath (Join-Path $Raiz ($f -replace '/', '\')) -Destination $destino
        if ($f -match '\.(cmd|bat)$') { Convert-ToCrlf $destino }
    }
    Write-Host "   $($escolhidos.Count) arquivos"

    # --- 2. Interface pronta (notch2\ui\dist) ---------------------------------------------------
    Write-Passo 'Interface pronta (notch2\ui\dist)'
    $dist = Join-Path $Raiz 'notch2\ui\dist'
    foreach ($obrigatorio in @('index.html', 'phone\index.html')) {
        if (-not (Test-Path -LiteralPath (Join-Path $dist $obrigatorio) -PathType Leaf)) { throw "notch2\ui\dist\$obrigatorio não existe: rode o build da interface antes" }
    }
    $distStage = Join-Path $stage 'notch2\ui\dist'
    New-Item -ItemType Directory -Force -Path $distStage | Out-Null
    Copy-Item -Path (Join-Path $dist '*') -Destination $distStage -Recurse -Force
    $commit = @(Invoke-Git @('rev-parse', 'HEAD'))[0]
    $quando = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
    $marca = '{"origem":"release","release":"' + $tagFinal + '","commit":"' + $commit + '","quando":"' + $quando + '"}' + "`n"
    [System.IO.File]::WriteAllText((Join-Path $distStage '.notch-build.json'), $marca, $UTF8SEMBOM)

    # --- 3. DLLs do WebView2 (notch2\host\lib) --------------------------------------------------
    Write-Passo 'DLLs do WebView2 (notch2\host\lib)'
    $lib = Join-Path $Raiz 'notch2\host\lib'
    $libStage = Join-Path $stage 'notch2\host\lib'
    New-Item -ItemType Directory -Force -Path $libStage | Out-Null
    foreach ($dll in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll')) {
        $origem = Join-Path $lib $dll
        if (-not (Test-Path -LiteralPath $origem -PathType Leaf)) { throw "notch2\host\lib\$dll não existe: rode notch2\host\baixar-webview2.ps1 antes" }
        $sig = Get-AuthenticodeSignature -LiteralPath $origem
        if ($sig.Status -ne 'Valid') { throw "${dll}: assinatura $($sig.Status) (esperado Valid)" }
        if ($sig.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)') { throw "${dll}: assinada por '$($sig.SignerCertificate.Subject)' (esperado Microsoft Corporation)" }
        Copy-Item -LiteralPath $origem -Destination (Join-Path $libStage $dll)
    }
    $versaoTxt = Join-Path $lib 'versao.txt'
    if (-not (Test-Path -LiteralPath $versaoTxt -PathType Leaf)) { throw 'notch2\host\lib\versao.txt não existe' }
    Copy-Item -LiteralPath $versaoTxt -Destination (Join-Path $libStage 'versao.txt')
    $webview2 = (Get-Content -LiteralPath $versaoTxt -Raw).Trim()
    if ($webview2 -notmatch '^\d+(\.\d+){2,3}$') { throw "notch2\host\lib\versao.txt inválido: '$webview2'" }

    # Tudo o que o JSON diz que é gerado precisa estar no pacote
    foreach ($g in $conteudo.gerados) {
        if (-not (Test-Path -LiteralPath (Join-Path $stage ($g -replace '/', '\')) -PathType Container)) { throw "gerado '$g' não está no pacote" }
    }

    # --- 4. arquivos.sha256 e pacote.json -------------------------------------------------------
    Write-Passo 'arquivos.sha256 e pacote.json'
    $stageTam = $stage.Length + 1
    $arquivos = [System.IO.Directory]::EnumerateFiles($stage, '*', [System.IO.SearchOption]::AllDirectories) | ForEach-Object { $_.Substring($stageTam).Replace('\', '/') }
    $arquivos = @($arquivos)
    [Array]::Sort($arquivos, [System.StringComparer]::Ordinal)
    $linhas = New-Object System.Text.StringBuilder
    foreach ($rel in $arquivos) {
        [void]$linhas.Append((Get-Sha256 (Join-Path $stage ($rel -replace '/', '\'))) + '  ' + $rel + "`n")
    }
    [System.IO.File]::WriteAllText((Join-Path $stage 'arquivos.sha256'), $linhas.ToString(), $UTF8SEMBOM)

    $nodeUrlFinal = if ($NodeUrl) { $NodeUrl } else { "https://nodejs.org/dist/v$($node.versao)/$($node.arquivo)" }
    $campos = @(
        @('formato', '1'),
        @('plataforma', (ConvertTo-JsonText 'windows')),
        @('versao', (ConvertTo-JsonText $versao)),
        @('tag', (ConvertTo-JsonText $tagFinal)),
        @('commit', (ConvertTo-JsonText $commit)),
        @('quando', (ConvertTo-JsonText $quando)),
        @('webview2', (ConvertTo-JsonText $webview2)),
        @('nodeVersao', (ConvertTo-JsonText $node.versao)),
        @('nodeArquivo', (ConvertTo-JsonText $node.arquivo)),
        @('nodeUrl', (ConvertTo-JsonText $nodeUrlFinal)),
        @('nodeSha256', (ConvertTo-JsonText $node.sha256)),
        @('electronVersao', 'null'),
        @('electronUrl', 'null'),
        @('electronSha256', 'null')
    )
    $json = "{`n"
    for ($i = 0; $i -lt $campos.Count; $i++) {
        $json += '  "' + $campos[$i][0] + '": ' + $campos[$i][1] + $(if ($i -lt $campos.Count - 1) { ',' } else { '' }) + "`n"
    }
    $json += "}`n"
    [System.IO.File]::WriteAllText((Join-Path $stage 'pacote.json'), $json, $UTF8SEMBOM)

    # --- 5. Zip e sha256 ------------------------------------------------------------------------
    Write-Passo 'Zip e sha256'
    $zip = Join-Path $Saida 'notch-windows.zip'
    if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
    $topo = @(Get-ChildItem -LiteralPath $stage -Force | ForEach-Object { $_.Name })
    # tar do Windows (bsdtar) grava "/" e sem "./"; o Compress-Archive do 5.1 grava "\"
    & $TAR -a -c -f $zip -C $stage @topo
    if ($LASTEXITCODE -ne 0) { throw "tar falhou (código $LASTEXITCODE)" }
    if (-not (Test-Path -LiteralPath $zip) -or (Get-Item -LiteralPath $zip).Length -eq 0) { throw 'o zip saiu vazio' }
    $hash = Get-Sha256 $zip
    [System.IO.File]::WriteAllText("$zip.sha256", "$hash  notch-windows.zip`n", $UTF8SEMBOM)
    Write-Host "   $zip"
    Write-Host "   sha256 $hash"
    Write-Host "   $([math]::Round((Get-Item -LiteralPath $zip).Length / 1MB, 1)) MB, $($arquivos.Count + 2) arquivos, versao $versao, webview2 $webview2, node $($node.versao)"
}
finally {
    # só apaga se o stage está mesmo dentro da pasta temporária (nunca segue junção: o stage é cópia simples)
    if ((Test-Path -LiteralPath $stage) -and $stage.StartsWith($tmpBase, [System.StringComparison]::OrdinalIgnoreCase) -and (Split-Path $stage -Leaf) -like 'notch-pacote-*') {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    }
}
