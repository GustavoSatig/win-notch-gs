# Instalador falso para o teste da janela (scripts\testes\janela.test.ps1). So ASCII.
# Faz o papel do instalar.ps1: aceita os mesmos parametros, escreve o arquivo de progresso (NOTCH_PROGRESSO) e sai com um codigo.
# Variaveis (so do teste): FALSO_CENARIO = sucesso | erro-codigo | erro-sem-codigo | saida-grande | demora | limite
#   FALSO_SAIDA = prefixo do arquivo onde anota o que recebeu (args e variaveis NOTCH_*); FALSO_NOVA = versao "nova" (padrao 9.9.9)
#   FALSO_PAUSA_MS = pausa entre etapas (padrao 30; 200 em "demora")
#   FALSO_TEM_NOVA = 0 para "ja esta na ultima"; FALSO_VERIFICAR_ERRO = 1 para o -SoVerificar falhar
param([string]$Versao = '', [switch]$Sim, [switch]$SoVerificar, [switch]$SemAbrir, [switch]$SemClaude, [string]$Log = '')
$ErrorActionPreference = 'Stop'
$cenario = $(if ($env:FALSO_CENARIO) { $env:FALSO_CENARIO } else { 'sucesso' })
$nova = $(if ($env:FALSO_NOVA) { $env:FALSO_NOVA } else { '9.9.9' })
$utf8 = New-Object System.Text.UTF8Encoding $false

# Anota o que o filho recebeu (a janela tem de passar as opcoes por variavel de ambiente, nao por parametro)
function Save-Dump([string]$modo) {
    if (-not $env:FALSO_SAIDA) { return }
    $o = [ordered]@{
        modo = $modo
        sim = $Sim.IsPresent; semAbrir = $SemAbrir.IsPresent; soVerificar = $SoVerificar.IsPresent; log = $Log
        iniciar = $env:NOTCH_OPCAO_INICIAR; claude = $env:NOTCH_OPCAO_CLAUDE; progresso = $env:NOTCH_PROGRESSO
        psModulePath = [string]$env:PSModulePath; teste = $env:NOTCH_TESTE
    }
    [IO.File]::WriteAllText("$($env:FALSO_SAIDA).$modo.json", (ConvertTo-Json $o -Compress), $utf8)
}

function Send-Progress([string]$tipo, [string]$id, [string]$texto) {
    if (-not $env:NOTCH_PROGRESSO) { return }
    [IO.File]::AppendAllText($env:NOTCH_PROGRESSO, "$tipo`t$id`t$texto`n", $utf8)
}

if ($SoVerificar) {
    Save-Dump 'verificar'
    if ($env:FALSO_VERIFICAR_ERRO -eq '1') { Write-Host '{"atual":null,"nova":null,"tag":null,"temNova":false,"erro":"Nao consegui falar com o GitHub (teste)"}'; exit 0 }
    $atual = $null
    $pk = $(if ($env:NOTCH_INSTALL_DIR) { Join-Path $env:NOTCH_INSTALL_DIR 'atual\pacote.json' } else { '' })
    if ($pk -and (Test-Path -LiteralPath $pk)) { $atual = [string](ConvertFrom-Json ([IO.File]::ReadAllText($pk))).versao }
    $tem = ($env:FALSO_TEM_NOVA -ne '0')
    Write-Host 'linha solta antes do JSON'
    Write-Host (ConvertTo-Json ([ordered]@{ atual = $atual; nova = $nova; tag = "v$nova"; temNova = $tem; erro = $null }) -Compress)
    exit 0
}

Save-Dump 'instalar'
if ($Log) { [IO.File]::WriteAllText($Log, "log do instalador falso`r`n", $utf8) }
$pausa = $(if ($env:FALSO_PAUSA_MS) { [int]$env:FALSO_PAUSA_MS } elseif ($cenario -eq 'demora') { 200 } else { 30 })
$etapas = @('verificar', 'baixar', 'conferir', 'requisitos', 'pacote', 'webview2', 'clone', 'ativar', 'node', 'claude', 'atalhos', 'registro', 'aplicativos', 'limpeza', 'abrir')

if ($cenario -eq 'erro-codigo') {
    Send-Progress 'etapa' 'verificar' ''; Start-Sleep -Milliseconds 100
    Send-Progress 'etapa' 'baixar' ''; Start-Sleep -Milliseconds 100
    Send-Progress 'erro' 'montando' 'A release v9.9.9 ainda esta montando o pacote do Windows.'
    Write-Host '[FALHA] A release v9.9.9 ainda esta montando o pacote do Windows.'
    Write-Host 'RESULTADO: falha'
    exit 1
}
if ($cenario -eq 'erro-sem-codigo') {
    Send-Progress 'etapa' 'verificar' ''; Start-Sleep -Milliseconds 100
    Write-Host 'saida normal'
    Write-Host '[FALHA] algo quebrou sem codigo'
    Write-Host 'RESULTADO: falha'
    exit 1
}
if ($cenario -eq 'limite') {
    Send-Progress 'etapa' 'verificar' ''
    Start-Sleep -Seconds 60
    exit 0
}

$grande = ('x' * 70)
foreach ($id in $etapas) {
    if ($id -eq 'node' -and $env:NOTCH_OPCAO_CLAUDE -eq 'nao') { continue }
    if ($id -eq 'claude' -and $env:NOTCH_OPCAO_CLAUDE -eq 'nao') { continue }
    Send-Progress 'etapa' $id ''
    Write-Host "etapa $id"
    if ($cenario -eq 'saida-grande') {
        # 200 KB no total, metade por stdout e metade por stderr, a cada etapa
        for ($i = 0; $i -lt 90; $i++) { [Console]::Out.WriteLine($grande); [Console]::Error.WriteLine($grande) }
    }
    if ($id -eq 'webview2') { Send-Progress 'aviso' 'WebView2' ('detalhe com acento: a' + [char]0xE7 + [char]0xE3 + 'o') }
    if ($id -eq 'node') { Send-Progress 'nota' 'reabrir-apps' '' }
    Start-Sleep -Milliseconds $pausa
}
# a "instalacao" do falso: so o pacote.json da juncao "atual" (a janela le a versao dali)
if ($env:NOTCH_INSTALL_DIR) {
    $atualDir = Join-Path $env:NOTCH_INSTALL_DIR 'atual'
    $null = New-Item -ItemType Directory -Force -Path $atualDir
    [IO.File]::WriteAllText((Join-Path $atualDir 'pacote.json'), "{`n  `"versao`": `"$nova`"`n}`n", $utf8)
}
Write-Host 'RESULTADO: ok'
exit 0
