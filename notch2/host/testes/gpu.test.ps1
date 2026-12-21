# Teste da leitura da GPU pelo NVML (gpu.cs + Update-Gpu do device.ps1): C# compilado depois dos tipos do host, assinatura do nvml.dll,
# caminho de reserva (sem NVIDIA, sem assinatura, com erro) sem exceção e, onde há NVIDIA, números iguais ao nvidia-smi e nenhum processo filho.
# Só lê: nada de timer, janela nem mudança no sistema.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\gpu.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- C# depois dos tipos do host (mesma ordem do notch2.ps1) -----
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing
Add-Type -Namespace Notch2 -Name Native -MemberDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'native.cs')))
. (Join-Path $HOST_DIR 'cs-bundle.ps1')
Check 'compilação junta sem nada no log' (@($script:logged).Count) 0
Check 'gpu.cs entrou no bundle' ($script:csBundled -contains 'gpu.cs') $true
Check 'tipo Notch2.Gpu.Nvml existe' ([bool]('Notch2.Gpu.Nvml' -as [type])) $true
$nvmlType = 'Notch2.Gpu.Nvml' -as [type]
Check 'sem nada carregado: Loaded falso, Start falso, Take nulo' @($nvmlType::Loaded, $nvmlType::Start(), ($null -eq $nvmlType::Take())) @($false, $false, $true)
Check 'limite de falhas é 3' $nvmlType::FailLimit 3

# ----- Load com caminho ruim: false e motivo, sem exceção -----
Check 'Load de arquivo inexistente: false' $nvmlType::Load('C:\caminho\que\nao\existe\nvml.dll') $false
Check 'Load falho deixa motivo e nada carregado' @((([string]$nvmlType::LastError).Length -gt 0), $nvmlType::Loaded) @($true, $false)
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('notch-gpu-teste-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $fakeDll = Join-Path $tmp 'nvml.dll'
    [IO.File]::WriteAllText($fakeDll, 'isto nao e uma dll')
    Check 'Load de arquivo que não é DLL: false, sem exceção' $nvmlType::Load($fakeDll) $false
    Check 'depois do Load falho continua sem nada carregado' $nvmlType::Loaded $false

    # ----- funções do device.ps1 (sem carregar o arquivo inteiro: abriria áudio e timers de verdade) -----
    $fns = 'Find-NvmlPath', 'Test-NvmlSignature', 'Initialize-Nvml', 'Update-GpuNvml', 'Update-Gpu', 'Update-GpuSmi', 'Test-GpuPresent'
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'device.ps1') $fns)) { . $b }
    $NVIDIA_SMI = $null; $script:gpuProc = $null; $script:gpu = $null; $script:nvmlState = $null

    # assinatura
    Check 'assinatura: arquivo sem assinatura não passa' (Test-NvmlSignature $fakeDll) $false
    Check 'assinatura: arquivo que não existe não passa' (Test-NvmlSignature (Join-Path $tmp 'nao-existe.dll')) $false
    Check 'assinatura: DLL do Windows (Microsoft, não NVIDIA) não passa' (Test-NvmlSignature (Join-Path $env:SystemRoot 'System32\kernel32.dll')) $false
    Check 'Find-NvmlPath devolve caminho que existe ou nulo' ((-not (Find-NvmlPath)) -or (Test-Path (Find-NvmlPath))) $true

    # reserva: sem nvml.dll (máquina sem NVIDIA, como o ThinkPad)
    function Find-NvmlPath { $null }
    $script:logged.Clear(); $script:nvmlState = $null
    Update-Gpu
    Check 'sem nvml.dll: estado off, GPU nula, sem exceção, sem log' @($script:nvmlState, ($null -eq $script:gpu), $script:logged.Count) @('off', $true, 0)
    Update-Gpu
    Check 'sem nvml.dll: segunda volta também não faz nada' ($null -eq $script:gpu) $true

    # reserva: nvml.dll sem assinatura da NVIDIA (não carrega, loga o motivo)
    function Find-NvmlPath { $fakeDll }
    $script:logged.Clear(); $script:nvmlState = $null
    Update-Gpu
    Check 'nvml.dll sem assinatura: estado off, nada carregado' @($script:nvmlState, [Notch2.Gpu.Nvml]::Loaded) @('off', $false)
    Check 'nvml.dll sem assinatura: uma linha no log dizendo que volta ao nvidia-smi' @($script:logged.Count, ($script:logged[0] -match 'sem assinatura.*nvidia-smi')) @(1, $true)

    # reserva: assinatura boa de mentira, mas a DLL não carrega
    function Test-NvmlSignature([string]$path) { $true }
    $script:logged.Clear(); $script:nvmlState = $null
    Update-Gpu
    Check 'DLL que não carrega: estado off, uma linha de log com o motivo' @($script:nvmlState, $script:logged.Count, ($script:logged[0] -match 'NVML não carregou')) @('off', 1, $true)

    # capacidade/hasGpu (Test-GpuPresent): vale com nvidia-smi OU com nvml.dll válido, e a conferência da assinatura roda uma vez só
    $script:sigCalls = 0
    function Find-NvmlPath { $null }
    $NVIDIA_SMI = $null; $script:gpuPresent = $null
    Check 'GPU presente: sem nvidia-smi e sem nvml.dll = não' (Test-GpuPresent) $false
    function Find-NvmlPath { $fakeDll }
    function Test-NvmlSignature([string]$path) { $false }
    $script:gpuPresent = $null
    Check 'GPU presente: nvml.dll sem assinatura da NVIDIA e sem nvidia-smi = não' (Test-GpuPresent) $false
    function Test-NvmlSignature([string]$path) { $script:sigCalls++; $true }
    $script:gpuPresent = $null
    Check 'GPU presente: nvml.dll válido e sem nvidia-smi = sim' (Test-GpuPresent) $true
    Check 'GPU presente: a assinatura é conferida uma vez e a resposta fica guardada' @((Test-GpuPresent), (Test-GpuPresent), $script:sigCalls) @($true, $true, 1)
    function Find-NvmlPath { $null }
    $NVIDIA_SMI = 'C:\falso\nvidia-smi.exe'; $script:gpuPresent = $null
    Check 'GPU presente: nvidia-smi achado e sem nvml.dll = sim' (Test-GpuPresent) $true
    $NVIDIA_SMI = $null; $script:gpuPresent = $null

    # ----- máquina com NVIDIA: números e processos (só roda onde o nvml.dll de verdade existe e é da NVIDIA) -----
    Remove-Item Function:\Find-NvmlPath, Function:\Test-NvmlSignature
    foreach ($b in (Import-HostFunctions (Join-Path $HOST_DIR 'device.ps1') @('Find-NvmlPath', 'Test-NvmlSignature'))) { . $b }
    $real = Find-NvmlPath
    if ($real -and (Test-NvmlSignature $real)) {
        Write-Host "      (NVIDIA presente: lendo de verdade; o caminho do nvml.dll não é impresso)"
        $smi = (Get-Command nvidia-smi -ErrorAction SilentlyContinue).Source
        $NVIDIA_SMI = $smi
        $script:logged.Clear(); $script:nvmlState = $null; $script:gpu = $null
        $childBefore = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$PID" -ErrorAction SilentlyContinue).Count
        Update-Gpu
        Check 'NVIDIA: estado on e log "lendo pelo NVML"' @($script:nvmlState, ($script:logged -match 'lendo pelo NVML').Count) @('on', 1)
        Check 'NVIDIA: a leitura termina em 400 ms' ([Notch2.Gpu.Nvml]::Wait(400)) $true
        Update-Gpu
        $g = $script:gpu
        Check 'NVIDIA: leitura tem uso, temperatura, memória usada e total' @(($null -ne $g), ($g.use -ge 0 -and $g.use -le 100), ($g.temp -gt 0 -and $g.temp -lt 130), ($g.memTotal -gt 0), ($g.memUsed -le $g.memTotal)) @($true, $true, $true, $true, $true)
        for ($i = 0; $i -lt 6; $i++) { Start-Sleep -Milliseconds 120; Update-Gpu }
        $childAfter = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$PID" -ErrorAction SilentlyContinue).Count
        Check 'NVIDIA: 8 leituras não abriram processo filho' ($childAfter -le $childBefore) $true
        if ($smi) {
            $v = ((& $smi '--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits') | Select-Object -First 1) -split ',\s*'
            $inv = [Globalization.CultureInfo]::InvariantCulture
            $refTemp = [double]::Parse($v[1], $inv); $refTotal = [int]$v[3]; $refUsed = [int]$v[2]
            Check 'NVIDIA = nvidia-smi: memória total igual' $script:gpu.memTotal $refTotal
            Check 'NVIDIA = nvidia-smi: temperatura a até 3 °C' ([math]::Abs($script:gpu.temp - $refTemp) -le 3) $true
            Check 'NVIDIA = nvidia-smi: memória usada a até 300 MiB' ([math]::Abs($script:gpu.memUsed - $refUsed) -le 300) $true
            Check 'NVIDIA = nvidia-smi: uso a até 40 pontos (varia entre as duas leituras)' ([math]::Abs($script:gpu.use - [int]$v[0]) -le 40) $true
        }
        # erros seguidos: volta ao nvidia-smi com uma linha no log e descarrega o NVML
        [Notch2.Gpu.Nvml]::Wait(400) | Out-Null
        [Notch2.Gpu.Nvml].GetField('failures', [Reflection.BindingFlags]'NonPublic,Static').SetValue($null, 3)
        $script:logged.Clear()
        Update-Gpu
        Check 'NVIDIA com 3 falhas: estado off, NVML descarregado, uma linha de log' @($script:nvmlState, [Notch2.Gpu.Nvml]::Loaded, ($script:logged -match 'volto ao nvidia-smi').Count) @('off', $false, 1)
        if ($script:gpuProc) { [void]$script:gpuProc.WaitForExit(2000); try { $script:gpuProc.Dispose() } catch { } ; $script:gpuProc = $null }
    } else {
        Write-Host '      (sem nvml.dll da NVIDIA nesta máquina: a parte com números e processos fica para o Avell)'
    }
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

# ----- texto dos arquivos -----
$devText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'device.ps1'))
$nvmlBody = $devText.Substring($devText.IndexOf('function Update-GpuNvml'), $devText.IndexOf('function Update-Gpu {') - $devText.IndexOf('function Update-GpuNvml'))
Check 'caminho do NVML não abre processo nem chama nvidia-smi' @($nvmlBody -match 'Process|Start-Process|NVIDIA_SMI|nvidia-smi\.exe') @($false)
$initBody = $devText.Substring($devText.IndexOf('function Initialize-Nvml'), $devText.IndexOf('function Update-GpuNvml') - $devText.IndexOf('function Initialize-Nvml'))
Check 'Initialize-Nvml confere a assinatura antes de carregar' ($initBody.IndexOf('Test-NvmlSignature') -ge 0 -and $initBody.IndexOf('Test-NvmlSignature') -lt $initBody.IndexOf('::Load(')) $true
$fpsText = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'fps.ps1'))
Check 'timer de GPU da partida volta a 10 s' $fpsText.Contains('$gameGpuTimer.Interval = [TimeSpan]::FromSeconds(10)') $true
$gpuCs = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'gpu.cs'))
Check 'gpu.cs só chama funções de leitura do NVML' @(([regex]::Matches($gpuCs, 'Fn<\w+>\("(nvml\w+)"\)') | ForEach-Object { $_.Groups[1].Value }) -join ' ') @('nvmlInit_v2 nvmlShutdown nvmlDeviceGetHandleByIndex_v2 nvmlDeviceGetUtilizationRates nvmlDeviceGetTemperature nvmlDeviceGetMemoryInfo')

if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
