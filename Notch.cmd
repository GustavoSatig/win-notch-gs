@echo off
rem Limpa o caminho de modulos herdado do PowerShell 7 (senao o 5.1 nao carrega os modulos dele)
setlocal
set "PSModulePath="
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\notch.ps1" %*
