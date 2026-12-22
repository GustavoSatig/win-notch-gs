# Modo Jogo: aplica o que estiver configurado no config.json do notch (secao "modoJogo")
#   (%LOCALAPPDATA%\gustavo-notch\config.json; se nao existir, usa o notch-config.json antigo da raiz do repo)
#   fecharApps           -> apps com janela para fechar educadamente (nome do processo, ex.: "opera", "Code")
#   encerrarSegundoPlano -> processos para encerrar (ex.: "Docker Desktop", "Notion")
#   desligarWSL          -> true/false
#   avellTurbo           -> true/false (coloca a Avell em Turbo)
#   abrirApps            -> apps do Iniciar para abrir DEPOIS do Turbo: [ { id (AppID), nome, processos } ], ate 6
#                           (o notch grava pela tela "Abrir ao ligar"; anti-cheat nunca abre; app ja aberto fica como esta;
#                            o que foi aberto nao fecha no Modo Normal). Log: gustavo-notch\modo-jogo.log (ultimas 200 linhas)
# Padrao: nao fecha nada, so liga o Turbo
# Uso: modo-jogo.ps1 [-Simular]   (-Simular so mostra o que faria)
param([switch]$Simular)

# Anti-cheat: nunca abre. Igual ao $GAME_OPEN_BLOCK do notch2\host\game.ps1 (scripts\testes\modo-jogo.test.ps1 confere)
# Nomes de processo / folha do AppID (sem .exe); "faceit*" NAO entra aqui: pegaria o app da FACEIT
$GAME_OPEN_BLOCK = @('faceitclient', 'faceitservice', 'gcac*', 'emac*', 'vgc*', 'vgtray', 'easyanticheat*', 'beservice*', 'battleye*')
$GAME_OPEN_BLOCK_NAMES = @('*anti-cheat*', '*anticheat*', 'faceit ac')   # nomes do Iniciar
$GAME_OPEN_MAX = 6                                                        # ate quantos apps abre
$GAME_OPEN_WAIT_MS = 1500                                                 # espera entre um app e o proximo
# Abre um app do Iniciar pelo AppID (mesmo jeito da aba Apps do notch). Trocavel nos testes
$OPEN_APP = { param($appId) Start-Process -FilePath 'explorer.exe' -ArgumentList "`"shell:AppsFolder\$appId`"" }

# O que fazer com cada item de abrirApps (pura): open, skip-running, skip-missing, skip-blocked ou skip-invalid
#   $items = itens da config (id, nome, processos); $startIds = Hashtable AppID -> nome do Iniciar; $running = nomes de processo abertos
function Get-GameOpenPlan($items, $startIds, $running) {
    $runLower = @(@($running) | ForEach-Object { ([string]$_).ToLowerInvariant() })
    $seen = @{}
    $plan = New-Object System.Collections.Generic.List[object]
    foreach ($item in @($items)) {
        $appId = if ($item) { $item.id } else { $null }
        $nome = ''
        $acao = 'skip-invalid'
        if ($appId -is [string] -and $appId -match '^[^\x00-\x1f\x7f]{1,300}\z' -and -not $seen.ContainsKey($appId) -and $seen.Count -lt $GAME_OPEN_MAX) {
            $seen[$appId] = $true
            $nome = if ($item.nome -is [string]) { ($item.nome -replace '[\x00-\x1f\x7f]', '').Trim() } else { '' }
            if (-not $nome) { $nome = $appId.Substring($appId.LastIndexOf('\') + 1) -replace '(?i)\.exe$', '' }
            $procs = @(@($item.processos) | Where-Object { $_ -is [string] -and $_ -match '^[\w .\-]{1,64}\z' } | ForEach-Object { $_.ToLowerInvariant() -replace '\.exe$', '' })
            # nomes a conferir contra o bloqueio: folha do AppID, processos e o nome
            $folha = $appId.Substring($appId.LastIndexOf('\') + 1) -replace '(?i)\.exe$', ''
            $bloqueado = $false
            foreach ($n in (@($folha) + $procs)) { foreach ($b in $GAME_OPEN_BLOCK) { if ($n -like $b) { $bloqueado = $true } } }
            foreach ($b in $GAME_OPEN_BLOCK_NAMES) { if ($nome -like $b) { $bloqueado = $true } }
            if ($bloqueado) { $acao = 'skip-blocked' }
            elseif (-not $startIds.ContainsKey($appId)) { $acao = 'skip-missing' }
            elseif (@($procs | Where-Object { $runLower -contains $_ }).Count -gt 0) { $acao = 'skip-running' }
            else { $acao = 'open' }
        }
        $plan.Add([pscustomobject]@{ id = $appId; nome = $nome; acao = $acao })
    }
    , $plan.ToArray()
}

# Executa o plano: abre na ordem, com espera entre um e outro; escreve na tela e no log (so o nome, nunca o caminho)
#   $abrir = scriptblock(AppID); com $simular nao abre nada
function Invoke-GameOpen($plan, [scriptblock]$abrir, [bool]$simular, [int]$esperaMs, [scriptblock]$log) {
    $pref = if ($simular) { '[SIMULACAO] ' } else { '' }
    $abriu = $false
    foreach ($p in @($plan)) {
        $txt = $null
        switch ($p.acao) {
            'open' {
                if ($abriu -and -not $simular -and $esperaMs -gt 0) { Start-Sleep -Milliseconds $esperaMs }
                if ($simular) { $txt = "abriria $($p.nome)" }
                else {
                    try { & $abrir $p.id; $txt = "abriu $($p.nome)"; $abriu = $true } catch { $txt = "$($p.nome) não abriu" }
                }
            }
            'skip-running' { $txt = "$($p.nome) já aberto" }
            'skip-missing' { $txt = "$($p.nome) fora do Iniciar" }
            'skip-blocked' { $txt = "$($p.nome) bloqueado (anti-cheat)" }
            default        { $txt = 'item inválido ignorado' }
        }
        Write-Host " - $pref$txt"
        & $log "$pref$txt"
    }
}

# Linha no modo-jogo.log (so as ultimas 200); nunca derruba o Modo Jogo
function Write-GameLog([string]$linha) {
    try {
        $arq = Join-Path $PASTA 'modo-jogo.log'
        $utf8 = New-Object System.Text.UTF8Encoding $false
        $texto = ('{0:yyyy-MM-dd HH:mm:ss} Modo Jogo: {1}' -f (Get-Date), ($linha -replace '[\x00-\x1f\x7f]', ' '))
        $antigas = @(if (Test-Path $arq) { [IO.File]::ReadAllLines($arq, $utf8) })
        $todas = @($antigas + $texto)
        if ($todas.Count -gt 200) { $todas = $todas[($todas.Count - 200)..($todas.Count - 1)] }
        [IO.File]::WriteAllText($arq, (($todas -join "`r`n") + "`r`n"), $utf8)
    } catch {}
}

$raiz   = Split-Path $PSScriptRoot -Parent
$PASTA  = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$arquivo = @((Join-Path $PASTA 'config.json'), (Join-Path $raiz 'notch-config.json')) | Where-Object { Test-Path $_ } | Select-Object -First 1
$config = if ($arquivo) { (Get-Content $arquivo -Raw -Encoding UTF8 | ConvertFrom-Json).modoJogo } else { $null }
$temAvell = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')   # app Avell Custom Control instalado
New-Item -ItemType Directory -Force -Path $PASTA | Out-Null
$faria  = if ($Simular) { '[SIMULACAO] ' } else { '' }

Write-Host "MODO JOGO$(if ($Simular) { ' (simulacao)' })" -ForegroundColor Green

# 1. Fecha educadamente os apps da lista (como clicar no X; app com algo nao salvo pergunta)
foreach ($nome in @($config.fecharApps | Where-Object { $_ })) {
    foreach ($p in Get-Process -Name $nome -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) {
        Write-Host " - ${faria}fechando $($p.ProcessName) ($($p.MainWindowTitle))"
        if (-not $Simular) { [void]$p.CloseMainWindow() }
    }
}

# 2. Encerra os processos de segundo plano da lista
foreach ($nome in @($config.encerrarSegundoPlano | Where-Object { $_ })) {
    foreach ($p in Get-Process -Name $nome -ErrorAction SilentlyContinue) {
        Write-Host " - ${faria}encerrando $($p.ProcessName)"
        if (-not $Simular) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    }
}

# 3. WSL
if ($config.desligarWSL) { Write-Host " - ${faria}desligando o WSL"; if (-not $Simular) { wsl --shutdown 2>$null } }

# 4. Marca Modo Jogo ativo (o notch para de atualizar e mostra o icone de jogo)
if (-not $Simular) { Set-Content -Path (Join-Path $PASTA 'modo-jogo.ativo') -Value (Get-Date -Format o) }

# 5. Avell em Turbo (so em note com o app da Avell)
if ($config.avellTurbo -and $temAvell) {
    Write-Host " - ${faria}Avell em Turbo"
    if (-not $Simular) { & (Join-Path $PSScriptRoot 'avell-modo.ps1') -Modo Turbo }
}
# 6. Abre os apps de "Abrir ao ligar", na ordem, DEPOIS do Turbo (o Turbo clica por coordenada no app da Avell)
$abrirItens = @(@($config.abrirApps) | Where-Object { $null -ne $_ })
if ($abrirItens.Count -gt 0) {
    $startIds = @{}
    try { foreach ($a in @(Get-StartApps)) { if ($a.AppID -and $a.Name) { $startIds[[string]$a.AppID] = [string]$a.Name } } } catch {}
    if ($startIds.Count -eq 0) {
        Write-Host " - ${faria}lista do Iniciar não leu, nada aberto"
        Write-GameLog "${faria}lista do Iniciar não leu, nada aberto"
    } else {
        $rodando = @(Get-Process | ForEach-Object { $_.ProcessName.ToLowerInvariant() })   # so os nomes, sem abrir handle de processo
        $plano = Get-GameOpenPlan $abrirItens $startIds $rodando
        Invoke-GameOpen $plano $OPEN_APP ([bool]$Simular) $GAME_OPEN_WAIT_MS { param($t) Write-GameLog $t }
    }
}
Write-Host "Pronto. Bom jogo!" -ForegroundColor Green
