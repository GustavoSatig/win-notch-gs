# Teste do uso separado por conta: claude-usage-cache.cs (chave da conta, Desktop por organização, junção por conta) e usage.ps1 (Update-Usage de verdade),
# com ~/.claude.json, Claude-Data e uso\ em pastas temporárias e UUIDs falsos. Mais a conversão dos nomes das contas (settings-extra.ps1).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\uso-contas.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$script:failures = 0

function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}

# ----- os tipos do host (os mesmos que o notch compila) e as funções reais do usage.ps1 -----
Add-Type -ReferencedAssemblies System.Web.Extensions -TypeDefinition ([IO.File]::ReadAllText((Join-Path $HOST_DIR 'claude-usage-cache.cs')))
. (Join-Path $HOST_DIR 'settings-extra.ps1')
function Get-HostFunctionText([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $HOST_DIR $file), [ref]$null, [ref]$null)
    $ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text }
}
foreach ($text in (Get-HostFunctionText 'usage.ps1' @('Get-UsageSignature', 'Test-UsageModuleOn', 'Read-UsageCache', 'Read-UsageDesktop', 'Read-UsageFiles', 'Update-Usage'))) { . ([scriptblock]::Create($text)) }

$script:logLines = New-Object System.Collections.Generic.List[string]
function Write-NotchLog([string]$text) { $script:logLines.Add($text) }
function Test-ModuleOn([string]$id) { $true }
$USAGE_MAX_FILES = 8; $USAGE_MAX_CLAUDE = 4; $USAGE_MAX_BYTES = 32KB
$script:usageCacheOk = $true
$script:usageDesktopErr = $null; $script:usageDesktopLogged = 0; $script:usageCacheErr = $null; $script:usageCacheLogged = 0
$script:lastJson = $null
$script:core = New-Object PSObject
Add-Member -InputObject $script:core -MemberType ScriptMethod -Name PostWebMessageAsJson -Value { param($json) $script:lastJson = $json }
function Send-ToUiJson([string]$json, [string]$type, [string]$key = '') { $script:core.PostWebMessageAsJson($json) }   # o window.ps1 de verdade também alimenta o espelho do celular

# UUIDs falsos e as chaves que o Node (statusline.js) calcula para eles
$ORG_A = '00000000-0000-4000-8000-000000000001'; $KEY_A = '11e594f48195'
$ORG_B = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb'; $KEY_B = '642c62760aa5'
$ORG_C = 'cccccccc-1111-4222-8333-000000000003'
$ORG_D = 'dddddddd-1111-4222-8333-000000000004'
$ORG_E = 'eeeeeeee-1111-4222-8333-000000000005'
$ACCOUNT_UUID = '99999999-8888-4777-8666-555555555555'
$EMAIL = 'fulano.secreto@example.com'
$NOW = [DateTimeOffset]::UtcNow
function Ms($minutesAgo) { $NOW.AddMinutes(-$minutesAgo).ToUnixTimeMilliseconds() }
function Iso($minutesAhead) { $NOW.AddMinutes($minutesAhead).UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'") }

# ----- 1. a chave da conta (o mesmo vetor está em notch/claude/testes/statusline.test.js) -----
Check 'chave: vetor fixo A' ([Notch2.ClaudeUsageCache]::AccountKey($ORG_A)) $KEY_A
Check 'chave: vetor fixo B' ([Notch2.ClaudeUsageCache]::AccountKey($ORG_B)) $KEY_B
Check 'chave: maiúsculas e espaços não mudam' ([Notch2.ClaudeUsageCache]::AccountKey("  $($ORG_A.ToUpperInvariant())  ")) $KEY_A
Check 'chave: lixo vira null (texto, vazio, curto, caracteres fora de hex)' @(
    (([Notch2.ClaudeUsageCache]::AccountKey('isto nao e um uuid')) -eq $null), (([Notch2.ClaudeUsageCache]::AccountKey('')) -eq $null),
    (([Notch2.ClaudeUsageCache]::AccountKey('abc')) -eq $null), (([Notch2.ClaudeUsageCache]::AccountKey('zzzzzzzz-1111-4222-8333-bbbbbbbbbbbb')) -eq $null)) @($true, $true, $true, $true)
Check 'chave: IsAccountKey' @([Notch2.ClaudeUsageCache]::IsAccountKey($KEY_A), [Notch2.ClaudeUsageCache]::IsAccountKey('11E594F48195'), [Notch2.ClaudeUsageCache]::IsAccountKey('11e594f4819')) @($true, $false, $false)

# ----- montagem de cada cenário numa pasta temporária -----
$ROOT = Join-Path ([IO.Path]::GetTempPath()) ('notch-uso-contas-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
New-Item -ItemType Directory -Path $ROOT | Out-Null
$script:n = 0
function New-Scenario {
    $script:n++
    $dir = Join-Path $ROOT "c$($script:n)"
    New-Item -ItemType Directory -Path (Join-Path $dir 'uso') | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $dir 'Claude-Data') | Out-Null
    $script:USAGE_DIR = Join-Path $dir 'uso'
    $script:CLAUDE_JSON = Join-Path $dir 'claude.json'
    $script:CLAUDE_DATA_DIR = Join-Path $dir 'Claude-Data'
    $script:logLines.Clear(); $script:lastJson = $null
    $script:usageDesktopLogged = 0; $script:usageDesktopErr = $null; $script:usageCacheLogged = 0; $script:usageCacheErr = $null
}
# ~/.claude.json: conta logada (com e-mail e nome, que não podem aparecer em nada) e, se $five for dado, o cache de uso dela
function Write-ClaudeJson($org, $plan, $five, $week, [int]$fetchedMinutesAgo = 2, $cacheAccount = $ACCOUNT_UUID, [bool]$withAccount = $true) {
    $doc = [ordered]@{}
    if ($withAccount) {
        $doc.oauthAccount = [ordered]@{ accountUuid = $ACCOUNT_UUID; organizationUuid = $org; planDisplayName = $plan; organizationName = "$EMAIL's Organization"; emailAddress = $EMAIL; displayName = 'Fulano Secreto' }
    }
    if ($null -ne $five) {
        $doc.cachedUsageUtilization = [ordered]@{
            accountUuid = $cacheAccount; fetchedAtMs = (Ms $fetchedMinutesAgo)
            utilization = [ordered]@{ five_hour = [ordered]@{ utilization_precise = $five; resets_at = (Iso 120) }; seven_day = [ordered]@{ utilization_precise = $week; resets_at = (Iso 3000) } }
        }
    }
    # como o arquivo real: chaves que só diferem na caixa (C:/x e c:/x), que nenhum parser de hashtable aceita
    $json = ($doc | ConvertTo-Json -Depth 6 -Compress)
    [IO.File]::WriteAllText($script:CLAUDE_JSON, '{"projects":{"C:/x":{"a":1},"c:/x":{"a":2}}' + $(if ($json.Length -gt 2) { ',' + $json.Substring(1) } else { '}' }))
}
# plan-usage-history.json do Desktop numa subpasta; samples = @(@{ org; ago; fh; sd })
function Write-Desktop([string]$folder, $samples) {
    $dir = Join-Path $script:CLAUDE_DATA_DIR $folder
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $list = @()
    foreach ($s in $samples) {
        $item = [ordered]@{ t = (Ms $s.ago); u = [ordered]@{ fh = $s.fh; sd = $s.sd } }
        if ($s.org) { $item.org = $s.org }
        $list += $item
    }
    [IO.File]::WriteAllText((Join-Path $dir 'plan-usage-history.json'), ([ordered]@{ version = 2; samples = $list } | ConvertTo-Json -Depth 6 -Compress))
}
# uso\<fonte>.json da status line
function Write-UsoFile([string]$id, $obj) { [IO.File]::WriteAllText((Join-Path $script:USAGE_DIR "$id.json"), ($obj | ConvertTo-Json -Depth 6 -Compress)) }
function New-StatusFile($key, $plan, $five, [int]$agoMinutes = 5, $backIso = $null) {
    $o = [ordered]@{ versao = 1; fonte = $(if ($key) { "claude-$key" } else { 'claude' }); nome = 'Claude'; atualizado = (Iso (-$agoMinutes)) }
    if ($key) { $o.conta = $key }
    if ($plan) { $o.plano = $plan }
    $o.janelas = @([ordered]@{ id = '5h'; rotulo = '5 h'; uso = $five; volta = $backIso })
    $o
}
# Roda o Update-Usage de verdade e devolve as fontes que iriam para a interface
function Invoke-Usage {
    $script:usageFilesSig = $null; $script:usageKnownStamp = $null; $script:usageKnown = $null; $script:usageSignature = ''
    $script:usageClaudeFiles = @(); $script:usageOtherTexts = @()
    $script:lastJson = $null
    Update-Usage -Force
    if (-not $script:lastJson) { return @() }
    @((($script:lastJson | ConvertFrom-Json).sources))
}
# fonte:via:janela=uso (arquivo da status line não tem "via"; o uso sai do JSON como 44.0, aqui é um número só)
function Brief($sources) { @($sources | ForEach-Object { "$($_.fonte):$(if ($_.via) { $_.via } else { 'statusline' }):$(@($_.janelas | ForEach-Object { '{0}={1}' -f $_.id, ([double]$_.uso).ToString([Globalization.CultureInfo]::InvariantCulture) }) -join '/')" }) }

# ----- 2. Desktop e Claude Code na mesma conta = uma linha só (a mais nova vence, o horário de volta vem do cache) -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 3
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 1; fh = 44; sd = 13 })
$s = @(Invoke-Usage)
Check 'mesma conta: uma fonte só' @($s).Count 1
Check 'mesma conta: id, conta, plano e nome' @($s[0].fonte, $s[0].conta, $s[0].plano, $s[0].nome) @("claude-$KEY_A", $KEY_A, 'Ultra', 'Claude')
Check 'mesma conta: a amostra do Desktop (mais nova) vence' (Brief $s) @("claude-${KEY_A}:desktop:5h=44/semana=13")
Check 'mesma conta: horário de volta herdado do cache da mesma conta' ($s[0].janelas[0].volta -ne $null) $true
# o cache mais novo que o Desktop vence
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 1
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 30; fh = 10; sd = 5 })
Check 'mesma conta: cache mais novo vence o Desktop' (Brief (Invoke-Usage)) @("claude-${KEY_A}:cache:5h=40.5/semana=12.5")

# ----- 3. contas diferentes = duas linhas, cada uma com o seu % -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 3
Write-Desktop 'pasta1' @(@{ org = $ORG_B; ago = 1; fh = 71; sd = 33 })
$s = @(Invoke-Usage)
Check 'contas diferentes: duas fontes, a mais nova primeiro' (Brief $s) @("claude-${KEY_B}:desktop:5h=71/semana=33", "claude-${KEY_A}:cache:5h=40.5/semana=12.5")
Check 'contas diferentes: o plano da conta B é desconhecido (campo ausente), o da A vem do oauthAccount' @(($s[0].plano -eq $null), $s[1].plano) @($true, 'Ultra')
Check 'contas diferentes: a volta da conta A não vai para a B' @(($s[0].janelas[0].volta -eq $null), ($s[1].janelas[0].volta -ne $null)) @($true, $true)

# ----- 4. sem cachedUsageUtilization: a conta sai do oauthAccount mesmo assim -----
New-Scenario
Write-ClaudeJson $ORG_A 'Max 5x' $null $null
Write-UsoFile "claude-$KEY_A" (New-StatusFile $KEY_A 'Max 5x' 22 4)
Write-Desktop 'pasta1' @(@{ org = $ORG_B; ago = 2; fh = 5; sd = 9 })
$s = @(Invoke-Usage)
Check 'sem cache: chave da conta lida do oauthAccount' ([Notch2.ClaudeUsageCache]::CurrentKey) $KEY_A
Check 'sem cache: plano da conta lido do oauthAccount' ([Notch2.ClaudeUsageCache]::CurrentPlan) 'Max 5x'
Check 'sem cache: status line da conta A e Desktop da conta B' (Brief $s) @("claude-${KEY_B}:desktop:5h=5/semana=9", "claude-${KEY_A}:statusline:5h=22")

# ----- 5. uso\claude.json de antes (sem conta) vale para a conta logada -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' $null $null
Write-UsoFile 'claude' (New-StatusFile $null $null 61 6)
$s = @(Invoke-Usage)
Check 'claude.json antigo: vira a conta atual (fonte, conta, plano)' @($s.Count, $s[0].fonte, $s[0].conta, $s[0].plano) @(1, "claude-$KEY_A", $KEY_A, 'Ultra')
Check 'claude.json antigo: leitura preservada' (Brief $s) @("claude-${KEY_A}:statusline:5h=61")
# e com um uso\claude-<A>.json mais novo ao lado, só a mais nova vale (uma conta = uma linha)
Write-UsoFile "claude-$KEY_A" (New-StatusFile $KEY_A 'Ultra' 70 1)
Check 'claude.json antigo + claude-<chave>.json: uma linha, a mais nova' (Brief (Invoke-Usage)) @("claude-${KEY_A}:statusline:5h=70")

# ----- 6. Desktop com duas orgs no mesmo arquivo e em duas subpastas: a última amostra de cada org -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' $null $null
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 50; fh = 10; sd = 10 }, @{ org = $ORG_B; ago = 20; fh = 30; sd = 30 }, @{ org = $ORG_A; ago = 40; fh = 11; sd = 11 }, @{ org = $ORG_B; ago = 25; fh = 99; sd = 99 })
Write-Desktop 'pasta2' @(@{ org = $ORG_A; ago = 5; fh = 55; sd = 12 })
Check 'Desktop: última amostra de cada org, em todas as pastas' (Brief (Invoke-Usage)) @("claude-${KEY_A}:desktop:5h=55/semana=12", "claude-${KEY_B}:desktop:5h=30/semana=30")

# ----- 7. amostra do Desktop sem org vale para a conta logada; sem conta logada fica como "claude" -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' $null $null
Write-Desktop 'pasta1' @(@{ ago = 3; fh = 8; sd = 4 })
Check 'Desktop sem org: conta logada' (Brief (Invoke-Usage)) @("claude-${KEY_A}:desktop:5h=8/semana=4")
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 20 5 2 $ACCOUNT_UUID $false
Write-Desktop 'pasta1' @(@{ ago = 1; fh = 8; sd = 4 })
$s = @(Invoke-Usage)
Check 'sem oauthAccount: nada de chave, fonte "claude" como antes' @($s.Count, $s[0].fonte, ($s[0].conta -eq $null)) @(1, 'claude', $true)
Check 'sem oauthAccount: CurrentKey vazio' ([Notch2.ClaudeUsageCache]::CurrentKey -eq $null) $true

# ----- 8. a volta (e o plano) só se herdam da mesma conta -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' $null $null
Write-UsoFile "claude-$KEY_A" (New-StatusFile $KEY_A 'Ultra' 30 10 (Iso 90))
Write-UsoFile "claude-$KEY_B" (New-StatusFile $KEY_B 'Pro' 15 50 (Iso 40))
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 2; fh = 33; sd = 7 }, @{ org = $ORG_C; ago = 1; fh = 9; sd = 2 })
$s = @(Invoke-Usage)
$byKey = @{}; foreach ($x in $s) { $byKey[$x.fonte] = $x }
Check 'volta: a conta A herda a volta da sua status line' ($byKey["claude-$KEY_A"].janelas[0].volta -ne $null) $true
$keyC = [Notch2.ClaudeUsageCache]::AccountKey($ORG_C)
Check 'volta: a conta C (só Desktop) não herda a volta de nenhuma outra' ($byKey["claude-$keyC"].janelas[0].volta -eq $null) $true
Check 'plano: Desktop na conta A ganha o plano da status line dela' $byKey["claude-$KEY_A"].plano 'Ultra'
Check 'plano: conta B mantém o dela' $byKey["claude-$KEY_B"].plano 'Pro'

# ----- 9. no máximo 4 contas do Claude, sem tirar a vaga das outras fontes -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' $null $null
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 5; fh = 1; sd = 1 }, @{ org = $ORG_B; ago = 4; fh = 2; sd = 2 }, @{ org = $ORG_C; ago = 3; fh = 3; sd = 3 }, @{ org = $ORG_D; ago = 2; fh = 4; sd = 4 }, @{ org = $ORG_E; ago = 1; fh = 5; sd = 5 })
Write-UsoFile 'outra' ([ordered]@{ versao = 1; fonte = 'outra'; nome = 'Outra'; atualizado = (Iso -1); janelas = @([ordered]@{ id = '5h'; rotulo = '5 h'; uso = 50; volta = $null }) })
$s = @(Invoke-Usage)
Check 'limite: 4 contas do Claude + a outra fonte' @($s.Count, @($s | Where-Object { $_.fonte -like 'claude-*' }).Count, $s[-1].fonte) @(5, 4, 'outra')
Check 'limite: ficam as 4 mais novas (a conta A, a mais velha, sai)' (@($s | Where-Object { $_.fonte -like 'claude-*' } | ForEach-Object { [int]$_.janelas[0].uso }) -join '/') '5/4/3/2'

# ----- 10. cache de outra conta (accountUuid diferente do logado) continua descartado; arquivo com conta errada no nome é ignorado -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 77 7 2 '11111111-2222-4333-8444-555555555555'
Write-UsoFile "claude-$KEY_B" (New-StatusFile $KEY_A 'Ultra' 12 3)   # nome da conta B, campo conta da A: inconsistente
Check 'cache de outra conta e arquivo inconsistente: nada do Claude' @(Invoke-Usage).Count 0

# ----- 11. nenhum UUID, e-mail ou nome em lugar nenhum: saída para a interface e log -----
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 3
Write-UsoFile "claude-$KEY_B" (New-StatusFile $KEY_B 'Pro' 15 50 (Iso 40))
Write-Desktop 'pasta1' @(@{ org = $ORG_C; ago = 1; fh = 9; sd = 2 }, @{ org = $ORG_A; ago = 1; fh = 9; sd = 2 })
[void](Invoke-Usage)
$everything = $script:lastJson + "`n" + ($script:logLines -join "`n")
Check 'sem vazamento: nenhum UUID na saída nem no log' ($everything -match '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}') $false
Check 'sem vazamento: nenhum e-mail, nome ou @ na saída nem no log' ($everything -match '@|Fulano|secreto|example\.com') $false
Check 'sem vazamento: o log do Desktop foi escrito (sem valores)' @($script:logLines | Where-Object { $_ -like 'Uso: histórico do Claude Desktop de *' }).Count 1

# ----- 11b. horário no log: de hoje só HH:mm, de outro dia leva a data (dd/MM HH:mm); continua sem valores e sem conta -----
$INV = [Globalization.CultureInfo]::InvariantCulture
$OLD_MINUTES = 2 * 24 * 60
$oldAt = $NOW.AddMinutes(-$OLD_MINUTES).LocalDateTime
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 $OLD_MINUTES
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = $OLD_MINUTES; fh = 44; sd = 13 })
[void](Invoke-Usage)
Check 'log: cache de 2 dias atrás leva a data' @($script:logLines | Where-Object { $_ -like 'Uso: cache do Claude Code de *' }) @('Uso: cache do Claude Code de ' + $oldAt.ToString('dd/MM HH:mm', $INV))
Check 'log: Desktop de 2 dias atrás leva a data' @($script:logLines | Where-Object { $_ -like 'Uso: histórico do Claude Desktop de *' }) @('Uso: histórico do Claude Desktop de ' + $oldAt.ToString('dd/MM HH:mm', $INV))
New-Scenario
Write-ClaudeJson $ORG_A 'Ultra' 40.5 12.5 0
Write-Desktop 'pasta1' @(@{ org = $ORG_A; ago = 0; fh = 44; sd = 13 })
[void](Invoke-Usage)
$todayAt = $NOW.LocalDateTime
Check 'log: cache de hoje só tem HH:mm' @($script:logLines | Where-Object { $_ -like 'Uso: cache do Claude Code de *' }) @('Uso: cache do Claude Code de ' + $todayAt.ToString('HH:mm', $INV))
Check 'log: Desktop de hoje só tem HH:mm' @($script:logLines | Where-Object { $_ -like 'Uso: histórico do Claude Desktop de *' }) @('Uso: histórico do Claude Desktop de ' + $todayAt.ToString('HH:mm', $INV))

# ----- 12. MergeByAccount e KnownByAccount direto: lixo e null não quebram -----
Check 'MergeByAccount com null e lixo devolve vazio' @([Notch2.ClaudeUsageCache]::MergeByAccount($null, $null, $null, 4)).Count 0
Check 'MergeByAccount ignora texto que não é JSON' @([Notch2.ClaudeUsageCache]::MergeByAccount([string[]]@('{quebrado', 'lixo'), '', [string[]]@(), 4)).Count 0
Check 'KnownByAccount com null devolve vazio' ([Notch2.ClaudeUsageCache]::KnownByAccount($null, $null)).Count 0

# ----- 13. nomes das contas (settings-extra.ps1): ida e volta, lixo e limites -----
$ui = '{"usageAccounts":{"' + $KEY_A + '":"  Trabalho  ","' + $KEY_B + '":"Pessoal","ZZZ":"chave inválida","abc":"curta","111111111111":"","222222222222":42,"333333333333":"' + ('x' * 40) + '"}}' | ConvertFrom-Json
$clean = ConvertFrom-UiUsageAccounts $ui
Check 'nomes: chaves válidas ficam (aparado), inválidas e vazias somem, nome longo é cortado em 24' (@($clean.Keys | ForEach-Object { "$_=$($clean[$_])" }) -join '|') ("$KEY_A=Trabalho|333333333333=" + ('x' * 24) + "|$KEY_B=Pessoal")
Check 'nomes: mensagem sem o campo mantém o salvo (null)' ((ConvertFrom-UiUsageAccounts ('{"size":"M"}' | ConvertFrom-Json)) -eq $null) $true
Check 'nomes: campo vazio limpa tudo' @((ConvertFrom-UiUsageAccounts ('{"usageAccounts":{}}' | ConvertFrom-Json)).Count) @(0)
$many = [ordered]@{}; for ($i = 0; $i -lt 12; $i++) { $many[('{0:x12}' -f $i)] = "Conta $i" }
Check 'nomes: no máximo 8' (ConvertTo-UsageAccounts $many).Count 8
Check 'nomes: caracteres de controle saem' ((ConvertTo-UsageAccounts @{ $KEY_A = "Casa`tdo`nGu" })[$KEY_A]) 'CasadoGu'
Check 'nomes: texto e número no lugar do objeto viram vazio' @((ConvertTo-UsageAccounts 'x').Count, (ConvertTo-UsageAccounts 5).Count, (ConvertTo-UsageAccounts $null).Count) @(0, 0, 0)
Check 'nomes: ida e volta para a interface' (ConvertTo-UiUsageAccounts ([ordered]@{ $KEY_A = 'Trabalho' }))[$KEY_A] 'Trabalho'

Remove-Item -Recurse -Force $ROOT -ErrorAction SilentlyContinue
if ($script:failures) { Write-Host "`n$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host "`ntudo certo" -ForegroundColor Green
