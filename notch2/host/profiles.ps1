# ---------- PERFIS ----------
# Conjuntos de ajustes que se trocam de uma vez. Seção "perfis" do config.json, ao lado de "notch" (contrato: CONTRATOS.md §5.3 e §2.2).
# O perfil ligado são os ajustes de agora: a seção "notch" continua sendo a única verdade do que vale, e a cópia salva do perfil ligado (`ajustes`)
# é como ele estava ao ligar. Trocar = guardar os ajustes de agora no perfil que sai, juntar os do que entra e gravar tudo numa vez.
# Sem perfil criado a seção não existe e nada muda. Log: só o id e o motivo, nunca o nome.
# Usa:       $script:notchSettings, $CLOSED_ITEMS, ConvertFrom-UiNotchSettings, Complete-NotchSettingsSave, Send-NotchSettings (settings.ps1); conversões de settings-extra.ps1;
#            Read-NoteConfig, Save-NoteConfigSections, ConvertTo-NoteJson (config.ps1); Save-NotchSection (monitors.ps1); $script:dockFellBack (dock-window.ps1);
#            Set-ProfileChoice (profiles-auto.ps1); Send-ToUi (window.ps1); Write-NotchLog (notch2.ps1)
# Expõe:     $script:profiles (a seção limpa ou $null), Initialize-Profiles, Get-ActiveProfileId, Test-ProfileStale, Sync-ProfilesChanged, Send-Profiles, Switch-NotchProfile, Invoke-ProfileAction
# Mensagens: profiles, profileApply, profileCreate, profileRename, profileDelete, profileRestore (da interface); profiles (para a interface)

$PROFILE_MAX = 8
$PROFILE_NAME_MAX = 24
$PROFILE_ICONS = 'home', 'briefcase', 'gamepad', 'moon', 'monitor', 'star'
$PROFILE_ICON_DEFAULT = 'star'
$PROFILE_FIRST_NAME = 'Principal'    # nome dado ao estado de antes quando se cria o primeiro perfil
$PROFILE_FIRST_NAME_ALT = 'Anterior' # ... se o perfil novo já se chama Principal
# O que é do perfil (chaves da seção notch). O resto é sempre global: chave nova de ajuste só entra num perfil se vier para cá
$PROFILE_KEYS = 'tamanho', 'modo', 'variante', 'fino', 'abrirPainel', 'fechado', 'itens', 'estilo', 'visual', 'neko', 'esconderBarra', 'som'
$PROFILE_DOCK_KEYS = 'abertos', 'reservar', 'reservarNeko', 'status', 'data', 'miniaturas', 'notificacoes', 'abertosPrimeiro', 'bandeja', 'esconderBarra', 'borda', 'esconderSozinho', 'ampliar'

$script:profiles = $null                 # seção "perfis" limpa; $null = nenhum perfil
$script:profilesChangedSent = $false     # último `changed` mandado à interface

# ----- conversões (funções puras) -----

# Valor de uma chave da fatia, pelos mesmos conversores do config.json; $null = não vale (a chave sai e o ajuste de agora fica)
function ConvertTo-ProfileValue([string]$key, $raw) {
    if ($key -cin 'fino', 'esconderBarra', 'som') { if ($raw -is [bool]) { return $raw }; return $null }
    if ($key -ceq 'tamanho') { if ($raw -is [string] -and $raw -in 'P', 'M', 'G') { return $raw.ToUpperInvariant() }; return $null }
    if ($key -ceq 'modo') { if ($raw -is [string] -and $raw -in $MODES) { return (ConvertTo-Layout $raw) }; return $null }
    if ($key -ceq 'abrirPainel') { if ($raw -is [string] -and $raw -in 'passar', 'clicar') { return (ConvertTo-OpenPanel $raw) }; return $null }
    if (-not (Test-StyleObject $raw)) { return $null }
    if ($key -ceq 'variante') { return (ConvertTo-Variants $raw) }
    if ($key -ceq 'itens') { return (ConvertTo-SurfaceItems $raw) }
    if ($key -ceq 'estilo') { return (ConvertTo-StyleSettings $raw $null) }
    if ($key -ceq 'visual') { return (ConvertTo-VisualSettings $raw) }
    if ($key -ceq 'neko') { return (ConvertTo-NekoSettings $raw) }
    $flags = [ordered]@{}
    if ($key -ceq 'fechado') {
        foreach ($k in $CLOSED_ITEMS) { $v = Get-ExtraProp $raw $k; if ($v -is [bool]) { $flags[$k] = $v } }
        return $flags
    }
    if ($key -ceq 'dock') {
        foreach ($k in $PROFILE_DOCK_KEYS) {
            $v = Get-ExtraProp $raw $k
            if ($k -ceq 'borda') { if ($v -is [string] -and $v -cin 'base', 'topo') { $flags[$k] = $v } }
            elseif ($v -is [bool]) { $flags[$k] = $v }
        }
        return $flags
    }
    $null
}

# Fatia (os `ajustes` de um perfil) limpa: só chaves do perfil, na ordem fixa. Chave ausente ou inválida fica de fora
function ConvertTo-ProfileSlice($raw) {
    $slice = [ordered]@{}
    foreach ($key in @($PROFILE_KEYS) + 'dock') {
        $value = ConvertTo-ProfileValue $key (Get-ExtraProp $raw $key)
        if ($null -ne $value) { $slice[$key] = $value }
    }
    $slice
}

# Ajustes (a seção notch limpa) -> fatia completa. Guarda o "vazio" de propósito (itens {}, esconderSozinho e ampliar false): no config essas chaves somem
# no padrão, e sem elas o perfil herdaria o valor do outro. $fellBack: o dock de "Os dois" não abriu e o modo notch é só da memória; a escolha dele é ambos
function Get-ProfileSlice($settings, [bool]$fellBack = $false) {
    $raw = [ordered]@{}
    foreach ($key in $PROFILE_KEYS) { $raw[$key] = Get-ExtraProp $settings $key }
    if ($null -eq $raw['itens']) { $raw['itens'] = [ordered]@{} }
    if ($fellBack -and $raw['modo'] -ceq 'notch') { $raw['modo'] = 'ambos' }
    $dock = Get-ExtraProp $settings 'dock'
    $raw['dock'] = [ordered]@{}
    foreach ($key in $PROFILE_DOCK_KEYS) { $raw['dock'][$key] = Get-ExtraProp $dock $key }
    foreach ($key in $DOCK_OPTIONAL_FLAGS) { $raw['dock'][$key] = [bool]$raw['dock'][$key] }
    ConvertTo-ProfileSlice $raw
}

# Ajustes + fatia -> ajustes novos (não mexe em $settings). O que não é do perfil, ou não está na fatia, fica como está
function Merge-ProfileSlice($settings, $slice) {
    $next = [ordered]@{}
    foreach ($entry in $settings.GetEnumerator()) { $next[$entry.Key] = $entry.Value }
    $clean = ConvertTo-ProfileSlice $slice
    foreach ($key in @($clean.Keys)) {
        if ($key -ceq 'itens') {
            if (Test-SurfaceItemsSet $clean['itens']) { $next['itens'] = $clean['itens'] } else { $next.Remove('itens') }   # vazio não fica nos ajustes, como em Get-NotchSettings
        } elseif ($key -ceq 'fechado') {
            $closed = [ordered]@{}
            foreach ($k in $CLOSED_ITEMS) { $closed[$k] = $(if ($clean['fechado'].Contains($k)) { $clean['fechado'][$k] } else { [bool](Get-ExtraProp $settings.fechado $k) }) }
            $next['fechado'] = $closed
        } elseif ($key -ceq 'dock') {
            $raw = [ordered]@{}
            foreach ($entry in $settings.dock.GetEnumerator()) { $raw[$entry.Key] = $entry.Value }
            foreach ($k in $clean['dock'].Keys) { $raw[$k] = $clean['dock'][$k] }
            $dock = ConvertTo-DockSettings $raw
            $map = Get-ExtraProp $settings.dock 'notificacoesMapa'
            if ($map -and $map.Count) { $dock['notificacoesMapa'] = $map }
            $next['dock'] = $dock
        } else { $next[$key] = $clean[$key] }
    }
    $next
}

# Voltar para esta fatia mudaria alguma coisa? (só conta o que está nela)
function Test-ProfileChanged($settings, $slice, [bool]$fellBack = $false) {
    $now = Get-ProfileSlice $settings $fellBack
    $clean = ConvertTo-ProfileSlice $slice
    foreach ($key in $clean.Keys) {
        if ($key -cin 'dock', 'fechado') { foreach ($k in $clean[$key].Keys) { if ($clean[$key][$k] -cne $now[$key][$k]) { return $true } } }
        elseif ((ConvertTo-NoteJson $clean[$key]) -cne (ConvertTo-NoteJson $now[$key])) { return $true }
    }
    $false
}

# Nome aparado, de 1 a 24, sem caractere de controle; $null se não vale
function ConvertTo-ProfileName($value) {
    if ($value -isnot [string]) { return $null }
    $name = $value.Trim()
    if ($name.Length -lt 1 -or $name.Length -gt $PROFILE_NAME_MAX -or $name -match '\p{Cc}') { return $null }
    $name
}

function ConvertTo-ProfileIcon($value, [string]$fallback = $PROFILE_ICON_DEFAULT) {
    if ($value -is [string] -and $PROFILE_ICONS -ccontains $value) { return $value }
    $fallback
}

# Um alvo de condição: { <$keyName>; nome } ou $null
function ConvertTo-ProfileTarget($raw, [string]$keyName) {
    if (-not (Test-StyleObject $raw)) { return $null }
    $key = Get-ExtraProp $raw $keyName
    if ($key -isnot [string] -or $key.Length -lt 1 -or $key.Length -gt 256 -or $key -match '\p{Cc}') { return $null }
    $label = Get-ExtraProp $raw 'nome'
    $label = $(if ($label -is [string]) { ($label -replace '\p{Cc}', '').Trim() } else { '' })
    if ($label.Length -gt 80) { $label = $label.Substring(0, 80) }
    [ordered]@{ $keyName = $key; nome = $label }
}

# Condições de um perfil (quando): { jogo; monitor = $null | 'qualquer' | { chave; nome }; rede = $null | { id; nome } }
function ConvertTo-ProfileWhen($raw) {
    $monitor = Get-ExtraProp $raw 'monitor'
    if (-not ($monitor -is [string] -and $monitor -ceq 'qualquer')) { $monitor = ConvertTo-ProfileTarget $monitor 'chave' }
    $network = ConvertTo-ProfileTarget (Get-ExtraProp $raw 'rede') 'id'
    [ordered]@{ jogo = (ConvertTo-ExtraBool (Get-ExtraProp $raw 'jogo') $false); monitor = $monitor; rede = $network }
}

# Seção "perfis" do config.json -> limpa (cópia nova), ou $null sem nenhum perfil válido. Perfil inválido sai; `ativo` e `padrao` que não existem viram o primeiro
function ConvertTo-ProfileSection($raw) {
    if (-not (Test-StyleObject $raw)) { return $null }
    $list = New-Object System.Collections.ArrayList
    $names = @{}   # não diferencia maiúsculas
    $ids = @{}
    $rawList = Get-ExtraProp $raw 'lista'   # numa variável: dentro de @( ) a lista viria embrulhada
    foreach ($entry in @($rawList)) {
        if ($list.Count -ge $PROFILE_MAX) { break }
        $id = Get-ExtraProp $entry 'id'
        $name = ConvertTo-ProfileName (Get-ExtraProp $entry 'nome')
        $slice = Get-ExtraProp $entry 'ajustes'
        if ($id -isnot [string] -or $id -cnotmatch '^[a-z0-9]{8}\z' -or $ids.ContainsKey($id)) { continue }
        if (-not $name -or $names.ContainsKey($name) -or -not (Test-StyleObject $slice)) { continue }
        $ids[$id] = $true; $names[$name] = $true
        [void]$list.Add([ordered]@{
            id = $id; nome = $name; icone = (ConvertTo-ProfileIcon (Get-ExtraProp $entry 'icone'))
            ajustes = (ConvertTo-ProfileSlice $slice); quando = (ConvertTo-ProfileWhen (Get-ExtraProp $entry 'quando'))
        })
    }
    if (-not $list.Count) { return $null }
    $active = Get-ExtraProp $raw 'ativo'
    if ($active -isnot [string] -or -not $ids.ContainsKey($active)) { $active = $list[0].id }
    $fallback = Get-ExtraProp $raw 'padrao'
    if ($fallback -isnot [string] -or -not $ids.ContainsKey($fallback)) { $fallback = $list[0].id }
    $section = [ordered]@{ formato = 1; ativo = $active; padrao = $fallback; lista = [object[]]$list.ToArray() }
    # escolha manual (profiles-auto.ps1): só com o perfil ainda na lista
    $choice = Get-ExtraProp $raw 'escolha'
    $chosen = Get-ExtraProp $choice 'perfil'
    $signal = Get-ExtraProp $choice 'sinal'
    if ($chosen -is [string] -and $ids.ContainsKey($chosen) -and $signal -is [string] -and $signal.Length -le 2000) { $section['escolha'] = [ordered]@{ perfil = $chosen; sinal = $signal } }
    $section
}

# O perfil do id na seção, ou $null
function Find-Profile($section, [string]$id) {
    if ($section) { foreach ($entry in $section.lista) { if ($entry.id -ceq $id) { return $entry } } }
    $null
}

# O nome já é de outro perfil? ($exceptId: o próprio, ao renomear)
function Test-ProfileNameUsed($section, [string]$name, [string]$exceptId = '') {
    if ($section) { foreach ($entry in $section.lista) { if ($entry.id -cne $exceptId -and $entry.nome -eq $name) { return $true } } }
    $false
}

function New-ProfileId($section) {
    $chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
    do { $id = -join (1..8 | ForEach-Object { $chars[(Get-Random -Maximum $chars.Length)] }) } while (Find-Profile $section $id)
    $id
}

# ----- estado e interface -----

# Lê a seção do config.json (na abertura, depois de Get-NotchSettings)
function Initialize-Profiles {
    $script:profiles = ConvertTo-ProfileSection (Get-ExtraProp (Read-NoteConfig) 'perfis')
    $script:profilesChangedSent = $false
}

# Id do perfil ligado; '' sem perfis. Vai no notchConfig (campo profile)
function Get-ActiveProfileId { if ($script:profiles) { return $script:profiles.ativo }; '' }

# O notchConfigSave é de outro perfil? A interface manda o conjunto inteiro a cada mudança: um clique no instante da troca gravaria os ajustes do perfil antigo no novo.
# Sem o campo (interface antiga), vale como sempre
function Test-ProfileStale($msg) {
    $id = Get-ExtraProp $msg 'profile'
    if ($null -eq $id -or [string]$id -ceq (Get-ActiveProfileId)) { return $false }
    Write-NotchLog 'Perfis: salvamento de outro perfil recusado'
    $true
}

function Test-ActiveProfileChanged {
    if (-not $script:profiles) { return $false }
    Test-ProfileChanged $script:notchSettings (Find-Profile $script:profiles $script:profiles.ativo).ajustes ([bool]$script:dockFellBack)
}

# Condições (pt) -> interface (en). Só texto, booleano ou { key; name }: o Send-ToUi corta na profundidade 5
function ConvertTo-UiProfileWhen($when) {
    $monitor = $null
    if ($when.monitor -is [string]) { $monitor = 'any' } elseif ($when.monitor) { $monitor = @{ key = $when.monitor.chave; name = $when.monitor.nome } }
    $network = $null
    if ($when.rede) { $network = @{ key = $when.rede.id; name = $when.rede.nome } }
    @{ game = [bool]$when.jogo; monitor = $monitor; network = $network }
}

# Manda a lista. $problem: por que o último pedido não valeu ('name' | 'limit' | 'missing'); vazio = null
function Send-Profiles([string]$problem = '') {
    $changed = Test-ActiveProfileChanged
    $script:profilesChangedSent = $changed
    $items = New-Object System.Collections.ArrayList
    if ($script:profiles) {
        foreach ($entry in $script:profiles.lista) {
            $mode = Get-ExtraProp $entry.ajustes 'modo'
            if ($entry.id -ceq $script:profiles.ativo) { $mode = (Get-ProfileSlice $script:notchSettings ([bool]$script:dockFellBack)).modo }   # o ligado: o modo de agora
            [void]$items.Add(@{
                id = $entry.id; name = $entry.nome; icon = $entry.icone; layout = (ConvertTo-UiLayout $mode)
                fallback = ($entry.id -ceq $script:profiles.padrao); when = (ConvertTo-UiProfileWhen $entry.quando)
            })
        }
    }
    $reason = $null
    if ($problem) { $reason = $problem }
    Send-ToUi @{ type = 'profiles'; active = (Get-ActiveProfileId); changed = $changed; max = $PROFILE_MAX; error = $reason; items = [object[]]$items.ToArray() }
}

# Fim de todo salvamento (settings.ps1): avisa quando o perfil ligado passa a "mudado" ou deixa de estar
function Sync-ProfilesChanged {
    if ($script:profiles -and (Test-ActiveProfileChanged) -ne $script:profilesChangedSent) { Send-Profiles }
}

# ----- trocar e editar -----

# Liga o perfil $id de $next (cópia da seção, ainda não gravada): guarda os ajustes de agora no que sai, junta os do que entra e grava notch e perfis juntos.
# -Boot: só memória e arquivo (na abertura quem aplica é o Use-NotchSettings que vem logo depois)
function Enter-Profile($next, [string]$id, [string]$why, [switch]$Boot) {
    $leaving = Find-Profile $next $next.ativo   # $null se acabou de ser apagado
    if ($leaving) { $leaving.ajustes = Get-ProfileSlice $script:notchSettings ([bool]$script:dockFellBack) }
    $entering = Find-Profile $next $id
    $script:notchSettings = Merge-ProfileSlice $script:notchSettings $entering.ajustes
    $script:dockFellBack = $false                                     # vale o modo do perfil: "Os dois" tenta abrir o dock de novo
    $entering.ajustes = Get-ProfileSlice $script:notchSettings        # como ficou ao ligar (completa a chave que faltava na cópia)
    $next.ativo = $id
    $script:profiles = $next
    $script:profilesChangedSent = $false
    if ($Boot) { $null = Save-NotchSection -Extra ([ordered]@{ perfis = $next }) }
    else { $null = Complete-NotchSettingsSave -Extra ([ordered]@{ perfis = $next }); Send-Profiles }
    Write-NotchLog "Perfil $id ligado ($why)"
}

# Troca para o perfil. $why: 'manual' ou o motivo da troca automática (vai para o log). $false se ele não existe
function Switch-NotchProfile([string]$id, [string]$why, [switch]$Boot) {
    if (-not (Find-Profile $script:profiles $id)) { return $false }
    if ($id -ceq $script:profiles.ativo) { return $true }
    $next = ConvertTo-ProfileSection $script:profiles
    if ($why -ceq 'manual') { Set-ProfileChoice $next $id }
    Enter-Profile $next $id $why -Boot:$Boot
    $true
}

# Cria e liga. $uiSettings: no formato do notchConfigSave; sem ele, como está agora. O primeiro perfil guarda antes o estado atual como "Principal".
# Devolve o motivo da recusa ou ''
function New-NotchProfile($name, $icon, $uiSettings) {
    $clean = ConvertTo-ProfileName $name
    if (-not $clean -or (Test-ProfileNameUsed $script:profiles $clean)) { return 'name' }
    if ($script:profiles -and $script:profiles.lista.Count -ge $PROFILE_MAX) { return 'limit' }
    $now = Get-ProfileSlice $script:notchSettings ([bool]$script:dockFellBack)
    $slice = $now
    if (Test-StyleObject $uiSettings) {
        $converted = $null
        try { $converted = ConvertFrom-UiNotchSettings $uiSettings $script:notchSettings } catch {}
        if ($null -eq $converted) { Write-NotchLog 'Perfis: ajustes do perfil novo inválidos; criado como está agora' } else { $slice = Get-ProfileSlice $converted }
    }
    $next = $script:profiles
    if (-not $next) {
        $firstId = New-ProfileId $null
        $firstName = $(if ($clean -eq $PROFILE_FIRST_NAME) { $PROFILE_FIRST_NAME_ALT } else { $PROFILE_FIRST_NAME })
        $next = @{ ativo = $firstId; padrao = $firstId; lista = @(@{ id = $firstId; nome = $firstName; icone = 'home'; ajustes = $now }) }
    }
    $id = New-ProfileId $next
    $draft = @{ ativo = $next.ativo; padrao = $next.padrao; escolha = $next.escolha; lista = @($next.lista) + @{ id = $id; nome = $clean; icone = (ConvertTo-ProfileIcon $icon); ajustes = $slice } }
    $next = ConvertTo-ProfileSection $draft
    Set-ProfileChoice $next $id
    Enter-Profile $next $id 'criado'
    ''
}

function Rename-NotchProfile([string]$id, $name, $icon) {
    if (-not (Find-Profile $script:profiles $id)) { return 'missing' }
    $clean = ConvertTo-ProfileName $name
    if (-not $clean -or (Test-ProfileNameUsed $script:profiles $clean $id)) { return 'name' }
    $entry = Find-Profile $script:profiles $id
    $entry.nome = $clean
    $entry.icone = ConvertTo-ProfileIcon $icon $entry.icone
    Save-NoteConfigSections ([ordered]@{ perfis = $script:profiles })
    Send-Profiles
    ''
}

# Apagar o ligado: troca antes para o padrão (ou o primeiro). Apagar o padrão: o primeiro assume. Apagar o último: a seção sai e os ajustes ficam
function Remove-NotchProfile([string]$id) {
    if (-not (Find-Profile $script:profiles $id)) { return 'missing' }
    $rest = @($script:profiles.lista | Where-Object { $_.id -cne $id })
    if (-not $rest.Count) {
        $script:profiles = $null
        Save-NoteConfigSections ([ordered]@{ perfis = $null })
        Send-NotchSettings   # profile volta a ser vazio
        Send-Profiles
        Write-NotchLog "Perfil $id apagado (era o último)"
        return ''
    }
    $wasActive = $script:profiles.ativo -ceq $id
    $next = ConvertTo-ProfileSection @{ ativo = $script:profiles.ativo; padrao = $script:profiles.padrao; escolha = $script:profiles.escolha; lista = $rest }
    if ($wasActive) {
        $next.ativo = ''   # quem sai foi apagado: nada a guardar
        Enter-Profile $next $next.padrao 'o ligado foi apagado'
    } else {
        $script:profiles = $next
        Save-NoteConfigSections ([ordered]@{ perfis = $next })
        Send-Profiles
    }
    Write-NotchLog "Perfil $id apagado"
    ''
}

# Volta os ajustes para como estavam ao ligar o perfil
function Restore-NotchProfile {
    if (-not $script:profiles) { return 'missing' }
    if (Test-ActiveProfileChanged) {
        $script:notchSettings = Merge-ProfileSlice $script:notchSettings (Find-Profile $script:profiles $script:profiles.ativo).ajustes
        $script:dockFellBack = $false
        $script:profilesChangedSent = $false
        $null = Complete-NotchSettingsSave
        Write-NotchLog "Perfil $($script:profiles.ativo): voltou como estava ao ligar"
    }
    Send-Profiles
    ''
}

# Mensagens da interface. Todo pedido é respondido com `profiles`; recusado, com o motivo em `error`
function Invoke-ProfileAction($msg) {
    $problem = ''
    switch ([string]$msg.type) {
        'profiles'       { Send-Profiles }
        'profileApply'   {
            $isOn = $script:profiles -and $script:profiles.ativo -ceq [string]$msg.id
            if ($isOn) { Send-Profiles } elseif (-not (Switch-NotchProfile ([string]$msg.id) 'manual')) { $problem = 'missing' }
        }
        'profileCreate'  { $problem = New-NotchProfile $msg.name $msg.icon $msg.settings }
        'profileRename'  { $problem = Rename-NotchProfile ([string]$msg.id) $msg.name $msg.icon }
        'profileDelete'  { $problem = Remove-NotchProfile ([string]$msg.id) }
        'profileRestore' { $problem = Restore-NotchProfile }
    }
    if ($problem) { Send-Profiles $problem }
}
