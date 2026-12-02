# Modo Normal: sai do Modo Jogo
# Reabre o arrastar com 3 dedos e libera o notch para voltar a atualizar
# Os outros apps fechados voce reabre quando precisar (nada e reaberto a forca)

$PASTA = Join-Path $env:LOCALAPPDATA 'gustavo-notch'

Write-Host "MODO NORMAL" -ForegroundColor Cyan

# 1. Tira a marca de Modo Jogo (o notch volta a atualizar)
Remove-Item -Path (Join-Path $PASTA 'modo-jogo.ativo') -ErrorAction SilentlyContinue

# 2. Reabre o arrastar com 3 dedos (app da Microsoft Store, aberto pelo id)
Start-Process 'shell:AppsFolder\50931ClmentGrennerat.ThreeFingersDragOnWindows_cvkce2k9t2r60!App' -ErrorAction SilentlyContinue
Write-Host " - ThreeFingerDrag reaberto"

# 3. Avell volta para Balance
& (Join-Path $PSScriptRoot 'avell-modo.ps1') -Modo Balance
Write-Host "Pronto." -ForegroundColor Cyan
