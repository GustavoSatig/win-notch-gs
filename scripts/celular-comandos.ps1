param([switch]$Remover)
# Cadastra os botões do celular no KDE Connect (plugin "Executar comandos") para todos os aparelhos pareados.
# Cada botão chama scripts\celular.ps1 -Acao <ação>. Fecha e reabre o KDE Connect para ele ler a config.
# -Remover: apaga os botões (o plugin fica vazio).
# Config: %LOCALAPPDATA%\Packages\KDEe.V.KDEConnect_*\LocalCache\Local\kdeconnect\<aparelho>\kdeconnect_runcommand\config

$ErrorActionPreference = 'Stop'
$pacote = Get-ChildItem "$env:LOCALAPPDATA\Packages" -Directory -Filter 'KDEe.V.KDEConnect_*' | Select-Object -First 1
if (-not $pacote) { Write-Error 'KDE Connect (Microsoft Store) não encontrado.'; exit 1 }
$KC = Join-Path $pacote.FullName 'LocalCache\Local\kdeconnect'

# Aparelhos pareados = grupos [id] do trusted_devices
$aparelhos = @(Get-Content (Join-Path $KC 'trusted_devices') | Where-Object { $_ -match '^\[(\w+)\]$' } | ForEach-Object { $Matches[1] })
if (-not $aparelhos) { Write-Error 'Nenhum aparelho pareado.'; exit 1 }

# Caminho com barras normais e sem espaços: dispensa aspas e escapes na config do KDE Connect
$SCRIPT = ((Join-Path $PSScriptRoot 'celular.ps1') -replace '\\', '/')
if ($SCRIPT -match '\s') { Write-Error "Caminho com espaço não suportado: $SCRIPT"; exit 1 }
$BASE = "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File $SCRIPT -Acao"

# Botões: nome no celular (sem acento: a config do KDE Connect é INI do Qt) -> ação do celular.ps1
$BOTOES = [ordered]@{
    '1 Bloquear tela'          = 'bloquear'
    '2 Dormir'                 = 'dormir'
    '3 Modo Jogo'              = 'modo-jogo'
    '4 Modo Normal'            = 'modo-normal'
    '5 Abrir Discord'          = 'discord'
    '6 Abrir Spotify'          = 'spotify'
    '7 Abrir Steam'            = 'steam'
    '8 Abrir Opera GX'         = 'opera'
    '9 Abrir VS Code'          = 'code'
    'Desligar (em 60 s)'       = 'desligar'
    'Desligar - cancelar'      = 'cancelar-desligar'
}

# JSON no formato do plugin: { "<id>": { "name": "...", "command": "..." } }
$itens = foreach ($nome in $BOTOES.Keys) {
    $id = $BOTOES[$nome]
    '"' + $id + '":{"name":"' + $nome + '","command":"' + "$BASE $id" + '"}'
}
$json = if ($Remover) { '{}' } else { '{' + ($itens -join ',') + '}' }
# INI do Qt: valor @ByteArray(...) entre aspas, com as aspas internas escapadas
$linha = 'commands="@ByteArray(' + ($json -replace '"', '\"') + ')"'

# KDE Connect precisa estar fechado para não sobrescrever a config
Get-Process kdeconnect* -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800

foreach ($a in $aparelhos) {
    $pasta = Join-Path $KC "$a\kdeconnect_runcommand"
    New-Item -ItemType Directory -Force -Path $pasta | Out-Null
    [IO.File]::WriteAllText((Join-Path $pasta 'config'), "[General]`r`n$linha`r`n", [Text.UTF8Encoding]::new($false))
    "$a -> $(if ($Remover) { 'botões removidos' } else { "$($BOTOES.Count) botões" })"
}

# Reabre o KDE Connect (app da Store)
$app = Get-StartApps | Where-Object Name -eq 'KDE Connect' | Select-Object -First 1
if ($app) { Start-Process "shell:AppsFolder\$($app.AppID)" }
