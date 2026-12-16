# Cliente da API local do Notch 2.0: pede UMA ação ao notch e espera a resposta.
# Uso:    powershell -NoProfile -ExecutionPolicy Bypass -File notch-acao.ps1 -Acao <id> [-Valor <valor>] [-Origem <quem>] [-Esperar 3]
#         (ou notch-acao.cmd -Acao <id>, que limpa o PSModulePath do PowerShell 7)
# Ações:  ping | notch.open (-Valor apps, notices, device ou tray) | notch.reopen | game.on | game.off | game.toggle | media.playPause | media.next |
#         media.previous | sound.muteToggle | sound.volume (-Valor 0 a 100) | mic.muteToggle | power.efficiency | power.balanced | power.performance |
#         avell.office | avell.balance | avell.turbo | windows.lock | apps.list | apps.launch (-Valor <id de app>) | running.list | running.icon (-Valor <id>) | running.close (-Valor <id>) |
#         running.kill (-Valor <id>) | pc.sleep | pc.restart | pc.shutdown | pc.signout (começam uma contagem de 15 s com Cancelar no notch) | pc.cancel.
#         A lista e as regras estão em CONTRATOS.md §3.1; a API precisa estar ligada em Ajustes › Sobre
# Origem: quem está pedindo (só vai para o log do notch; letras minúsculas, números e "-", até 24); padrão "script"
# Esperar: segundos até desistir de esperar a resposta (padrão 3)
# Saída:  0 = feito (o ping escreve "ok <versão>") · 1 = o notch recusou (escreve o motivo: desligada, acao, valor, limite, velho, jogo, modulo, falhou, ocupado, negado)
#         · 2 = o notch não respondeu (fechado, travado ou sem a API pronta)
# Exemplo com o KDE Connect (sem janela): conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<repo>\notch2\api\notch-acao.ps1" -Acao media.playPause -Origem kde
# Pasta de dados: a mesma do notch (NOTCH_DATA_DIR, senão %LOCALAPPDATA%\gustavo-notch)
param(
    [string]$Acao,
    [string]$Valor,
    [string]$Origem = 'script',
    [double]$Esperar = 3
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if (-not $Acao) { Write-Output 'falta -Acao'; exit 1 }
if ($Origem -cnotmatch '^[a-z0-9-]{1,24}$') { $Origem = 'script' }

$data = if ($env:NOTCH_DATA_DIR) { $env:NOTCH_DATA_DIR } else { Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [IO.Path]::GetTempPath() }) 'gustavo-notch' }
$requests = Join-Path $data 'api\pedidos'
$answers = Join-Path $data 'api\respostas'
$heartbeat = Join-Path $data 'notch2.vivo'

# O notch está de pé? Batimento com menos de 15 s; ele some com o módulo Claude desligado, então na pasta de dados padrão
# vale também a trava de instância única do notch (o mutex existe enquanto ele roda)
function Test-NotchAlive {
    if ([IO.File]::Exists($heartbeat) -and (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($heartbeat)).TotalSeconds -le 15)) { return $true }
    if ($env:NOTCH_DATA_DIR) { return $false }
    $mutex = $null
    try { return [Threading.Mutex]::TryOpenExisting('Local\gustavo-notch2', [ref]$mutex) } catch { return $false } finally { if ($mutex) { $mutex.Dispose() } }
}

if (-not (Test-NotchAlive) -or -not [IO.Directory]::Exists($requests)) { Write-Output 'o notch não respondeu'; exit 2 }

$id = [guid]::NewGuid().ToString('N')
# O valor é texto (apps, tray...) ou, no volume, um número inteiro de até 3 dígitos (o host confere a faixa)
$value = if ($Valor -cmatch '^[0-9]{1,3}$') { [int]$Valor } elseif ($Valor) { $Valor } else { $null }
$request = [ordered]@{ formato = 1; acao = $Acao; valor = $value; origem = $Origem } | ConvertTo-Json -Compress
$tmp = Join-Path $requests "$id.tmp"
$final = Join-Path $requests "$id.json"
$answer = Join-Path $answers "$id.json"
try {
    [IO.File]::WriteAllText($tmp, $request, (New-Object Text.UTF8Encoding $false))
    [IO.File]::Move($tmp, $final)   # o notch só enxerga o arquivo inteiro
} catch {
    try { [IO.File]::Delete($tmp) } catch {}
    Write-Output 'não consegui gravar o pedido'
    exit 2
}

$sw = [Diagnostics.Stopwatch]::StartNew()
$reply = $null
while ($sw.Elapsed.TotalSeconds -lt $Esperar) {
    if ([IO.File]::Exists($answer)) {
        try { $reply = [IO.File]::ReadAllText($answer, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch { $reply = $null }
        if ($reply) { break }
    }
    Start-Sleep -Milliseconds 100
}
try { [IO.File]::Delete($answer) } catch {}

if (-not $reply) {
    try { [IO.File]::Delete($final) } catch {}   # ainda parado na pasta: ninguém atendeu, e ele não pode rodar depois
    Write-Output 'o notch não respondeu'
    exit 2
}
if ($reply.ok -eq $true) {
    $version = if ($reply.resultado -and $reply.resultado.versao) { [string]$reply.resultado.versao } else { '' }
    if ($version.Length -gt 20) { $version = $version.Substring(0, 20) }
    Write-Output $(if ($version) { "ok $version" } else { 'ok' })
    exit 0
}
$why = [string]$reply.erro
Write-Output $(if ($why -cmatch '^[a-z]{1,12}$') { $why } else { 'falhou' })
exit 1
