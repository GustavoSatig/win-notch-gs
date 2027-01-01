# ---------- LEVAR OS AJUSTES PARA OUTRO PC ----------
# Salva os ajustes num arquivo .json e abre esse arquivo em outro PC, com prévia e volta (plano: docs/planos/perfis.md §6; contrato: CONTRATOS.md §2.2).
# Arquivo: { tipo = "notch-ajustes"; formato = 1; versao; blocos = { aparencia; geral; teclado; central; atalhos; apps; modoJogo } }.
# O que sai é uma lista fechada, chave por chave ($SETTINGS_FILE_KEYS e as chaves do perfil): o que não está nela não existe para o exportador.
#   Nunca sai: $SETTINGS_FILE_NEVER, o mapa de notificações do dock, as condições de monitor e rede dos perfis e qualquer arquivo além do config.json e do apps.json.
# Importar: o arquivo vem de fora. Só as chaves da lista são lidas, cada uma pelo conversor do config.json; bloco com valor que o conversor mudaria é recusado inteiro.
#   A prévia vive na memória, com um token por arquivo e 10 min de validade. Antes de aplicar, importar-volta.json guarda como estava o que vai mudar.
# Log: blocos e contagens, nunca nome, caminho ou valor.
# Usa:       $script:notchSettings, $FOCUS_RANGE, $BREAK_RANGE, $CLOSED_ITEMS, Complete-NotchSettingsSave (settings.ps1); conversões de settings-extra.ps1; ConvertTo-ShortcutList e Test-ShortcutSteps (shortcuts.ps1);
#            $script:profiles, $PROFILE_*, ConvertTo-Profile*, Get-ProfileSlice, Merge-ProfileSlice, New-ProfileId, Send-Profiles (profiles.ps1); Set-ProfileChoice (profiles-auto.ps1);
#            Read-NoteConfig, Save-NoteConfigSections, ConvertTo-NoteJson (config.ps1); Save-GameConfig, Test-Protected, Test-GameOpenBlocked, $GAME_OPEN_* (game.ps1); Update-FpsNeed (fps.ps1);
#            Get-PinnedApps, Save-PinnedApps, Send-AppList, Update-StartApps, $script:startAppIds, $APPS_MAX_PINNED (apps.ps1 e dock.ps1); Update-Dock (dock.ps1); Get-NekoSkinsJson (neko-skins.ps1);
#            Test-Capability, Test-PackHides, $MODULE_CAPABILITY (capabilities.ps1); $HAS_AVELL (device.ps1); $script:dockFellBack (dock-window.ps1); $script:gameOn, $script:fullscreen, $win, $VERSION, Write-NotchLog (notch2.ps1); Send-ToUi (window.ps1)
# Expõe:     $SETTINGS_TRANSFER_READY, Invoke-SettingsTransferAction
# Mensagens: settingsTransfer, settingsExport, settingsImportPick, settingsImportApply, settingsImportCancel, settingsImportUndo (da interface); settingsTransfer (para a interface)

$SETTINGS_TRANSFER_READY  = $true               # capacidade settingsTransfer (capabilities.ps1)
$SETTINGS_FILE_KIND       = 'notch-ajustes'
$SETTINGS_FILE_FORMAT     = 1
$SETTINGS_FILE_MAX_BYTES  = 256KB
$SETTINGS_FILE_TEXT_MAX   = 80                  # todo texto mostrado na prévia
$SETTINGS_IMPORT_TTL_MIN  = 10                  # validade da prévia e do último resultado, em minutos
$SETTINGS_UNDO_FILE       = Join-Path $DATA 'importar-volta.json'
$SETTINGS_UNDO_KIND       = 'notch-volta'

# Blocos, na ordem da prévia
$SETTINGS_FILE_GROUPS = [ordered]@{ aparencia = 'Aparência e perfis'; geral = 'Geral'; teclado = 'Teclado'; central = 'Central'; atalhos = 'Atalhos'; apps = 'Apps fixados'; modoJogo = 'Modo Jogo' }
# Chaves da seção notch de cada bloco. Aparência = as chaves do perfil ($PROFILE_KEYS e $PROFILE_DOCK_KEYS). Chave nova de ajuste: decidir aqui (o teste cobra)
$SETTINGS_FILE_KEYS = [ordered]@{
    geral   = @('foco', 'focoPausa', 'silencio', 'reunioes', 'filaAuto', 'usoAoVivo', 'avisosUso', 'modulos', 'rodaVolume', 'cartaoPrint')   # e dock.menuBandeja
    teclado = @('teclaWin', 'microfone', 'atalhoPedido', 'avisoTeclas')
    central = @('controle', 'botoes')
    atalhos = @('atalhos')
}
$SETTINGS_FILE_NEVER      = 'celular', 'api', 'desktopClique', 'contasUso', 'posicao', 'tela', 'telas', 'pacotes'   # pacotes descreve a máquina
$SETTINGS_FILE_DOCK_KEY   = 'menuBandeja'        # a chave do dock que é global e sai (bloco geral)
$SETTINGS_FILE_DOCK_NEVER = 'notificacoesMapa', 'abasNavegador'   # global e de privacidade: o arquivo de levar ajustes não liga isso em outro PC
$SETTINGS_FILE_SPECIES    = 'neko', 'neko-retro', 'panda', 'raposa', 'robo'   # bichos embutidos (ui\src\lib\neko-skins); os importados vêm da pasta neko\

# Nomes para a prévia: caminho da chave -> texto
$SETTINGS_FILE_NAMES = @{
    'tamanho' = 'Tamanho'; 'modo' = 'Modo'; 'variante.notch' = 'Notch em repouso'; 'variante.dock' = 'Dock em repouso'; 'fino' = 'Modo fino'; 'abrirPainel' = 'Abrir o painel'
    'esconderBarra' = 'Esconder a barra do Windows (notch)'; 'som' = 'Som do Claude'; 'estilo' = 'Estilo'; 'neko' = 'Neko'; 'itens' = 'Itens e ordem'
    'fechado.mascote' = 'Neko na faixa'; 'fechado.hora' = 'Hora'; 'fechado.segundos' = 'Segundos'; 'fechado.musica' = 'Música'; 'fechado.limite' = 'Limite do Claude'; 'fechado.sistema' = 'CPU e RAM'
    'fechado.fila' = 'Fila'; 'fechado.fps' = 'FPS'; 'fechado.uso' = 'Uso da IA na faixa'; 'fechado.agentes' = 'Agentes'; 'fechado.bateria' = 'Bateria'
    'visual.movimento' = 'Movimento'; 'visual.abas' = 'Abas'; 'visual.destaque' = 'Cor de destaque'; 'visual.vidro' = 'Vidro'
    'dock.abertos' = 'Apps abertos'; 'dock.reservar' = 'Reservar espaço'; 'dock.reservarNeko' = 'Reservar espaço (Neko)'; 'dock.status' = 'Ícones de status'; 'dock.data' = 'Data'
    'dock.miniaturas' = 'Miniaturas das janelas'; 'dock.notificacoes' = 'Notificações do Windows'; 'dock.abertosPrimeiro' = 'Abertos primeiro'; 'dock.bandeja' = 'Ícones da bandeja'
    'dock.esconderBarra' = 'Esconder a barra do Windows (dock)'; 'dock.borda' = 'Lugar do dock'; 'dock.esconderSozinho' = 'Esconder sozinho'; 'dock.ampliar' = 'Ícones que crescem'; 'dock.menuBandeja' = 'Menu da bandeja'
    'foco' = 'Foco (minutos)'; 'focoPausa' = 'Pausa do foco (minutos)'; 'silencio.focoWindows' = 'Seguir o Foco do Windows'; 'reunioes' = 'Avisar reuniões'; 'filaAuto' = 'Oferecer a fila ao terminar'; 'usoAoVivo' = 'Consultar o uso sozinho'; 'rodaVolume' = 'Roda do mouse no volume'; 'cartaoPrint' = 'Cartão do print'
    'avisosUso.ligado' = 'Avisar quando o uso subir'; 'avisosUso.niveis' = 'Níveis de aviso do uso'
    'modulos.claude' = 'Módulo Claude'; 'modulos.desktop' = 'Módulo Claude Desktop'; 'modulos.midia' = 'Módulo Mídia'; 'modulos.agenda' = 'Módulo Agenda'; 'modulos.apps' = 'Módulo Apps'
    'modulos.acessorios' = 'Módulo Acessórios'; 'modulos.docker' = 'Módulo Docker'; 'modulos.agentes' = 'Módulo Agentes'; 'modulos.uso' = 'Módulo Uso da IA'; 'modulos.fila' = 'Módulo Fila'
    'modulos.ia' = 'Módulo Chat de IA'; 'modulos.trabalho' = 'Módulo Trabalho'; 'modulos.impressora' = 'Módulo Impressora 3D'
    'teclaWin.ligado' = 'Tecla Win no notch'; 'teclaWin.pesquisar' = 'Win+S'; 'teclaWin.avisos' = 'Win+N'; 'teclaWin.controles' = 'Win+A'; 'teclaWin.bandeja' = 'Win+B'; 'teclaWin.numeros' = 'Win+1 a 9'
    'teclaWin.tarefas' = 'Win+Tab'; 'teclaWin.altTab' = 'Alt+Tab'; 'teclaWin.pausarAnticheat' = 'Pausar com anti-cheat'
    'microfone.atalho' = 'Mudo do microfone'; 'atalhoPedido' = 'Atalhos do pedido do Claude'; 'avisoTeclas' = 'Teclas de volume'
    'controle' = 'Ordem e itens da Central'; 'botoes.settings' = 'Botão Configurações'; 'botoes.taskmgr' = 'Botão Tarefas'; 'botoes.snip' = 'Botão Captura'
}
# Valores com nome próprio na tela; o resto aparece como está
$SETTINGS_FILE_VALUES = @{
    'modo' = @{ notch = 'só notch'; dock = 'só dock'; ambos = 'os dois' }; 'abrirPainel' = @{ passar = 'ao passar o mouse'; clicar = 'ao clicar' }
    'variante.notch' = @{ neko = 'Neko'; faixa = 'faixa' }; 'variante.dock' = @{ neko = 'Neko'; completo = 'completo' }; 'dock.borda' = @{ base = 'embaixo'; topo = 'no topo' }
    'visual.movimento' = @{ automatico = 'automático' }; 'visual.abas' = @{ icones = 'ícones' }; 'visual.vidro' = @{ nao = 'desligado' }
    'microfone.atalho' = @{ nenhum = 'nenhum'; ctrlAltM = 'Ctrl+Alt+M'; pause = 'Pause' }
}
$SETTINGS_FILE_WHOLE = 'estilo', 'neko', 'itens', 'controle'   # aparecem como uma mudança só

$SETTINGS_WHY_VALUE  = 'veio com um valor que este notch não reconhece'
$SETTINGS_WHY_PATH   = 'tem um caminho ou nome pessoal deste PC'
$SETTINGS_WHY_START  = 'não está no Menu Iniciar deste PC'
$SETTINGS_WHY_AVELL  = 'só existe no Avell'

$script:settingsImport      = $null    # prévia aberta: @{ token; at; file; version; blocks } (blocks = o JSON lido, ainda cru: o plano é refeito ao aplicar)
$script:settingsFileLast    = $null    # último resultado mandado (saved, done, undone ou error): @{ at; message }
$script:settingsFilePicking = $false   # uma caixa de arquivo está aberta
$script:SETTINGS_FILE_CLOCK = { [DateTime]::UtcNow }   # trocável nos testes

# ----- caixas de arquivo (trocáveis nos testes) -----

# Mostra a caixa com uma janela dona invisível por cima (molde: phone-transfer.ps1): sem ela a caixa abre atrás do notch. Devolve o caminho ou $null
function Show-SettingsFileDialog($dialog) {
    $owner = $null
    try {
        $owner = New-Object System.Windows.Window
        $owner.WindowStyle = 'None'; $owner.AllowsTransparency = $true; $owner.Opacity = 0; $owner.ShowInTaskbar = $false; $owner.Topmost = $true
        $owner.Width = 1; $owner.Height = 1; $owner.ShowActivated = $true
        $owner.WindowStartupLocation = 'Manual'
        if ($win) { $owner.Left = $win.Left + ($win.ActualWidth / 2); $owner.Top = $win.Top + 40 } else { $owner.Left = 200; $owner.Top = 200 }
        $owner.Show()
        $dialog.Filter = 'Ajustes do notch (*.json)|*.json'
        $dialog.RestoreDirectory = $true
        if ($dialog.ShowDialog($owner)) { return [string]$dialog.FileName }
    } finally { if ($owner) { try { $owner.Close() } catch {} } }
    $null
}
$script:SETTINGS_SAVE_PICKER = {
    param([string]$name)
    $dialog = New-Object Microsoft.Win32.SaveFileDialog
    $dialog.Title = 'Salvar os ajustes do notch'
    $dialog.FileName = $name; $dialog.DefaultExt = '.json'; $dialog.AddExtension = $true; $dialog.OverwritePrompt = $true
    Show-SettingsFileDialog $dialog
}
$script:SETTINGS_OPEN_PICKER = {
    $dialog = New-Object Microsoft.Win32.OpenFileDialog
    $dialog.Title = 'Abrir os ajustes do notch'
    $dialog.CheckFileExists = $true; $dialog.Multiselect = $false
    Show-SettingsFileDialog $dialog
}

# ----- funções puras: textos -----

# Texto para a tela: sem caractere de controle ou invisível, até 80
function ConvertTo-SettingsFileText($value) {
    $text = ([string]$value -replace '[\p{C}]', '').Trim()
    if ($text.Length -gt $SETTINGS_FILE_TEXT_MAX) { $text = $text.Substring(0, $SETTINGS_FILE_TEXT_MAX - 1) + [char]0x2026 }
    $text
}

function Add-SettingsSkip($skips, [string]$what, [string]$why) { [void]$skips.Add(@{ what = (ConvertTo-SettingsFileText $what); why = $why }) }

# O texto entrega algo desta máquina: caminho, endereço de arquivo ou da web, e-mail ou o nome de usuário do Windows?
function Test-SettingsFilePrivate([string]$text) {
    if ($text -match ':\\|\\\\|^[A-Za-z]:|(?i)[\\/](users|usu[aá]rios|home)[\\/]|^(file|https?):|[^\s@]+@[^\s@]+\.[^\s@]+') { return $true }
    foreach ($user in @([string]$env:USERNAME, [IO.Path]::GetFileName([string]$env:USERPROFILE)) | Select-Object -Unique) {
        if ($user.Length -ge 3 -and $text -match ('(?i)(?<![\p{L}\d])' + [regex]::Escape($user) + '(?![\p{L}\d])')) { return $true }
    }
    $false
}

function Get-SettingsFileValueText([string]$path, $value) {
    if ($null -eq $value) { return 'padrão' }
    if ($value -is [bool]) { return $(if ($value) { 'ligado' } else { 'desligado' }) }
    if ($value -is [string]) { $names = $SETTINGS_FILE_VALUES[$path]; if ($names -and $names.ContainsKey($value)) { return $names[$value] }; return $value }
    if ($value -is [System.Collections.IDictionary]) { return [string]$value['nome'] }   # app de um botão
    if ($value -is [System.Collections.IEnumerable]) { return $(if (@($value).Count) { @($value) -join ', ' } else { 'nenhum' }) }
    [string]$value
}

# O que muda de $from para $to (duas tabelas limpas com as mesmas chaves), uma linha por mudança: "Tamanho: M → G"
function Get-SettingsFileChanges($from, $to) {
    $out = New-Object System.Collections.ArrayList
    $arrow = " $([char]0x2192) "
    $add = {
        param([string]$path, $old, $new)
        if ((ConvertTo-NoteJson $old) -ceq (ConvertTo-NoteJson $new)) { return }
        $label = $SETTINGS_FILE_NAMES[$path]
        if (-not $label) { $label = $path }
        if ($SETTINGS_FILE_WHOLE -ccontains $path) { [void]$out.Add((ConvertTo-SettingsFileText "${label}: muda")) }
        else { [void]$out.Add((ConvertTo-SettingsFileText ("${label}: " + (Get-SettingsFileValueText $path $old) + $arrow + (Get-SettingsFileValueText $path $new)))) }
    }
    foreach ($key in @($to.Keys)) {
        $old = Get-ExtraProp $from $key
        $new = $to[$key]
        if ($new -is [System.Collections.IDictionary] -and $SETTINGS_FILE_WHOLE -cnotcontains $key) {
            foreach ($sub in @($new.Keys)) { & $add "$key.$sub" (Get-ExtraProp $old $sub) $new[$sub] }
        } else { & $add $key $old $new }
    }
    , [object[]]$out.ToArray()
}

# ----- funções puras: conferir o que veio -----

# $over por cima de $base, objeto dentro de objeto; lista e valor trocam inteiros. -Shallow: só o primeiro nível
function Merge-SettingsFileObject($base, $over, [switch]$Shallow) {
    $out = [ordered]@{}
    if (Test-StyleObject $base) { foreach ($k in (Get-SettingsFileNames $base)) { $out[$k] = Get-ExtraProp $base $k } }
    foreach ($k in (Get-SettingsFileNames $over)) {
        $value = Get-ExtraProp $over $k
        if (-not $Shallow -and (Test-StyleObject $value) -and (Test-StyleObject $out[$k])) { $out[$k] = Merge-SettingsFileObject $out[$k] $value } else { $out[$k] = $value }
    }
    $out
}

function Get-SettingsFileNames($obj) {
    if ($obj -is [System.Collections.IDictionary]) { return @($obj.Keys | ForEach-Object { [string]$_ }) }
    @($obj.PSObject.Properties | ForEach-Object { $_.Name })
}

# Vazio em todos os níveis ({} e [] contam; null não)
function Test-SettingsFileEmpty($value) {
    if (Test-StyleObject $value) { foreach ($k in (Get-SettingsFileNames $value)) { if (-not (Test-SettingsFileEmpty (Get-ExtraProp $value $k))) { return $false } }; return $true }
    $value -is [array] -and $value.Count -eq 0
}

# Chaves que o conversor tira quando o valor não vale. Chave fora daqui que sumiu é desconhecida (versão mais nova): ignorada
$SETTINGS_FILE_KNOWN  = @($PROFILE_KEYS) + 'dock' + $PROFILE_DOCK_KEYS + $CLOSED_ITEMS + $SURFACE_NOTCH_ITEMS + $SURFACE_DOCK_ITEMS + $BUTTON_TARGETS + 'notch', 'ambos', 'ordem', 'ligados', 'escondidos', 'tamanhos'
$SETTINGS_FILE_STRICT = 'ordem', 'tamanhos'   # tabelas de nomes livres (Central): entrada que sumiu era inválida

# O conversor deixou como estava tudo o que veio? Compara só as chaves que vieram
function Test-CleanMatches($raw, $clean, [bool]$strict = $false) {
    if (Test-StyleObject $raw) {
        if (-not (Test-StyleObject $clean)) { return $false }
        foreach ($k in (Get-SettingsFileNames $raw)) {
            $value = Get-ExtraProp $raw $k
            if (Test-StyleKey $clean $k) { if (-not (Test-CleanMatches $value (Get-ExtraProp $clean $k) ($SETTINGS_FILE_STRICT -ccontains $k))) { return $false } }
            elseif (($strict -or $SETTINGS_FILE_KNOWN -contains $k) -and -not (Test-SettingsFileEmpty $value)) { return $false }
        }
        return $true
    }
    if ($raw -is [array]) {
        if ($clean -isnot [array] -or $clean.Count -ne $raw.Count) { return $false }
        for ($i = 0; $i -lt $raw.Count; $i++) { if (-not (Test-CleanMatches $raw[$i] $clean[$i])) { return $false } }
        return $true
    }
    if ($null -eq $raw -or $null -eq $clean) { return ($null -eq $raw -and $null -eq $clean) }
    if ($raw -is [string] -or $clean -is [string]) { return ($raw -is [string] -and $clean -is [string] -and $raw -ceq $clean) }
    if ($raw -is [bool] -or $clean -is [bool]) { return ($raw -is [bool] -and $clean -is [bool] -and $raw -eq $clean) }
    $raw -is [ValueType] -and $clean -is [ValueType] -and $raw -isnot [datetime] -and [double]$raw -eq [double]$clean
}

# Valor de uma chave global pelo conversor do config.json; $null = o tipo não serve
function ConvertTo-SettingsFileValue([string]$key, $raw) {
    if ($key -cin 'reunioes', 'filaAuto', 'usoAoVivo', 'rodaVolume', 'cartaoPrint', 'atalhoPedido', 'avisoTeclas') { if ($raw -is [bool]) { return $raw }; return $null }
    if ($key -cin 'foco', 'focoPausa') {
        $range = $(if ($key -ceq 'foco') { $FOCUS_RANGE } else { $BREAK_RANGE })
        if (($raw -is [int] -or $raw -is [long]) -and $raw -ge $range.min -and $raw -le $range.max) { return [int]$raw }
        return $null
    }
    if ($key -ceq 'atalhos') { if ($raw -isnot [array]) { return $null }; $list = ConvertTo-ShortcutList $raw; return , [object[]]@($list) }
    if (-not (Test-StyleObject $raw)) { return $null }
    switch -CaseSensitive ($key) {
        'silencio'  { return [ordered]@{ focoWindows = ConvertTo-ExtraBool (Get-ExtraProp $raw 'focoWindows') $true } }
        'avisosUso' { return (ConvertTo-UsageAlerts $raw) }
        'modulos'   { return (ConvertTo-ModuleSettings $raw) }
        'teclaWin'  { return (ConvertTo-WinKeySettings $raw) }
        'microfone' { return (ConvertTo-MicSettings $raw) }
        'controle'  { return (ConvertTo-ControlLayout $raw) }
        'botoes'    { return (ConvertTo-ButtonApps $raw) }
    }
    $null
}

# As chaves de um bloco (geral, teclado, central, atalhos) nos ajustes $settings, limpas. controle e botoes saem sempre, mesmo vazios
function Get-SettingsFileSection($settings, [string]$group) {
    $out = [ordered]@{}
    foreach ($key in $SETTINGS_FILE_KEYS[$group]) {
        $value = Get-ExtraProp $settings $key
        if ($key -ceq 'atalhos') { $value = [object[]]@($value | Where-Object { $null -ne $_ }) }   # com um atalho só, os ajustes podem guardar o próprio item
        elseif ($null -eq $value) { $value = @{} }
        $clean = ConvertTo-SettingsFileValue $key $value
        if ($null -ne $clean) { $out[$key] = $clean }
    }
    if ($group -ceq 'geral') { $out['dock'] = [ordered]@{ $SETTINGS_FILE_DOCK_KEY = [bool](ConvertTo-DockSettings (Get-ExtraProp $settings 'dock'))[$SETTINGS_FILE_DOCK_KEY] } }
    $out
}

# Põe as chaves limpas de um bloco em $next (cópia dos ajustes). Vazio não fica nos ajustes, como em Get-NotchSettings
function Set-SettingsFileSection($next, $values) {
    foreach ($key in @($values.Keys)) {
        if ($key -ceq 'dock') {
            $dock = [ordered]@{}
            foreach ($entry in $next['dock'].GetEnumerator()) { $dock[$entry.Key] = $entry.Value }
            $dock[$SETTINGS_FILE_DOCK_KEY] = $values['dock'][$SETTINGS_FILE_DOCK_KEY]
            $next['dock'] = $dock
        } elseif (($key -ceq 'controle' -and -not (Test-ControlLayoutSet $values[$key])) -or ($key -ceq 'botoes' -and -not $values[$key].Count)) { $next.Remove($key) }
        else { $next[$key] = $values[$key] }
    }
}

# Lista de nomes de processo do Modo Jogo: válidos e sem os protegidos. $null = não é lista, passou de 50 ou tem nome inválido
function ConvertTo-SettingsFileProcesses($raw) {
    if ($raw -isnot [array] -or $raw.Count -gt 50) { return $null }
    foreach ($name in $raw) { if ($name -isnot [string] -or $name -cnotmatch '^[\w .\-]{1,64}\z') { return $null } }
    , [object[]]@($raw | Where-Object { -not (Test-Protected $_) } | Select-Object -Unique)
}

# App { id; nome } válido (o mesmo critério dos botões da Central)?
function Test-SettingsFileApp($entry) {
    if (-not (Test-StyleObject $entry)) { return $false }
    $id = Get-ExtraProp $entry 'id'
    $name = Get-ExtraProp $entry 'nome'
    [bool]($id -is [string] -and $id -cmatch $BUTTON_ID_PATTERN -and $name -is [string] -and $name.Trim() -and $name.Length -le $BUTTON_NAME_MAX -and $name -cnotmatch '[\x00-\x1f\x7f]')
}

# ----- exportar -----

# O que o arquivo e a prévia precisam saber desta máquina. -Import: também o que existe aqui (Menu Iniciar, Avell, "Os dois", módulos, bichos)
function Get-SettingsFileContext([switch]$Import) {
    $ctx = @{
        settings = $script:notchSettings; fellBack = [bool]$script:dockFellBack; profiles = $script:profiles
        pinned = @(Get-PinnedApps); game = (Get-ExtraProp (Read-NoteConfig) 'modoJogo')
    }
    if ($Import) {
        Update-StartApps
        $ctx.startApps = $script:startAppIds
        $ctx.avell = [bool]$HAS_AVELL
        $ctx.both = [bool](Test-Capability 'dockWindow')
        # Módulo que só falta porque o pacote dele está desligado não conta: o recurso existe neste PC
        $ctx.moduleOff = @(foreach ($key in $MODULE_CAPABILITY.Keys) {
            $capability = $MODULE_CAPABILITY[$key]
            if (Test-Capability $capability) { continue }
            if ((Get-Command Test-PackHides -ErrorAction SilentlyContinue) -and (Test-PackHides $capability)) { continue }
            $key
        })
        $ctx.maxPinned = $APPS_MAX_PINNED
        $ctx.species = { param([string]$id) Test-SettingsFileSpecies $id }
    }
    $ctx
}

# O bicho existe neste PC: embutido ou importado (pasta neko\)?
function Test-SettingsFileSpecies([string]$id) {
    if ($SETTINGS_FILE_SPECIES -ccontains $id) { return $true }
    if (-not (Get-Command Get-NekoSkinsJson -ErrorAction SilentlyContinue)) { return $false }
    try { foreach ($skin in @((Get-NekoSkinsJson | ConvertFrom-Json).skins)) { if ($skin -and $skin.data.id -ceq $id) { return $true } } } catch {}
    $false
}

# Monta o arquivo (função pura). Devolve @{ doc; skipped }: skipped = o que ficou de fora por entregar algo deste PC
function New-SettingsFile($ctx, [string]$version) {
    $skips = New-Object System.Collections.ArrayList
    $blocks = [ordered]@{}
    $now = Get-ProfileSlice $ctx.settings $ctx.fellBack

    if ($ctx.profiles) {
        $list = @(foreach ($entry in $ctx.profiles.lista) {
            if (Test-SettingsFilePrivate $entry.nome) { Add-SettingsSkip $skips "Perfil $($entry.nome)" $SETTINGS_WHY_PATH; continue }
            $slice = $(if ($entry.id -ceq $ctx.profiles.ativo) { $now } else { ConvertTo-ProfileSlice $entry.ajustes })   # o ligado: os ajustes de agora
            [ordered]@{ nome = $entry.nome; icone = $entry.icone; ajustes = $slice; quando = [ordered]@{ jogo = [bool]$entry.quando.jogo } }
        })
        $active = (Find-Profile $ctx.profiles $ctx.profiles.ativo).nome
        if ($list.Count) {
            $blocks['aparencia'] = [ordered]@{ perfis = [object[]]$list }
            if (@($list | ForEach-Object { $_.nome }) -ccontains $active) { $blocks['aparencia']['ligado'] = $active }
        } else { $blocks['aparencia'] = [ordered]@{ ajustes = $now } }
    } else { $blocks['aparencia'] = [ordered]@{ ajustes = $now } }

    foreach ($group in $SETTINGS_FILE_KEYS.Keys) { $blocks[$group] = Get-SettingsFileSection $ctx.settings $group }
    $buttons = $blocks['central']['botoes']
    foreach ($target in @($buttons.Keys)) {
        if ((Test-SettingsFilePrivate $buttons[$target].id) -or (Test-SettingsFilePrivate $buttons[$target].nome)) {
            Add-SettingsSkip $skips $SETTINGS_FILE_NAMES["botoes.$target"] $SETTINGS_WHY_PATH
            $buttons.Remove($target)
        }
    }
    $blocks['atalhos']['atalhos'] = [object[]]@(foreach ($item in $blocks['atalhos']['atalhos']) {
        $private = Test-SettingsFilePrivate $item.nome
        foreach ($step in $item.passos) { if ($step.valor -is [string] -and (Test-SettingsFilePrivate $step.valor)) { $private = $true } }
        if ($private) { Add-SettingsSkip $skips "Atalho $($item.nome)" $SETTINGS_WHY_PATH } else { $item }
    })

    $pins = @(foreach ($pin in @($ctx.pinned)) {
        $app = [ordered]@{ id = (Get-ExtraProp $pin 'id'); nome = (Get-ExtraProp $pin 'name') }
        if (-not (Test-SettingsFileApp $app)) { continue }
        if ((Test-SettingsFilePrivate $app.id) -or (Test-SettingsFilePrivate $app.nome)) { Add-SettingsSkip $skips "Fixado $($app.nome)" $SETTINGS_WHY_PATH } else { $app }
    })
    $blocks['apps'] = [ordered]@{ fixados = [object[]]$pins }

    if (Test-StyleObject $ctx.game) {
        $game = [ordered]@{}
        foreach ($key in 'fecharApps', 'encerrarSegundoPlano') {
            $names = Get-ExtraProp $ctx.game $key
            $game[$key] = [object[]]@($names | Where-Object { $_ -is [string] -and $_ -cmatch '^[\w .\-]{1,64}\z' -and -not (Test-Protected $_) -and -not (Test-SettingsFilePrivate $_) } | Select-Object -Unique -First 50)
        }
        foreach ($key in 'desligarWSL', 'avellTurbo', 'pausarFpsComAnticheat') { $game[$key] = ConvertTo-ExtraBool (Get-ExtraProp $ctx.game $key) $false }
        $game['atalho'] = ConvertTo-ExtraBool (Get-ExtraProp $ctx.game 'atalho') $true   # atalho Ctrl+Alt+J: ausente = ligado
        $game['perguntarFaceit'] = ConvertTo-ExtraBool (Get-ExtraProp $ctx.game 'perguntarFaceit') $true   # cartão "Vai jogar?": ausente = ligado
        $open = Get-ExtraProp $ctx.game 'abrirApps'
        $game['abrirApps'] = [object[]]@(foreach ($entry in @($open)) {
            if (-not (Test-SettingsFileApp $entry)) { continue }
            $id = Get-ExtraProp $entry 'id'; $name = Get-ExtraProp $entry 'nome'
            if ((Test-SettingsFilePrivate $id) -or (Test-SettingsFilePrivate $name)) { Add-SettingsSkip $skips "Abrir no Modo Jogo: $name" $SETTINGS_WHY_PATH } else { [ordered]@{ id = $id; nome = $name } }
        })
        $blocks['modoJogo'] = $game
    }
    @{ doc = [ordered]@{ tipo = $SETTINGS_FILE_KIND; formato = $SETTINGS_FILE_FORMAT; versao = $version; blocos = $blocks }; skipped = $skips }
}

# ----- ler o arquivo -----

# Lê e confere a casca. Devolve @{ error; name; version; blocks }; error: '' | 'read' | 'size' | 'format' | 'version'
function Read-SettingsFile([string]$path) {
    $r = @{ error = 'read'; name = ''; version = ''; blocks = $null }
    $bytes = New-Object byte[] ($SETTINGS_FILE_MAX_BYTES + 1)
    $length = 0
    try {
        $r.name = ConvertTo-SettingsFileText ([IO.Path]::GetFileName($path))
        $stream = New-Object System.IO.FileStream($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        try { while ($length -lt $bytes.Length) { $got = $stream.Read($bytes, $length, $bytes.Length - $length); if ($got -le 0) { break }; $length += $got } } finally { $stream.Dispose() }
    } catch { return $r }
    if ($length -gt $SETTINGS_FILE_MAX_BYTES) { $r.error = 'size'; return $r }
    $r.error = 'format'
    $doc = $null
    try { $doc = (New-Object System.Text.UTF8Encoding($false, $true)).GetString($bytes, 0, $length).TrimStart([char]0xFEFF) | ConvertFrom-Json -ErrorAction Stop } catch { return $r }
    if ($doc -isnot [System.Management.Automation.PSCustomObject]) { return $r }
    $kind = Get-ExtraProp $doc 'tipo'
    $format = Get-ExtraProp $doc 'formato'
    $blocks = Get-ExtraProp $doc 'blocos'
    if ($kind -isnot [string] -or $kind -cne $SETTINGS_FILE_KIND -or $format -isnot [int]) { return $r }
    if ($format -gt $SETTINGS_FILE_FORMAT) { $r.error = 'version'; return $r }
    if ($format -ne $SETTINGS_FILE_FORMAT -or $blocks -isnot [System.Management.Automation.PSCustomObject]) { return $r }
    $version = Get-ExtraProp $doc 'versao'
    if ($version -is [string] -and $version -cmatch '^\d{1,4}(\.\d{1,5}){1,3}\z') { $r.version = $version }
    $r.blocks = $blocks
    $r.error = ''
    $r
}

# ----- montar o que muda (funções puras). Cada leitor devolve @{ changes; ... } ou $null = bloco recusado -----

# Ajustes de um perfil do arquivo por cima de $base (fatia completa). Devolve a fatia completa ou $null
function ConvertFrom-SettingsImportSlice($raw, $base, $ctx, $skips) {
    if (-not (Test-StyleObject $raw)) { return $null }
    $slice = [ordered]@{}
    foreach ($key in @($PROFILE_KEYS) + 'dock') {
        $slice[$key] = $base[$key]
        if (-not (Test-StyleKey $raw $key)) { continue }
        $value = Get-ExtraProp $raw $key
        $merged = $value
        if ($key -cne 'itens' -and (Test-StyleObject $value) -and (Test-StyleObject $base[$key])) { $merged = Merge-SettingsFileObject $base[$key] $value }   # chave que não veio fica como está
        $clean = ConvertTo-ProfileValue $key $merged
        if ($null -eq $clean -or -not (Test-CleanMatches $value $clean)) { return $null }
        $slice[$key] = $clean
    }
    if ($slice['modo'] -ceq 'ambos' -and -not $ctx.both) { $slice['modo'] = 'notch'; Add-SettingsSkip $skips 'Modo Os dois' 'este PC não abre as duas janelas; fica só o notch' }
    $species = $slice['neko']['bicho']
    if ($species -cne $base['neko']['bicho'] -and -not (& $ctx.species $species)) {
        $slice['neko']['bicho'] = $base['neko']['bicho']
        Add-SettingsSkip $skips "Bicho $species" 'não existe neste PC; fica o de agora'
    }
    $slice
}

function Read-SettingsImportLook($raw, $ctx, $skips) {
    $now = Get-ProfileSlice $ctx.settings $ctx.fellBack
    if (-not (Test-StyleKey $raw 'perfis')) {
        $slice = ConvertFrom-SettingsImportSlice (Get-ExtraProp $raw 'ajustes') $now $ctx $skips
        if ($null -eq $slice) { return $null }
        return @{ changes = (Get-SettingsFileChanges $now $slice); slice = $slice; list = $null; active = '' }
    }
    $rawList = Get-ExtraProp $raw 'perfis'
    if ($rawList -isnot [array] -or $rawList.Count -lt 1 -or $rawList.Count -gt $PROFILE_MAX) { return $null }
    $changes = New-Object System.Collections.ArrayList
    $list = New-Object System.Collections.ArrayList
    $seen = @{}   # não diferencia maiúsculas
    $count = $(if ($ctx.profiles) { @($ctx.profiles.lista).Count } else { 1 })   # sem perfis aqui, o estado de agora vira um
    foreach ($entry in $rawList) {
        $name = ConvertTo-ProfileName (Get-ExtraProp $entry 'nome')
        $icon = Get-ExtraProp $entry 'icone'
        $when = Get-ExtraProp $entry 'quando'
        $game = Get-ExtraProp $when 'jogo'
        if (-not $name -or $name -cne (Get-ExtraProp $entry 'nome') -or $seen.ContainsKey($name)) { return $null }
        if ($icon -isnot [string] -or $PROFILE_ICONS -cnotcontains $icon) { return $null }
        if (($null -ne $when -and -not (Test-StyleObject $when)) -or ($null -ne $game -and $game -isnot [bool])) { return $null }
        $seen[$name] = $true
        $old = $null
        if ($ctx.profiles) { foreach ($p in $ctx.profiles.lista) { if ($p.nome -eq $name) { $old = $p } } }
        $base = $now
        if ($old -and $old.id -cne $ctx.profiles.ativo) { $base = Get-ProfileSlice (Merge-ProfileSlice $ctx.settings $old.ajustes) }
        $slice = ConvertFrom-SettingsImportSlice (Get-ExtraProp $entry 'ajustes') $base $ctx $skips
        if ($null -eq $slice) { return $null }
        if (-not $old) {
            if ($count -ge $PROFILE_MAX) { Add-SettingsSkip $skips "Perfil $name" "este PC já tem $PROFILE_MAX perfis"; continue }
            $count++
            [void]$changes.Add((ConvertTo-SettingsFileText "Perfil novo: $name"))
        } elseif ((ConvertTo-NoteJson $slice) -cne (ConvertTo-NoteJson $base) -or $icon -cne $old.icone -or [bool]$game -ne [bool]$old.quando.jogo) {
            [void]$changes.Add((ConvertTo-SettingsFileText "Perfil trocado: $name"))
        }
        [void]$list.Add(@{ name = $name; icon = $icon; game = [bool]$game; slice = $slice; id = $(if ($old) { $old.id } else { '' }) })
    }
    $active = Get-ExtraProp $raw 'ligado'
    if ($null -ne $active -and ($active -isnot [string] -or -not $seen.ContainsKey($active))) { return $null }
    if (@($list | ForEach-Object { $_.name }) -notcontains $active) { $active = '' }
    @{ changes = [object[]]$changes.ToArray(); slice = $null; list = $list; active = [string]$active }
}

# Atalhos do arquivo junto dos daqui: o de mesmo id ou nome troca, os outros entram até o limite. Nenhum daqui sai
function Merge-SettingsImportShortcuts($current, $incoming, $ctx, $skips) {
    $list = New-Object System.Collections.ArrayList
    foreach ($item in $current) { [void]$list.Add($item) }
    $changes = New-Object System.Collections.ArrayList
    foreach ($item in $incoming) {
        $steps = $item.passos
        if (-not $ctx.avell -and @($steps | Where-Object { $_.acao -clike 'avell.*' }).Count) {
            $steps = @($steps | Where-Object { $_.acao -cnotlike 'avell.*' })
            Add-SettingsSkip $skips "Passo da Avell no atalho $($item.nome)" $SETTINGS_WHY_AVELL
        }
        if (@($steps | Where-Object { $_.acao -ceq 'app.open' -and -not $ctx.startApps.ContainsKey([string]$_.valor) }).Count) { Add-SettingsSkip $skips "Atalho $($item.nome)" "o app dele $SETTINGS_WHY_START"; continue }
        if (Test-ShortcutSteps $steps) { Add-SettingsSkip $skips "Atalho $($item.nome)" 'ficou sem passos'; continue }
        $next = [ordered]@{ id = $item.id; nome = $item.nome; icone = $item.icone; passos = [object[]]@($steps) }
        $at = -1
        for ($i = 0; $i -lt $list.Count; $i++) { if ($list[$i].id -ceq $next.id) { $at = $i; break } }
        if ($at -lt 0) { for ($i = 0; $i -lt $list.Count; $i++) { if ($list[$i].nome -eq $next.nome) { $at = $i; $next.id = $list[$i].id; break } } }   # mesmo nome: fica o id daqui
        if ($at -ge 0) {
            if ((ConvertTo-NoteJson $list[$at]) -cne (ConvertTo-NoteJson $next)) { [void]$changes.Add((ConvertTo-SettingsFileText "Atalho trocado: $($next.nome)")); $list[$at] = $next }
        } elseif ($list.Count -ge $SHORTCUT_MAX) { Add-SettingsSkip $skips "Atalho $($next.nome)" "este PC já tem $SHORTCUT_MAX atalhos" }
        else { [void]$changes.Add((ConvertTo-SettingsFileText "Atalho novo: $($next.nome)")); [void]$list.Add($next) }
    }
    @{ list = [object[]]$list.ToArray(); changes = [object[]]$changes.ToArray() }
}

# Blocos geral, teclado, central e atalhos
function Read-SettingsImportKeys([string]$group, $raw, $ctx, $skips) {
    $now = Get-SettingsFileSection $ctx.settings $group
    $values = [ordered]@{}
    foreach ($key in $SETTINGS_FILE_KEYS[$group]) {
        if (-not (Test-StyleKey $raw $key)) { continue }
        $value = Get-ExtraProp $raw $key
        $merged = $value
        if (Test-StyleObject $value) { $merged = Merge-SettingsFileObject $now[$key] $value -Shallow:($key -cin 'controle', 'botoes') }
        $clean = ConvertTo-SettingsFileValue $key $merged
        if ($null -eq $clean -or -not (Test-CleanMatches $value $clean)) { return $null }
        $values[$key] = $clean
    }
    if ($group -ceq 'geral' -and (Test-StyleKey $raw 'dock')) {
        $dock = Get-ExtraProp $raw 'dock'
        if (-not (Test-StyleObject $dock)) { return $null }
        if (Test-StyleKey $dock $SETTINGS_FILE_DOCK_KEY) {
            $flag = Get-ExtraProp $dock $SETTINGS_FILE_DOCK_KEY
            if ($flag -isnot [bool]) { return $null }
            $values['dock'] = [ordered]@{ $SETTINGS_FILE_DOCK_KEY = $flag }
        }
    }
    if ($values.Contains('modulos')) {
        $rawModules = Get-ExtraProp $raw 'modulos'
        foreach ($key in $ctx.moduleOff) { if ((Get-ExtraProp $rawModules $key) -eq $true) { Add-SettingsSkip $skips $SETTINGS_FILE_NAMES["modulos.$key"] 'não existe neste PC; o ajuste vai junto, mas não aparece' } }
    }
    if ($values.Contains('botoes')) {
        foreach ($target in @($values['botoes'].Keys)) {
            if ((ConvertTo-NoteJson $values['botoes'][$target]) -ceq (ConvertTo-NoteJson $now['botoes'][$target]) -or $ctx.startApps.ContainsKey($values['botoes'][$target].id)) { continue }
            Add-SettingsSkip $skips "$($SETTINGS_FILE_NAMES["botoes.$target"]): $($values['botoes'][$target].nome)" $SETTINGS_WHY_START
            if ($now['botoes'].Contains($target)) { $values['botoes'][$target] = $now['botoes'][$target] } else { $values['botoes'].Remove($target) }
        }
    }
    if ($values.Contains('atalhos')) {
        $merge = Merge-SettingsImportShortcuts $now['atalhos'] $values['atalhos'] $ctx $skips
        $values['atalhos'] = $merge.list
        return @{ changes = $merge.changes; values = $values }
    }
    @{ changes = (Get-SettingsFileChanges $now $values); values = $values }
}

# Fixados: só acrescenta os que faltam
function Read-SettingsImportApps($raw, $ctx, $skips) {
    $pins = Get-ExtraProp $raw 'fixados'
    if ($pins -isnot [array] -or $pins.Count -gt $ctx.maxPinned) { return $null }
    foreach ($app in $pins) { if (-not (Test-SettingsFileApp $app)) { return $null } }
    $have = @{}
    foreach ($pin in $ctx.pinned) { $have[[string]$pin.id] = $true }
    $total = @($ctx.pinned).Count
    $new = New-Object System.Collections.ArrayList
    $changes = New-Object System.Collections.ArrayList
    foreach ($app in $pins) {
        $id = [string]$app.id
        if ($have.ContainsKey($id)) { continue }
        $have[$id] = $true
        if (-not $ctx.startApps.ContainsKey($id)) { Add-SettingsSkip $skips "Fixado $($app.nome)" $SETTINGS_WHY_START; continue }
        if ($total -ge $ctx.maxPinned) { Add-SettingsSkip $skips "Fixado $($app.nome)" "o dock já tem $($ctx.maxPinned) fixados"; continue }
        $total++
        [void]$new.Add([pscustomobject]@{ id = $id; name = [string]$ctx.startApps[$id] })   # o nome deste PC
        [void]$changes.Add((ConvertTo-SettingsFileText "Fixado novo: $($ctx.startApps[$id])"))
    }
    @{ changes = [object[]]$changes.ToArray(); pins = [object[]]$new.ToArray() }
}

# Modo Jogo: monta a mensagem do Save-GameConfig, que grava. O que não veio fica como está
function Read-SettingsImportGame($raw, $ctx, $skips) {
    $labels = @{ fecharApps = 'Fechar'; encerrarSegundoPlano = 'Encerrar'; desligarWSL = 'Desligar o WSL'; avellTurbo = 'Turbo da Avell'; pausarFpsComAnticheat = 'Pausar o FPS com anti-cheat' }
    $fields = @{ fecharApps = 'closeApps'; encerrarSegundoPlano = 'killApps'; desligarWSL = 'stopWsl'; avellTurbo = 'avellTurbo'; pausarFpsComAnticheat = 'anticheatPause' }
    $changes = New-Object System.Collections.ArrayList
    $msg = @{}
    $diff = {
        param([string]$label, $old, $new)
        foreach ($n in $new) { if ($old -notcontains $n) { [void]$changes.Add((ConvertTo-SettingsFileText "${label}: entra $n")) } }
        foreach ($n in $old) { if ($new -notcontains $n) { [void]$changes.Add((ConvertTo-SettingsFileText "${label}: sai $n")) } }
    }
    foreach ($key in 'fecharApps', 'encerrarSegundoPlano') {
        $saved = Get-ExtraProp $ctx.game $key
        $old = [object[]]@($saved | Where-Object { $_ -is [string] -and $_ })
        $msg[$fields[$key]] = $old
        if (-not (Test-StyleKey $raw $key)) { continue }
        $value = Get-ExtraProp $raw $key
        $clean = ConvertTo-SettingsFileProcesses $value
        if ($null -eq $clean) { return $null }
        foreach ($name in $value) { if (Test-Protected $name) { Add-SettingsSkip $skips "$($labels[$key]) $name" 'o Modo Jogo nunca fecha este' } }
        $msg[$fields[$key]] = $clean
        & $diff $labels[$key] $old $clean
    }
    foreach ($key in 'desligarWSL', 'avellTurbo', 'pausarFpsComAnticheat') {
        $old = [bool](Get-ExtraProp $ctx.game $key)
        $msg[$fields[$key]] = $old
        if (-not (Test-StyleKey $raw $key)) { continue }
        $value = Get-ExtraProp $raw $key
        if ($value -isnot [bool]) { return $null }
        if ($key -ceq 'avellTurbo' -and -not $ctx.avell) { if ($value) { Add-SettingsSkip $skips $labels[$key] $SETTINGS_WHY_AVELL }; continue }
        $msg[$fields[$key]] = $value
        if ($value -ne $old) { [void]$changes.Add("$($labels[$key]): $(Get-SettingsFileValueText $key $old) $([char]0x2192) $(Get-SettingsFileValueText $key $value)") }
    }
    # Atalho Ctrl+Alt+J: ausente no arquivo ou no PC = ligado; o que não veio fica como está (a mensagem sem hotkey mantém o salvo)
    if (Test-StyleKey $raw 'atalho') {
        $value = Get-ExtraProp $raw 'atalho'
        if ($value -isnot [bool]) { return $null }
        $old = ConvertTo-ExtraBool (Get-ExtraProp $ctx.game 'atalho') $true
        $msg['hotkey'] = $value
        if ($value -ne $old) { [void]$changes.Add("Atalho do Modo Jogo (Ctrl+Alt+J): $(Get-SettingsFileValueText 'atalho' $old) $([char]0x2192) $(Get-SettingsFileValueText 'atalho' $value)") }
    }
    # Cartão "Vai jogar?": mesma regra do atalho (a mensagem sem askFaceit mantém o salvo)
    if (Test-StyleKey $raw 'perguntarFaceit') {
        $value = Get-ExtraProp $raw 'perguntarFaceit'
        if ($value -isnot [bool]) { return $null }
        $old = ConvertTo-ExtraBool (Get-ExtraProp $ctx.game 'perguntarFaceit') $true
        $msg['askFaceit'] = $value
        if ($value -ne $old) { [void]$changes.Add("Perguntar ao abrir a FACEIT: $(Get-SettingsFileValueText 'perguntarFaceit' $old) $([char]0x2192) $(Get-SettingsFileValueText 'perguntarFaceit' $value)") }
    }
    if (Test-StyleKey $raw 'abrirApps') {
        $open = Get-ExtraProp $raw 'abrirApps'
        if ($open -isnot [array] -or $open.Count -gt $GAME_OPEN_MAX) { return $null }
        $savedOpen = Get-ExtraProp $ctx.game 'abrirApps'
        $saved = @{}
        foreach ($entry in @($savedOpen)) { if ($entry -and $entry.id -is [string] -and $entry.id) { $saved[$entry.id] = [string]$entry.nome } }
        foreach ($entry in $open) { if (-not (Test-SettingsFileApp $entry)) { return $null } }
        $ids = New-Object System.Collections.ArrayList
        $names = @(foreach ($entry in $open) {
            $id = [string]$entry.id
            if (Test-GameOpenBlocked $id $entry.nome @()) { Add-SettingsSkip $skips "Abrir $($entry.nome)" 'anti-cheat nunca entra'; continue }
            if (-not $saved.ContainsKey($id) -and -not $ctx.startApps.ContainsKey($id)) { Add-SettingsSkip $skips "Abrir $($entry.nome)" $SETTINGS_WHY_START; continue }
            [void]$ids.Add($id)
            $(if ($saved.ContainsKey($id)) { $saved[$id] } else { [string]$ctx.startApps[$id] })
        })
        $msg['openApps'] = [object[]]$ids.ToArray()
        & $diff 'Abrir' @($saved.Values) $names
    }
    @{ changes = [object[]]$changes.ToArray(); message = $msg }
}

# Blocos crus do arquivo -> plano: @{ groups = { id = parte }; skipped }. Refeito ao aplicar, com os ajustes daquela hora
function New-SettingsImportPlan($blocks, $ctx) {
    $groups = [ordered]@{}
    $skipped = New-Object System.Collections.ArrayList
    $seen = @{}
    foreach ($id in $SETTINGS_FILE_GROUPS.Keys) {
        if (-not (Test-StyleKey $blocks $id)) { continue }
        $raw = Get-ExtraProp $blocks $id
        $skips = New-Object System.Collections.ArrayList
        $part = $null
        if (Test-StyleObject $raw) {
            if ($id -ceq 'aparencia') { $part = Read-SettingsImportLook $raw $ctx $skips }
            elseif ($id -ceq 'apps') { $part = Read-SettingsImportApps $raw $ctx $skips }
            elseif ($id -ceq 'modoJogo') { $part = Read-SettingsImportGame $raw $ctx $skips }
            else { $part = Read-SettingsImportKeys $id $raw $ctx $skips }
        }
        if ($null -eq $part) { $skips.Clear(); Add-SettingsSkip $skips $SETTINGS_FILE_GROUPS[$id] $SETTINGS_WHY_VALUE } else { $groups[$id] = $part }
        foreach ($skip in $skips) { $sig = "$($skip.what)|$($skip.why)"; if (-not $seen.ContainsKey($sig)) { $seen[$sig] = $true; [void]$skipped.Add($skip) } }
    }
    @{ groups = $groups; skipped = $skipped }
}

# Perfis do arquivo na seção daqui. Devolve @{ settings; section; switched }: os ajustes de depois, a seção perfis nova e se a aparência de agora mudou.
# Mesmo nome troca (as condições de monitor e rede daqui ficam); sem perfis aqui, o estado de agora vira o primeiro, como ao criar um
function Join-SettingsImportProfiles($settings, $ctx, $look, [bool]$turnOn) {
    $now = Get-ProfileSlice $ctx.settings $ctx.fellBack
    $list = New-Object System.Collections.ArrayList
    $draft = @{ lista = $list }
    if ($ctx.profiles) {
        $copy = ConvertTo-ProfileSection $ctx.profiles
        foreach ($entry in $copy.lista) { [void]$list.Add($entry) }
        $draft.ativo = $copy.ativo; $draft.padrao = $copy.padrao; $draft.escolha = $copy.escolha
    } else {
        $names = @($look.list | ForEach-Object { $_.name })
        $first = @($PROFILE_FIRST_NAME, $PROFILE_FIRST_NAME_ALT) + @(2..9 | ForEach-Object { "$PROFILE_FIRST_NAME_ALT $_" }) | Where-Object { $names -notcontains $_ } | Select-Object -First 1
        $id = New-ProfileId $null
        [void]$list.Add([ordered]@{ id = $id; nome = $first; icone = 'home'; ajustes = $now; quando = $null })
        $draft.ativo = $id; $draft.padrao = $id
    }
    $target = $draft.ativo
    $replaced = $false   # o ligado foi trocado pelo do arquivo?
    foreach ($item in $look.list) {
        if ($item.id) {
            $entry = Find-Profile $draft $item.id
            $entry.icone = $item.icon; $entry.ajustes = $item.slice; $entry.quando.jogo = $item.game
            if ($item.id -ceq $draft.ativo) { $replaced = $true }
        } else {
            $entry = [ordered]@{ id = (New-ProfileId $draft); nome = $item.name; icone = $item.icon; ajustes = $item.slice; quando = @{ jogo = $item.game } }
            [void]$list.Add($entry)
        }
        if ($turnOn -and $item.name -eq $look.active) { $target = $entry.id }
    }
    $section = ConvertTo-ProfileSection $draft
    $switched = $target -cne $section.ativo
    if ($switched -and -not $replaced) { (Find-Profile $section $section.ativo).ajustes = $now }   # o que sai guarda os ajustes de agora
    if ($switched) { Set-ProfileChoice $section $target }
    $next = $settings
    if ($switched -or $replaced) {
        $section.ativo = $target
        $next = Merge-ProfileSlice $settings (Find-Profile $section $target).ajustes
        (Find-Profile $section $target).ajustes = Get-ProfileSlice $next
    }
    @{ settings = $next; section = $section; switched = ($switched -or $replaced) }
}

# ----- aplicar e voltar -----

# Grava um texto por .tmp e troca, para nunca ficar pela metade
function Write-SettingsUndoFile([string]$text) {
    $null = New-Item -ItemType Directory -Force -Path $DATA
    $tmpFile = "$SETTINGS_UNDO_FILE.tmp"
    [IO.File]::WriteAllText($tmpFile, $text, (New-Object System.Text.UTF8Encoding $false))
    if ([IO.File]::Exists($SETTINGS_UNDO_FILE)) { [IO.File]::Replace($tmpFile, $SETTINGS_UNDO_FILE, [NullString]::Value) } else { [IO.File]::Move($tmpFile, $SETTINGS_UNDO_FILE) }
}

# Como está agora o que os blocos $ids vão mudar. Nunca leva celular nem api: voltar não pode religar um acesso desligado depois
function New-SettingsUndo($ctx, $ids) {
    $keys = [ordered]@{}
    foreach ($id in $ids) { if ($SETTINGS_FILE_KEYS.Contains($id)) { $keys[$id] = Get-SettingsFileSection $ctx.settings $id } }
    $undo = [ordered]@{ tipo = $SETTINGS_UNDO_KIND; formato = $SETTINGS_FILE_FORMAT; grupos = [object[]]@($ids); ajustes = $keys }
    if ($ids -ccontains 'aparencia') { $undo['aparencia'] = Get-ProfileSlice $ctx.settings $ctx.fellBack; $undo['perfis'] = $ctx.profiles }
    if ($ids -ccontains 'apps') { $undo['fixados'] = [object[]]@($ctx.pinned) }
    if ($ids -ccontains 'modoJogo') { $undo['modoJogo'] = $ctx.game }
    $undo
}

function Save-SettingsPins($pins) {
    Save-PinnedApps $pins
    if (Get-Command Send-AppList -ErrorAction SilentlyContinue) { Send-AppList }
    if (Get-Command Update-Dock -ErrorAction SilentlyContinue) { Update-Dock }   # com o dock à mostra, já aparece
}

function Copy-NotchSettings {
    $next = [ordered]@{}
    foreach ($entry in $script:notchSettings.GetEnumerator()) { $next[$entry.Key] = $entry.Value }
    $next
}

# Grava e aplica a seção notch (e a perfis, com -Look) numa vez. $layoutIn: entrou uma aparência nova; perfil só acrescentado não mexe no modo de agora
function Complete-SettingsImport($next, [switch]$Look, $section, [bool]$layoutIn = $true) {
    $script:notchSettings = $next
    if (-not $Look) { $null = Complete-NotchSettingsSave; return }
    if ($layoutIn) { $script:dockFellBack = $false }   # vale o modo que entrou: "Os dois" tenta abrir o dock de novo
    $script:profiles = $section
    $script:profilesChangedSent = $false
    $null = Complete-NotchSettingsSave -Extra ([ordered]@{ perfis = $section })
    Send-Profiles
}

function Invoke-SettingsImport($plan, $ids, [bool]$turnOn, $ctx) {
    $next = Copy-NotchSettings
    $touched = $false
    foreach ($id in $ids) { if ($plan.groups[$id].Contains('values')) { Set-SettingsFileSection $next $plan.groups[$id].values; $touched = $true } }
    if ($ids -ccontains 'aparencia') {
        $part = $plan.groups['aparencia']
        if ($null -ne $part.slice) { Complete-SettingsImport (Merge-ProfileSlice $next $part.slice) -Look -section $ctx.profiles }
        else { $joined = Join-SettingsImportProfiles $next $ctx $part $turnOn; Complete-SettingsImport $joined.settings -Look -section $joined.section -layoutIn $joined.switched }
    } elseif ($touched) { Complete-SettingsImport $next }
    if ($ids -ccontains 'modoJogo') { Save-GameConfig ([pscustomobject]$plan.groups['modoJogo'].message) }
    if ($ids -ccontains 'apps') { $new = $plan.groups['apps'].pins; if ($new.Count) { Save-SettingsPins (@($ctx.pinned) + $new) } }
}

# Volta o que a última importação mudou. $false = sem cópia que sirva
function Restore-SettingsImport {
    $undo = $null
    try { $undo = [IO.File]::ReadAllText($SETTINGS_UNDO_FILE) | ConvertFrom-Json } catch {}
    $kind = Get-ExtraProp $undo 'tipo'
    $ids = Get-ExtraProp $undo 'grupos'
    if ($kind -cne $SETTINGS_UNDO_KIND -or $ids -isnot [array]) { return $false }
    $next = Copy-NotchSettings
    $keys = Get-ExtraProp $undo 'ajustes'
    $touched = $false
    foreach ($id in $SETTINGS_FILE_KEYS.Keys) {
        if ($ids -ccontains $id) { Set-SettingsFileSection $next (Get-SettingsFileSection (Get-ExtraProp $keys $id) $id); $touched = $true }
    }
    if ($ids -ccontains 'aparencia') { Complete-SettingsImport (Merge-ProfileSlice $next (Get-ExtraProp $undo 'aparencia')) -Look -section (ConvertTo-ProfileSection (Get-ExtraProp $undo 'perfis')) }
    elseif ($touched) { Complete-SettingsImport $next }
    if ($ids -ccontains 'modoJogo') {
        $game = Get-ExtraProp $undo 'modoJogo'
        Save-NoteConfigSections ([ordered]@{ modoJogo = $game })   # a seção inteira como era: o Save-GameConfig tiraria o app que saiu do Iniciar
        $script:anticheatPause = [bool](Get-ExtraProp $game 'pausarFpsComAnticheat')
        Update-FpsNeed
    }
    if ($ids -ccontains 'apps') { $pins = Get-ExtraProp $undo 'fixados'; Save-SettingsPins @($pins | Where-Object { $_ }) }
    Remove-Item -LiteralPath $SETTINGS_UNDO_FILE -Force
    $true
}

# ----- mensagens -----

# Manda o estado. $data: file, version, token, groups, skipped, profile e error, os que houver. Resultado (tudo menos idle e preview) fica guardado para quando a tela abrir de novo
function Send-SettingsTransfer([string]$state, [hashtable]$data = @{}) {
    $message = @{
        type = 'settingsTransfer'; state = $state; token = $data['token']; file = $data['file']; version = $data['version']; profile = $data['profile']; error = $data['error']
        groups = [object[]]@($data['groups'] | Where-Object { $_ }); skipped = [object[]]@($data['skipped'] | Where-Object { $_ }); undo = [IO.File]::Exists($SETTINGS_UNDO_FILE)
    }
    if ($state -cin 'saved', 'done', 'undone', 'error') { $script:settingsFileLast = @{ at = (& $script:SETTINGS_FILE_CLOCK); message = $message } } else { $script:settingsFileLast = $null }
    Send-ToUi $message
}

function Send-SettingsTransferError([string]$code, [string]$file = '') {
    $data = @{ error = $code }
    if ($file) { $data.file = $file }
    Write-NotchLog "Levar ajustes: recusado ($code)"
    Send-SettingsTransfer 'error' $data
}

function Test-SettingsFileFresh($item) { [bool]($item -and ((& $script:SETTINGS_FILE_CLOCK) - $item.at).TotalMinutes -lt $SETTINGS_IMPORT_TTL_MIN) }

# Prévia da memória -> interface
function Send-SettingsImportPreview {
    $import = $script:settingsImport
    $plan = New-SettingsImportPlan $import.blocks (Get-SettingsFileContext -Import)
    $groups = @(foreach ($id in $plan.groups.Keys) {
        $changes = [object[]]@($plan.groups[$id].changes)
        @{ id = $id; label = $SETTINGS_FILE_GROUPS[$id]; changes = $changes; on = ($changes.Count -gt 0 -and $id -cne 'modoJogo') }   # Modo Jogo fecha programas: só entra se ele marcar
    })
    $data = @{ token = $import.token; file = $import.file; version = $import.version; groups = $groups; skipped = $plan.skipped }
    if ($plan.groups.Contains('aparencia') -and $plan.groups['aparencia'].active) { $data.profile = $plan.groups['aparencia'].active }
    Send-SettingsTransfer 'preview' $data
    Write-NotchLog "Levar ajustes: prévia com $($groups.Count) blocos e $($plan.skipped.Count) avisos"
}

# A tela abriu: a prévia ainda válida, o último resultado recente ou nada
function Send-SettingsTransferState {
    if (Test-SettingsFileFresh $script:settingsImport) { Send-SettingsImportPreview; return }
    $script:settingsImport = $null
    if (Test-SettingsFileFresh $script:settingsFileLast) { $message = $script:settingsFileLast.message; $message.undo = [IO.File]::Exists($SETTINGS_UNDO_FILE); Send-ToUi $message }
    else { Send-SettingsTransfer 'idle' }
}

# Salvar num arquivo (depois da caixa)
function Show-SettingsExport {
    $script:settingsFilePicking = $true
    try {
        $path = & $script:SETTINGS_SAVE_PICKER ('notch-ajustes-{0:yyyy-MM-dd}.json' -f (Get-Date))
        if (-not $path) { Send-SettingsTransferState; return }
        $file = New-SettingsFile (Get-SettingsFileContext) $VERSION
        [IO.File]::WriteAllText([string]$path, (ConvertTo-NoteJson $file.doc) + "`n", (New-Object System.Text.UTF8Encoding $false))
        Send-SettingsTransfer 'saved' @{ file = (ConvertTo-SettingsFileText ([IO.Path]::GetFileName([string]$path))); version = $VERSION; skipped = $file.skipped }
        Write-NotchLog "Levar ajustes: arquivo salvo ($(@($file.doc.blocos.Keys) -join ', ')), $($file.skipped.Count) de fora"
    } catch { Write-NotchLog "Levar ajustes (salvar): $($_.Exception.GetType().Name)"; Send-SettingsTransferError 'write' }
    finally { $script:settingsFilePicking = $false }
}

# Abrir um arquivo (depois da caixa)
function Show-SettingsImport {
    $script:settingsFilePicking = $true
    try {
        $path = & $script:SETTINGS_OPEN_PICKER
        if (-not $path) { Send-SettingsTransferState; return }
        $script:settingsImport = $null
        $file = Read-SettingsFile ([string]$path)
        if ($file.error) { Send-SettingsTransferError $file.error $file.name; return }
        $script:settingsImport = @{ token = [guid]::NewGuid().ToString('N'); at = (& $script:SETTINGS_FILE_CLOCK); file = $file.name; version = $file.version; blocks = $file.blocks }
        Send-SettingsImportPreview
    } catch { $script:settingsImport = $null; Write-NotchLog "Levar ajustes (abrir): $($_.Exception.GetType().Name)"; Send-SettingsTransferError 'read' }
    finally { $script:settingsFilePicking = $false }
}

function Invoke-SettingsImportApply($msg) {
    $import = $script:settingsImport
    $token = Get-ExtraProp $msg 'token'
    if (-not (Test-SettingsFileFresh $import) -or $token -isnot [string] -or $token -cne $import.token) { Send-SettingsTransferError 'expired'; return }
    $ctx = Get-SettingsFileContext -Import
    $plan = New-SettingsImportPlan $import.blocks $ctx
    $wanted = Get-ExtraProp $msg 'groups'
    $turnOn = (Get-ExtraProp $msg 'turnOn') -is [bool] -and [bool]$msg.turnOn -and $plan.groups.Contains('aparencia') -and [bool]$plan.groups['aparencia'].active
    $ids = @(foreach ($id in $plan.groups.Keys) { if (@($wanted) -ccontains $id -and ($plan.groups[$id].changes.Count -or ($turnOn -and $id -ceq 'aparencia'))) { $id } })
    if (-not $ids.Count) { Send-SettingsTransferError 'empty' $import.file; return }
    try { Write-SettingsUndoFile ((ConvertTo-NoteJson (New-SettingsUndo $ctx $ids)) + "`n") }
    catch { Write-NotchLog "Levar ajustes (guardar a volta): $($_.Exception.GetType().Name)"; Send-SettingsTransferError 'write' $import.file; return }   # sem a cópia, não muda nada
    $script:settingsImport = $null
    try { Invoke-SettingsImport $plan $ids $turnOn $ctx }
    catch { Write-NotchLog "Levar ajustes (aplicar): $($_.Exception.GetType().Name)"; Send-SettingsTransferError 'write' $import.file; return }
    $total = 0
    foreach ($id in $ids) { $total += $plan.groups[$id].changes.Count }
    Write-NotchLog "Levar ajustes: aplicado ($($ids -join ', ')), $total mudanças, $($plan.skipped.Count) avisos"
    Send-SettingsTransfer 'done' @{ file = $import.file; version = $import.version; skipped = $plan.skipped }
}

function Invoke-SettingsImportUndo {
    $script:settingsImport = $null
    try { $ok = Restore-SettingsImport } catch { Write-NotchLog "Levar ajustes (voltar): $($_.Exception.GetType().Name)"; Send-SettingsTransferError 'write'; return }
    if (-not $ok) { Send-SettingsTransferError 'undo'; return }
    Write-NotchLog 'Levar ajustes: voltou como era antes da importação'
    Send-SettingsTransfer 'undone'
}

# A caixa roda fora do tratador da mensagem: a janela do notch segue viva
function Start-SettingsFileDialog([Action]$job) {
    if ($win -and $win.Dispatcher) { [void]$win.Dispatcher.BeginInvoke($job, [System.Windows.Threading.DispatcherPriority]::Background) } else { $job.Invoke() }
}

# Mensagens da interface. Todas respondem com settingsTransfer. No Modo Jogo e em tela cheia só a leitura do estado e o cancelar passam
function Invoke-SettingsTransferAction($msg) {
    $type = [string]$msg.type
    if ($type -ceq 'settingsTransfer') { Send-SettingsTransferState; return }
    if ($type -ceq 'settingsImportCancel') { $script:settingsImport = $null; Send-SettingsTransfer 'idle'; return }
    if ($script:settingsFilePicking) { return }
    if ($script:gameOn -or $script:fullscreen) { Send-SettingsTransferError 'busy'; return }
    switch -CaseSensitive ($type) {
        'settingsExport'      { Start-SettingsFileDialog { Show-SettingsExport } }
        'settingsImportPick'  { Start-SettingsFileDialog { Show-SettingsImport } }
        'settingsImportApply' { Invoke-SettingsImportApply $msg }
        'settingsImportUndo'  { Invoke-SettingsImportUndo }
    }
}
