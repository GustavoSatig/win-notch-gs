# Modo Normal: sai do Modo Jogo
# Libera o notch para voltar a atualizar e volta a Avell para Balance
# Os outros apps fechados voce reabre quando precisar (nada e reaberto a forca)

$PASTA = Join-Path $env:LOCALAPPDATA 'gustavo-notch'

Write-Host "MODO NORMAL" -ForegroundColor Cyan

# 1. Tira a marca de Modo Jogo (o notch volta a atualizar)
Remove-Item -Path (Join-Path $PASTA 'modo-jogo.ativo') -ErrorAction SilentlyContinue

# 2. Avell volta para Balance (so em note com o app da Avell)
if (Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')) {
    & (Join-Path $PSScriptRoot 'avell-modo.ps1') -Modo Balance
}
Write-Host "Pronto." -ForegroundColor Cyan
