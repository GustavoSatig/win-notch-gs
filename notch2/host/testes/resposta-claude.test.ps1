# Teste da resposta aos pedidos do Claude no host (claude.ps1 › Send-PermissionAnswer): as quatro decisões, o motivo ao negar (mensagem),
# o texto livre nas perguntas (livres), tipos errados, texto grande demais, lista de um item só (o PowerShell 5.1 estraga listas de 1)
# e o texto digitado nunca no log. Pasta de respostas temporária: nada toca os dados reais do notch.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\resposta-claude.test.ps1   (Windows PowerShell 5.1)
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-resposta-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $TMP
$script:failures = 0
$script:logs = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Write-NotchLog($msg) { $script:logs.Add([string]$msg) }

# A função vem do claude.ps1 de verdade (pela AST): o arquivo inteiro não carrega fora do host
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR 'claude.ps1'), [ref]$null, [ref]$null)
$def = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Send-PermissionAnswer' }, $true) | Select-Object -First 1
if (-not $def) { throw 'Send-PermissionAnswer não achada em claude.ps1' }
. ([scriptblock]::Create($def.Extent.Text))

$ANSWERS = Join-Path $TMP 'respostas'
$null = New-Item -ItemType Directory -Force -Path $ANSWERS
function Reset-Answers { Get-ChildItem $ANSWERS -File | Remove-Item -Force; $script:logs.Clear() }
function Answer-Raw([string]$id) { $f = Join-Path $ANSWERS "$id.json"; if ([IO.File]::Exists($f)) { [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8) } else { $null } }
function Answer-Json([string]$id) { $raw = Answer-Raw $id; if ($raw) { $raw | ConvertFrom-Json } else { $null } }
function Wrote([string]$id) { [IO.File]::Exists((Join-Path $ANSWERS "$id.json")) }
function Obj($json) { $json | ConvertFrom-Json }

# ---------- 1. As quatro decisões (como sempre) ----------
Reset-Answers
Send-PermissionAnswer 'a-1' 'permitir' $null
Check 'permitir grava só a decisão' @(((Answer-Raw 'a-1').Length -gt 0), (Answer-Json 'a-1').decisao, ((Answer-Json 'a-1').PSObject.Properties.Name -join ',')) @($true, 'permitir', 'decisao')
Send-PermissionAnswer 'a-2' 'negar' $null
Check 'negar sem motivo grava só a decisão' @((Answer-Json 'a-2').decisao, ((Answer-Json 'a-2').PSObject.Properties.Name -join ',')) @('negar', 'decisao')
Send-PermissionAnswer 'a-3' 'terminal' $null
Check 'terminal grava só a decisão' (Answer-Json 'a-3').decisao 'terminal'
Send-PermissionAnswer 'a-4' 'responder' (Obj '{"Qual cor?":"Azul"}')
Check 'responder grava as escolhas e nenhuma lista de texto livre' @((Answer-Json 'a-4').decisao, (Answer-Json 'a-4').respostas.'Qual cor?', ((Answer-Json 'a-4').PSObject.Properties.Name -contains 'livres')) @('responder', 'Azul', $false)
Check 'id fora de ^[\w-]+$ e decisão desconhecida não gravam nada' @((Send-PermissionAnswer '..\x' 'permitir' $null), (Send-PermissionAnswer 'b-1' 'apagar' $null), (Wrote 'b-1')) @($null, $null, $false)
Reset-Answers
Send-PermissionAnswer 'a-5' 'responder' $null
Send-PermissionAnswer 'a-6' 'responder' (Obj '{}')
Check 'responder sem escolhas não grava' @((Wrote 'a-5'), (Wrote 'a-6')) @($false, $false)

# ---------- 2. Motivo ao negar ----------
Reset-Answers
$motivo = "Acrescente ABACAXI no título,`ne use ç, ã e `"aspas`" <tag> & 'x'"
Send-PermissionAnswer 'm-1' 'negar' $null $motivo
Check 'negar com motivo: o texto volta idêntico (acento, quebra de linha, aspas, < > &)' @((Answer-Json 'm-1').decisao, ((Answer-Json 'm-1').mensagem -ceq $motivo)) @('negar', $true)
Send-PermissionAnswer 'm-2' 'negar' $null ('x' * 2000)
Check 'motivo de 2000 caracteres passa' (Answer-Json 'm-2').mensagem.Length 2000
Reset-Answers
foreach ($ruim in @('', '   ', "`n`t ", ('x' * 2001), 42, $true, @('a'), @{ a = 1 })) { Send-PermissionAnswer 'm-3' 'negar' $null $ruim }
Check 'motivo vazio, só espaços, com 2001, número, booleano, lista ou tabela não grava nada' @((Wrote 'm-3')) @($false)
foreach ($dec in 'permitir', 'terminal') { Send-PermissionAnswer 'm-4' $dec $null 'texto' }
Send-PermissionAnswer 'm-4' 'responder' (Obj '{"Q":"A"}') 'texto'
Check 'motivo só vale com negar (permitir, terminal e responder recusam)' @((Wrote 'm-4')) @($false)

# ---------- 3. Texto livre nas perguntas ----------
Reset-Answers
# a mensagem da interface chega por ConvertFrom-Json (é por aí que o notch2.ps1 monta $msg): lista de um item só
$msg = '{"type":"permission","id":"l-1","decision":"responder","answers":{"Qual cor?":"nenhuma, use ROXO\nsim","Extras?":"X"},"free":["Qual cor?"]}' | ConvertFrom-Json
Send-PermissionAnswer $msg.id $msg.decision $msg.answers $msg.message $msg.free
$raw = Answer-Raw 'l-1'
Check 'livres de UM item sai como lista no arquivo (["..."]), não como texto' ($raw -match '"livres":\["Qual cor\?"\]') $true
Check 'o texto livre chega inteiro, a outra pergunta segue só com o rótulo' @((Answer-Json 'l-1').respostas.'Qual cor?', (Answer-Json 'l-1').respostas.'Extras?') @("nenhuma, use ROXO`nsim", 'X')
$msg2 = '{"id":"l-2","decision":"responder","answers":{"A":"um","B":"dois","C":"opção"},"free":["A","B"]}' | ConvertFrom-Json
Send-PermissionAnswer $msg2.id $msg2.decision $msg2.answers $msg2.message $msg2.free
Check 'livres de dois itens' @((Answer-Json 'l-2').livres -join '|') @('A|B')
$msg3 = '{"id":"l-3","decision":"responder","answers":{"A":"um"}}' | ConvertFrom-Json
Send-PermissionAnswer $msg3.id $msg3.decision $msg3.answers $msg3.message $msg3.free
Check 'sem free não há livres no arquivo' @((Wrote 'l-3'), ((Answer-Raw 'l-3') -match 'livres')) @($true, $false)

Reset-Answers
$escolhas = Obj '{"A":"texto","B":"rotulo"}'
$ruins = @(
    @{ id = 'l-4'; free = @('Nao existe') },
    @{ id = 'l-5'; free = @('A', 'A') },
    @{ id = 'l-6'; free = @(7) },
    @{ id = 'l-7'; free = @($null) }
)
foreach ($r in $ruins) { Send-PermissionAnswer $r.id 'responder' $escolhas $null $r.free }
Check 'free com pergunta que não existe, repetida, número ou nulo não grava' @((Wrote 'l-4'), (Wrote 'l-5'), (Wrote 'l-6'), (Wrote 'l-7')) @($false, $false, $false, $false)
Send-PermissionAnswer 'l-8' 'responder' (Obj '{"A":"   ","B":"x"}') $null @('A')
Send-PermissionAnswer 'l-9' 'responder' (Obj ('{"A":"' + ('y' * 2001) + '","B":"x"}')) $null @('A')
Check 'resposta livre vazia ou com 2001 não grava' @((Wrote 'l-8'), (Wrote 'l-9')) @($false, $false)
Send-PermissionAnswer 'l-10' 'responder' (Obj ('{"A":"' + ('y' * 2000) + '","B":"x"}')) $null @('A')
Check 'resposta livre de 2000 passa' (Answer-Json 'l-10').respostas.A.Length 2000
foreach ($dec in 'negar', 'permitir', 'terminal') { Send-PermissionAnswer 'l-11' $dec $null $null @('A') }
Check 'free fora do responder não grava (negar, permitir, terminal)' @((Wrote 'l-11')) @($false)

# ---------- 4. O texto digitado nunca vai para o log ----------
Reset-Answers
$segredo = 'SEGREDO-DIGITADO-123'
Send-PermissionAnswer 's-1' 'negar' $null $segredo
Send-PermissionAnswer 's-2' 'negar' $null ($segredo * 400)                       # grande demais: recusado, e o log não repete o texto
Send-PermissionAnswer 's-3' 'responder' (Obj ('{"A":"' + $segredo + '"}')) $null @('Nao existe')
Check 'o log não tem o texto digitado (aceito nem recusado)' @(($script:logs -join "`n") -match $segredo) @($false)
Check 'as recusas ficam no log, sem o texto' @($script:logs.Count -ge 2) @($true)

# ---------- 4b. "Sempre" (always) ----------
Reset-Answers
$m = '{"type":"permission","id":"s-10","decision":"permitir","always":true}' | ConvertFrom-Json
Send-PermissionAnswer $m.id $m.decision $m.answers $m.message $m.free $m.always
Check 'permitir com always true grava sempre: true (e só isso: nenhuma regra passa pelo host)' @((Answer-Json 's-10').decisao, (Answer-Json 's-10').sempre, ((Answer-Raw 's-10') -match 'regra|rules|updatedPermissions')) @('permitir', $true, $false)
Send-PermissionAnswer 's-11' 'permitir' $null $null $null $null
Check 'sem always o arquivo não tem a chave sempre' @((Wrote 's-11'), ((Answer-Raw 's-11') -match 'sempre')) @($true, $false)
foreach ($ruim in @($false, 'true', 1, 'sim', @($true), @{ a = 1 })) { Send-PermissionAnswer 's-12' 'permitir' $null $null $null $ruim }
Check 'always que não é o booleano true (false, texto, número, lista, tabela) não grava nada' @((Wrote 's-12')) @($false)
foreach ($dec in 'negar', 'terminal') { Send-PermissionAnswer 's-13' $dec $null $null $null $true }
Send-PermissionAnswer 's-13' 'responder' (Obj '{"Q":"A"}') $null $null $true
Check 'always só vale com permitir (negar, terminal e responder recusam)' @((Wrote 's-13')) @($false)
Check 'a recusa de always fica no log' @(($script:logs -join "`n") -match 'sempre inválido') @($true)

# ---------- 5. A fiação ----------
$notch2 = [IO.File]::ReadAllText((Join-Path $HOST_DIR 'notch2.ps1'))
Check 'notch2.ps1 passa message, free e always para o Send-PermissionAnswer' ($notch2 -match 'Send-PermissionAnswer \$msg\.id \$msg\.decision \$msg\.answers \$msg\.message \$msg\.free \$msg\.always') $true

Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$script:failures falha(s)." -ForegroundColor Red; exit 1 }
Write-Host "`nTudo certo." -ForegroundColor Green
