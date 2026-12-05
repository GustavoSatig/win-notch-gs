# Repasse para o Notch.cmd / scripts\notch.ps1 (o instalador agora é um passo só; este arquivo existe para não quebrar comandos antigos)
# Uso: powershell -ExecutionPolicy Bypass -File .\scripts\instalar-notch.ps1 [-Verificar] [-SemClaude] [-SemIniciar]
#   -Verificar   só confere (equivale a notch.ps1 -Acao Verificar)
#   -SemClaude   não instala os hooks do Claude Code
#   -SemIniciar  não cria os atalhos
# Sem -Verificar: notch.ps1 -Acao Instalar -Sim (sem perguntas, como era antes). Para o menu: Notch.cmd na raiz.
param([switch]$Verificar, [switch]$SemClaude, [switch]$SemIniciar)

$repasse = @{ Acao = $(if ($Verificar) { 'Verificar' } else { 'Instalar' }); Sim = $true }
if ($SemClaude) { $repasse.SemClaude = $true }
if ($SemIniciar) { $repasse.SemIniciar = $true }
& (Join-Path $PSScriptRoot 'notch.ps1') @repasse
exit $LASTEXITCODE
