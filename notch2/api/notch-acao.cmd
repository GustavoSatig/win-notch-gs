@echo off
rem Cliente da API local do Notch 2.0 (veja notch-acao.ps1). Limpa o caminho de modulos herdado do PowerShell 7 (senao o 5.1 nao carrega os modulos dele)
rem Uso: notch-acao.cmd -Acao media.playPause [-Valor x] [-Origem kde] [-Esperar 3]   (saida: 0 feito, 1 recusado, 2 sem resposta)
setlocal
set "PSModulePath="
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0notch-acao.ps1" %*
exit /b %ERRORLEVEL%
