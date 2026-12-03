# Modo Normal: sai do Modo Jogo
# Reabre o arrastar com 3 dedos e libera o notch para voltar a atualizar
# Os outros apps fechados voce reabre quando precisar (nada e reaberto a forca)

$PASTA = Join-Path $env:LOCALAPPDATA 'gustavo-notch'

Write-Host "MODO NORMAL" -ForegroundColor Cyan

# 1. Tira a marca de Modo Jogo (o notch volta a atualizar)
Remove-Item -Path (Join-Path $PASTA 'modo-jogo.ativo') -ErrorAction SilentlyContinue

# 2. Reabre o arrastar com 3 dedos (app da Microsoft Store, aberto pelo id), se estiver instalado
$TFD = '50931ClmentGrennerat.ThreeFingersDragOnWindows_cvkce2k9t2r60'
if (Test-Path (Join-Path $env:LOCALAPPDATA "Packages\$TFD")) {
    Start-Process "shell:AppsFolder\$TFD!App" -ErrorAction SilentlyContinue
    Write-Host " - ThreeFingerDrag reaberto"
}

# 3. Avell volta para Balance (so em note com o app da Avell)
if (Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')) {
    & (Join-Path $PSScriptRoot 'avell-modo.ps1') -Modo Balance
}
Write-Host "Pronto." -ForegroundColor Cyan
