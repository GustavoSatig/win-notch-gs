# Teste dos Perfis (guardar e trocar): a gravação segura do config.json, a fatia do perfil (ida e volta de cada chave, nada vaza entre perfis, globais intactas),
# criar, trocar, renomear, apagar e voltar como estava, salvamento atrasado recusado, "Os dois" que caiu para Notch na memória, lixo no arquivo,
# volta para a versão 0.9.0 e o JSON que chega à interface (profundidade 5).
# Funções reais do host (config.ps1, settings*.ps1, monitors.ps1, profiles*.ps1) com o Windows falso; o config.json fica numa pasta temporária.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\perfis.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-perfis-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'   # nunca a pasta de dados de verdade
$DATA = $env:NOTCH_DATA_DIR
$ROOT = Join-Path $TMP 'repo\notch2'           # sem notch-config.json ao lado: nada a copiar na carga
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[string]
$script:applied = 0

function Check([string]$name, $actual, $expected) {
    $got = $actual -join ','; $want = $expected -join ','
    if ($got -ceq $want) { Write-Host "ok    $name"; return }
    # texto grande (ajustes inteiros): só o trecho onde começa a diferença
    $at = 0; while ($at -lt $got.Length -and $at -lt $want.Length -and $got[$at] -ceq $want[$at]) { $at++ }
    $from = [math]::Max(0, $at - 80)
    Write-Host "FALHA $name`n      esperado: $($want.Substring([math]::Min($from, $want.Length)) -replace '^(.{300}).*', '$1' -replace '\s+', ' ')`n      veio:     $($got.Substring([math]::Min($from, $got.Length)) -replace '^(.{300}).*', '$1' -replace '\s+', ' ')"
    $script:failures++
}
function Import-HostFunctions([string]$file, [string[]]$names) {
    $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null)
    $texts = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $names -contains $n.Name }, $true) | ForEach-Object { $_.Extent.Text })
    if ($texts.Count -ne $names.Count) { throw "Funções não achadas em $file ($($names -join ', '))" }
    $texts | ForEach-Object { [scriptblock]::Create($_) }
}

# ----- o host, com o Windows falso -----
function Write-NotchLog($msg) { $script:logged.Add([string]$msg) }
function Send-ToUi($obj) { $script:sent.Add((ConvertTo-Json $obj -Compress -Depth 5)) }   # mesma profundidade do window.ps1
. (Join-Path $HOST_DIR 'config.ps1')
. (Join-Path $HOST_DIR 'settings-extra.ps1')
. (Join-Path $HOST_DIR 'shortcuts.ps1')
. (Join-Path $HOST_DIR 'settings.ps1')
. (Join-Path $HOST_DIR 'phone-settings.ps1')
. (Join-Path $HOST_DIR 'profiles.ps1')
. (Join-Path $HOST_DIR 'profiles-auto.ps1')
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens', 'Save-NotchSection'))) { . $fnBlock }
function Get-NotchMonitors { @{ key = 'TELA1'; primary = $true; internal = $true } }
function Use-NotchSettings { $script:applied++ }
function Update-QueueDispatch { }
$script:monitor = $null
# Trocar sozinho (testes\perfis-auto.test.ps1): aqui sem rede, sem timer e sem vigia de verdade
$script:AUTO_NETWORKS = { @{ list = @() } }
$script:AUTO_NETWATCH = { New-Object psobject | Add-Member -MemberType ScriptMethod -Name Dispose -Value { } -PassThru }
$script:AUTO_TIMER = { New-Object psobject -Property @{ IsEnabled = $false; Interval = $null } | Add-Member -MemberType ScriptMethod -Name Start -Value { $this.IsEnabled = $true } -PassThru | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.IsEnabled = $false } -PassThru }
$script:dockFellBack = $false

$UTF8 = New-Object System.Text.UTF8Encoding $false
function Set-ConfigText([string]$text) { [IO.File]::WriteAllText($CONFIG_FILE, $text, $UTF8) }
function Get-ConfigText { [IO.File]::ReadAllText($CONFIG_FILE) }
function Get-Saved { Get-ConfigText | ConvertFrom-Json }
function Get-Text($value) { ConvertTo-NoteJson $value }
# Abre o notch com este config.json (o que o notch2.ps1 faz antes de desenhar). $null = sem arquivo
function Open-Notch($text) {
    Remove-Item "$CONFIG_FILE*" -Force -ErrorAction SilentlyContinue
    if ($null -ne $text) { Set-ConfigText $text }
    $script:noteConfigGood = $null; $script:dockFellBack = $false; $script:logged.Clear(); $script:sent.Clear()
    $script:notchSettings = Get-NotchSettings
    Initialize-Profiles
    Select-BootProfile
}
function Get-Sent([string]$type) { @($script:sent | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.type -eq $type }) }
function Send-Action($msg) { $script:sent.Clear(); Invoke-ProfileAction ([pscustomobject]$msg); @(Get-Sent 'profiles')[-1] }
# Como a interface: recebe o notchConfig, muda e devolve o conjunto inteiro
function Get-UiConfig { $script:sent.Clear(); Send-NotchSettings; $ui = @(Get-Sent 'notchConfig')[0]; $ui.type = 'notchConfigSave'; $ui }

# Cada chave do perfil fora do padrão (e válida)
$OTHER = @'
{ "tamanho": "G", "modo": "dock", "variante": { "notch": "neko", "dock": "neko" }, "fino": true, "abrirPainel": "clicar", "som": false, "esconderBarra": true,
  "fechado": { "mascote": false, "hora": false, "segundos": false, "musica": false, "limite": false, "sistema": true, "fila": false, "fps": false, "uso": false, "agentes": false, "bateria": false },
  "itens": { "notch": { "ordem": ["time", "neko"], "ligados": { "bell": true } }, "ambos": { "dock": { "ordem": [], "ligados": { "desktop": true } } } },
  "estilo": { "dockIgual": false, "notch": { "fundo": { "cor": "#112233", "topo": null, "humor": false }, "borda": { "ligada": false, "cor": "neutra", "largura": 2 }, "brilho": { "ligado": false, "cor": "#445566", "forca": "forte" } }, "dock": {}, "limiteNaBorda": false },
  "visual": { "movimento": "economia", "abas": "texto", "destaque": "#5EEAD4", "vidro": "forte" },
  "neko": { "brilho": false, "humores": { "working": { "ligado": false, "cor": "#ABCDEF", "brilho": true } }, "bicho": "coelho", "acessorios": { "cabeca": "flor" }, "gestos": "nenhum" },
  "dock": { "abertos": false, "reservar": false, "reservarNeko": true, "status": false, "data": false, "miniaturas": false, "notificacoes": false, "abertosPrimeiro": false, "bandeja": true, "esconderBarra": false, "borda": "topo", "esconderSozinho": true, "ampliar": true } }
'@ | ConvertFrom-Json
# Chaves globais fora do padrão
$GLOBALS = '"foco": 50, "desktopClique": true, "reunioes": false, "filaAuto": false, "usoAoVivo": false, "avisosUso": { "ligado": false, "niveis": [75] }, "contasUso": { "0123456789ab": "Trabalho" }, "avisoTeclas": false, "atalhoPedido": false, "cartaoPrint": false, "teclaWin": { "ligado": true }, "microfone": { "atalho": "pause" }, "modulos": { "docker": false }, "pacotes": { "jogos": false }, "celular": { "ligado": true, "verTela": true }, "api": { "ligada": true }, "atalhos": [ { "id": "umpasso1", "nome": "Bloquear", "icone": "moon", "passos": [ { "acao": "windows.lock" } ] } ], "controle": { "escondidos": ["wifi"] }, "botoes": { "snip": { "tipo": "app", "id": "Meu.App", "nome": "Meu app" } }, "posicao": { "x": 0.3, "y": 0.1, "flutuante": true }, "telas": { "TELA1": { "x": 0.3, "y": 0.1, "flutuante": true } }, "tela": "TELA1"'
$GLOBAL_CONFIG = '{ "notch": { "modo": "notch", "dock": { "menuBandeja": false, "notificacoesMapa": { "App.Um": "exe:c:\\um.exe" } }, ' + $GLOBALS + ' }, "modoJogo": { "fecharApps": ["opera"] }, "outra": { "x": 1 } }'
# Só o que não é de perfil, em texto
function Get-GlobalText($settings) {
    $rest = [ordered]@{}
    foreach ($entry in @($settings.GetEnumerator() | Sort-Object Key)) { if ($PROFILE_KEYS -cnotcontains $entry.Key -and $entry.Key -cne 'dock') { $rest[$entry.Key] = $entry.Value } }
    $rest['dock.menuBandeja'] = $settings.dock.menuBandeja
    $rest['dock.notificacoesMapa'] = $settings.dock.notificacoesMapa
    Get-Text $rest
}

try {
    # ---------- 1. Gravação do config.json ----------
    Open-Notch $null
    Save-NoteConfigSection 'notch' ([ordered]@{ x = 1 })
    Check 'gravar sem arquivo cria o config.json, sem deixar .tmp' @((Get-Saved).notch.x, (Test-Path "$CONFIG_FILE.tmp")) @(1, $false)
    Save-NoteConfigSections ([ordered]@{ perfis = [ordered]@{ a = 'ação' }; modoJogo = [ordered]@{ b = @('um') } })
    Check 'várias seções numa gravação, as outras ficam' @((Get-Saved).notch.x, (Get-Saved).perfis.a, (Get-Saved).modoJogo.b[0]) @(1, 'ação', 'um')
    Check 'UTF-8 sem BOM' ([IO.File]::ReadAllBytes($CONFIG_FILE)[0]) 123
    Save-NoteConfigSections ([ordered]@{ perfis = $null })
    Check 'seção com $null sai do arquivo' (@((Get-Saved).PSObject.Properties.Name) -join ' ') 'notch modoJogo'

    $half = '{ "notch": { "tamanho": "G" }, "modoJogo": { "fecharApps": ["op'
    Set-ConfigText $half
    $script:logged.Clear()
    Save-NoteConfigSection 'notch' ([ordered]@{ x = 2 })
    Check 'arquivo estragado com o notch aberto: cópia em .ilegivel' ([IO.File]::ReadAllText("$CONFIG_FILE.ilegivel")) $half
    Check '... e as outras seções voltam da última leitura boa' @((Get-Saved).notch.x, (Get-Saved).modoJogo.b[0]) @(2, 'um')
    Check '... com uma linha no log' (@($script:logged | Where-Object { $_ -like '*ilegível*' }).Count) 1
    foreach ($bad in '', '   ', '[1]', '"texto"', "`0`0`0`0") {
        Open-Notch $bad
        Save-NoteConfigSection 'notch' ([ordered]@{ x = 3 })
        Check "conteúdo '$($bad.Replace("`0", '\0'))' na abertura: preservado e regravado" @([IO.File]::ReadAllText("$CONFIG_FILE.ilegivel"), (Get-Saved).notch.x) @($bad, 3)
    }
    Open-Notch '{ "notch": { "tamanho": "G" }, "modoJogo": { "a": 1 } }'
    [IO.File]::WriteAllText("$CONFIG_FILE.tmp", '{ "notch": { "tam', $UTF8)
    Check 'gravação interrompida (.tmp pela metade): vale o config.json inteiro' (Get-NotchSettings).tamanho 'G'
    Save-NoteConfigSection 'notch' ([ordered]@{ tamanho = 'P' })
    Check '... e a gravação seguinte passa por cima do .tmp' @((Get-Saved).notch.tamanho, (Get-Saved).modoJogo.a, (Test-Path "$CONFIG_FILE.tmp")) @('P', 1, $false)

    $reader = [IO.File]::Open($CONFIG_FILE, 'Open', 'Read', 'ReadWrite')   # como o Get-Content de outro script: impede a troca, não a gravação
    try { Save-NoteConfigSection 'notch' ([ordered]@{ tamanho = 'M' }) } finally { $reader.Dispose() }
    Check 'outro programa lendo na hora: grava assim mesmo' @((Get-Saved).notch.tamanho, (Get-Saved).modoJogo.a, (Test-Path "$CONFIG_FILE.tmp")) @('M', 1, $false)
    $before = Get-ConfigText
    $script:logged.Clear()
    $holder = [IO.File]::Open($CONFIG_FILE, 'Open', 'ReadWrite', 'None')
    try { Save-NoteConfigSection 'notch' ([ordered]@{ tamanho = 'G' }) } finally { $holder.Dispose() }
    Check 'arquivo preso (nem lê): não grava por cima, não cria .ilegivel e avisa no log' @((Get-ConfigText), (Test-Path "$CONFIG_FILE.ilegivel"), $script:logged.Count) @($before, $false, 1)

    # ---------- 2. Quem já usa, sem perfil ----------
    $legacy = '{ "notch": { "exibicao": "dinamico", "esconderBarra": true, "tamanho": "G", "dock": { "apps": true, "onde": "sempre", "abertos": true } }, "modoJogo": { "fecharApps": ["opera"] } }'
    Open-Notch $legacy
    Check 'config de antes dos modos: a primeira abertura não grava nada' (Get-ConfigText) $legacy
    Check '... e os ajustes valem' @($script:notchSettings.tamanho, $script:notchSettings.modo, $script:notchSettings.variante.dock, $script:notchSettings.dock.esconderBarra) @('G', 'dock', 'neko', $true)
    $ui = Get-UiConfig
    Check 'sem perfil: notchConfig com profile vazio' $ui.profile ''
    $ui.size = 'P'
    Save-NotchSettings $ui
    Check 'sem perfil: salvar não cria a seção perfis e mantém as outras' (@((Get-Saved).PSObject.Properties.Name) -join ' ') 'notch modoJogo'
    Check '... e grava o ajuste' @((Get-Saved).notch.tamanho, (Get-Saved).notch.modo) @('P', 'dock')
    Check '... sem mandar profiles' @(Get-Sent 'profiles').Count 0
    $r = Send-Action @{ type = 'profiles' }
    Check 'sem perfil: profiles vazio' @($r.active, $r.changed, $r.max, ($null -eq $r.error), ($r.items -is [array]), @($r.items).Count) @('', $false, 8, $true, $true, 0)
    Check 'sem perfil: aplicar, renomear, apagar e voltar dizem missing' @(
        (Send-Action @{ type = 'profileApply'; id = 'aaaaaaaa' }).error, (Send-Action @{ type = 'profileRename'; id = 'aaaaaaaa'; name = 'X'; icon = 'home' }).error,
        (Send-Action @{ type = 'profileDelete'; id = 'aaaaaaaa' }).error, (Send-Action @{ type = 'profileRestore' }).error) @('missing', 'missing', 'missing', 'missing')

    # ---------- 3. A fatia ----------
    Open-Notch $null
    $plain = $script:notchSettings
    $plainSlice = Get-ProfileSlice $plain
    $otherSlice = ConvertTo-ProfileSlice $OTHER
    Check 'fatia: todas as chaves do perfil, e só elas' (@($plainSlice.Keys) -join ' ') ((@($PROFILE_KEYS) + 'dock') -join ' ')
    Check 'fatia: todas as opções do dock, sem menuBandeja nem o mapa' (@($plainSlice.dock.Keys) -join ' ') ($PROFILE_DOCK_KEYS -join ' ')
    Check 'fatia: guarda o vazio (itens {}, esconderSozinho e ampliar false)' @($plainSlice.itens.Count, $plainSlice.dock.esconderSozinho, $plainSlice.dock.ampliar) @(0, $false, $false)
    foreach ($k in $PROFILE_KEYS) { Check "ida e volta de ${k}: difere do padrão, vale ao juntar e volta" @(((Get-Text $plainSlice[$k]) -cne (Get-Text $otherSlice[$k])), (Get-Text (Get-ProfileSlice (Merge-ProfileSlice $plain @{ $k = $OTHER.$k }))[$k]), (Get-Text (Get-ProfileSlice (Merge-ProfileSlice (Merge-ProfileSlice $plain @{ $k = $OTHER.$k }) $plainSlice)))) @($true, (Get-Text $otherSlice[$k]), (Get-Text $plainSlice)) }
    foreach ($k in $PROFILE_DOCK_KEYS) { Check "ida e volta de dock.$k" @(($plainSlice.dock[$k] -cne $otherSlice.dock[$k]), (Get-ProfileSlice (Merge-ProfileSlice $plain @{ dock = @{ $k = $OTHER.dock.$k } })).dock[$k], (Test-ProfileChanged (Merge-ProfileSlice $plain @{ dock = @{ $k = $OTHER.dock.$k } }) $plainSlice)) @($true, $otherSlice.dock[$k], $true) }
    Check 'juntar a fatia inteira e lê-la de volta dá a mesma' (Get-Text (Get-ProfileSlice (Merge-ProfileSlice $plain $OTHER))) (Get-Text $otherSlice)
    Check 'juntar não mexe nos ajustes de origem' (Get-Text (Get-ProfileSlice $plain)) (Get-Text $plainSlice)
    Check 'chave ausente mantém o valor de agora' (Get-ProfileSlice (Merge-ProfileSlice (Merge-ProfileSlice $plain $OTHER) @{ tamanho = 'P' })).som $false
    $junk = '{ "tamanho": 3, "modo": "lado", "variante": "x", "fino": "sim", "abrirPainel": true, "fechado": [1], "itens": "x", "estilo": 5, "visual": null, "neko": "x", "esconderBarra": 1, "som": "nao", "dock": { "abertos": "x", "borda": "lado" }, "celular": { "ligado": true }, "inventada": 1 }' | ConvertFrom-Json
    Check 'lixo na fatia: nada vale e nada muda' (Get-Text (Merge-ProfileSlice $plain $junk)) (Get-Text $plain)

    # ---------- 4. Criar ----------
    Open-Notch $GLOBAL_CONFIG
    $globalsBefore = Get-GlobalText $script:notchSettings
    foreach ($bad in '', '   ', ('x' * 25), "a`tb", $null, 5) { Check "nome inválido ('$bad') é recusado" @((Send-Action @{ type = 'profileCreate'; name = $bad; icon = 'home' }).error, ($null -eq $script:profiles)) @('name', $true) }
    $r = Send-Action @{ type = 'profileCreate'; name = ' Trabalho '; icon = 'briefcase' }
    $saved = Get-Saved
    Check 'criar o primeiro: guarda o estado atual como Principal e liga o novo' @((@($r.items | ForEach-Object { $_.name }) -join '/'), ($r.active -ceq $r.items[1].id), $r.changed, ($null -eq $r.error)) @('Principal/Trabalho', $true, $false, $true)
    Check 'padrão = Principal; ícone e modo de cada um' @($r.items[0].fallback, $r.items[1].fallback, $r.items[1].icon, $r.items[0].layout) @($true, $false, 'briefcase', 'notch')
    Check 'arquivo: perfis ao lado de notch, com formato, e as outras seções' @((@($saved.PSObject.Properties.Name) -join ' '), $saved.perfis.formato, $saved.perfis.ativo, $saved.perfis.padrao, @($saved.perfis.lista).Count) @('notch modoJogo outra perfis', 1, $r.items[1].id, $r.items[0].id, 2)
    Check 'arquivo: sem escolha (parte 3) e condições vazias' @([bool]$saved.perfis.PSObject.Properties['escolha'], $saved.perfis.lista[0].quando.jogo, ($null -eq $saved.perfis.lista[0].quando.monitor), ($null -eq $saved.perfis.lista[0].quando.rede)) @($false, $false, $true, $true)
    Check 'notchConfig leva o id do ligado' @(Get-Sent 'notchConfig')[-1].profile $r.active
    Check 'id: 8 letras minúsculas ou números' ($r.active -cmatch '^[a-z0-9]{8}$') $true
    $main = $r.items[0].id; $work = $r.items[1].id
    Check 'nome repetido (outra caixa) é recusado' (Send-Action @{ type = 'profileCreate'; name = 'TRABALHO'; icon = 'home' }).error 'name'

    # ---------- 5. Mudar, trocar, voltar ----------
    $ui = Get-UiConfig
    $script:sent.Clear()
    $ui.size = 'G'
    Save-NotchSettings $ui
    Check 'mexeu num ajuste: changed vai uma vez, e a cópia salva não muda' @(@(Get-Sent 'profiles').Count, @(Get-Sent 'profiles')[0].changed, (Get-Saved).perfis.lista[1].ajustes.tamanho, (Get-Saved).notch.tamanho) @(1, $true, 'M', 'G')
    $script:sent.Clear(); $ui.sound = $false
    Save-NotchSettings $ui
    Check 'outro ajuste: continua mudado, não manda de novo' @(Get-Sent 'profiles').Count 0
    $r = Send-Action @{ type = 'profileRestore' }
    Check 'voltar como estava ao ligar' @($r.changed, $script:notchSettings.tamanho, $script:notchSettings.som, (Get-Saved).notch.tamanho) @($false, 'M', $true, 'M')
    # Trabalho com tudo diferente (a interface não manda o mapa nem a posição)
    $script:notchSettings = Merge-ProfileSlice $script:notchSettings $OTHER
    Complete-NotchSettingsSave
    $workSlice = Get-Text (Get-ProfileSlice $script:notchSettings)
    $script:applied = 0
    $r = Send-Action @{ type = 'profileApply'; id = $main }
    Check 'trocar: aplica uma vez, uma resposta' @($script:applied, @(Get-Sent 'profiles').Count, $r.active, $r.changed) @(1, 1, $main, $false)
    Check '... nada do Trabalho vaza no Principal' (Get-Text (Get-ProfileSlice $script:notchSettings)) (Get-Text $plainSlice)
    Check '... itens, esconderSozinho e ampliar somem dos ajustes, como sempre' @($script:notchSettings.Contains('itens'), $script:notchSettings.dock.Contains('esconderSozinho'), $script:notchSettings.dock.Contains('ampliar')) @($false, $false, $false)
    Check '... e as globais ficam iguais' (Get-GlobalText $script:notchSettings) $globalsBefore
    Check '... os pacotes (do note, não do perfil) não mudam ao trocar' @($script:notchSettings.pacotes.jogos, $script:notchSettings.pacotes.trabalho, (Get-Saved).notch.pacotes.jogos, ($PROFILE_KEYS -ccontains 'pacotes')) @($false, $true, $false, $false)
    Check '... inclusive no arquivo' @((Get-Saved).notch.celular.ligado, (Get-Saved).notch.dock.menuBandeja, (Get-Saved).notch.dock.notificacoesMapa.'App.Um', (Get-Saved).modoJogo.fecharApps[0]) @($true, $false, 'exe:c:\um.exe', 'opera')
    Check '... e quem saiu guardou como estava' (Get-Text (ConvertTo-ProfileSlice (Get-Saved).perfis.lista[1].ajustes)) $workSlice
    $r = Send-Action @{ type = 'profileApply'; id = $work }
    Check 'desfazer (aplicar o anterior): tudo volta' @((Get-Text (Get-ProfileSlice $script:notchSettings)), (Get-GlobalText $script:notchSettings), $r.items[1].layout) @($workSlice, $globalsBefore, 'dock')
    $before = Get-ConfigText; $script:applied = 0
    $r = Send-Action @{ type = 'profileApply'; id = $work }
    Check 'aplicar o que já está ligado: só responde' @($r.active, $script:applied, (Get-ConfigText)) @($work, 0, $before)
    Check 'aplicar id que não existe' @((Send-Action @{ type = 'profileApply'; id = 'zzzzzzzz' }).error, (Get-ConfigText)) @('missing', $before)

    # Reabrir: o arquivo dá o mesmo estado, e mudado sobrevive
    $script:notchSettings.som = $true; Complete-NotchSettingsSave
    $text = Get-ConfigText
    Open-Notch $text
    $r = Send-Action @{ type = 'profiles' }
    Check 'reabrir: mesmo perfil, ainda mudado, sem gravar' @($r.active, $r.changed, (Get-ConfigText)) @($work, $true, $text)
    [void](Send-Action @{ type = 'profileRestore' })
    Check '... e voltar como estava funciona depois do reinício' (Get-Text (Get-ProfileSlice $script:notchSettings)) $workSlice

    # ---------- 6. Salvamento atrasado ----------
    $late = Get-UiConfig   # profile = Trabalho
    $late.size = 'P'
    [void](Send-Action @{ type = 'profileApply'; id = $main })
    $before = Get-ConfigText; $script:sent.Clear()
    Save-NotchSettings $late
    Check 'salvamento do perfil antigo depois da troca: não grava e reenvia notchConfig' @((Get-ConfigText), $script:notchSettings.tamanho, @(Get-Sent 'notchConfig').Count, @(Get-Sent 'notchConfig')[0].profile) @($before, 'M', 1, $main)
    $late.PSObject.Properties.Remove('profile')
    Save-NotchSettings $late
    Check 'sem o campo profile (interface antiga): salva como hoje' $script:notchSettings.tamanho 'P'
    [void](Send-Action @{ type = 'profileRestore' })
    $none = Get-UiConfig; $none.profile = ''; $none.size = 'P'
    Save-NotchSettings $none
    Check 'profile vazio com perfil ligado (mandado antes de criar o primeiro): recusado' $script:notchSettings.tamanho 'M'

    # Celular: cai no perfil ligado
    $script:sent.Clear()
    Merge-PhoneSettings ('{ "thin": true }' | ConvertFrom-Json)
    Check 'mudança pelo celular: vale e marca o perfil como mudado' @($script:notchSettings.fino, @(Get-Sent 'profiles')[0].changed, @(Get-Sent 'profiles')[0].active) @($true, $true, $main)
    [void](Send-Action @{ type = 'profileRestore' })

    # ---------- 7. Criar com ajustes, renomear, limite, apagar ----------
    $ui = Get-UiConfig; $ui.size = 'G'; $ui.sound = $false; $ui.phone.enabled = $false; $ui.modules.docker = $true
    $r = Send-Action @{ type = 'profileCreate'; name = 'Principal 2'; icon = 'foguete'; settings = $ui }
    $third = $r.active
    Check 'criar com settings: só as chaves do perfil valem' @($script:notchSettings.tamanho, $script:notchSettings.som, (Get-GlobalText $script:notchSettings)) @('G', $false, $globalsBefore)
    $odd = Get-UiConfig; $odd.focusMinutes = 'abc'
    $r = Send-Action @{ type = 'profileCreate'; name = 'Torto'; icon = 'home'; settings = $odd }
    Check 'criar com settings que não convertem: fica como está agora' @(@($r.items).Count, $script:notchSettings.tamanho, $script:notchSettings.foco) @(4, 'G', 50)
    [void](Send-Action @{ type = 'profileDelete'; id = $r.active })
    [void](Send-Action @{ type = 'profileApply'; id = $third })
    $r = Send-Action @{ type = 'profiles' }
    Check 'ícone fora da lista vira star' $r.items[2].icon 'star'
    $r = Send-Action @{ type = 'profileRename'; id = $third; name = 'Casa'; icon = 'moon' }
    Check 'renomear' @($r.items[2].name, $r.items[2].icon, (Get-Saved).perfis.lista[2].nome) @('Casa', 'moon', 'Casa')
    Check 'renomear só a caixa do próprio nome pode; para o de outro não; id errado' @((Send-Action @{ type = 'profileRename'; id = $third; name = 'CASA'; icon = 'moon' }).items[2].name, (Send-Action @{ type = 'profileRename'; id = $third; name = 'trabalho'; icon = 'moon' }).error, (Send-Action @{ type = 'profileRename'; id = 'zzzzzzzz'; name = 'Y'; icon = 'moon' }).error) @('CASA', 'name', 'missing')
    foreach ($i in 4..8) { $r = Send-Action @{ type = 'profileCreate'; name = "P$i"; icon = 'home' } }
    Check 'oito perfis cabem; o nono não' @(@($r.items).Count, (Send-Action @{ type = 'profileCreate'; name = 'P9'; icon = 'home' }).error, @((Get-Saved).perfis.lista).Count) @(8, 'limit', 8)
    foreach ($i in 0..4) { $r = Send-Action @{ type = 'profileDelete'; id = @($r.items | Where-Object { $_.name -like 'P?' })[0].id } }
    Check 'apagar o ligado troca para o padrão' @($r.active, $script:notchSettings.tamanho, (@($r.items | ForEach-Object { $_.name }) -join '/')) @($main, 'M', 'Principal/Trabalho/CASA')
    $applied = $script:applied
    $r = Send-Action @{ type = 'profileDelete'; id = $third }
    Check 'apagar um desligado não reaplica nada' @($script:applied, @($r.items).Count, $r.active) @($applied, 2, $main)
    $r = Send-Action @{ type = 'profileDelete'; id = $main }
    Check 'apagar o padrão, que era o ligado: o primeiro que sobra assume os dois' @($r.active, $r.items[0].fallback, @($r.items).Count, (Get-Text (Get-ProfileSlice $script:notchSettings))) @($work, $true, 1, $workSlice)
    $now = Get-Text $script:notchSettings
    $r = Send-Action @{ type = 'profileDelete'; id = $work }
    Check 'apagar o último: a seção sai, os ajustes ficam e o notchConfig volta sem perfil' @((@((Get-Saved).PSObject.Properties.Name) -join ' '), (Get-Text $script:notchSettings), @(Get-Sent 'notchConfig')[-1].profile, $r.active, @($r.items).Count) @('notch modoJogo outra', $now, '', '', 0)
    $r = Send-Action @{ type = 'profileCreate'; name = 'principal'; icon = 'home' }
    Check 'primeiro perfil chamado Principal: o estado de antes vira Anterior' (@($r.items | ForEach-Object { $_.name }) -join '/') 'Anterior/principal'
    Check 'log: nunca o nome' (@($script:logged | Where-Object { $_ -match 'Casa|Trabalho|Principal|Anterior' }).Count) 0

    # ---------- 8. "Os dois" que caiu para Notch na memória ----------
    Open-Notch '{ "notch": { "modo": "ambos" } }'
    [void](Send-Action @{ type = 'profileCreate'; name = 'B'; icon = 'home' })
    $first = $script:profiles.lista[0].id; $second = $script:profiles.ativo
    $script:notchSettings.modo = 'notch'; $script:dockFellBack = $true   # Reset-DockBothToNotch
    $r = Send-Action @{ type = 'profiles' }
    Check 'dock que não abriu: não conta como mudado, e o modo do perfil é Os dois' @($r.changed, $r.items[1].layout) @($false, 'both')
    [void](Send-Action @{ type = 'profileApply'; id = $first })
    Check '... quem sai guarda ambos; quem entra tenta de novo' @((Find-Profile $script:profiles $second).ajustes.modo, $script:notchSettings.modo, $script:dockFellBack, (Get-Saved).notch.modo) @('ambos', 'ambos', $false, 'ambos')

    # ---------- 9. Lixo no arquivo ----------
    $slice = '"ajustes": { "tamanho": "G" }'
    $list = @(
        '{ "id": "aaaaaaaa", "nome": "Um", "icone": "home", ' + $slice + ' }'
        '{ "id": "AAAAAAAB", "nome": "Id com maiúscula", ' + $slice + ' }'
        '{ "id": "aaaaaaaa", "nome": "Id repetido", ' + $slice + ' }'
        '{ "id": "bbbbbbbb", "nome": "UM", ' + $slice + ' }'
        '{ "id": "cccccccc", "nome": "", ' + $slice + ' }'
        '{ "id": "dddddddd", "nome": "Sem ajustes" }'
        '5'
        'null'
        '"x"'
        '{ "id": "eeeeeeee", "nome": "Dois", "icone": "x", ' + $slice + ', "quando": { "jogo": "sim", "monitor": "este", "rede": { "id": 5 } } }'
        '{ "id": "ffffffff", "nome": "Três", ' + $slice + ', "quando": { "jogo": true, "monitor": { "chave": "TELA|2", "nome": "Dell" }, "rede": { "id": "{guid}", "nome": "Casa" } } }'
        '{ "id": "gggggggg", "nome": "Quatro", ' + $slice + ', "quando": { "monitor": "qualquer" } }'
    ) -join ','
    Open-Notch ('{ "notch": { "tamanho": "M" }, "perfis": { "ativo": "naoexist", "padrao": 7, "lista": [' + $list + '], "escolha": { "perfil": "sumiu123", "sinal": "x" } } }')
    $r = Send-Action @{ type = 'profiles' }
    Check 'perfil inválido sai; ativo e padrão que não existem viram o primeiro' @((@($r.items | ForEach-Object { $_.id }) -join '/'), $r.active, $r.items[0].fallback, $script:profiles.Contains('escolha')) @('aaaaaaaa/eeeeeeee/ffffffff/gggggggg', 'aaaaaaaa', $true, $false)
    $w = $r.items[1].when
    Check 'condição inválida vira vazia' @($w.game, ($null -eq $w.monitor), ($null -eq $w.network)) @($false, $true, $true)
    $w = $r.items[2].when
    Check 'JSON a profundidade 5: condições chegam inteiras' @($w.game, $w.monitor.key, $w.monitor.name, $w.network.key, $w.network.name, $r.items[3].when.monitor) @($true, 'TELA|2', 'Dell', '{guid}', 'Casa', 'any')
    $raw = $script:sent[-1]
    Check '... sem texto de objeto cortado nem {} no lugar de null' @($raw.Contains('System.'), $raw.Contains('{}'), $raw.Contains('@{')) @($false, $false, $false)
    [void](Send-Action @{ type = 'profileApply'; id = 'ffffffff' })
    Check '... e as condições voltam para o arquivo' @((Get-Saved).perfis.lista[2].quando.monitor.chave, (Get-Saved).perfis.lista[2].quando.rede.id, (Get-Saved).perfis.lista[3].quando.monitor) @('TELA|2', '{guid}', 'qualquer')
    foreach ($bad in '"x"', '[]', '5', 'null', '{}', '{ "lista": "x" }', '{ "lista": [] }', '{ "lista": { "id": 1 } }') {
        Open-Notch ('{ "notch": { "tamanho": "G" }, "perfis": ' + $bad + ' }')
        Check "perfis = ${bad}: sem perfil, ajustes valem" @(($null -eq $script:profiles), $script:notchSettings.tamanho, (Send-Action @{ type = 'profiles' }).active) @($true, 'G', '')
    }
    $many = (1..12 | ForEach-Object { '{ "id": "perfil' + $_.ToString('00') + '", "nome": "N' + $_ + '", ' + $slice + ' }' }) -join ','
    Open-Notch ('{ "perfis": { "lista": [' + $many + '] } }')
    Check 'mais de oito no arquivo: ficam os oito primeiros' @($script:profiles.lista.Count, $script:profiles.lista[7].id) @(8, 'perfil08')
    Open-Notch ('{ "perfis": { "ativo": "perfil01", "lista": [{ "id": "perfil01", "nome": "A", ' + $slice + ' }], "escolha": { "perfil": "perfil01", "sinal": "s" } } }')
    Check 'um perfil só, com escolha' @($script:profiles.lista.Count, $script:profiles.escolha.sinal) @(1, 's')

    # ---------- 10. Volta para a 0.9.0 e de novo para cá ----------
    Open-Notch $GLOBAL_CONFIG
    [void](Send-Action @{ type = 'profileCreate'; name = 'Trabalho'; icon = 'briefcase' })
    $perfis = Get-Text (Get-Saved).perfis
    # O Save-NoteConfigSection da 0.9.0: regrava notch e mantém as seções que não conhece
    $configRoot = [ordered]@{}
    foreach ($p in (Get-Saved).PSObject.Properties) { $configRoot[$p.Name] = $p.Value }
    $script:notchSettings.tamanho = 'P'
    $configRoot['notch'] = $script:notchSettings
    [IO.File]::WriteAllText($CONFIG_FILE, (ConvertTo-NoteJson $configRoot) + "`n", $UTF8)
    Open-Notch (Get-ConfigText)
    $r = Send-Action @{ type = 'profiles' }
    Check '0.9.0 regravou notch: perfis inteiros, e o ligado aparece mudado' @((Get-Text (Get-Saved).perfis), @($r.items).Count, $r.changed) @($perfis, 2, $true)

    # ---------- 11. Encaixe da parte 3 ----------
    $target = $script:profiles.lista[0].id; $script:applied = 0; $script:sent.Clear()
    Check 'trocar na abertura (-Boot): grava, mas não aplica nem manda nada' @((Switch-NotchProfile $target 'monitor' -Boot), $script:applied, $script:sent.Count, (Get-Saved).perfis.ativo) @($true, 0, 0, $target)
    Check 'um valor só sai da troca (nada vaza das funções chamadas)' @(Switch-NotchProfile $script:profiles.lista[1].id 'manual').Count 1
    $before = Get-ConfigText; $script:sent.Clear()
    Sync-ProfileAuto; Stop-ProfileAuto
    Check 'sem condição em nenhum perfil, trocar sozinho não faz nada' @($PROFILE_AUTO_READY, $script:sent.Count, (Get-ConfigText)) @($true, 0, $before)
    $watch = [Diagnostics.Stopwatch]::StartNew()
    foreach ($i in 1..20) { [void](Test-ActiveProfileChanged) }
    Write-Host ('      conferir "mudado": {0:n1} ms por salvamento' -f ($watch.Elapsed.TotalMilliseconds / 20))
} catch {
    Write-Host "FALHA o teste parou no meio: $_`n$($_.ScriptStackTrace)"; $script:failures++
} finally {
    Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo' -ForegroundColor Green
exit 0
