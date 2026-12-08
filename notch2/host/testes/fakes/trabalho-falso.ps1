# Adaptador falso do módulo Trabalho (testes): finge o adaptador da máquina (trabalho\adaptador.ps1) com dados inventados.
# Uso (pelo host): powershell -File trabalho-falso.ps1 status <id> | marcar <id> <STATUS>
# Estado numa pasta passada por NOTCH_WORK_FAKE_DIR: <id>.n (quantas consultas), <id>.status (último marcado) e
# execucoes.log ("inicio|fim <ticks> <comando> <id>", para conferir que nunca roda em paralelo).
# Comportamento por id:
#   feat100001  andamento ("Compilando 1/3") nas 2 primeiras consultas; depois ok, no ar, links Container e Build
#   fix100002   falha ("Falhou em modulo-a"), link "Build com falha"
#   hot100003   nenhum (sem build)
#   feat100004  ok com faseTexto "ação çã ü 😀" (acento de ida e volta)
#   feat100009  erro NAO_EXISTE
#   feat100666  dorme 120 s (estouro de tempo)
#   feat100777  imprime texto que não é JSON
#   feat100555  marcar devolve CONFLITO
#   outros      ok, link Build
# NOTCH_WORK_FAKE_LOGIN=1: tudo SEM_LOGIN (ajuda "comando-de-login-falso"); NOTCH_WORK_FAKE_OFFLINE=1: tudo SEM_REDE.
# A saída começa com BOM e tem uma linha de ruído antes do JSON (o host tem de aguentar).
param([string]$Command, [string]$Id, [string]$Status)

$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
$fakeDir = $env:NOTCH_WORK_FAKE_DIR
if (-not $fakeDir) { $fakeDir = Join-Path ([IO.Path]::GetTempPath()) 'notch-trabalho-falso' }
[void][IO.Directory]::CreateDirectory($fakeDir)

function Write-Run([string]$what) {
    [IO.File]::AppendAllText((Join-Path $fakeDir 'execucoes.log'), "$what $([DateTime]::UtcNow.Ticks) $Command $Id`n", $utf8)
}

function Write-Out($obj) {
    $json = ConvertTo-Json -InputObject $obj -Depth 6 -Compress
    [Console]::Out.Write([string][char]0xFEFF + "adaptador falso: $Command $Id`n" + $json + "`n")
    [Console]::Out.Flush()
}

function New-Out { [ordered]@{ formato = 1; atualizadoEm = (Get-Date).ToString('s'); erro = $null; resultado = $null; itens = @() } }

function Write-Error2([string]$code, [string]$message, $help) {
    $o = New-Out
    $o.erro = [ordered]@{ codigo = $code; mensagem = $message; ajuda = $help }
    Write-Out $o
}

function New-Item2([string]$phase, [string]$text, [string]$container, [bool]$done, $links) {
    [ordered]@{
        id = $Id; titulo = $null; status = $null
        fase = $phase; faseTexto = $text; container = $container; fim = $done
        links = @($links)
        acoes = @('marcar:EM_HOMOLOGACAO', 'marcar:CONCLUIDO')
    }
}

function New-Link([string]$label, [string]$kind) { [ordered]@{ rotulo = $label; url = "https://exemplo.invalid/$kind/$Id" } }

Write-Run 'inicio'
try {
    if ($env:NOTCH_WORK_FAKE_LOGIN -eq '1') { Write-Error2 'SEM_LOGIN' 'Sem login no serviço' 'comando-de-login-falso'; return }
    if ($env:NOTCH_WORK_FAKE_OFFLINE -eq '1') { Write-Error2 'SEM_REDE' 'Sem rede' $null; return }

    if ($Command -eq 'marcar') {
        if ($Id -eq 'feat100555') { Write-Error2 'CONFLITO' 'Alguém salvou no meio' $null; return }
        $statusFile = Join-Path $fakeDir "$Id.status"
        $previous = 'EM_ANDAMENTO'
        if ([IO.File]::Exists($statusFile)) { $previous = [IO.File]::ReadAllText($statusFile).Trim() }
        [IO.File]::WriteAllText($statusFile, $Status)
        $o = New-Out
        $o.resultado = [ordered]@{ id = $Id; statusAnterior = $previous; status = $Status }
        Write-Out $o
        return
    }

    if ($Command -ne 'status') { Write-Error2 'ERRO' "comando desconhecido: $Command" $null; return }

    $countFile = Join-Path $fakeDir "$Id.n"
    $count = 1
    if ([IO.File]::Exists($countFile)) { $count = 1 + [int]([IO.File]::ReadAllText($countFile).Trim()) }
    [IO.File]::WriteAllText($countFile, [string]$count)

    $item = $null
    switch ($Id) {
        'feat100001' {
            if ($count -le 2) { $item = New-Item2 'andamento' 'Compilando 1/3' 'nenhum' $false @(New-Link 'Build' 'build') }
            else { $item = New-Item2 'ok' 'Pronto em 4 min' 'no_ar' $true @((New-Link 'Container' 'container'), (New-Link 'Build' 'build')) }
        }
        'fix100002'  { $item = New-Item2 'falha' 'Falhou em modulo-a' 'fora' $true @(New-Link 'Build com falha' 'build') }
        'hot100003'  { $item = New-Item2 'nenhum' 'Sem build' 'nenhum' $true @() }
        'feat100004' { $item = New-Item2 'ok' ('ação çã ü ' + [char]::ConvertFromUtf32(0x1F600)) 'no_ar' $true @(New-Link 'Container' 'container') }
        'feat100009' { Write-Error2 'NAO_EXISTE' 'Ticket não encontrado' $null; return }
        'feat100666' { Start-Sleep -Seconds 120; $item = New-Item2 'ok' 'Tarde demais' 'nenhum' $true @() }
        'feat100777' { [Console]::Out.Write("isto não é JSON`n"); [Console]::Error.Write("falha simulada em https://exemplo.invalid/log`n"); return }
        default      { $item = New-Item2 'ok' 'Pronto' 'nenhum' $true @(New-Link 'Build' 'build') }
    }
    $o = New-Out
    $o.itens = @($item)
    Write-Out $o
} finally {
    Write-Run 'fim'
}
