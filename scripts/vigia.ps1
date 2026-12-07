# Vigia do Notch 2.0: reabre o notch se ele cair com a barra do Windows escondida.
# O host inicia o vigia sozinho quando "Esconder a barra" está ligado (e o vigia não foi desligado em Ajustes › Sobre).
# A cada ~5 s confere o mutex Local\gustavo-notch2 (o do host). Cai sem ser fechado de propósito: reabre o host
# (mesma linha do atalho de inicialização). No máximo 3 reaberturas em 2 min; depois desiste e devolve a barra.
# Para sozinho quando: o notch foi fechado pelo menu (marcador fechado.pedido), o vigia foi desligado
#   (marcador vigia.desligado) ou a barra não está mais escondida (barra.json some e "Esconder a barra" do modo atual desligado).
# Uma instância só (mutex Local\gustavo-notch-vigia). Log: vigia.log na pasta de dados.
# Opções de teste: -Simular não abre nada nem mexe na barra, só registra; NOTCH_MUTEX_NAME e NOTCH_VIGIA_MUTEX trocam os mutex.
param(
    [int]$IntervaloS = 5,       # intervalo entre conferências
    [int]$GracaS = 8,           # espera antes de dar o notch como caído (reinício e reabertura normais passam por um instante sem mutex)
    [int]$EsperaAbrirS = 40,    # depois de reabrir, espera isso até o mutex do host aparecer
    [int]$MaxTentativas = 3,    # reaberturas permitidas dentro da janela
    [int]$JanelaS = 120,        # janela das tentativas
    [switch]$Simular
)

$DADOS      = $(if ($env:NOTCH_DATA_DIR) { $env:NOTCH_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'gustavo-notch' })
$MUTEX_HOST = $(if ($env:NOTCH_MUTEX_NAME) { $env:NOTCH_MUTEX_NAME } else { 'Local\gustavo-notch2' })
$MUTEX_SELF = $(if ($env:NOTCH_VIGIA_MUTEX) { $env:NOTCH_VIGIA_MUTEX } else { 'Local\gustavo-notch-vigia' })
$RAIZ       = Split-Path $PSScriptRoot -Parent
$ARQ_LOG    = Join-Path $DADOS 'vigia.log'
$ARQ_FECHADO = Join-Path $DADOS 'fechado.pedido'
$ARQ_DESLIGADO = Join-Path $DADOS 'vigia.desligado'
$ARQ_REABRIR = Join-Path $DADOS 'reabrir.pedido'
$ARQ_BARRA  = Join-Path $DADOS 'barra.json'
$ARQ_CONFIG = Join-Path $DADOS 'config.json'

$null = New-Item -ItemType Directory -Force -Path $DADOS
function Write-VigiaLog([string]$texto) {
    try {
        if ([IO.File]::Exists($ARQ_LOG) -and (Get-Item $ARQ_LOG).Length -gt 200KB) { Remove-Item $ARQ_LOG -ErrorAction SilentlyContinue }
        "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $texto" | Add-Content -Path $ARQ_LOG -Encoding UTF8
    } catch {}
}

# Uma instância só
$self = New-Object System.Threading.Mutex($false, $MUTEX_SELF)
$dono = $false
try { $dono = $self.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $dono = $true }
if (-not $dono) { exit 0 }

. (Join-Path $PSScriptRoot 'notch-atalhos.ps1')
# Test-HideTaskbarFor: a escolha "Esconder a barra" do modo atual (Notch ou Dock), a mesma regra do host (funções puras)
try { . (Join-Path $RAIZ 'notch2\host\settings-extra.ps1') } catch { Write-VigiaLog "settings-extra.ps1: $_" }

# O host está aberto? (o mutex existe: quem abre não precisa ser dono dele)
function Test-HostAberto {
    $m = $null
    try { if ([Threading.Mutex]::TryOpenExisting($MUTEX_HOST, [ref]$m)) { $m.Dispose(); return $true } } catch {}
    $false
}

# A barra do Windows está escondida pelo notch? (barra.json existe enquanto ela está escondida; sobra depois de uma queda)
# Sem barra.json: vale a escolha do modo atual (cada modo lembra a sua). Sem o settings-extra.ps1: qualquer modo com a barra escondida conta
function Test-BarraEscondida {
    if ([IO.File]::Exists($ARQ_BARRA)) { return $true }
    try {
        $cfg = Get-Content $ARQ_CONFIG -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
        if (Get-Command Test-HideTaskbarFor -ErrorAction SilentlyContinue) { return [bool](Test-HideTaskbarFor $cfg.notch) }
        return [bool]($cfg.notch.esconderBarra -or $cfg.notch.dock.esconderBarra)
    } catch { return $false }
}

# Pedido de reabrir gravado há menos de 1 min (uma reabertura normal está em andamento; pedido antigo sobrou e vale nada)
function Test-ReabrirRecente {
    try { return [IO.File]::Exists($ARQ_REABRIR) -and (([DateTime]::UtcNow - (Get-Item $ARQ_REABRIR).LastWriteTimeUtc).TotalSeconds -lt 60) } catch { return $false }
}

function Open-Host {
    $linha = Get-NotchHostCommandLine $RAIZ
    if ($Simular) { Write-VigiaLog "[simulado] abriria: $linha"; return }
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $linha }
    if ($r.ReturnValue -ne 0) { Write-VigiaLog "Não consegui abrir o host (código $($r.ReturnValue))" }
}

# Desistiu: devolve a barra pelo notch.ps1 (o mesmo do atalho "Notch - devolver a barra")
function Restore-Barra {
    $notchPs1 = Join-Path $RAIZ 'scripts\notch.ps1'
    $extra = @('-Acao', 'DevolverBarra', '-Sim')
    if ($Simular) { $extra += '-Simular' }
    Write-VigiaLog "Devolvendo a barra: notch.ps1 $($extra -join ' ')"
    try { & $NOTCH_PS51 -NoProfile -ExecutionPolicy Bypass -File $notchPs1 @extra | Out-Null } catch { Write-VigiaLog "Devolver a barra: $_" }
}

Write-VigiaLog "Vigia iniciado (a cada $IntervaloS s$(if ($Simular) { ', simulado' } else { '' }))"
$aberturas = New-Object System.Collections.Generic.List[DateTime]
try {
    while ($true) {
        Start-Sleep -Seconds $IntervaloS
        if ([IO.File]::Exists($ARQ_FECHADO)) { Write-VigiaLog 'Notch fechado de propósito (menu): vigia encerrado'; break }
        if ([IO.File]::Exists($ARQ_DESLIGADO)) { Write-VigiaLog 'Vigia desligado em Ajustes: encerrado'; break }
        if (-not (Test-BarraEscondida)) { Write-VigiaLog 'A barra do Windows não está escondida: vigia encerrado'; break }
        if (Test-HostAberto) { continue }

        # Sem mutex: espera um pouco (reinício e reabertura normais voltam sozinhos) e confere de novo
        Start-Sleep -Seconds $GracaS
        if ([IO.File]::Exists($ARQ_FECHADO) -or [IO.File]::Exists($ARQ_DESLIGADO)) { continue }
        if ((Test-HostAberto) -or (Test-ReabrirRecente)) { continue }

        $agora = [DateTime]::UtcNow
        $recentes = @($aberturas | Where-Object { ($agora - $_).TotalSeconds -le $JanelaS })
        $aberturas.Clear(); foreach ($t in $recentes) { $aberturas.Add($t) }
        if ($aberturas.Count -ge $MaxTentativas) {
            Write-VigiaLog "O notch caiu $($MaxTentativas) vezes em $JanelaS s: desisto e devolvo a barra"
            Restore-Barra
            break
        }
        $aberturas.Add($agora)
        Write-VigiaLog "O notch caiu: reabrindo (tentativa $($aberturas.Count) de $MaxTentativas)"
        Open-Host
        # Espera o host subir antes de voltar a conferir (evita abrir duas vezes)
        $limite = [DateTime]::UtcNow.AddSeconds($EsperaAbrirS)
        while ([DateTime]::UtcNow -lt $limite -and -not $Simular -and -not (Test-HostAberto)) { Start-Sleep -Seconds 1 }
    }
} finally {
    try { $self.ReleaseMutex() } catch {}
}
