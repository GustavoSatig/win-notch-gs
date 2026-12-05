# Baixa o SDK do WebView2 (NuGet oficial da Microsoft) e copia as DLLs para host\lib
# Confere a assinatura de cada DLL: só copia se for "Microsoft Corporation" e válida (Smart App Control)
# Uso: powershell -ExecutionPolicy Bypass -File notch2\host\baixar-webview2.ps1 [-Versao 1.0.4370.26]   (sem -Versao: a de webview2-versao.txt)
param([string]$Versao = '')

$ErrorActionPreference = 'Stop'
$lib = Join-Path $PSScriptRoot 'lib'
$tmp = Join-Path $env:TEMP "webview2-sdk-$([guid]::NewGuid().ToString('N'))"
$feed = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2'

# Sem versão informada: usa a fixada em webview2-versao.txt (a mesma em todas as máquinas);
# sem o arquivo, pega a estável mais recente
if (-not $Versao) {
    $fixa = Join-Path $PSScriptRoot 'webview2-versao.txt'
    if (Test-Path $fixa) { $Versao = (Get-Content $fixa -Raw).Trim() }
}
if (-not $Versao) {
    $Versao = (Invoke-RestMethod "$feed/index.json").versions | Where-Object { $_ -notmatch '-' } | Select-Object -Last 1
}
Write-Host "WebView2 SDK $Versao"

New-Item -ItemType Directory -Force $tmp, $lib | Out-Null
Invoke-WebRequest "$feed/$Versao/microsoft.web.webview2.$Versao.nupkg" -OutFile "$tmp\sdk.zip"
Expand-Archive "$tmp\sdk.zip" "$tmp\pkg" -Force

# DLLs usadas pelo host: Core + Wpf (.NET Framework 4.6.2) e o loader nativo x64
$arquivos = @(
    "$tmp\pkg\lib\net462\Microsoft.Web.WebView2.Core.dll",
    "$tmp\pkg\lib\net462\Microsoft.Web.WebView2.Wpf.dll",
    "$tmp\pkg\runtimes\win-x64\native\WebView2Loader.dll"
)
foreach ($a in $arquivos) {
    $sig = Get-AuthenticodeSignature $a
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
        throw "Assinatura inválida: $a ($($sig.Status))"
    }
    Copy-Item $a $lib -Force
    Write-Host "  ok  $(Split-Path $a -Leaf)" -ForegroundColor Green
}
$Versao | Set-Content (Join-Path $lib 'versao.txt')
Remove-Item $tmp -Recurse -Force
