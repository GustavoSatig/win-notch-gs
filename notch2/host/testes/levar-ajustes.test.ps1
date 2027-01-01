# Teste de levar os ajustes para outro PC (settings-transfer.ps1): o arquivo exportado não leva segredo (sentinela em cada chave proibida, em chave inventada
# de cada nível e nos outros arquivos da pasta), toda chave de ajuste tem decisão, ida e volta, arquivo de fora com lixo, máquina sem Avell, prévia com token e validade,
# perfis, aplicar e voltar.
# Funções reais do host com o Windows falso; dados numa pasta temporária; nenhuma caixa de arquivo abre (os seletores são trocados).
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\levar-ajustes.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
$HOST_DIR = Split-Path $PSScriptRoot -Parent
$TMP = Join-Path ([IO.Path]::GetTempPath()) ('notch-levar-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
$env:NOTCH_DATA_DIR = Join-Path $TMP 'dados'   # nunca a pasta de dados de verdade
$DATA = $env:NOTCH_DATA_DIR
$ROOT = Join-Path $TMP 'repo\notch2'
$VERSION = '0.9.0'
$null = New-Item -ItemType Directory -Force -Path $DATA, $ROOT
$env:USERNAME = 'Fulana Teste'; $env:USERPROFILE = 'C:\Users\Fulana Teste'   # só neste processo: o nome que não pode sair
$script:failures = 0
$script:logged = New-Object System.Collections.Generic.List[string]
$script:sent = New-Object System.Collections.Generic.List[string]

function Check([string]$name, $actual, $expected) {
    $got = $actual -join ','; $want = $expected -join ','
    if ($got -ceq $want) { Write-Host "ok    $name"; return }
    $at = 0; while ($at -lt $got.Length -and $at -lt $want.Length -and $got[$at] -ceq $want[$at]) { $at++ }
    $from = [math]::Max(0, $at - 80)
    Write-Host "FALHA $name`n      esperado: $($want.Substring([math]::Min($from, $want.Length)) -replace '\s+', ' ' -replace '^(.{300}).*', '$1')`n      veio:     $($got.Substring([math]::Min($from, $got.Length)) -replace '\s+', ' ' -replace '^(.{300}).*', '$1')"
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
foreach ($file in 'config', 'game', 'settings-extra', 'shortcuts', 'settings', 'profiles', 'profiles-auto', 'neko-skins', 'settings-transfer') { . (Join-Path $HOST_DIR "$file.ps1") }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'monitors.ps1') @('ConvertTo-ScreenPlace', 'Add-NotchScreens', 'Save-NotchSection'))) { . $fnBlock }
foreach ($fnBlock in (Import-HostFunctions (Join-Path $HOST_DIR 'apps.ps1') @('Get-PinnedApps', 'Save-PinnedApps'))) { . $fnBlock }
$APPS_FILE = Join-Path $DATA 'apps.json'
$APPS_MAX_PINNED = 24
$MODULE_CAPABILITY = @{ desktop = 'claudeDesktop'; docker = 'docker'; ia = 'aiChat'; trabalho = 'work'; impressora = 'printer' }
function Get-NotchMonitors { @{ key = 'TELA1'; primary = $true } }
function Use-NotchSettings { }
function Update-QueueDispatch { }
function Update-FpsNeed { }
function Update-StartApps { }
function Send-AppList { }
function Test-Capability([string]$name) { $script:caps -contains $name }
$script:GAME_TARGET_READER = { param($appId) @('', '') }
$script:monitor = $null
$win = $null
$script:now = [DateTime]::UtcNow
$script:SETTINGS_FILE_CLOCK = { $script:now }
$script:pickPath = $null
$script:SETTINGS_SAVE_PICKER = { param([string]$name) $script:pickName = $name; $script:pickPath }
$script:SETTINGS_OPEN_PICKER = { $script:pickPath }
function Show-SettingsFileDialog($dialog) { throw 'o teste não pode abrir caixa de arquivo' }

$UTF8 = New-Object System.Text.UTF8Encoding $false
$FILE = Join-Path $TMP 'ajustes.json'
function Set-Machine([bool]$full) {
    $HAS_AVELL = $full
    Set-Variable -Name HAS_AVELL -Value $full -Scope Script
    $script:caps = $(if ($full) { 'dockWindow', 'claudeDesktop', 'docker', 'aiChat', 'work', 'printer' } else { @() })
    $script:startAppIds = @{ 'Meu.App' = 'Meu app'; 'Outro.App' = 'Outro app'; 'Jogo.App' = 'Jogo' }
}
function Open-Notch([string]$text, [string]$pins = '[]') {
    Remove-Item (Join-Path $DATA '*') -Recurse -Force -ErrorAction SilentlyContinue
    [IO.File]::WriteAllText($CONFIG_FILE, $text, $UTF8)
    [IO.File]::WriteAllText($APPS_FILE, $pins, $UTF8)
    $script:noteConfigGood = $null; $script:dockFellBack = $false; $script:gameOn = $false; $script:fullscreen = $false
    $script:settingsImport = $null; $script:settingsFileLast = $null
    $script:logged.Clear(); $script:sent.Clear()
    $script:notchSettings = Get-NotchSettings
    Initialize-Profiles
}
function Send-Action($msg) { $script:sent.Clear(); Invoke-SettingsTransferAction ([pscustomobject]$msg); @($script:sent | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.type -eq 'settingsTransfer' })[-1] }
function Export-File { $script:pickPath = $FILE; Send-Action @{ type = 'settingsExport' } }
function Get-FileText { [IO.File]::ReadAllText($FILE) }
function Open-Text([string]$text) { [IO.File]::WriteAllText($FILE, $text, $UTF8); $script:pickPath = $FILE; Send-Action @{ type = 'settingsImportPick' } }
function Open-Blocks([string]$blocks) { Open-Text ('{ "tipo": "notch-ajustes", "formato": 1, "versao": "0.9.0", "blocos": ' + $blocks + ' }') }
function Get-Saved { [IO.File]::ReadAllText($CONFIG_FILE) | ConvertFrom-Json }
# JSON com as chaves em ordem alfabética: a ordem das chaves não conta
function Get-Sorted($value) {
    if ($value -is [array]) { return '[' + (@($value | ForEach-Object { Get-Sorted $_ }) -join ',') + ']' }
    if (Test-StyleObject $value) { return '{' + (@(Get-SettingsFileNames $value | Sort-Object | ForEach-Object { "$_=" + (Get-Sorted (Get-ExtraProp $value $_)) }) -join ';') + '}' }
    ConvertTo-NoteJson $value
}
function Get-Disk { (Get-Sorted (Get-Saved)) + [IO.File]::ReadAllText($APPS_FILE) }
function Get-Group($r, [string]$id) { @($r.groups | Where-Object { $_.id -ceq $id })[0] }
function Get-Skips($r) { @($r.skipped | ForEach-Object { $_.what }) -join '; ' }

$LOOK = '"tamanho": "G", "modo": "ambos", "variante": { "notch": "neko", "dock": "neko" }, "fino": true, "abrirPainel": "clicar", "som": false, "esconderBarra": true, "fechado": { "hora": false, "sistema": true }, "itens": { "notch": { "ordem": ["time", "neko"], "ligados": { "bell": true } } }, "estilo": { "dockIgual": false, "notch": { "fundo": { "cor": "#112233", "topo": null, "humor": false }, "borda": { "cor": "neutra", "largura": 2 } }, "limiteNaBorda": false }, "visual": { "movimento": "economia", "destaque": "#5EEAD4" }, "neko": { "bicho": "panda", "acessorios": { "cabeca": "gorro" }, "gestos": "nenhum" }'
$DOCK = '"abertos": false, "borda": "topo", "ampliar": true, "menuBandeja": false'
$REST = '"foco": 50, "focoPausa": 12, "silencio": { "focoWindows": false }, "reunioes": false, "filaAuto": false, "usoAoVivo": false, "avisosUso": { "ligado": false, "niveis": [75] }, "rodaVolume": false, "cartaoPrint": false, "modulos": { "agenda": false }, "teclaWin": { "ligado": true, "altTab": true }, "microfone": { "atalho": "pause" }, "atalhoPedido": false, "avisoTeclas": false, "controle": { "ordem": { "som": ["volume", "mic"] }, "escondidos": ["wifi"], "tamanhos": { "volume": 2 } }, "botoes": { "snip": { "tipo": "app", "id": "Meu.App", "nome": "Meu app" } }, "atalhos": [ { "id": "umpasso1", "nome": "Bloquear", "icone": "moon", "passos": [ { "acao": "windows.lock", "valor": null } ] }, { "id": "doispas2", "nome": "Trabalhar", "icone": "code", "passos": [ { "acao": "avell.office" }, { "acao": "app.open", "valor": "Meu.App" } ] } ]'
$GAME = '"modoJogo": { "fecharApps": ["opera"], "encerrarSegundoPlano": ["OneDrive"], "desligarWSL": true, "avellTurbo": true, "pausarFpsComAnticheat": true, "abrirApps": [ { "id": "Jogo.App", "nome": "Jogo", "processos": [] } ] }'
$PINS = '[{"id":"Meu.App","name":"Meu app"},{"id":"Outro.App","name":"Outro app"}]'
$FULL = "{ `"notch`": { $LOOK, `"dock`": { $DOCK }, $REST }, $GAME }"
$EMPTY = '{ "notch": { "modo": "notch" } }'
$ALL = @('aparencia', 'geral', 'teclado', 'central', 'atalhos', 'apps', 'modoJogo')

try {
    Set-Machine $true
    # ---------- 1. Toda chave de ajuste tem decisão ----------
    Open-Notch ("{ `"notch`": { $LOOK, `"dock`": { $DOCK, `"notificacoesMapa`": { `"A`": `"exe:a`" } }, $REST, `"posicao`": { `"x`": 0.3, `"y`": 0.1 }, `"tela`": `"TELA1`" } }")
    $decided = @($PROFILE_KEYS) + @($SETTINGS_FILE_KEYS.Values | ForEach-Object { $_ }) + $SETTINGS_FILE_NEVER + 'dock'
    Check 'toda chave de Get-NotchSettings pode sair ou nunca sai (chave nova: decidir em $SETTINGS_FILE_KEYS ou $SETTINGS_FILE_NEVER)' (@($script:notchSettings.Keys | Where-Object { $decided -cnotcontains $_ }) -join ' ') ''
    Check '... nenhuma nas duas listas' (@($decided | Group-Object | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name }) -join ' ') ''
    $dockDecided = @($PROFILE_DOCK_KEYS) + $SETTINGS_FILE_DOCK_KEY + $SETTINGS_FILE_DOCK_NEVER
    Check '... e as do dock' (@(@($script:notchSettings.dock.Keys) + $DOCK_OPTIONAL_FLAGS | Where-Object { $dockDecided -cnotcontains $_ }) -join ' ') ''
    $noName = New-Object System.Collections.ArrayList
    $slice = Get-ProfileSlice $script:notchSettings
    foreach ($part in @($slice) + @($SETTINGS_FILE_KEYS.Keys | Where-Object { $_ -ne 'atalhos' } | ForEach-Object { Get-SettingsFileSection $script:notchSettings $_ })) {
        foreach ($k in $part.Keys) {
            if ($part[$k] -is [System.Collections.IDictionary] -and $SETTINGS_FILE_WHOLE -cnotcontains $k) { foreach ($sub in $part[$k].Keys) { if (-not $SETTINGS_FILE_NAMES["$k.$sub"]) { [void]$noName.Add("$k.$sub") } } }
            elseif (-not $SETTINGS_FILE_NAMES[$k]) { [void]$noName.Add($k) }
        }
    }
    Check 'toda chave tem nome em português para a prévia' ($noName -join ' ') ''
    $skins = @(Get-ChildItem (Join-Path $HOST_DIR '..\ui\src\lib\neko-skins') -Filter *.ts | ForEach-Object { if ([IO.File]::ReadAllText($_.FullName) -match "(?m)^  id: '([a-z0-9-]+)'") { $matches[1] } } | Sort-Object)
    Check 'bichos embutidos iguais aos da interface' ($skins -join ' ') (@($SETTINGS_FILE_SPECIES | Sort-Object) -join ' ')

    # ---------- 2. Nada de segredo no arquivo ----------
    $S = 'SEGREDO'
    $secretShortcut = '{ "id": "caminho1", "nome": "Com caminho", "icone": "moon", "passos": [ { "acao": "app.open", "valor": "C:\\Users\\Fulana Teste\\SEGREDO.exe" } ] }'
    $slices = "`"tamanho`": `"G`", `"SEGREDOx`": 1, `"celular`": `"SEGREDO`", `"variante`": { `"notch`": `"neko`", `"x`": `"SEGREDO`" }, `"fechado`": { `"hora`": false, `"x`": `"SEGREDO`" }, `"itens`": { `"notch`": { `"ordem`": [`"time`", `"SEGREDO`"], `"ligados`": { `"SEGREDO`": true } }, `"SEGREDO`": {} }, `"estilo`": { `"x`": `"SEGREDO`", `"notch`": { `"fundo`": { `"cor`": `"SEGREDO`", `"x`": `"SEGREDO`" } } }, `"visual`": { `"destaque`": `"SEGREDO`" }, `"neko`": { `"x`": `"SEGREDO`", `"humores`": { `"idle`": { `"cor`": `"SEGREDO`" } }, `"acessorios`": { `"x`": `"SEGREDO`" } }"
    $dirty = @"
{ "SEGREDOraiz": "SEGREDO", "outra": { "token": "SEGREDO" },
  "notch": { $slices, "SEGREDOn": "SEGREDO",
    "celular": { "ligado": true, "token": "SEGREDO" }, "api": { "ligada": true, "chave": "SEGREDO" }, "desktopClique": true, "contasUso": { "0123456789ab": "SEGREDO" },
    "posicao": { "x": 0.123456, "y": 0.2 }, "tela": "SEGREDO", "telas": { "SEGREDO": { "x": 0.123456, "y": 0.2 } },
    "dock": { "menuBandeja": false, "notificacoesMapa": { "SEGREDO": "exe:c:\\segredo.exe" }, "x": "SEGREDO" },
    "avisosUso": { "x": "SEGREDO", "niveis": [75, "SEGREDO"] }, "modulos": { "x": "SEGREDO" }, "teclaWin": { "x": "SEGREDO" }, "microfone": { "atalho": "SEGREDO", "x": "SEGREDO" }, "foco": 50,
    "controle": { "x": "SEGREDO", "ordem": { "SEGREDO": ["a"] }, "escondidos": ["SEGREDO 1"] },
    "botoes": { "snip": { "tipo": "app", "id": "C:\\Users\\Fulana Teste\\SEGREDO.exe", "nome": "App" }, "settings": { "tipo": "app", "id": "Meu.App", "nome": "Meu app", "x": "SEGREDO" }, "SEGREDO": { "tipo": "app", "id": "a", "nome": "b" } },
    "atalhos": [ { "id": "umpasso1", "nome": "Bloquear", "icone": "moon", "x": "SEGREDO", "passos": [ { "acao": "windows.lock", "x": "SEGREDO" } ] }, $secretShortcut ] },
  "modoJogo": { "x": "SEGREDO", "fecharApps": ["opera", "C:\\SEGREDO"], "abrirApps": [ { "id": "\\\\servidor\\SEGREDO", "nome": "Rede" }, { "id": "Jogo.App", "nome": "Jogo", "x": "SEGREDO", "processos": ["SEGREDO"] } ] },
  "perfis": { "ativo": "aaaaaaaa", "padrao": "aaaaaaaa", "x": "SEGREDO", "escolha": { "perfil": "aaaaaaaa", "sinal": "SEGREDO" }, "lista": [
    { "id": "aaaaaaaa", "nome": "Casa", "icone": "home", "x": "SEGREDO", "ajustes": { $slices }, "quando": { "jogo": true, "monitor": { "chave": "SEGREDO", "nome": "SEGREDO" }, "rede": { "id": "SEGREDO", "nome": "SEGREDO" } } },
    { "id": "bbbbbbbb", "nome": "Trabalho", "icone": "briefcase", "ajustes": { $slices }, "quando": { "monitor": "qualquer", "rede": { "id": "SEGREDO", "nome": "SEGREDO" } } } ] } }
"@
    $dirtyPins = '[{"id":"Meu.App","name":"Meu app","x":"SEGREDO"},{"id":"C:\\Users\\Fulana Teste\\SEGREDO.lnk","name":"Pessoal"},{"id":"https://site/?token=SEGREDO","name":"Web"},{"id":"Nav.1","name":"Fulana Teste - Chrome"},{"id":"Nav.2","name":"fulana@empresa.com"}]'
    Open-Notch $dirty $dirtyPins
    foreach ($other in 'agenda.json', 'octoprint.json', 'token.txt', 'importar-volta.json', 'celular\aparelhos.json', 'chat\conversa.json', 'api\chave.txt') {
        $path = Join-Path $DATA $other
        $null = New-Item -ItemType Directory -Force -Path (Split-Path $path -Parent)
        [IO.File]::WriteAllText($path, '{ "x": "SEGREDO" }', $UTF8)
    }
    $r = Export-File
    $text = Get-FileText
    Check 'exportou' @($r.state, $r.file, ($null -eq $r.error), ($script:pickName -match '^notch-ajustes-\d{4}-\d\d-\d\d\.json$')) @('saved', 'ajustes.json', $true, $true)
    Check 'nenhuma sentinela no arquivo' @([regex]::Matches($text, '(?i).{0,40}segredo.{0,20}') | ForEach-Object { $_.Value }) @()
    Check 'nem nome de usuário, caminho, e-mail ou posição' @([regex]::Matches($text, '(?i)fulana|users|:\\\\|\\\\\\\\|https?:|@|0\.123456|servidor') | ForEach-Object { $_.Value }) @()
    foreach ($key in @($SETTINGS_FILE_NEVER) + $SETTINGS_FILE_DOCK_NEVER + 'monitor', 'rede', 'escolha', 'token') { Check "a chave $key não existe no arquivo" ($text -match "`"$key`"") $false }
    $doc = $text | ConvertFrom-Json
    Check 'só a casca e os blocos da lista' @((@($doc.PSObject.Properties.Name) -join ' '), (@($doc.blocos.PSObject.Properties.Name) -join ' ')) @('tipo formato versao blocos', ($ALL -join ' '))
    Check 'o que podia sair saiu' @($doc.blocos.aparencia.ligado, $doc.blocos.aparencia.perfis.Count, $doc.blocos.aparencia.perfis[0].quando.jogo, $doc.blocos.geral.foco, $doc.blocos.geral.dock.menuBandeja, $doc.blocos.central.botoes.settings.id, $doc.blocos.atalhos.atalhos.Count, $doc.blocos.apps.fixados.Count, $doc.blocos.modoJogo.fecharApps[0], $doc.blocos.modoJogo.abrirApps.Count) @('Casa', 2, $true, 50, $false, 'Meu.App', 1, 1, 'opera', 1)
    Check 'Modo Jogo: a pergunta da FACEIT vai no arquivo (sem a chave no PC = ligado)' $doc.blocos.modoJogo.perguntarFaceit $true
    Check 'Modo Jogo: o atalho Ctrl+Alt+J vai no arquivo (sem a chave no PC = ligado)' $doc.blocos.modoJogo.atalho $true
    Check 'o que ficou de fora por ter caminho ou nome pessoal é avisado' @($r.skipped).Count 7
    Check 'o log não leva nome, caminho nem valor' @($script:logged | Where-Object { $_ -match '(?i)segredo|fulana|ajustes\.json|Casa|Meu app' }) @()
    Check 'exportar não muda nada na pasta de dados' ([IO.File]::ReadAllText($CONFIG_FILE) -ceq $dirty) $true

    foreach ($bad in 'D:\Programas\x.exe', 'abre D:\x', 'E:arquivo', '\\servidor\x', 'file:///x', 'http://x/y', 'HTTPS://x', 'a\Users\b', 'x/home/ana/y', 'x fulana teste y', 'ana@casa.com.br') { Check "entrega algo deste PC: $bad" (Test-SettingsFilePrivate $bad) $true }
    foreach ($fine in 'Meu.App', '{6D809377-6AF0-444B-8957-A3773F02200E}\Notepad++\notepad++.exe', 'steam://rungameid/730', 'Microsoft.WindowsTerminal_8wekyb3d8bbwe!App', 'com.squirrel.Discord.Discord', 'Fulanatestes', 'Visual Studio Code') { Check "pode sair: $fine" (Test-SettingsFilePrivate $fine) $false }

    # ---------- 3. Ida e volta ----------
    Open-Notch $FULL $PINS
    $null = Export-File
    $good = Get-FileText
    $origin = Get-Sorted (New-SettingsFile (Get-SettingsFileContext) $VERSION).doc
    $r = Open-Text $good
    Check 'abrir no mesmo PC: nada muda e nada fica de fora' @($r.state, @($r.groups).Count, @($r.groups | ForEach-Object { $_.changes }).Count, @($r.skipped).Count, @($r.groups | Where-Object { $_.on }).Count) @('preview', 7, 0, 0, 0)
    Open-Notch $EMPTY
    $r = Open-Text $good
    Check 'abrir num PC novo: blocos na ordem, Modo Jogo desmarcado' @((@($r.groups | ForEach-Object { $_.id }) -join ' '), (@($r.groups | Where-Object { -not $_.on } | ForEach-Object { $_.id }) -join ' '), $r.version, $r.file, ($r.token -cmatch '^[0-9a-f]{32}\z')) @(($ALL -join ' '), 'modoJogo', '0.9.0', 'ajustes.json', $true)
    Check '... mudanças em português' @((@((Get-Group $r 'aparencia').changes) -ccontains "Tamanho: M $([char]0x2192) G"), (@((Get-Group $r 'aparencia').changes) -ccontains "Modo: só notch $([char]0x2192) os dois"), (@((Get-Group $r 'aparencia').changes) -ccontains 'Estilo: muda'), (@((Get-Group $r 'atalhos').changes) -ccontains 'Atalho novo: Bloquear')) @($true, $true, $true, $true)
    Check 'a prévia não mudou nada' @((Get-Sorted (Get-Saved)), (Test-Path $SETTINGS_UNDO_FILE)) @((Get-Sorted ($EMPTY | ConvertFrom-Json)), $false)
    $token = $r.token
    $r = Send-Action @{ type = 'settingsImportApply'; token = $token; groups = $ALL; turnOn = $false }
    Check 'aplicar tudo' @($r.state, $r.undo, ($null -eq $r.error)) @('done', $true, $true)
    Check '... este PC exporta o mesmo que a origem' (Get-Sorted (New-SettingsFile (Get-SettingsFileContext) $VERSION).doc) $origin
    Check '... gravado no config.json e no apps.json, sem criar perfis' @((Get-Saved).notch.tamanho, (Get-Saved).notch.modo, (Get-Saved).modoJogo.fecharApps[0], ($null -eq (Get-Saved).perfis), @(Get-PinnedApps).Count) @('G', 'ambos', 'opera', $true, 2)
    Check '... e o arquivo não ligou celular, API nem o clique no Claude Desktop' @((Get-Saved).notch.celular.ligado, (Get-Saved).notch.api.ligada, (Get-Saved).notch.desktopClique) @($false, $false, $false)
    Check 'token já usado' (Send-Action @{ type = 'settingsImportApply'; token = $token; groups = $ALL; turnOn = $false }).error 'expired'

    # ---------- 4. Voltar ----------
    $OWN = '{ "notch": { "modo": "dock", "tamanho": "P", "itens": { "dock": { "ordem": ["time"], "ligados": {} } }, "controle": { "escondidos": ["mic"] }, "dock": { "ampliar": true, "notificacoesMapa": { "App.Um": "exe:c:\\um.exe" } }, "celular": { "ligado": true }, "contasUso": { "0123456789ab": "Minha" }, "atalhos": [ { "id": "daqui001", "nome": "Daqui", "icone": "sun", "passos": [ { "acao": "media.next", "valor": null } ] }, { "id": "daqui002", "nome": "bloquear", "icone": "sun", "passos": [ { "acao": "media.next", "valor": null } ] } ] }, "modoJogo": { "fecharApps": ["notepad"], "campoNovo": 1, "abrirApps": [ { "id": "Sumiu.App", "nome": "Sumiu", "processos": [] } ] }, "outra": { "x": 1 } }'
    $OWN_PROFILES = $OWN.TrimEnd('}', ' ') + ' }, "perfis": { "formato": 1, "ativo": "aaaaaaaa", "padrao": "bbbbbbbb", "lista": [ { "id": "aaaaaaaa", "nome": "Casa", "icone": "moon", "ajustes": { "tamanho": "M" }, "quando": { "jogo": false, "monitor": "qualquer", "rede": { "id": "rede1", "nome": "Wi-Fi de casa" } } }, { "id": "bbbbbbbb", "nome": "Trabalho", "icone": "briefcase", "ajustes": { "tamanho": "P" }, "quando": { "jogo": false, "monitor": null, "rede": null } } ] } }'
    $perfisFile = { param([string]$name, [string]$slice, [string]$icon = 'star') "{ `"nome`": `"$name`", `"icone`": `"$icon`", `"ajustes`": { $slice }, `"quando`": { `"jogo`": true } }" }
    $withProfiles = '{ "aparencia": { "ligado": "Noite", "perfis": [ ' + (& $perfisFile 'casa' '"tamanho": "G", "som": false') + ', ' + (& $perfisFile 'Noite' '"tamanho": "G", "modo": "notch", "neko": { "bicho": "robo" }' 'moon') + ' ] }, ' + (($good | ConvertFrom-Json).blocos | ForEach-Object { $b = [ordered]@{}; foreach ($p in $_.PSObject.Properties) { if ($p.Name -ne 'aparencia') { $b[$p.Name] = $p.Value } }; (ConvertTo-NoteJson $b).TrimStart('{') })
    foreach ($case in @(@{ n = 'sem perfis'; own = $OWN; on = $false }, @{ n = 'sem perfis, ligando'; own = $OWN; on = $true }, @{ n = 'com perfis'; own = $OWN_PROFILES; on = $false }, @{ n = 'com perfis, ligando'; own = $OWN_PROFILES; on = $true })) {
        foreach ($blocks in @(($good | ConvertFrom-Json).blocos | ForEach-Object { ConvertTo-NoteJson $_ }), $withProfiles) {
            Open-Notch $case.own $PINS.Replace('Meu.App', 'Sumiu.App')
            Save-NotchSection   # já no formato que o notch grava
            $before = Get-Disk
            $r = Open-Blocks $blocks
            $r = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = $ALL; turnOn = $case.on }
            $changed = (Get-Disk) -cne $before
            $undoText = [IO.File]::ReadAllText($SETTINGS_UNDO_FILE)
            $r2 = Send-Action @{ type = 'settingsImportUndo' }
            Check "aplicar e voltar, $($case.n): o mesmo config.json e apps.json" @($r.state, $changed, $r2.state, $r2.undo, (Get-Disk)) @('done', $true, 'undone', $false, $before)
            Check '... e a cópia não leva celular, API nem contas' ($undoText -match '"(celular|api|contasUso|notificacoesMapa)"') $false
        }
    }
    Check 'voltar sem cópia' @((Send-Action @{ type = 'settingsImportUndo' }).error) @('undo')
    Open-Notch $OWN
    Save-NotchSection
    $r = Open-Text $good
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('teclado'); turnOn = $false }
    $script:notchSettings.foco = 50; $script:notchSettings.celular.ligado = $false; Save-NotchSection
    $null = Send-Action @{ type = 'settingsImportUndo' }
    Check 'voltar só mexe nos blocos importados: o que ele mudou depois (e o celular desligado) fica' @((Get-Saved).notch.teclaWin.ligado, (Get-Saved).notch.foco, (Get-Saved).notch.celular.ligado, (Get-Saved).notch.tamanho) @($false, 50, $false, 'P')

    # ---------- 5. Perfis ----------
    Open-Notch $OWN_PROFILES
    $r = Open-Blocks $withProfiles
    Check 'prévia dos perfis: troca o de mesmo nome, acrescenta o outro e diz qual estava ligado' @((@((Get-Group $r 'aparencia').changes) -join '; '), $r.profile) @('Perfil trocado: casa; Perfil novo: Noite', 'Noite')
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia'); turnOn = $false }
    $p = (Get-Saved).perfis
    Check 'sem ligar: o perfil ligado continua, com os ajustes do arquivo; as condições de monitor e rede daqui ficam' @($p.ativo, $p.lista.Count, $p.lista[0].nome, $p.lista[0].quando.monitor, $p.lista[0].quando.rede.id, $p.lista[0].quando.jogo, (Get-Saved).notch.tamanho, (Get-Saved).notch.som, $p.lista[2].nome) @('aaaaaaaa', 3, 'Casa', 'qualquer', 'rede1', $true, 'G', $false, 'Noite')
    Check '... e não aparece como mudado' (Test-ActiveProfileChanged) $false
    Open-Notch $OWN_PROFILES
    $r = Open-Blocks ('{ "aparencia": { "ligado": "Noite", "perfis": [ ' + (& $perfisFile 'Noite' '"tamanho": "G"') + ' ] } }')
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia'); turnOn = $true }
    $p = (Get-Saved).perfis
    Check 'ligando: o perfil do arquivo vale e o que saiu guardou os ajustes de agora' @(($p.ativo -ceq $p.lista[2].id), (Get-Saved).notch.tamanho, $p.lista[0].ajustes.tamanho, (Test-ActiveProfileChanged)) @($true, 'G', 'P', $false)
    Open-Notch $OWN
    $r = Open-Blocks ('{ "aparencia": { "perfis": [ ' + (& $perfisFile 'Principal' '"tamanho": "G"') + ' ] } }')
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia'); turnOn = $true }
    Check 'sem perfis aqui: o estado de agora vira um perfil, sem repetir nome; sem "ligado" no arquivo nada troca' @((@((Get-Saved).perfis.lista | ForEach-Object { $_.nome }) -join ' '), (Get-Saved).notch.tamanho) @('Anterior Principal', 'P')
    $eight = @(1..8 | ForEach-Object { & $perfisFile "P$_" '"tamanho": "G"' }) -join ', '
    Open-Notch $OWN_PROFILES
    $r = Open-Blocks "{ `"aparencia`": { `"ligado`": `"P8`", `"perfis`": [ $eight ] } }"
    Check 'passou de 8: os últimos ficam de fora, com aviso, e o que não entrou não pode ligar' @((Get-Skips $r), @((Get-Group $r 'aparencia').changes).Count, ($null -eq $r.profile)) @('Perfil P7; Perfil P8', 6, $true)
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia'); turnOn = $true }
    Check '... e gravou 8' @((Get-Saved).perfis.lista.Count, (Get-Saved).perfis.ativo) @(8, 'aaaaaaaa')
    Open-Notch '{ "notch": { "modo": "ambos" } }'
    $script:dockFellBack = $true; $script:notchSettings.modo = 'notch'   # o dock não abriu: Notch só na memória
    $r = Open-Blocks ('{ "aparencia": { "perfis": [ ' + (& $perfisFile 'Noite' '"tamanho": "G"') + ' ] } }')
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia'); turnOn = $false }
    Check '"Os dois" que caiu para Notch na memória não se perde ao acrescentar perfil' @((Get-Saved).notch.modo, (Get-Saved).perfis.lista[0].ajustes.modo, (Get-Saved).perfis.lista[1].ajustes.modo) @('ambos', 'ambos', 'ambos')

    # ---------- 6. Outra máquina: sem Avell, sem os apps, sem os módulos ----------
    Set-Machine $false
    $script:startAppIds = @{ 'Outro.App' = 'Outro' }
    Open-Notch $EMPTY
    $strange = $good.Replace('"panda"', '"dragao"').Replace('"docker": true', '"docker": true')
    $r = Open-Text $strange
    $skips = Get-Skips $r
    foreach ($what in 'Modo Os dois', 'Bicho dragao', 'Módulo Docker', 'Botão Captura: Meu app', 'Passo da Avell no atalho Trabalhar', 'Atalho Trabalhar', 'Fixado Meu app', 'Turbo da Avell', 'Abrir Jogo') { Check "avisa: $what" ($skips -split '; ' -ccontains $what) $true }
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = $ALL; turnOn = $false }
    $saved = Get-Saved
    Check '... e entra só o que serve' @($saved.notch.modo, $saved.notch.neko.bicho, $saved.notch.modulos.docker, ($null -eq $saved.notch.botoes), @($saved.notch.atalhos).Count, (@(Get-PinnedApps | ForEach-Object { $_.name }) -join ' '), $saved.modoJogo.avellTurbo, @($saved.modoJogo.abrirApps).Count) @('notch', 'neko', $true, $true, 1, 'Outro', $false, 0)
    $script:startAppIds['Meu.App'] = 'Meu app'
    Open-Notch $EMPTY
    $r = Open-Text $good
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('atalhos'); turnOn = $false }
    Check 'atalho com passo da Avell entra sem ele' (@((Get-Saved).notch.atalhos[1].passos | ForEach-Object { $_.acao }) -join ' ') 'app.open'
    $null = New-Item -ItemType Directory -Force -Path $NEKO_SKINS_DIR
    [IO.File]::WriteAllText((Join-Path $NEKO_SKINS_DIR 'd.json'), '{ "format": 1, "id": "dragao" }', $UTF8)
    Check 'bicho importado na pasta neko existe' @((Test-SettingsFileSpecies 'dragao'), (Test-SettingsFileSpecies 'grifo')) @($true, $false)
    Set-Machine $true
    Open-Notch $OWN
    $r = Open-Text $good
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('atalhos'); turnOn = $false }
    Check 'atalhos: os daqui ficam, o de mesmo nome troca com o id daqui' (@((Get-Saved).notch.atalhos | ForEach-Object { "$($_.id)=$($_.nome)" }) -join ' ') 'daqui001=Daqui daqui002=Bloquear doispas2=Trabalhar'
    $many = @(1..23 | ForEach-Object { "{`"id`":`"A$_`",`"name`":`"A$_`"}" }) -join ','
    Open-Notch $EMPTY "[$many]"
    $r = Open-Text $good
    Check 'fixados: só até 24' @((@((Get-Group $r 'apps').changes) -join ' '), (Get-Skips $r)) @('Fixado novo: Meu app', 'Fixado Outro app')

    # ---------- 7. Arquivo de fora: a casca ----------
    Open-Notch $EMPTY
    $before = Get-Disk
    foreach ($case in @('', 'format'), @('{', 'format'), @('[]', 'format'), @('"x"', 'format'), @('null', 'format'), @('{}', 'format'), @('{ "tipo": "outro", "formato": 1, "blocos": {} }', 'format'), @('{ "tipo": ["notch-ajustes"], "formato": 1, "blocos": {} }', 'format'),
        @('{ "tipo": "notch-ajustes", "formato": "1", "blocos": {} }', 'format'), @('{ "tipo": "notch-ajustes", "formato": 0, "blocos": {} }', 'format'), @('{ "tipo": "notch-ajustes", "formato": 1, "blocos": [] }', 'format'), @('{ "tipo": "notch-ajustes", "formato": 1 }', 'format'),
        @('{ "tipo": "notch-ajustes", "formato": 2, "blocos": {} }', 'version'), @(('{ "x": ' + ('[' * 3000) + (']' * 3000) + ' }'), 'format')) {
        $r = Open-Text $case[0]
        Check "arquivo '$($case[0] -replace '^(.{60}).*', '$1')': $($case[1])" @($r.state, $r.error, ($null -eq $r.token)) @('error', $case[1], $true)
    }
    [IO.File]::WriteAllBytes($FILE, [byte[]](0x7B, 0xFF, 0xFE, 0x7D)); $script:pickPath = $FILE
    Check 'bytes que não são UTF-8' (Send-Action @{ type = 'settingsImportPick' }).error 'format'
    $pad = { param([int]$size) $head = '{ "tipo": "notch-ajustes", "formato": 1, "blocos": {}, "x": "'; $head + ('a' * ($size - $head.Length - 3)) + '" }' }
    Check '256 KB passa, um byte a mais não' @((Open-Text (& $pad 256KB)).state, (Open-Text (& $pad (256KB + 1))).error) @('preview', 'size')
    $script:pickPath = Join-Path $TMP 'nao-existe.json'
    Check 'arquivo que não abre' (Send-Action @{ type = 'settingsImportPick' }).error 'read'
    Check 'BOM não atrapalha; versão estranha some' @((Open-Text ([char]0xFEFF + '{ "tipo": "notch-ajustes", "formato": 1, "versao": "<b>1", "blocos": {} }')).state, ($null -eq (Open-Text '{ "tipo": "notch-ajustes", "formato": 1, "versao": "<b>1", "blocos": {} }').version -or '' -eq (Open-Text '{ "tipo": "notch-ajustes", "formato": 1, "versao": "<b>1", "blocos": {} }').version)) @('preview', $true)

    # ---------- 8. Arquivo de fora: campo a campo ----------
    $junk = @{
        aparencia = '"x"', '[]', '{}', '{ "ajustes": 1 }', '{ "ajustes": { "tamanho": 3 } }', '{ "ajustes": { "tamanho": "GG" } }', '{ "ajustes": { "modo": "lado" } }', '{ "ajustes": { "som": "nao" } }', '{ "ajustes": { "som": null } }', '{ "ajustes": { "fechado": { "hora": 1 } } }',
            '{ "ajustes": { "dock": { "borda": "lado" } } }', '{ "ajustes": { "dock": 5 } }', '{ "ajustes": { "itens": { "notch": { "ordem": ["time", "time"] } } } }', '{ "ajustes": { "itens": { "dock": { "ligados": { "time": 1 } } } } }', '{ "ajustes": { "estilo": { "notch": { "fundo": { "cor": "red" } } } } }',
            '{ "ajustes": { "visual": { "destaque": "url(x)" } } }', '{ "ajustes": { "neko": { "bicho": "../x" } } }', '{ "ajustes": { "variante": { "notch": "x" } } }', '{ "perfis": {} }', '{ "perfis": [] }', '{ "perfis": [ 1 ] }', '{ "perfis": [ { "nome": "A", "icone": "home" } ] }',
            '{ "perfis": [ { "nome": "A", "icone": "x", "ajustes": {} } ] }', '{ "perfis": [ { "nome": " A", "icone": "home", "ajustes": {} } ] }', '{ "perfis": [ { "nome": "A", "icone": "home", "ajustes": {} }, { "nome": "a", "icone": "home", "ajustes": {} } ] }',
            '{ "perfis": [ { "nome": "A", "icone": "home", "ajustes": {}, "quando": { "jogo": 1 } } ] }', '{ "ligado": "B", "perfis": [ { "nome": "A", "icone": "home", "ajustes": {} } ] }', ('{ "perfis": [ ' + (@(1..9 | ForEach-Object { "{ `"nome`": `"N$_`", `"icone`": `"home`", `"ajustes`": {} }" }) -join ',') + ' ] }')
        geral     = '5', '{ "foco": 4 }', '{ "foco": "25" }', '{ "focoPausa": 31 }', '{ "silencio": true }', '{ "silencio": { "focoWindows": 1 } }', '{ "reunioes": 1 }', '{ "avisosUso": [] }', '{ "avisosUso": { "niveis": [75, 33] } }', '{ "avisosUso": { "niveis": "75" } }', '{ "modulos": { "docker": "sim" } }', '{ "dock": 1 }', '{ "dock": { "menuBandeja": "x" } }', '{ "cartaoPrint": null }'
        teclado   = '{ "teclaWin": { "ligado": 1 } }', '{ "teclaWin": true }', '{ "microfone": { "atalho": "ctrl" } }', '{ "atalhoPedido": {} }'
        central   = '{ "controle": 1 }', '{ "controle": { "escondidos": ["a b"] } }', '{ "controle": { "tamanhos": { "wifi": 3 } } }', '{ "controle": { "ordem": { "A1": ["x"] } } }', '{ "botoes": { "snip": { "tipo": "cmd", "id": "a", "nome": "b" } } }', '{ "botoes": { "snip": "calc.exe" } }'
        atalhos   = '{ "atalhos": {} }', '{ "atalhos": [ 1 ] }', '{ "atalhos": [ { "id": "umpasso1", "nome": "A", "icone": "moon", "passos": [ { "acao": "cmd", "valor": "x" } ] } ] }', ('{ "atalhos": [ ' + (@(10..22 | ForEach-Object { "{ `"id`": `"abcdef$_`", `"nome`": `"N$_`", `"icone`": `"moon`", `"passos`": [ { `"acao`": `"media.next`" } ] }" }) -join ',') + ' ] }')
        apps      = '{}', '{ "fixados": {} }', '{ "fixados": [ "Meu.App" ] }', '{ "fixados": [ { "id": "Meu.App" } ] }', '{ "fixados": [ { "id": "a\u0000b", "nome": "x" } ] }', ('{ "fixados": [ ' + (@(1..25 | ForEach-Object { "{ `"id`": `"A$_`", `"nome`": `"A`" }" }) -join ',') + ' ] }')
        modoJogo  = '{ "fecharApps": "opera" }', '{ "fecharApps": ["a/b"] }', '{ "fecharApps": ["a\n"] }', '{ "desligarWSL": 1 }', '{ "atalho": 1 }', '{ "atalho": "sim" }', '{ "atalho": null }', '{ "perguntarFaceit": "sim" }', '{ "abrirApps": [ "x" ] }', '{ "abrirApps": {} }', ('{ "encerrarSegundoPlano": [ ' + (@(1..51 | ForEach-Object { "`"a$_`"" }) -join ',') + ' ] }')
    }
    foreach ($id in $ALL) {
        $bad = @(foreach ($value in $junk[$id]) {
            $r = Open-Blocks "{ `"$id`": $value, `"teclado2`": 1 }"
            if ($r.state -cne 'preview' -or @($r.groups).Count -or @($r.skipped).Count -ne 1 -or $r.skipped[0].what -cne $SETTINGS_FILE_GROUPS[$id]) { $value }
        })
        Check "lixo em ${id}: cada um dos $(@($junk[$id]).Count) casos recusa o bloco inteiro, com um aviso" ($bad -join ' | ') ''
    }
    Check 'nada disso mudou o PC' (Get-Disk) $before
    $r = Open-Blocks '{ "geral": { "foco": 50, "inventada": 1, "celular": { "ligado": true }, "api": { "ligada": true }, "modulos": { "novo": true, "docker": false }, "dock": { "notificacoesMapa": { "a": "exe:a" }, "novo": 1 } }, "teclado": { "microfone": { "atalho": "x" } }, "celular": { "ligado": true }, "aparencia": { "ajustes": { "tamanho": "P", "posicao": { "x": 0 }, "dock": { "menuBandeja": false }, "neko": { "bicho": "panda" } } } }'
    Check 'chave desconhecida é ignorada; bloco ruim não derruba os outros' @((@($r.groups | ForEach-Object { $_.id }) -join ' '), (Get-Skips $r)) @('aparencia geral', 'Teclado')
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('aparencia', 'geral', 'teclado', 'celular', 'inventado'); turnOn = 'sim' }
    $n = (Get-Saved).notch
    Check '... só entra o que é da lista, e o que não veio fica como estava' @($n.foco, $n.modulos.docker, $n.modulos.agenda, $n.celular.ligado, $n.api.ligada, $n.dock.menuBandeja, ($null -eq $n.dock.notificacoesMapa), $n.tamanho, $n.neko.bicho, $n.neko.gestos, ($null -eq $n.inventada)) @(50, $false, $true, $false, $false, $true, $true, 'P', 'panda', 'todos', $true)
    $r = Open-Blocks ('{ "atalhos": { "atalhos": [ { "id": "umpasso1", "nome": "' + 'Oi' + '", "icone": "moon", "passos": [ { "acao": "app.open", "valor": "' + ('x' * 300) + '" } ] } ] }, "apps": { "fixados": [ { "id": "Nao.Tem", "nome": "' + ('y' * 60) + '\u202e<b>' + ('z' * 16) + '" } ] } }')
    Check 'texto do arquivo chega cortado em 80 e sem caractere invisível' @($r.skipped | Where-Object { $_.what.Length -gt 80 -or $_.what -match '\p{C}' }).Count 0
    $r = Open-Blocks '{ "modoJogo": { "fecharApps": ["steam", "opera"], "abrirApps": [ { "id": "x\\faceitclient.exe", "nome": "FACEIT AC" } ] } }'
    Check 'Modo Jogo: protegido e anti-cheat nunca entram' @((Get-Skips $r), (@((Get-Group $r 'modoJogo').changes) -join '; ')) @('Fechar steam; Abrir FACEIT AC', 'Fechar: entra opera')
    $r = Open-Blocks '{ "modoJogo": { "atalho": false } }'
    Check 'Modo Jogo: atalho desligado no arquivo aparece como mudança (sem a chave no PC = ligado)' (@((Get-Group $r 'modoJogo').changes) -join '; ') "Atalho do Modo Jogo (Ctrl+Alt+J): ligado $([char]0x2192) desligado"
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('modoJogo') }
    Check '... e entra no config.json sem mexer no resto da seção' @((Get-Saved).modoJogo.atalho, (Get-Saved).modoJogo.fecharApps.Count) @($false, 0)
    $r = Open-Blocks '{ "modoJogo": { "atalho": true } }'
    Check '... ligar de novo é mudança e grava true' (@((Get-Group $r 'modoJogo').changes) -join '; ') "Atalho do Modo Jogo (Ctrl+Alt+J): desligado $([char]0x2192) ligado"
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('modoJogo') }
    Check '... gravado' (Get-Saved).modoJogo.atalho $true
    $r = Open-Blocks '{ "modoJogo": { "fecharApps": ["opera"] } }'
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('modoJogo') }
    Check 'arquivo sem a chave atalho não mexe no atalho salvo' (Get-Saved).modoJogo.atalho $true
    $r = Open-Blocks '{ "modoJogo": { "perguntarFaceit": false } }'
    Check 'Modo Jogo: a pergunta da FACEIT desligada no arquivo aparece como mudança' (@((Get-Group $r 'modoJogo').changes) -join '; ') "Perguntar ao abrir a FACEIT: ligado $([char]0x2192) desligado"
    $null = Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @('modoJogo') }
    Check '... e entra no config.json sem mexer no atalho' @((Get-Saved).modoJogo.perguntarFaceit, (Get-Saved).modoJogo.atalho) @($false, $true)

    # ---------- 9. Prévia: token, validade, recusas ----------
    Open-Notch $EMPTY
    $r = Open-Text $good; $old = $r.token
    $r = Open-Text $good
    Check 'arquivo novo, token novo; o velho não vale' @(($r.token -cne $old), (Send-Action @{ type = 'settingsImportApply'; token = $old; groups = $ALL }).error) @($true, 'expired')
    Check 'a tela reabre com a mesma prévia' (Send-Action @{ type = 'settingsTransfer' }).token $r.token
    Check 'sem bloco escolhido' (Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = @() }).error 'empty'
    $script:gameOn = $true
    foreach ($type in 'settingsExport', 'settingsImportPick', 'settingsImportApply', 'settingsImportUndo') { Check "no Modo Jogo: $type recusado" (Send-Action @{ type = $type; token = $r.token; groups = $ALL }).error 'busy' }
    $script:gameOn = $false; $script:fullscreen = $true
    Check 'em tela cheia também' (Send-Action @{ type = 'settingsImportPick' }).error 'busy'
    $script:fullscreen = $false
    $script:now = $script:now.AddMinutes(11)
    Check 'depois de 10 min a prévia não vale' @((Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = $ALL }).error, (Send-Action @{ type = 'settingsTransfer' }).state) @('expired', 'error')
    $script:now = $script:now.AddMinutes(11)
    Check '... e o último erro também some' (Send-Action @{ type = 'settingsTransfer' }).state 'idle'
    $r = Open-Text $good
    Check 'cancelar joga a prévia fora' @((Send-Action @{ type = 'settingsImportCancel' }).state, (Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = $ALL }).error) @('idle', 'expired')
    $script:pickPath = $null; $script:now = $script:now.AddMinutes(11)
    Check 'fechar a caixa sem escolher não muda nada' @((Send-Action @{ type = 'settingsImportPick' }).state, (Send-Action @{ type = 'settingsExport' }).state) @('idle', 'idle')
    $script:pickPath = Join-Path $TMP 'pasta-que-nao-existe\a.json'
    Check 'não deu para salvar' (Send-Action @{ type = 'settingsExport' }).error 'write'
    $r = Open-Text $good
    $null = New-Item -ItemType Directory -Path "$SETTINGS_UNDO_FILE.tmp"   # a cópia de volta não grava
    Check 'sem conseguir guardar a volta, não aplica' @((Send-Action @{ type = 'settingsImportApply'; token = $r.token; groups = $ALL }).error, (Get-Sorted (Get-Saved))) @('write', (Get-Sorted ($EMPTY | ConvertFrom-Json)))
    Check 'até aqui a pasta de dados e o PC deste teste são temporários' $DATA.StartsWith($TMP) $true

    # ---------- 10. Pacote desligado não é "não existe neste PC" ----------
    & {
        . (Join-Path $HOST_DIR 'capabilities.ps1')   # as funções reais, só neste bloco
        foreach ($name in @($CAPABILITY_DETECTORS.Keys)) { $CAPABILITY_DETECTORS[$name] = { $true } }
        Open-Notch '{ "notch": { "modo": "notch", "pacotes": { "trabalho": false } } }'
        Check 'pacote Trabalho desligado: Docker e Trabalho não contam como módulo ausente' @((Get-SettingsFileContext -Import).moduleOff | Where-Object { $_ -in 'docker', 'trabalho' }) @()
        Check '... a capacidade continua falsa' @((Test-Capability 'docker'), (Test-Capability 'work')) @($false, $false)
        $script:capsCache = @{}
        $CAPABILITY_DETECTORS.docker = { $false }
        Check '... e o que a máquina não tem segue ausente, com o pacote desligado ou não' @((Get-SettingsFileContext -Import).moduleOff | Where-Object { $_ -in 'docker', 'trabalho' }) @('docker')
    }
} catch {
    Write-Host "FALHA o teste parou no meio: $_`n$($_.ScriptStackTrace)"; $script:failures++
} finally {
    Remove-Item -LiteralPath $TMP -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:failures) { Write-Host "$($script:failures) falha(s)" -ForegroundColor Red; exit 1 }
Write-Host 'Tudo certo'
exit 0
