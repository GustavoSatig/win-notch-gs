# ---------- BLUETOOTH › PAREAR APARELHO NOVO ----------
# Subtela "Parear novo" da tela Bluetooth: procura aparelhos (clássico e LE) por 30 s e pareia sem abrir as Configurações.
# O trabalho é do winrt\bluetooth-pair.cs (Windows.Devices.Enumeration). Ele usa referência a winmd, que o Add-Type recusa,
# então é compilado sob demanda no primeiro btScan, com o CSharpCodeProvider (em memória, uns 1 a 2 s uma vez por execução).
# Fora do cs-bundle.ps1 de propósito. Se a compilação falhar, a capacidade btPair vira falsa e a interface volta às Configurações.
# Mensagens: btScan { on } | btPair { id } | btPairAnswer { id, accept } | btPairCancel
#   para a interface: btFound { scanning, devices } e btPairState { id, stage, pin, reason }
# Só pareia o que está na última lista mandada à interface (ids opacos n1, n2...). Um pareamento por vez; máximo de 60 s.
# Carregado pelo notch2.ps1 depois do bluetooth.ps1 (Get-BluetoothRadio, Start-BluetoothRead, $btSoon, Send-ToUi, Write-NotchLog já existem).
$BTPAIR_CS         = Join-Path $PSScriptRoot 'winrt\bluetooth-pair.cs'
$BTPAIR_TICK_MS    = 250     # leitura do estado enquanto procura ou pareia
$BTPAIR_SCAN_MS    = 30000   # duração da busca
$BTPAIR_CONFIRM_MS = 30000   # tempo para responder "o PIN confere?" (sem resposta o pareamento é recusado)
$BTPAIR_MAX_MS     = 60000   # tempo máximo de um pareamento
$BTPAIR_GRACE_MS   = 5000    # depois de cancelar, quanto esperar o Windows terminar antes de largar o pedido

$script:btPairSession  = $null   # Notch2.BtPair.Session (criada no primeiro btScan)
$script:btPairBroken   = $false  # a compilação falhou: a capacidade btPair fica falsa
$script:btFoundKeys    = @{}     # id -> nome da última lista mandada (só eles recebem btPair)
$script:btFoundSig     = ''      # assinatura da última lista mandada (só manda se mudou)
$script:btPairSig      = ''      # assinatura do último btPairState mandado
$script:btScanWatch    = $null   # cronômetro da busca
$script:btPairWatch    = $null   # cronômetro do pareamento
$script:btConfirmWatch = $null   # cronômetro da pergunta do PIN
$script:btCancelWatch  = $null   # cronômetro desde o cancelamento (esperando o Windows terminar)
$script:btPairKey      = $null   # id do aparelho em pareamento
$script:btPairExpired  = $false  # o tempo acabou e o cancelamento já foi pedido

# Arquivos que o compilador precisa: os metadados do Windows (winmd) e as DLLs de apoio do .NET.
# Com System.Runtime.WindowsRuntime.dll ele pede o Windows.winmd inteiro (só existe no SDK), então fica só o InteropServices.WindowsRuntime
function Get-BluetoothPairReferences {
    $meta = Join-Path $env:WINDIR 'System32\WinMetadata'
    $net = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
    @((Join-Path $meta 'Windows.Devices.winmd'), (Join-Path $meta 'Windows.Foundation.winmd'),
      (Join-Path $net 'System.Runtime.dll'), (Join-Path $net 'System.Runtime.InteropServices.WindowsRuntime.dll'),
      (Join-Path $net 'System.dll'), (Join-Path $net 'System.Core.dll'))
}

# Dá para parear por aqui? Os arquivos existem e a compilação não falhou (capacidade btPair; sem compilar nada, só olha os arquivos)
function Test-BluetoothPairAvailable {
    if ($script:btPairBroken -or -not [IO.File]::Exists($BTPAIR_CS)) { return $false }
    foreach ($path in (Get-BluetoothPairReferences)) { if (-not [IO.File]::Exists($path)) { return $false } }
    $true
}

# Refaz a capacidade btPair e manda de novo à interface
function Update-BluetoothPairCapability {
    if ($script:capsCache) { [void]$script:capsCache.Remove('btPair') }
    if ($script:uiReady) { try { Send-Capabilities } catch { Write-NotchLog "Bluetooth (parear, capacidade): $_" } }
}

# Compila o C# na primeira vez. $true = o tipo existe
function Initialize-BluetoothPair {
    if ('Notch2.BtPair.Session' -as [type]) { return $true }
    if ($script:btPairBroken) { return $false }
    try {
        $options = New-Object System.CodeDom.Compiler.CompilerParameters
        $options.GenerateInMemory = $true
        foreach ($path in (Get-BluetoothPairReferences)) { [void]$options.ReferencedAssemblies.Add($path) }
        $built = (New-Object Microsoft.CSharp.CSharpCodeProvider).CompileAssemblyFromSource($options, [IO.File]::ReadAllText($BTPAIR_CS))
        if ($built.Errors.HasErrors) {
            $first = $built.Errors | Where-Object { -not $_.IsWarning } | Select-Object -First 1
            throw "$($first.ErrorNumber) linha $($first.Line): $($first.ErrorText)"
        }
        [bool]('Notch2.BtPair.Session' -as [type])
    } catch {
        $script:btPairBroken = $true
        Write-NotchLog "Bluetooth (parear, compilar): $_"
        Update-BluetoothPairCapability
        $false
    }
}

function Get-BluetoothPairSession {
    if (-not $script:btPairSession) { $script:btPairSession = New-Object Notch2.BtPair.Session }
    $script:btPairSession
}

# ---------- Para a interface ----------

# Aparelhos da busca no formato do btFound (signal: 0 a 100 ou $null)
function ConvertTo-BluetoothFound($found) {
    @(foreach ($f in $found) { @{ id = [string]$f.Key; name = [string]$f.Name; kind = [string]$f.Kind; le = [bool]$f.Le; signal = $(if ($f.Signal -ge 0) { [int]$f.Signal } else { $null }) } })
}

# Lista da busca: só manda se mudou (ou com -Force). Guarda os ids mandados: só eles recebem btPair
function Send-BluetoothFound([switch]$Force) {
    $s = $script:btPairSession
    $scanning = [bool]($s -and $s.Scanning)
    $devices = @(if ($s) { ConvertTo-BluetoothFound $s.Snapshot() })   # @() por fora: um "if" com lista vazia daria $null (e "devices": null na mensagem)
    $sig = "$scanning|" + (($devices | ForEach-Object { "$($_.id),$($_.name),$($_.kind),$($_.signal)" }) -join ';')
    if (-not $Force -and $sig -eq $script:btFoundSig) { return }
    $script:btFoundSig = $sig
    $script:btFoundKeys = @{}
    foreach ($d in $devices) { $script:btFoundKeys[$d.id] = $d.name }
    Send-ToUi @{ type = 'btFound'; scanning = $scanning; devices = $devices }
}

# Busca que não rodou (Bluetooth desligado ou sem como parear): lista vazia e parada
function Send-BluetoothFoundEmpty {
    $script:btFoundKeys = @{}
    $script:btFoundSig = ''
    Send-ToUi @{ type = 'btFound'; scanning = $false; devices = @() }
}

# Manda o estado do pareamento se mudou (ou com -Force). Devolve $true se mandou
function Send-BluetoothPairState([switch]$Force) {
    $s = $script:btPairSession
    $state = if ($s) { $s.State() } else { $null }
    if (-not $state) { return $false }
    $sig = "$($state.Key)|$($state.Stage)|$($state.Pin)|$($state.Reason)"
    if (-not $Force -and $sig -eq $script:btPairSig) { return $false }
    $script:btPairSig = $sig
    Send-ToUi @{ type = 'btPairState'; id = [string]$state.Key; stage = [string]$state.Stage; pin = $(if ($state.Pin) { [string]$state.Pin } else { $null }); reason = $(if ($state.Reason) { [string]$state.Reason } else { $null }) }
    $true
}

# ---------- Ciclo ----------

# Um ciclo do timer: tempos (busca, pareamento, pergunta do PIN), estado novo para a interface e fim do pareamento
function Update-BluetoothPair {
    $s = $script:btPairSession
    if (-not $s) { $btPairTimer.Stop(); return }

    if ($s.Scanning) {
        if ($script:btScanWatch -and $script:btScanWatch.ElapsedMilliseconds -ge $BTPAIR_SCAN_MS) { $s.StopScan() }
        Send-BluetoothFound
    }

    $state = $s.State()
    $active = [bool]($state -and $state.Stage -in 'pairing', 'confirmPin', 'showPin')
    if ($active) {
        if ($state.Stage -eq 'confirmPin') { if (-not $script:btConfirmWatch) { $script:btConfirmWatch = [Diagnostics.Stopwatch]::StartNew() } } else { $script:btConfirmWatch = $null }
        $late = ($script:btPairWatch -and $script:btPairWatch.ElapsedMilliseconds -ge $BTPAIR_MAX_MS) -or ($script:btConfirmWatch -and $script:btConfirmWatch.ElapsedMilliseconds -ge $BTPAIR_CONFIRM_MS)
        if ($late -and -not $script:btPairExpired) {
            $script:btPairExpired = $true
            $script:btCancelWatch = [Diagnostics.Stopwatch]::StartNew()
            $s.Cancel($true)   # o resultado vira "timeout"
        } elseif ($script:btCancelWatch -and $script:btCancelWatch.ElapsedMilliseconds -ge $BTPAIR_GRACE_MS) {
            # O Windows não terminou o pedido cancelado: larga ele (uma conclusão atrasada é ignorada pela geração)
            $s.Reset()
            if ($script:btPairExpired -and $script:btPairKey) { Send-ToUi @{ type = 'btPairState'; id = $script:btPairKey; stage = 'failed'; pin = $null; reason = 'timeout' } }
            Clear-BluetoothPairWatches
            $state = $null; $active = $false
        }
    }
    if ($state -and -not $active) {
        # Resultado pronto: manda uma vez só. Pareou: o aparelho novo entra na lista de pareados (lê agora e de novo daqui a pouco)
        if ((Send-BluetoothPairState) -and $state.Stage -eq 'paired') { Start-BluetoothRead; $btSoon.Stop(); $btSoon.Start() }
        Clear-BluetoothPairWatches
    } elseif ($active) {
        [void](Send-BluetoothPairState)
    }

    # Nada mais a acompanhar: para o timer
    $stillActive = [bool]($s.Scanning -or $s.Pairing)
    if (-not $stillActive -and -not ($state -and $active)) { $btPairTimer.Stop() }
}

function Clear-BluetoothPairWatches {
    $script:btPairWatch = $null; $script:btConfirmWatch = $null; $script:btCancelWatch = $null; $script:btPairExpired = $false
}

$btPairTimer = New-Object System.Windows.Threading.DispatcherTimer
$btPairTimer.Interval = [TimeSpan]::FromMilliseconds($BTPAIR_TICK_MS)
$btPairTimer.Add_Tick({
    try { Update-BluetoothPair } catch { $btPairTimer.Stop(); Write-NotchLog "Bluetooth (parear): $_" }
})

# ---------- Mensagens ----------

function Start-BluetoothPairScan {
    if (-not (Get-BluetoothRadio).on) { Send-BluetoothFoundEmpty; return }
    if (-not (Initialize-BluetoothPair)) { Send-BluetoothFoundEmpty; return }
    $s = Get-BluetoothPairSession
    if ($s.Pairing) {
        # Um cancelamento ainda terminando não pode segurar a busca nova; um pareamento de verdade, sim
        if ($script:btCancelWatch) { $s.Reset(); Clear-BluetoothPairWatches } else { return }
    }
    if ($s.Scanning) { Send-BluetoothFound -Force; return }
    $script:btPairSig = ''
    Clear-BluetoothPairWatches
    try {
        if (-not $s.StartScan()) { Write-NotchLog 'Bluetooth (parear): a busca não começou'; Send-BluetoothFoundEmpty; return }
    } catch { Write-NotchLog "Bluetooth (parear, buscar): $_"; Send-BluetoothFoundEmpty; return }
    $script:btScanWatch = [Diagnostics.Stopwatch]::StartNew()
    $btPairTimer.Start()
    Send-BluetoothFound -Force
}

function Stop-BluetoothPairScan {
    $s = $script:btPairSession
    if (-not $s -or $s.Pairing) { return }   # parear continua mesmo sem a busca (a interface cancela pelo btPairCancel)
    try { $s.StopScan() } catch { Write-NotchLog "Bluetooth (parear, parar busca): $_" }
    Send-BluetoothFound -Force
    $btPairTimer.Stop()
}

# Pareia um aparelho da última lista, com o rádio ligado e nenhum outro em andamento
function Start-BluetoothPairing([string]$id) {
    $s = $script:btPairSession
    if (-not $s -or -not $script:btFoundKeys.ContainsKey($id) -or $s.Pairing -or -not (Get-BluetoothRadio).on) { return }
    try {
        if (-not $s.Pair($id)) { return }
    } catch { Write-NotchLog "Bluetooth (parear $($script:btFoundKeys[$id])): $_"; return }
    $script:btPairKey = $id
    Clear-BluetoothPairWatches
    $script:btPairWatch = [Diagnostics.Stopwatch]::StartNew()
    $script:btPairSig = ''
    $btPairTimer.Start()
    [void](Send-BluetoothPairState -Force)
    Send-BluetoothFound -Force   # a busca parou: a interface sai do "procurando"
}

# Resposta ao "o PIN confere?": só vale na pergunta esperando e para o aparelho dela
function Set-BluetoothPairAnswer([string]$id, [bool]$accept) {
    $s = $script:btPairSession
    if (-not $s) { return }
    $state = $s.State()
    if (-not $state -or $state.Stage -ne 'confirmPin' -or $state.Key -ne $id) { return }
    try { [void]$s.Answer($accept) } catch { Write-NotchLog "Bluetooth (parear, resposta): $_"; return }
    $script:btConfirmWatch = $null
    [void](Send-BluetoothPairState)
}

# A interface desistiu: cancela o que está em andamento (ou esquece o resultado já pronto)
function Stop-BluetoothPairing {
    $s = $script:btPairSession
    if (-not $s) { return }
    if ($s.Pairing) {
        try { $s.Cancel($false) } catch { Write-NotchLog "Bluetooth (parear, cancelar): $_" }
        if (-not $script:btCancelWatch) { $script:btCancelWatch = [Diagnostics.Stopwatch]::StartNew() }
        $btPairTimer.Start()   # o timer larga o pedido se o Windows não terminar em 5 s
    } elseif ($s.State()) {
        $s.Reset()
        Clear-BluetoothPairWatches
    }
}

# Tela fechada, módulo desligado ou host saindo: para tudo e solta o Windows
function Stop-BluetoothPair {
    $btPairTimer.Stop()
    $s = $script:btPairSession
    $script:btPairSession = $null
    $script:btFoundKeys = @{}; $script:btFoundSig = ''; $script:btPairSig = ''
    Clear-BluetoothPairWatches
    if ($s) { try { $s.Dispose() } catch { Write-NotchLog "Bluetooth (parear, parar): $_" } }
}

function Invoke-BluetoothPairAction($msg) {
    switch ($msg.type) {
        'btScan'       { if ([bool]$msg.on) { Start-BluetoothPairScan } else { Stop-BluetoothPairScan } }
        'btPair'       { Start-BluetoothPairing ([string]$msg.id) }
        'btPairAnswer' { Set-BluetoothPairAnswer ([string]$msg.id) ([bool]$msg.accept) }
        'btPairCancel' { Stop-BluetoothPairing }
    }
}
