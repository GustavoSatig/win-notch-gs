# Teste do phone-mirror.ps1 (Celular: notch inteiro): tee, lotes, lease e época, imagens, pedidos do celular (interface\) e ajuste desligado.
# Sem ponte, sem rede, sem janela: o $DATA é uma pasta temporária e a ponte é "encenada" gravando o espelho.ativo à mão.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\celular-espelho.test.ps1   (Windows PowerShell 5.1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
Add-Type -AssemblyName WindowsBase, PresentationCore, PresentationFramework
$DATA = (New-Item -ItemType Directory -Force -Path (Join-Path ([IO.Path]::GetTempPath()) ("notch-espelho-teste-" + [guid]::NewGuid().ToString('N').Substring(0, 8)))).FullName
$ROOT = Split-Path $HOST_DIR -Parent
$win = $null
$script:uiReady = $false
$script:gameOn = $false
$script:logLines = New-Object System.Collections.Generic.List[string]
$script:ui = New-Object System.Collections.Generic.List[string]   # o que foi parar no Invoke-UiMessage
function Write-NotchLog($msg) { $script:logLines.Add([string]$msg) }
function Test-Capability([string]$name) { $true }
function Find-NodeExe { 'node' }
function Invoke-UiMessage($json) { $script:ui.Add([string]$json) }
$script:core = $null
$script:notchSettings = @{ celular = @{ ligado = $true; notchInteiro = $true } }
. (Join-Path $HOST_DIR 'phone.ps1')
. (Join-Path $HOST_DIR 'phone-mirror.ps1')
$null = New-Item -ItemType Directory -Force -Path $PHONE_DIR, $PHONE_MIRROR_DIR, $PHONE_INTERFACE
$EPOCH = '0123456789abcdef'
function Lease { [IO.File]::WriteAllText($PHONE_MIRROR_LEASE, '{"v":1,"epoch":"' + $EPOCH + '","updatedAt":"x","devices":1,"watches":[]}') }
function Batches { @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR, '*.json') | Sort-Object | ForEach-Object { [IO.File]::ReadAllText($_) | ConvertFrom-Json }) }
function Clear-Batches { foreach ($f in @([IO.Directory]::GetFiles($PHONE_MIRROR_DIR))) { [IO.File]::Delete($f) } }
function Tick { $script:phoneMirrorChecked = [DateTime]::MinValue; Invoke-PhoneMirrorTick }
$PNG = 'data:image/png;base64,iVBORw0KGgo='

# 1. ajuste e disponibilidade
Check 'ajuste ligado com a ponte ligada' (Test-PhoneMirrorEnabled) $true
$script:notchSettings.celular.notchInteiro = $false
Check 'ajuste desligado' (Test-PhoneMirrorEnabled) $false
$script:notchSettings.celular.notchInteiro = $true
$script:notchSettings.celular.ligado = $false
Check 'sem a ponte do celular o espelho não liga' (Test-PhoneMirrorEnabled) $false
$script:notchSettings.celular.ligado = $true

# 2. sem lease nada é gravado, mas o cache guarda
$script:phoneMirrorOn = $true
Add-PhoneMirror 'media' '{"type":"media","sessions":[]}' ''
Add-PhoneMirror 'capabilities' '{"type":"capabilities","platform":"windows"}' ''
Add-PhoneMirror 'dock' '{"type":"dock"}' ''
Add-PhoneMirror 'image' ('{"type":"image","key":"app:x","data":"' + $PNG + '"}') 'app:x'
Add-PhoneMirror 'image' ('{"type":"image","key":"media:1","data":"' + $PNG + '"}') 'media:1'
Tick
Check 'sem espelho.ativo: nenhum lote' (@(Batches).Count) 0
Check 'cache guarda só tipos da lista, sem ícone de app' (($script:phoneMirrorCache.Keys -join ',')) 'media,capabilities,image:media:1'

# 3. lease novo: lote reset com o cache na ordem capabilities, imagens, resto
Lease
Tick
$b = @(Batches)
Check 'lease novo: um lote reset' $b.Count 1
Check 'reset true e época do marcador' ("$($b[0].reset)/$($b[0].epoch)") "True/$EPOCH"
Check 'ordem do reset: capabilities, imagem, media' (($b[0].msgs | ForEach-Object { $_.type }) -join ',') 'capabilities,image,media'
Clear-Batches

# 4. duas mensagens de mídia em 250 ms viram um lote com a última
Add-PhoneMirror 'media' '{"type":"media","sessions":[{"id":"a"}]}' ''
Add-PhoneMirror 'media' '{"type":"media","sessions":[{"id":"b"}]}' ''
Add-PhoneMirror 'game' '{"type":"game","on":true}' ''
Tick
$b = @(Batches)
Check 'coalescência: 1 lote' $b.Count 1
Check 'coalescência: media (a última) e game' (($b[0].msgs | ForEach-Object { if ($_.type -eq 'media') { "media:$($_.sessions[0].id)" } else { $_.type } }) -join ',') 'media:b,game'
Check 'seq cresce e reset falso' "$($b[0].seq)/$($b[0].reset)" '2/False'
Clear-Batches

# 5. mensagem grande fica fora
Add-PhoneMirror 'claude' ('{"type":"claude","x":"' + ('a' * 950000) + '"}') ''
Tick
Check 'mensagem acima de 900 KB não entra' (@(Batches).Count) 0

# 6. imagens: LRU de 32
for ($i = 1; $i -le 40; $i++) { Add-PhoneMirror 'image' ('{"type":"image","key":"k' + $i + '","data":"' + $PNG + '"}') "k$i" }
Check 'só 32 imagens guardadas (+ a media:1 já saiu)' (@($script:phoneMirrorCache.Keys | Where-Object { ([string]$_).StartsWith('image:') }).Count) 32
Check 'as mais velhas saíram' ($script:phoneMirrorCache.Contains('image:k1')) $false
Clear-Batches; $script:phoneMirrorPending.Clear()

# 7. época nova (ponte reiniciou ou voltou a olhar) = lote reset de novo
$EPOCH = 'fedcba9876543210'
Lease
Tick
$b = @(Batches)
Check 'época nova: lote reset com a época nova' "$($b.Count)/$($b[0].reset)/$($b[0].epoch)" "1/True/$EPOCH"
Clear-Batches

# 8. lease velho (> 30 s) para de gravar
[IO.File]::SetLastWriteTimeUtc($PHONE_MIRROR_LEASE, [DateTime]::UtcNow.AddSeconds(-40))
Add-PhoneMirror 'game' '{"type":"game","on":false}' ''
Tick
Check 'lease velho: não grava' (@(Batches).Count) 0
Check 'lease velho: host não está mais vivo' $script:phoneMirrorLive $false

# 9. pedidos do celular
function Put-Ui([string]$name, [string]$text) { [IO.File]::WriteAllText((Join-Path $PHONE_INTERFACE $name), $text) }
$script:ui.Clear(); $script:logLines.Clear()
Put-Ui 'a.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"media","id":"spotify|1","action":"next","lixo":"SEGREDO"}}'
Put-Ui 'b.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"permission","id":"x","decision":"permitir"}}'
Put-Ui 'c.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"media","id":"a b","action":"next"}}'
Put-Ui 'd.json' '{"v":1,"at":"x","device":"d","confirm":false,"message":{"type":"notchConfig"}}'
Put-Ui 'e.json' ('{"v":1,"message":{"type":"media","id":"' + ('a' * 20000) + '","action":"next"}}')
Put-Ui 'f.json' 'isto não é json'
Invoke-PhoneUiPass
Check 'só media válida e notchConfig chegam ao Invoke-UiMessage' (($script:ui | ForEach-Object { ($_ | ConvertFrom-Json).type }) | Sort-Object) @('media', 'notchConfig')
$media = ($script:ui | ConvertFrom-Json | Where-Object { $_.type -eq 'media' })
Check 'media remontada com id e ação, sem campo extra' "$($media.id)/$($media.action)/$(@($media.PSObject.Properties).Count)" 'spotify|1/next/3'
Check 'arquivos do celular apagados' (@([IO.Directory]::GetFiles($PHONE_INTERFACE)).Count) 0
Check 'recusas no log só com tipo e motivo' (($script:logLines | Where-Object { $_ -match 'recusad' }).Count -ge 4) $true
Check 'log sem conteúdo do pedido' (($script:logLines -join "`n") -match 'SEGREDO|spotify') $false
# velho
Put-Ui 'g.json' '{"v":1,"message":{"type":"notchConfig"}}'
[IO.File]::SetLastWriteTimeUtc((Join-Path $PHONE_INTERFACE 'g.json'), [DateTime]::UtcNow.AddSeconds(-30))
$script:ui.Clear(); Invoke-PhoneUiPass
Check 'pedido velho (> 10 s) é descartado' $script:ui.Count 0
# ajuste desligado: nada passa
$script:phoneMirrorOn = $false
Put-Ui 'h.json' '{"v":1,"message":{"type":"notchConfig"}}'
Invoke-PhoneUiPass
Check 'com o espelho desligado nada passa' $script:ui.Count 0
Remove-Item (Join-Path $PHONE_INTERFACE 'h.json') -Force

# 10. desligar esvazia tudo
$script:phoneMirrorOn = $true
[IO.File]::WriteAllText($PHONE_MIRROR_ON, '')
Lease; Add-PhoneMirror 'game' '{"type":"game","on":true}' ''
Stop-PhoneMirror
Check 'desligar apaga os marcadores' (([IO.File]::Exists($PHONE_MIRROR_ON)) -or ([IO.File]::Exists($PHONE_MIRROR_LEASE))) $false
Check 'desligar esvazia o cache' $script:phoneMirrorCache.Count 0
Check 'desligar: Send-ToUi não alimenta mais o espelho' $script:phoneMirrorOn $false

Remove-Item $DATA -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$script:failures falha(s)"; exit 1 }
Write-Host "`ntudo certo"
