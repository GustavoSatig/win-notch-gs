# ---------- CELULAR: AJUSTES DO NOTCH PELO CELULAR (notchConfigPatch) ----------
# O celular manda só as chaves de cima que mudou ({ type: 'notchConfigPatch', patch: { thin: true } }). O host valida DE NOVO (ConvertTo-PhoneSettingsPatch)
# e junta em cima do que está salvo, chave por chave (Merge-PhoneSettings); o resto do config.json (celular, api, teclaWin, dock, atalhos, contasUso,
# controle, posição...) nem é lido. Não passa pelo Invoke-UiMessage. Vale só pelo caminho do celular (Invoke-PhoneUiPass, phone-mirror.ps1).
# Log: só os nomes das chaves, nunca os valores. Contrato: CONTRATOS.md §9.
# Usa: $script:notchSettings, Complete-NotchSettingsSave (settings.ps1), ConvertFrom-Ui* (settings-extra.ps1), $CLOSED_ITEMS/$CLOSED_UI, $MODULE_KEYS/$MODULE_UI, Write-NotchLog

$PHONE_SETTINGS_KEYS        = @('size', 'layout', 'variant', 'thin', 'openPanel', 'closed', 'sound', 'focusMinutes', 'meetingAlerts', 'autoQueue', 'usageAlerts', 'neko', 'style', 'modules')
$PHONE_SETTINGS_MODULES_OUT = @('chat', 'work')   # módulos que o celular não liga nem desliga
$PHONE_SETTINGS_NEKO_KEYS   = @('glow', 'moods', 'species', 'accessories', 'gestures')
$PHONE_SETTINGS_STYLE_KEYS  = @('dockSameAsNotch', 'notch', 'dock', 'limitOnEdge')

# Objeto de JSON (não lista, não texto, não número)
function Test-PhoneObject($v) { ($v -is [System.Management.Automation.PSCustomObject]) }

# Objeto só com chaves de $allowed (sensível a maiúsculas) e valores booleanos
function Test-PhoneFlags($obj, [string[]]$allowed) {
    if (-not (Test-PhoneObject $obj)) { return $false }
    foreach ($p in $obj.PSObject.Properties) {
        if ($allowed -cnotcontains $p.Name -or $p.Value -isnot [bool]) { return $false }
    }
    $true
}

# Valida DE NOVO o patch e devolve um objeto novo só com o que passou, ou $null (motivo em $script:phoneUiWhy: campo ou confirmacao)
function ConvertTo-PhoneSettingsPatch($patch, [bool]$confirm = $false) {
    $bad = 'campo'
    if (-not (Test-PhoneObject $patch)) { $script:phoneUiWhy = $bad; return $null }
    $names = @($patch.PSObject.Properties.Name)
    if ($names.Count -lt 1 -or $names.Count -gt $PHONE_SETTINGS_KEYS.Count) { $script:phoneUiWhy = $bad; return $null }
    foreach ($n in $names) { if ($PHONE_SETTINGS_KEYS -cnotcontains $n) { $script:phoneUiWhy = $bad; return $null } }
    $out = [ordered]@{}
    foreach ($n in $names) {
        $v = $patch.$n
        switch ($n) {
            'size' { if ($v -isnot [string] -or @('P', 'M', 'G') -cnotcontains $v) { $script:phoneUiWhy = $bad; return $null }; $out[$n] = [string]$v }
            'layout' {
                if ($v -isnot [string] -or @('notch', 'dock', 'both') -cnotcontains $v) { $script:phoneUiWhy = $bad; return $null }
                if (-not $confirm) { $script:phoneUiWhy = 'confirmacao'; return $null }   # Notch, Dock e Os dois (both) mexem na barra do Windows: só com a confirmação do celular
                $out[$n] = [string]$v
            }
            'variant' {
                if (-not (Test-PhoneObject $v) -or @($v.PSObject.Properties.Name).Count -ne 2) { $script:phoneUiWhy = $bad; return $null }
                $vn = $v.PSObject.Properties['notch']; $vd = $v.PSObject.Properties['dock']
                if (-not $vn -or -not $vd -or $vn.Value -isnot [string] -or $vd.Value -isnot [string]) { $script:phoneUiWhy = $bad; return $null }
                if (@('neko', 'strip') -cnotcontains $vn.Value -or @('neko', 'full') -cnotcontains $vd.Value) { $script:phoneUiWhy = $bad; return $null }
                $out[$n] = [pscustomobject]@{ notch = [string]$vn.Value; dock = [string]$vd.Value }
            }
            { $_ -in 'thin', 'sound', 'meetingAlerts', 'autoQueue' } { if ($v -isnot [bool]) { $script:phoneUiWhy = $bad; return $null }; $out[$n] = [bool]$v }
            'openPanel' { if ($v -isnot [string] -or @('hover', 'click') -cnotcontains $v) { $script:phoneUiWhy = $bad; return $null }; $out[$n] = [string]$v }
            'focusMinutes' {
                if (-not ($v -is [int] -or $v -is [long]) -or ([int]$v -notin $FOCUS_MINUTES)) { $script:phoneUiWhy = $bad; return $null }
                $out[$n] = [int]$v
            }
            'closed' {
                if (-not (Test-PhoneFlags $v @($CLOSED_UI.Values))) { $script:phoneUiWhy = $bad; return $null }
                $c = [ordered]@{}; foreach ($p in $v.PSObject.Properties) { $c[$p.Name] = [bool]$p.Value }
                $out[$n] = [pscustomobject]$c
            }
            'usageAlerts' {
                if (-not (Test-PhoneObject $v) -or @($v.PSObject.Properties.Name).Count -ne 2) { $script:phoneUiWhy = $bad; return $null }
                $on = $v.PSObject.Properties['on']; $lv = $v.PSObject.Properties['levels']
                if (-not $on -or -not $lv -or $on.Value -isnot [bool] -or $lv.Value -isnot [array]) { $script:phoneUiWhy = $bad; return $null }
                $levels = New-Object System.Collections.ArrayList
                foreach ($l in $lv.Value) {
                    if (-not ($l -is [int] -or $l -is [long]) -or @(50, 75, 90, 95) -notcontains [int]$l -or $levels.Contains([int]$l)) { $script:phoneUiWhy = $bad; return $null }
                    [void]$levels.Add([int]$l)
                }
                $out[$n] = [pscustomobject]@{ on = [bool]$on.Value; levels = @($levels.ToArray()) }
            }
            'modules' {
                $allowed = @($MODULE_UI.Values | Where-Object { $PHONE_SETTINGS_MODULES_OUT -cnotcontains $_ })
                if (-not (Test-PhoneFlags $v $allowed)) { $script:phoneUiWhy = $bad; return $null }
                $m = [ordered]@{}; foreach ($p in $v.PSObject.Properties) { $m[$p.Name] = [bool]$p.Value }
                $out[$n] = [pscustomobject]$m
            }
            'neko' {
                if (-not (Test-PhoneObject $v)) { $script:phoneUiWhy = $bad; return $null }
                foreach ($k in $v.PSObject.Properties.Name) { if ($PHONE_SETTINGS_NEKO_KEYS -cnotcontains $k) { $script:phoneUiWhy = $bad; return $null } }
                $out[$n] = $v   # o ConvertFrom-UiNeko valida o resto na hora de gravar
            }
            'style' {
                if (-not (Test-PhoneObject $v)) { $script:phoneUiWhy = $bad; return $null }
                foreach ($k in $v.PSObject.Properties.Name) { if ($PHONE_SETTINGS_STYLE_KEYS -cnotcontains $k) { $script:phoneUiWhy = $bad; return $null } }
                $out[$n] = $v   # o ConvertFrom-UiStyle valida o resto (lixo = mantém o salvo)
            }
        }
    }
    [pscustomobject]$out
}

# Junta o patch (já validado) em cima do salvo, chave por chave, grava e aplica. Só mexe nas chaves da lista; o resto da seção fica como está
function Merge-PhoneSettings($patch) {
    if ($null -eq $script:notchSettings -or $null -eq $patch) { return }
    $cur = $script:notchSettings
    $next = [ordered]@{}
    foreach ($e in $cur.GetEnumerator()) { $next[$e.Key] = $e.Value }
    $keys = @($patch.PSObject.Properties.Name | Where-Object { $PHONE_SETTINGS_KEYS -ccontains $_ })
    foreach ($key in $keys) {
        switch ($key) {
            'size' { if ([string]$patch.size -in $ZOOM.Keys) { $next.tamanho = [string]$patch.size } }
            'layout' { $next.modo = ConvertFrom-UiLayout $patch }
            'variant' { $next.variante = ConvertFrom-UiVariants $patch }
            'thin' { $next.fino = ConvertFrom-UiThin $patch }
            'openPanel' { $next.abrirPainel = ConvertFrom-UiOpenPanel $patch }
            'closed' {
                $closed = [ordered]@{}
                foreach ($k in $CLOSED_ITEMS) { $closed[$k] = [bool]$cur.fechado[$k] }
                foreach ($k in $CLOSED_ITEMS) { $p = $patch.closed.PSObject.Properties[$CLOSED_UI[$k]]; if ($p -and $p.Value -is [bool]) { $closed[$k] = [bool]$p.Value } }
                $next.fechado = $closed
            }
            'sound' { $next.som = [bool]$patch.sound }
            'meetingAlerts' { $next.reunioes = [bool]$patch.meetingAlerts }
            'autoQueue' { $next.filaAuto = [bool]$patch.autoQueue }
            'focusMinutes' { if ([int]$patch.focusMinutes -in $FOCUS_MINUTES) { $next.foco = [int]$patch.focusMinutes } }
            'usageAlerts' { $next.avisosUso = ConvertFrom-UiUsageAlerts $patch }
            'neko' { $next.neko = ConvertFrom-UiNeko $patch }
            'style' { $next.estilo = ConvertFrom-UiStyle $patch $cur.estilo }
            'modules' {
                $mods = [ordered]@{}
                foreach ($k in $MODULE_KEYS) { $mods[$k] = [bool]$cur.modulos[$k] }
                foreach ($k in $MODULE_KEYS) {
                    $ui = $MODULE_UI[$k]
                    if ($PHONE_SETTINGS_MODULES_OUT -ccontains $ui) { continue }   # chat e work só no PC
                    $p = $patch.modules.PSObject.Properties[$ui]
                    if ($p -and $p.Value -is [bool]) { $mods[$k] = [bool]$p.Value }
                }
                $next.modulos = $mods
            }
        }
    }
    $script:notchSettings = $next
    Complete-NotchSettingsSave
    Write-NotchLog ('Celular (notch): ajustes mudados (' + ($keys -join ',') + ')')
}
