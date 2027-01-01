# ---------- API LOCAL (comandos de fora) ----------
# Outros programas (atalhos, KDE Connect, a ponte do celular) pedem ações ao notch por arquivo, sem abrir porta de rede:
# - o pedido é um JSON em <dados>\api\pedidos\<id>.json (gravado como .tmp e renomeado) com UMA ação da lista branca abaixo;
# - o notch lê, APAGA o pedido na hora (roda uma vez só) e grava a resposta em <dados>\api\respostas\<id>.json;
# - quem escreve na pasta é o mesmo usuário (mesma fronteira do claude\respostas). Sem token, sem HTTP, sem pipe.
# Ajuste: notch.api.ligada do config.json (padrão: desligada; chave em Ajustes › Sobre). Desligada, todo pedido recebe "desligada".
# Proteções: a pasta api\ não pode ter escrita para Todos, Usuários ou Usuários Autenticados (senão a API nem liga);
#   pedido com mais de 2 KB, de id fora do padrão ou com mais de 30 s é recusado; no máximo 10 pedidos a cada 10 s;
#   no Modo Jogo só passam as ações leves (ping, game.off, game.toggle, mídia, som, microfone e screen.stop).
# input.start | input.stop: touchpad e teclado pelo celular, sem ver a tela (input-share.ps1; tipo de plano "input", mesmo caminho do "screen").
# screen.start | screen.switch | screen.control | screen.renew | screen.stop: ver e controlar a tela do PC pelo celular (screen-share.ps1). Tipo de plano "screen": a ação roda e
#   preenche ok, erro e resultado do próprio pedido ({ sessao, ate, telas, tela, controle }); state.get ganha telas (quantas), verTela e controlarTela (os dois ajustes).
# Ao abrir e fechar o notch as duas pastas são esvaziadas (pedido feito com o notch fechado nunca roda depois);
#   respostas com menos de 5 s ficam para quem pediu (inclusive a do notch.reopen) e as de mais de 60 s são apagadas a cada leitura.
# Ações: cada uma vira a mensagem da interface que o host já entende (Invoke-UiMessage), então valem Test-ModuleBlocked e as validações atuais.
# Estado: state.get devolve em "resultado" o estado do PC (CPU, RAM, bateria, volume, mudo, microfone, energia, Avell) para a ponte do celular;
#   é só leitura, fica fora do limitador de pedidos (a ponte já cacheia 2 s) e não deixa linha no log (é uma consulta a cada poucos segundos).
# shortcuts.list | shortcut.run: atalhos do celular (shortcuts.ps1). Tipo de plano "shortcut": a ação roda e responde com o próprio ok, erro e resultado; state.get ganha atalho.
# Tailscale: tailscale.down (sem valor) desliga o Tailscale desta máquina; responde antes e desliga 1,5 s depois (a rede do celular cai junto). Ligar não existe aqui: com o PC fora da tailnet nenhum pedido chegaria.
# Apps e energia (remote.ps1, kind "host"): apps.list e running.list (consultas, como o state.get), apps.launch, running.close e running.kill (valor = id opaco
#   de 12 hex, "pattern"), running.icon (consulta como as listas: devolve { png } de um id da última lista), pc.sleep|restart|shutdown|signout (contagem de 15 s no notch) e pc.cancel. Valem para qualquer cliente da API; o id nunca vai ao log.
# Aviso de script: notice.show é a única ação com texto livre. valor = { titulo (1 a 60), texto (até 160, opcional), tipo (info | ok | erro) }; o texto é limpo
#   (ConvertTo-ApiNotice), vira a mensagem scriptNotice (estado: os últimos 10) e nunca vai ao log nem à resposta. No máximo 6 por minuto, além do limite geral. No Modo Jogo passa: a interface guarda só no sino.
# Volume: sound.volume leva um número inteiro de 0 a 100 (a mesma mensagem "volume" do notch, que também tira o mudo).
# Log (notch2.log): uma linha por pedido, "API: <acao>[=<valor>] (<origem>) ok" ou "... recusado <erro>"; o valor só aparece se for da lista permitida.
# Contrato: CONTRATOS.md §3.1. Cliente: notch2\api\notch-acao.ps1
# Usa: $DATA, $VERSION, $win, $HAS_AVELL, $AVELL_FILE, $POWER_MODES, $script:uiReady, $script:gameOn, $script:fullscreen, $script:gameProc, $script:avellProc,
#      $script:mediaSessions, $script:notchSettings, Invoke-UiMessage, Send-ToUi, Write-NotchLog, Test-ModuleBlocked, Test-ModuleOn, Test-Capability,
#      Test-Running, Get-PowerMode, Notch2.FolderWatch (watchers.cs), Notch2.Audio e Notch2.Sound.Devices (volume e mudo), Notch2.Sys (CPU, RAM, bateria)

$API_DIR            = Join-Path $DATA 'api'
$API_REQUESTS       = Join-Path $API_DIR 'pedidos'
$API_ANSWERS        = Join-Path $API_DIR 'respostas'
$API_ID_PATTERN     = '^[a-z0-9-]{8,64}$'      # id do pedido (nome do arquivo)
$API_ORIGIN_PATTERN = '^[a-z0-9-]{1,24}$'      # quem pediu (vai para o log e para o aviso de script); fora disso vale "?"
$API_MAX_BYTES      = 2048                     # tamanho máximo do pedido
$API_MAX_PER_PASS   = 20                       # arquivos lidos por vez (o resto fica para a próxima volta)
$API_STALE_S        = 30                       # pedido mais velho que isso responde "velho"
$API_RATE_MAX       = 10                       # pedidos aceitos para análise...
$API_RATE_WINDOW_S  = 10                       # ... a cada tantos segundos
$API_NOTICE_MAX     = 6                        # avisos de script (notice.show) aceitos...
$API_NOTICE_WINDOW_S = 60                      # ... a cada tantos segundos, além do limite geral
$API_NOTICE_KEEP    = 10                       # avisos que a mensagem scriptNotice leva (os últimos)
$API_NOTICE_TITLE   = 60                       # tamanho máximo do título...
$API_NOTICE_TEXT    = 160                      # ... e do texto
$API_NOTICE_KINDS   = 'info', 'ok', 'erro'
$API_ANSWER_KEEP_S  = 60                       # resposta mais velha que isso é apagada
$API_ANSWER_GRACE_S = 5                        # abrir e fechar o notch não apagam respostas mais novas que isso
$API_OPEN_SIDS      = 'S-1-1-0', 'S-1-5-32-545', 'S-1-5-11'   # Todos, Usuários, Usuários Autenticados: nenhum pode escrever na pasta
# Direitos que dão escrita: WriteData 0x2, AppendData 0x4, DeleteSubdirectoriesAndFiles 0x40, Delete 0x10000, ChangePermissions 0x40000, TakeOwnership 0x80000, GenericAll 0x10000000, GenericWrite 0x40000000
$API_WRITE_MASK     = 0x2 -bor 0x4 -bor 0x40 -bor 0x10000 -bor 0x40000 -bor 0x80000 -bor 0x10000000 -bor 0x40000000

# Lista branca: ação -> valores aceitos ($null = não leva valor), intervalo inteiro (range, só no volume), objeto de aviso (notice), se passa no Modo Jogo e se é "quiet"
# (consulta: fora do limitador e do log). Os ids são em inglês e diferenciam maiúsculas
$API_ACTIONS = [ordered]@{
    'ping'              = @{ values = $null; game = $true }
    'state.get'         = @{ values = $null; game = $true; quiet = $true }
    'notch.open'        = @{ values = @('apps', 'notices', 'device', 'tray'); game = $false }
    'notch.reopen'      = @{ values = $null; game = $false }
    'game.on'           = @{ values = $null; game = $false }
    'game.off'          = @{ values = $null; game = $true }
    'game.toggle'       = @{ values = $null; game = $true }
    'media.playPause'   = @{ values = $null; game = $true }
    'media.next'        = @{ values = $null; game = $true }
    'media.previous'    = @{ values = $null; game = $true }
    'sound.muteToggle'  = @{ values = $null; game = $true }
    'sound.volume'      = @{ values = $null; range = @(0, 100); game = $true }
    'mic.muteToggle'    = @{ values = $null; game = $true }
    'power.efficiency'  = @{ values = $null; game = $false }
    'power.balanced'    = @{ values = $null; game = $false }
    'power.performance' = @{ values = $null; game = $false }
    'avell.office'      = @{ values = $null; game = $false }
    'avell.balance'     = @{ values = $null; game = $false }
    'avell.turbo'       = @{ values = $null; game = $false }
    'windows.lock'      = @{ values = $null; game = $false }
    'tailscale.down'    = @{ values = $null; game = $false }
    # Apps e energia pelo celular (remote.ps1): "pattern" = valor texto que casa com a expressão (id opaco de app, -cmatch); ver o cabeçalho do remote.ps1
    'apps.list'         = @{ values = $null; game = $false; quiet = $true }
    'apps.launch'       = @{ values = $null; game = $false; pattern = '^[0-9a-f]{12}\z' }
    'running.list'      = @{ values = $null; game = $false; quiet = $true }
    'running.icon'      = @{ values = $null; game = $false; quiet = $true; pattern = '^[0-9a-f]{12}\z' }   # ícone de um app da lista (consulta: fora do limitador e do log)
    'running.close'     = @{ values = $null; game = $false; pattern = '^[0-9a-f]{12}\z' }
    'running.kill'      = @{ values = $null; game = $false; pattern = '^[0-9a-f]{12}\z' }
    'pc.sleep'          = @{ values = $null; game = $false }
    'pc.restart'        = @{ values = $null; game = $false }
    'pc.shutdown'       = @{ values = $null; game = $false }
    'pc.signout'        = @{ values = $null; game = $false }
    'pc.cancel'         = @{ values = $null; game = $true }
    'screen.start'      = @{ values = $null; range = @(0, 3); game = $false }   # ver a tela pelo celular (screen-share.ps1): valor = índice da tela, 0 = principal
    'screen.switch'     = @{ values = $null; range = @(0, 3); game = $false }
    'screen.control'    = @{ values = $null; range = @(0, 1); game = $false }   # liga (1) ou desliga (0) o controle de mouse e teclado da sessão aberta
    'screen.renew'      = @{ values = $null; game = $false }                     # "Continuar": renova o prazo da sessão aberta (valor ignorado)
    'screen.stop'       = @{ values = $null; game = $true }                      # cortar passa no Modo Jogo
    # Atalhos do celular (shortcuts.ps1): shortcuts.list é consulta; shortcut.run leva o id do atalho (8 letras/números). No Modo Jogo o host decide pelo 1º passo do atalho
    'shortcuts.list'    = @{ values = $null; game = $true; quiet = $true }
    'shortcut.run'      = @{ values = $null; game = $true; pattern = '^[a-z0-9]{8}\z' }
    'input.start'       = @{ values = $null; game = $false }                     # touchpad e teclado pelo celular (input-share.ps1); tela cheia vale, Modo Jogo não
    'input.stop'        = @{ values = $null; game = $true }
    'notice.show'       = @{ values = $null; game = $true; notice = $true }     # aviso vindo de script: valor = { titulo, texto, tipo }
}
$API_MEDIA_ACTION = @{ 'media.playPause' = 'playpause'; 'media.next' = 'next'; 'media.previous' = 'prev' }   # ação -> action da mensagem media

$script:apiOn     = $false                                        # a API está de pé (pasta segura e vigia ligado)
$script:apiWatch  = $null                                         # Notch2.FolderWatch de api\pedidos
$script:apiTimer  = $null                                         # nova volta quando sobraram arquivos
$script:apiBusy   = $false                                        # volta em andamento (nunca duas ao mesmo tempo)
$script:apiStamps = New-Object System.Collections.Generic.List[double]   # instantes (s) dos últimos pedidos analisados

$script:apiNoticeStamps = New-Object System.Collections.Generic.List[double]   # instantes (s) dos últimos avisos de script aceitos
$script:apiNotices  = New-Object System.Collections.Generic.List[object]       # os últimos avisos de script (só na memória)
$script:apiNoticeAt = [long]0                                                  # "at" do último aviso (ms): o próximo é sempre maior

# ---------- funções puras ----------

# Propriedade de um objeto do JSON ($null se não existir). A vírgula impede que uma lista de um item vire o item (["ping"] não vale como "ping")
function Get-ApiField($obj, [string]$name) {
    if ($null -eq $obj) { return $null }
    $prop = $obj.PSObject.Properties[$name]
    if ($prop) { return ,$prop.Value }
    $null
}

# Texto de fora -> uma linha só, sem nada invisível: quebra de linha e tabulação viram espaço; controle, formatação (texto invertido, largura zero),
# etiquetas invisíveis (U+E0000 a U+E007F) e metade solta de emoji saem; espaços seguidos viram um
function ConvertTo-ApiPlainText([string]$text) {
    $t = [regex]::Replace($text, '[\t\n\v\f\r\u0085\p{Zl}\p{Zp}]+', ' ')
    $t = [regex]::Replace($t, '[\p{Cc}\p{Cf}]', '')
    $t = [regex]::Replace($t, '\uDB40[\uDC00-\uDC7F]', '')
    $t = [regex]::Replace($t, '(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])', '')
    [regex]::Replace($t, '\s+', ' ').Trim()
}

# valor do notice.show -> @{ title; text; kind } limpo, ou $null (não é objeto, chave a mais, tipo errado, tamanho maior ou título vazio depois da limpeza)
function ConvertTo-ApiNotice($value) {
    if ($value -isnot [pscustomobject]) { return $null }
    foreach ($prop in $value.PSObject.Properties) { if ('titulo', 'texto', 'tipo' -cnotcontains $prop.Name) { return $null } }
    $title = Get-ApiField $value 'titulo'
    $text = Get-ApiField $value 'texto'
    $kind = Get-ApiField $value 'tipo'
    if ($null -eq $text) { $text = '' }
    if ($null -eq $kind) { $kind = 'info' }
    if ($title -isnot [string] -or $text -isnot [string] -or $kind -isnot [string]) { return $null }
    if ($title.Length -gt $API_NOTICE_TITLE -or $text.Length -gt $API_NOTICE_TEXT -or $API_NOTICE_KINDS -cnotcontains $kind) { return $null }
    $title = ConvertTo-ApiPlainText $title
    if (-not $title) { return $null }
    @{ title = $title; text = (ConvertTo-ApiPlainText $text); kind = $kind }
}

# Texto do pedido -> @{ ok; erro; acao; valor; origem }. Só devolve acao/valor/origem validados (o que não passa vira $null ou "?"):
# o log e a resposta nunca repetem texto que veio de fora
function Test-ApiRequest([string]$text) {
    $out = @{ ok = $false; erro = 'acao'; acao = $null; valor = $null; origem = '?' }
    $obj = $null
    try { $obj = $text | ConvertFrom-Json } catch { return $out }
    if ($obj -isnot [pscustomobject]) { return $out }
    $origin = Get-ApiField $obj 'origem'
    if ($origin -is [string] -and $origin -cmatch $API_ORIGIN_PATTERN) { $out.origem = $origin }
    $format = Get-ApiField $obj 'formato'
    if ($format -isnot [ValueType] -or $format -is [bool] -or [double]$format -ne 1) { return $out }
    $action = Get-ApiField $obj 'acao'
    if ($action -isnot [string] -or $API_ACTIONS.Keys -cnotcontains $action) { return $out }
    $out.acao = $action
    $allowed = $API_ACTIONS[$action].values
    $range = $API_ACTIONS[$action].range
    $pattern = $API_ACTIONS[$action].pattern
    $value = Get-ApiField $obj 'valor'
    if ($allowed) {
        if ($value -isnot [string] -or $allowed -cnotcontains $value) { $out.erro = 'valor'; return $out }
        $out.valor = $value
    } elseif ($API_ACTIONS[$action].notice) {
        $notice = ConvertTo-ApiNotice $value
        if (-not $notice) { $out.erro = 'valor'; return $out }
        $out.valor = $notice
    } elseif ($pattern) {
        # texto que casa com o padrão da ação (id de app: 12 hex minúsculos; \z e não $, que aceitaria uma quebra de linha no fim); maiúscula, espaço, número e lista de um item = valor
        if ($value -isnot [string] -or $value -cnotmatch $pattern) { $out.erro = 'valor'; return $out }
        $out.valor = $value
    } elseif ($range) {
        # só número inteiro dentro do intervalo (texto, booleano, fracionário e fora da faixa = valor)
        $isNumber = $value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]
        if (-not $isNumber -or [double]$value -ne [math]::Floor([double]$value) -or [double]$value -lt $range[0] -or [double]$value -gt $range[1]) { $out.erro = 'valor'; return $out }
        $out.valor = [int]$value
    } elseif ($null -ne $value) {
        $out.erro = 'valor'; return $out
    }
    $out.ok = $true
    $out.erro = $null
    $out
}

# Recusa de uma ação já válida (motivo da lista de erros do contrato)
function New-ApiRefusal([string]$erro) { @{ ok = $false; erro = $erro } }

# Ação + valor + estado do host ($ctx, de Get-ApiContext) -> o que fazer. Sem efeito colateral.
# Devolve @{ ok = $false; erro } ou @{ ok = $true; kind; message; result; answerFirst }:
#   kind 'self'  = responde sozinho (ping)            kind 'shell' = mensagem para a interface (Send-ToUi)
#   kind 'ui'    = mensagem da interface para o host (Invoke-UiMessage)       kind 'none' = nada a fazer (já está assim)
#   kind 'notice' = aviso de script (Send-ApiNotice)
#   answerFirst  = grava a resposta antes de fazer (o notch fecha no meio)
function ConvertTo-ApiMessage([string]$acao, $valor, $ctx) {
    $ui = { param($message, [bool]$first = $false) @{ ok = $true; kind = 'ui'; message = $message; answerFirst = $first } }
    switch -CaseSensitive ($acao) {
        'ping' { return @{ ok = $true; kind = 'self'; result = @{ versao = [string]$VERSION } } }
        'state.get' { return @{ ok = $true; kind = 'self'; result = $ctx.state } }
        'notch.open' {
            if (-not $ctx.uiReady) { return New-ApiRefusal 'falhou' }                                    # a interface ainda não carregou
            if ($ctx.fullscreen) { return New-ApiRefusal 'jogo' }                                         # tela cheia: o notch está escondido
            if (($valor -cin 'apps', 'tray') -and -not $ctx.appsOn) { return New-ApiRefusal 'modulo' }   # Apps e Bandeja são do módulo Apps
            return @{ ok = $true; kind = 'shell'; message = @{ type = 'shellOpen'; part = [string]$valor } }
        }
        'notch.reopen' { return & $ui @{ type = 'maintenance'; action = 'restart' } $true }
        'game.on' {
            if ($ctx.gameOff) { return New-ApiRefusal 'modulo' }   # pacote Jogos desligado (ou sem o script do Modo Jogo)
            if ($ctx.gameBusy) { return New-ApiRefusal 'falhou' }
            return & $ui @{ type = 'gameMode'; on = $true }
        }
        'game.off' {
            if (-not $ctx.gameOn) { return @{ ok = $true; kind = 'none' } }   # fora do Modo Jogo não há o que desligar (o modo-normal.ps1 mexeria na Avell à toa)
            if ($ctx.gameBusy) { return New-ApiRefusal 'falhou' }
            return & $ui @{ type = 'gameMode'; on = $false }
        }
        'game.toggle' {
            if ($ctx.gameOff -and -not $ctx.gameOn) { return New-ApiRefusal 'modulo' }   # só ligar é recusado; sair sempre vale
            if ($ctx.gameBusy) { return New-ApiRefusal 'falhou' }
            return & $ui @{ type = 'gameMode'; on = (-not $ctx.gameOn) }
        }
        { $_ -cin 'media.playPause', 'media.next', 'media.previous' } {
            if ($ctx.mediaOff) { return New-ApiRefusal 'modulo' }
            if (-not $ctx.mediaId) { return New-ApiRefusal 'falhou' }                                      # nenhuma sessão de mídia aberta
            return & $ui @{ type = 'media'; id = [string]$ctx.mediaId; action = $API_MEDIA_ACTION[$acao] }
        }
        'sound.muteToggle' {
            if ($null -eq $ctx.muted) { return New-ApiRefusal 'falhou' }
            return & $ui @{ type = 'mute'; on = (-not $ctx.muted) }
        }
        'sound.volume' { return & $ui @{ type = 'volume'; value = [int]$valor } }   # o host também tira o mudo ao mexer no volume
        'mic.muteToggle' {
            if ($null -eq $ctx.micMuted) { return New-ApiRefusal 'falhou' }                                # sem microfone
            return & $ui @{ type = 'micMute'; on = (-not $ctx.micMuted) }
        }
        { $_ -cin 'power.efficiency', 'power.balanced', 'power.performance' } { return & $ui @{ type = 'powerMode'; mode = $acao.Substring(6) } }
        { $_ -cin 'avell.office', 'avell.balance', 'avell.turbo' } {
            if (-not $ctx.avell) { return New-ApiRefusal 'modulo' }
            if ($ctx.avellBusy) { return New-ApiRefusal 'falhou' }
            $mode = $acao.Substring(6)
            return & $ui @{ type = 'avell'; mode = ($mode.Substring(0, 1).ToUpperInvariant() + $mode.Substring(1)) }
        }
        'windows.lock' { return & $ui @{ type = 'launch'; target = 'lock' } }
        'tailscale.down' {
            if (-not $ctx.tailscale) { return New-ApiRefusal 'modulo' }   # sem tailscale.exe nesta máquina
            # responde antes (answerFirst) e desliga 1,5 s depois: com a rede fora, a resposta não chegaria ao celular
            return & $ui @{ type = 'tailscaleSet'; on = $false; delayMs = 1500; origin = $(if ($ctx.origem) { [string]$ctx.origem } else { 'api' }) } $true
        }
        { $_ -cin 'apps.list', 'apps.launch', 'running.list', 'running.icon', 'running.close', 'running.kill', 'pc.sleep', 'pc.restart', 'pc.shutdown', 'pc.signout', 'pc.cancel' } {
            # remote.ps1 faz e responde (kind 'host'); apps e abertos são do módulo Apps
            if ($acao -cmatch '^(apps|running)\.' -and -not $ctx.appsOn) { return New-ApiRefusal 'modulo' }
            return @{ ok = $true; kind = 'host' }
        }
        { $_ -cin 'shortcuts.list', 'shortcut.run' } { return @{ ok = $true; kind = 'shortcut'; acao = $acao; valor = $valor } }   # shortcuts.ps1 confere o atalho e responde na hora de rodar
        { $_ -cin 'screen.start', 'screen.switch', 'screen.control', 'screen.renew', 'screen.stop' } { return @{ ok = $true; kind = 'screen'; acao = $acao; valor = $valor } }   # as recusas e o resultado vêm do screen-share.ps1 na hora de rodar
        { $_ -cin 'input.start', 'input.stop' } { return @{ ok = $true; kind = 'input'; acao = $acao } }   # as recusas e o resultado vêm do input-share.ps1 na hora de rodar   # as recusas e o resultado vêm do screen-share.ps1 na hora de rodar
        'notice.show' {
            if (-not $ctx.uiReady) { return New-ApiRefusal 'falhou' }   # a interface ainda não carregou: o aviso se perderia
            return @{ ok = $true; kind = 'notice'; notice = $valor }
        }
    }
    New-ApiRefusal 'acao'
}

# Limitador: no máximo $max pedidos em $windowS segundos (padrão: o limite geral da API). $stamps = lista (crescente) dos instantes já aceitos,
# $nowS = agora em segundos. Aceitar grava o instante; recusar não grava (a enxurrada não prolonga o bloqueio)
function Test-ApiRate($stamps, [double]$nowS, [int]$max = $API_RATE_MAX, [double]$windowS = $API_RATE_WINDOW_S) {
    while ($stamps.Count -gt 0 -and $stamps[0] -le ($nowS - $windowS)) { $stamps.RemoveAt(0) }
    if ($stamps.Count -ge $max) { return $false }
    $stamps.Add($nowS)
    $true
}

# Regras de ACL (SecurityIdentifier) -> motivo de a pasta não ser segura, ou $null. Qualquer permissão de escrita para
# Todos, Usuários ou Usuários Autenticados reprova (uma regra "negar" não desfaz: a conferência é de quem não confia em nada)
function Get-ApiAclProblem($rules) {
    foreach ($rule in @($rules)) {
        if ($rule.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow) { continue }
        $sid = [string]$rule.IdentityReference.Value
        if ($API_OPEN_SIDS -notcontains $sid) { continue }
        if (([int]$rule.FileSystemRights -band $API_WRITE_MASK) -ne 0) { return "escrita liberada para $sid" }
    }
    $null
}

# ---------- leitura do estado do host (testes trocam estas três) ----------

# Falha de leitura do som no log: o state.get roda a cada poucos segundos, então vai uma linha por mudança de erro, não uma por consulta
$script:apiAudioFail = @{}
function Write-ApiAudioFail([string]$what, $err) {
    $e = $err.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    $text = "$($e.GetType().Name): $($e.Message)"
    if ($script:apiAudioFail[$what] -ceq $text) { return }
    $script:apiAudioFail[$what] = $text
    Write-NotchLog "API: $what do som não lido ($text)"
}

# Mudo da saída de som agora ($null = não deu para ler)
function Read-ApiMute { try { [bool][Notch2.Audio]::GetMute() } catch { Write-ApiAudioFail 'mudo' $_; $null } }

# Mudo do microfone padrão ($null = sem microfone ou não deu para ler)
function Read-ApiMicMute { try { $mic = [Notch2.Sound.Devices]::Mic(); if ($mic) { [bool]$mic[1] } else { $null } } catch { $null } }

# Sessão de mídia do play/pause: a que está tocando; senão a primeira ($null = nenhuma)
function Find-ApiMediaId {
    # Tela bloqueada ou apagada: a leitura periódica da mídia está parada (sleep.ps1), então relê antes (o celular ainda manda tocar e pausar)
    if ([string]$script:sleepLevel -eq 'away') { Update-Media }
    $first = $null
    foreach ($id in @($script:mediaSessions.Keys | Sort-Object)) {
        if ($null -eq $first) { $first = [string]$id }
        try { if ([int]$script:mediaSessions[$id].GetPlaybackInfo().PlaybackStatus -eq 4) { return [string]$id } } catch {}   # 4 = tocando
    }
    $first
}

# CPU (%), RAM (%) e bateria do PC: @{ cpu; ram; bateria = @{ pct; tomada; carregando } | $null }. O que não deu para ler vem $null.
# A CPU é "desde a leitura anterior" (a mesma conta do painel do Note e do chip do notch fechado, que dividem o ponto de partida)
function Read-ApiSystem {
    $out = @{ cpu = $null; ram = $null; bateria = $null }
    try { $cpu = [int][Notch2.Sys]::CpuPercent(); if ($cpu -ge 0 -and $cpu -le 100) { $out.cpu = $cpu } } catch {}
    try { $mem = [Notch2.Sys]::Memory(); if ($mem[1] -gt 0) { $out.ram = [int][math]::Round(100 * $mem[0] / $mem[1]) } } catch {}
    try { $pow = [Notch2.Sys]::Power(); if ($pow[0] -le 100) { $out.bateria = @{ pct = [int]$pow[0]; tomada = [bool]$pow[1]; carregando = [bool]$pow[2] } } } catch {}
    $out
}

# Volume da saída de som, 0 a 100 ($null = não deu para ler)
function Read-ApiVolume { try { $v = [int][Notch2.Audio]::GetVolume(); if ($v -ge 0 -and $v -le 100) { $v } else { $null } } catch { Write-ApiAudioFail 'volume' $_; $null } }

# Modo de energia do Windows (só onde não há o Avell Custom Control: lá o notch mostra os modos da Avell em vez destes)
function Read-ApiPowerMode { if ($HAS_AVELL) { return $null }; try { Get-PowerMode } catch { $null } }

# Último perfil da Avell aplicado (Office, Balance ou Turbo; $null = ainda nenhum)
function Read-ApiAvellMode {
    try {
        if (-not [IO.File]::Exists($AVELL_FILE)) { return $null }
        $mode = ([IO.File]::ReadAllLines($AVELL_FILE) | Select-Object -First 1).Trim()
        if (@('Office', 'Balance', 'Turbo') -ccontains $mode) { return $mode }
    } catch {}
    $null
}

# Estado do PC para o celular (resultado do state.get). Só leitura; sem texto livre (nomes de app, caminhos, rede): só números, booleanos e modos fixos
function Read-ApiState {
    $sys = Read-ApiSystem
    $mic = Read-ApiMicMute
    $avell = $null
    if ($HAS_AVELL -and (Test-Capability 'avell')) { $avell = @{ modo = (Read-ApiAvellMode); ocupado = [bool](Test-Running $script:avellProc) } }
    # VPNs de cliente ligadas (vpn.ps1): só o número (nunca nome de VPN, de perfil nem de túnel); $null sem a leitura
    $vpn = $null
    try { if (Get-Command Get-VpnActiveCount -ErrorAction SilentlyContinue) { $vpn = @{ ativas = [int](Get-VpnActiveCount).count } } } catch { $vpn = $null }
    @{
        vpn = $vpn
        cpu = $sys.cpu; ram = $sys.ram; bateria = $sys.bateria
        volume = (Read-ApiVolume); mudo = (Read-ApiMute); microfoneMudo = $mic
        energia = (Read-ApiPowerMode); avell = $avell
        jogoOcupado = [bool](Test-Running $script:gameProc)
        podeJogar = [bool](Test-Capability 'gameMode')   # falso = pacote Jogos desligado ou sem Modo Jogo: o celular esconde o botão de ligar
        energiaPendente = (Get-RemotePowerPending)   # contagem de energia pedida pelo celular: @{ acao; ate } ou $null (remote.ps1)
        telas = $(if (Get-Command Get-ScreenCount -ErrorAction SilentlyContinue) { Get-ScreenCount } else { 1 })   # ver a tela pelo celular (screen-share.ps1): quantas telas...
        verTela = $(if (Get-Command Test-ScreenShareEnabled -ErrorAction SilentlyContinue) { [bool](Test-ScreenShareEnabled) } else { $false })   # ... e se o ajuste está ligado
        atalho = $(if (Get-Command Get-ShortcutState -ErrorAction SilentlyContinue) { Get-ShortcutState } else { $null })   # atalho do celular em andamento (shortcuts.ps1): @{ id; passo; total; erro; fim } ou $null
        touchpad = $(if (Get-Command Test-InputShareEnabled -ErrorAction SilentlyContinue) { [bool](Test-InputShareEnabled) } else { $false })   # touchpad e teclado sem ver a tela (input-share.ps1): o ajuste está ligado
        controlarTela = $(if (Get-Command Test-ScreenControlEnabled -ErrorAction SilentlyContinue) { [bool](Test-ScreenControlEnabled) } else { $false })   # ... e se o ajuste "controlar a tela" também (só vale com verTela)
    }
}

# Estado de que a ação precisa (só lê o que ela usa)
function Get-ApiContext([string]$acao) {
    $ctx = @{
        uiReady = [bool]$script:uiReady; fullscreen = [bool]$script:fullscreen; gameOn = [bool]$script:gameOn
        appsOn = [bool](Test-ModuleOn 'apps'); gameBusy = $false; gameOff = $false; avell = $false; avellBusy = $false
        mediaOff = $false; mediaId = $null; muted = $null; micMuted = $null; state = $null; tailscale = $false; origem = $null
    }
    if ($acao -like 'game.*') { $ctx.gameBusy = [bool](Test-Running $script:gameProc); $ctx.gameOff = -not (Test-Capability 'gameMode') }
    elseif ($acao -like 'avell.*') { $ctx.avell = [bool]$HAS_AVELL -and [bool](Test-Capability 'avell'); $ctx.avellBusy = [bool](Test-Running $script:avellProc) }
    elseif ($acao -like 'media.*') { if (Test-ModuleOn 'midia') { $ctx.mediaId = Find-ApiMediaId } else { $ctx.mediaOff = $true } }
    elseif ($acao -eq 'sound.muteToggle') { $ctx.muted = Read-ApiMute }
    elseif ($acao -eq 'mic.muteToggle') { $ctx.micMuted = Read-ApiMicMute }
    elseif ($acao -eq 'state.get') { $ctx.state = Read-ApiState }
    elseif ($acao -eq 'tailscale.down') { $ctx.tailscale = [bool](Test-Capability 'tailscale') }
    $ctx
}

# ---------- aviso de script ----------

# Guarda o aviso entre os últimos $API_NOTICE_KEEP e manda a lista inteira à interface: com ela dormindo (sleep.ps1 guarda só a última mensagem de cada tipo) nenhum se perde.
# "at" (ms desde 1970, UTC) sempre cresce: é por ele que a interface sabe o que já viu. O erro sai só com o tipo da exceção (o log nunca leva o texto do aviso)
function Send-ApiNotice($notice, [string]$origin) {
    try {
        $now = [long]([DateTime]::UtcNow - [DateTime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)).TotalMilliseconds
        $script:apiNoticeAt = [math]::Max($now, $script:apiNoticeAt + 1)
        $script:apiNotices.Add(@{ id = [guid]::NewGuid().ToString('N').Substring(0, 16); at = $script:apiNoticeAt; title = $notice.title; text = $notice.text; kind = $notice.kind; origin = $origin })
        while ($script:apiNotices.Count -gt $API_NOTICE_KEEP) { $script:apiNotices.RemoveAt(0) }
        Send-ToUi @{ type = 'scriptNotice'; items = $script:apiNotices.ToArray() }
    } catch { throw $_.Exception.GetType().Name }
}

# ---------- análise de um pedido (sem tocar em arquivo) ----------

function Test-ApiEnabled {
    $s = $script:notchSettings
    [bool]($s -and $s.api -and [bool]$s.api.ligada)
}

# Texto do pedido (+ idade em segundos e o limitador) -> @{ ok; erro; resultado; acao; valor; origem; run; answerFirst; quiet }
# run = o que fazer depois de aprovado (scriptblock), $null quando a ação não faz nada; quiet = consulta (state.get): não conta no limitador nem vai ao log
function Resolve-ApiRequest([string]$text, [double]$ageS, $stamps, [double]$nowS) {
    $req = Test-ApiRequest $text
    $quiet = [bool]($req.ok -and $API_ACTIONS[$req.acao].quiet)
    $out = @{ ok = $false; erro = $req.erro; resultado = $null; acao = $req.acao; valor = $req.valor; origem = $req.origem; run = $null; answerFirst = $false; quiet = $quiet; hostRun = $false }
    if (-not (Test-ApiEnabled)) { $out.erro = 'desligada'; return $out }
    if ($ageS -gt $API_STALE_S) { $out.erro = 'velho'; return $out }
    if (-not $quiet -and -not (Test-ApiRate $stamps $nowS)) { $out.erro = 'limite'; return $out }
    if (-not $req.ok) { return $out }
    if ($script:gameOn -and -not $API_ACTIONS[$req.acao].game) { $out.erro = 'jogo'; return $out }
    $ctx = Get-ApiContext $req.acao
    $ctx.origem = $req.origem
    $plan = ConvertTo-ApiMessage $req.acao $req.valor $ctx
    if (-not $plan.ok) { $out.erro = $plan.erro; return $out }
    if ($plan.kind -eq 'ui' -and (Test-ModuleBlocked ([string]$plan.message.type))) { $out.erro = 'modulo'; return $out }
    if ($plan.kind -eq 'notice' -and -not (Test-ApiRate $script:apiNoticeStamps $nowS $API_NOTICE_MAX $API_NOTICE_WINDOW_S)) { $out.erro = 'limite'; return $out }
    $out.ok = $true
    $out.erro = $null
    $out.answerFirst = [bool]$plan.answerFirst
    switch ($plan.kind) {
        'self'  { $out.resultado = $plan.result }
        'shell' { $message = $plan.message; $out.run = { Send-ToUi $message }.GetNewClosure() }
        'ui'    { $json = $plan.message | ConvertTo-Json -Compress -Depth 4; $out.run = { Invoke-UiMessage $json }.GetNewClosure() }
        'notice' { $notice = $plan.notice; $origin = [string]$req.origem; $out.run = { Send-ApiNotice $notice $origin }.GetNewClosure() }
        'host'  { $acao = [string]$req.acao; $valor = $req.valor; $out.hostRun = $true; $out.run = { Invoke-RemoteAction $acao $valor }.GetNewClosure() }   # remote.ps1: devolve @{ ok; erro; resultado }
        'shortcut' { $action = [string]$plan.acao; $value = $plan.valor; $out.hostRun = $true; $out.run = { Invoke-ShortcutApi $action $value }.GetNewClosure() }   # shortcuts.ps1: @{ ok; erro; resultado }
        'input' { $action = [string]$plan.acao; $out.hostRun = $true; $out.run = { Invoke-InputApi $action }.GetNewClosure() }   # input-share.ps1: touchpad e teclado do celular, mesmo formato @{ ok; erro; resultado }
        'screen' { $action = [string]$plan.acao; $value = $plan.valor; $out.hostRun = $true; $out.run = { Invoke-ScreenApi $action $value }.GetNewClosure() }   # screen-share.ps1: as recusas (ajuste, jogo, anti-cheat, limite) e o resultado voltam no @{ ok; erro; resultado }, como no host
    }
    $out
}

# ---------- arquivos ----------

# Resposta inteira de uma vez: grava num temporário e renomeia (quem espera nunca lê pela metade)
function Write-ApiAnswer([string]$id, $r) {
    try {
        $answer = [ordered]@{ formato = 1; id = $id; ok = [bool]$r.ok; erro = $r.erro; resultado = $r.resultado }
        $json = $answer | ConvertTo-Json -Compress -Depth 4
        $final = Join-Path $API_ANSWERS "$id.json"
        $tmp = Join-Path $API_ANSWERS "$id.tmp"
        [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding $false))
        if ([IO.File]::Exists($final)) { [IO.File]::Delete($final) }
        [IO.File]::Move($tmp, $final)
    } catch { Write-NotchLog "API (resposta): $($_.Exception.GetType().Name)" }
}

# Linha do log: só ação e valor da lista branca, origem validada. Consulta (state.get) não escreve nada: é a tela do celular a cada poucos segundos
function Write-ApiLog($r) {
    if ($r.quiet) { return }
    # o valor só vai ao log se vem de uma lista ou intervalo da lista branca; id de app (pattern) e texto de aviso (notice) nunca
    $what = if ($r.acao) { if ($null -ne $r.valor -and -not $API_ACTIONS[[string]$r.acao].pattern -and -not $API_ACTIONS[[string]$r.acao].notice) { "$($r.acao)=$($r.valor)" } else { [string]$r.acao } } else { '?' }
    $end = if ($r.ok) { 'ok' } else { "recusado $($r.erro)" }
    Write-NotchLog "API: $what ($($r.origem)) $end"
}

# Apaga arquivos de uma pasta; -OlderThanS poupa os mais novos. Nunca segue link: apagar um link apaga o link
function Clear-ApiFolder([string]$dir, [double]$olderThanS = 0) {
    try {
        if (-not [IO.Directory]::Exists($dir)) { return }
        $now = [DateTime]::UtcNow
        foreach ($f in (New-Object IO.DirectoryInfo $dir).GetFiles()) {
            if ($olderThanS -gt 0 -and ($now - $f.LastWriteTimeUtc).TotalSeconds -le $olderThanS) { continue }
            try { [IO.File]::Delete($f.FullName) } catch {}
        }
    } catch { Write-NotchLog "API (limpar): $($_.Exception.GetType().Name)" }
}

# Ao abrir e ao fechar: pedidos todos; respostas, só as que ninguém precisa mais
function Clear-ApiFolders {
    Clear-ApiFolder $API_REQUESTS
    Clear-ApiFolder $API_ANSWERS $API_ANSWER_GRACE_S
}

# Lê o pedido (até $API_MAX_BYTES) e apaga o arquivo. Devolve @{ text; big } ou $null se não deu para ler ou apagar (nada roda: o pedido sai antes de rodar)
function Read-ApiFile([IO.FileInfo]$file) {
    $text = ''; $big = $false
    try {
        $fs = [IO.File]::Open($file.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        try {
            $buffer = New-Object byte[] ($API_MAX_BYTES + 1)
            $count = 0
            while ($count -lt $buffer.Length) { $n = $fs.Read($buffer, $count, $buffer.Length - $count); if ($n -le 0) { break }; $count += $n }
            if ($count -gt $API_MAX_BYTES) { $big = $true } else { $text = (New-Object Text.UTF8Encoding $false).GetString($buffer, 0, $count).TrimStart([char]0xFEFF) }
        } finally { $fs.Dispose() }
        [IO.File]::Delete($file.FullName)
    } catch { Write-NotchLog "API (ler): $($_.Exception.GetType().Name)"; return $null }
    @{ text = $text; big = $big }
}

# Um arquivo da pasta de pedidos: lê, apaga, decide, faz e responde
function Invoke-ApiFile([IO.FileInfo]$file) {
    $id = [IO.Path]::GetFileNameWithoutExtension($file.Name)
    if ($file.Name -cne "$id.json" -or $id -cnotmatch $API_ID_PATTERN) {
        try { [IO.File]::Delete($file.FullName) } catch {}
        Write-ApiLog @{ ok = $false; erro = 'acao'; acao = $null; valor = $null; origem = '?' }   # sem id bom não há onde responder
        return
    }
    $age = ([DateTime]::UtcNow - $file.LastWriteTimeUtc).TotalSeconds
    if (($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
        try { [IO.File]::Delete($file.FullName) } catch {}   # link: não lê o destino
        $r = @{ ok = $false; erro = 'acao'; acao = $null; valor = $null; origem = '?'; run = $null }
        Write-ApiAnswer $id $r; Write-ApiLog $r
        return
    }
    $read = Read-ApiFile $file
    if (-not $read) { return }
    $text = if ($read.big) { '' } else { $read.text }
    $r = Resolve-ApiRequest $text $age $script:apiStamps (Get-ApiNow)   # pedido grande chega com texto vazio: vira "acao"
    if ($r.ok -and $r.answerFirst) {
        Write-ApiAnswer $id $r; Write-ApiLog $r
        try { & $r.run } catch { Write-NotchLog "API ($($r.acao)): $_" }
        return
    }
    if ($r.ok -and $r.run) {
        try {
            $ran = @(& $r.run)
            if ($r.hostRun) {
                # ações do remote.ps1 respondem com o próprio ok/erro/resultado (um item só; o último vale)
                $last = $ran[-1]
                if ($last -is [hashtable]) { $r.ok = [bool]$last.ok; $r.erro = $last.erro; $r.resultado = $last.resultado } else { $r.ok = $false; $r.erro = 'falhou' }
            }
        } catch { Write-NotchLog "API ($($r.acao)): $_"; $r.ok = $false; $r.erro = 'falhou' }
    }
    Write-ApiAnswer $id $r; Write-ApiLog $r
}

# Segundos desde um ponto qualquer (relógio que não anda para trás)
function Get-ApiNow { [Diagnostics.Stopwatch]::GetTimestamp() / [double][Diagnostics.Stopwatch]::Frequency }

# Uma volta: respostas velhas saem, pedidos do mais velho ao mais novo (até $API_MAX_PER_PASS), lixo antigo some
function Invoke-ApiPass {
    if (-not $script:apiOn -or $script:apiBusy) { return }
    $script:apiBusy = $true
    try {
        Clear-ApiFolder $API_ANSWERS $API_ANSWER_KEEP_S
        $files = @((New-Object IO.DirectoryInfo $API_REQUESTS).GetFiles())
        $now = [DateTime]::UtcNow
        $requests = New-Object System.Collections.Generic.List[System.IO.FileInfo]
        foreach ($f in $files) {
            if ($f.Extension -ieq '.json') { $requests.Add($f) }
            elseif (($now - $f.LastWriteTimeUtc).TotalSeconds -gt $API_STALE_S) { try { [IO.File]::Delete($f.FullName) } catch {} }   # .tmp esquecido
        }
        $ordered = @($requests | Sort-Object LastWriteTimeUtc, Name)
        foreach ($f in ($ordered | Select-Object -First $API_MAX_PER_PASS)) { Invoke-ApiFile $f }
        if ($ordered.Count -gt $API_MAX_PER_PASS -and $script:apiTimer) { $script:apiTimer.Stop(); $script:apiTimer.Start() }   # sobrou: nova volta em 250 ms
    } catch { Write-NotchLog "API (volta): $_" }
    finally { $script:apiBusy = $false }
}

# ---------- vida da API ----------

# Regras de acesso da pasta, por SID (o método do .NET Framework não depende do módulo Security do PowerShell; Get-Acl só onde ele não existe)
function Get-ApiAclRules([string]$dir) {
    $acl = if ([IO.Directory].GetMethod('GetAccessControl', [Type[]]@([string]))) { [IO.Directory]::GetAccessControl($dir) } else { Get-Acl -LiteralPath $dir }
    $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
}

# Pasta segura? Devolve o motivo de não ser, ou $null
function Test-ApiFolders([string[]]$dirs) {
    foreach ($dir in $dirs) {
        $rules = $null
        try { $rules = Get-ApiAclRules $dir }
        catch { return "não deu para ler as permissões de $dir ($($_.Exception.GetType().Name))" }
        $problem = Get-ApiAclProblem $rules
        if ($problem) { return "${dir}: $problem" }
    }
    $null
}

# A capacidade "api": o vigia está de pé (pasta segura)
function Test-ApiAvailable { [bool]$script:apiOn }

# Liga: cria as pastas, confere as permissões, esvazia e vigia. Pasta insegura = a API não liga e o log diz por quê
function Start-Api {
    if ($script:apiOn) { return }
    try {
        [void][IO.Directory]::CreateDirectory($API_REQUESTS)
        [void][IO.Directory]::CreateDirectory($API_ANSWERS)
        $problem = Test-ApiFolders @($API_DIR, $API_REQUESTS, $API_ANSWERS)
        if ($problem) { Write-NotchLog "API: desligada, a pasta não é segura ($problem)"; return }
        Clear-ApiFolders
        $script:apiTimer = New-Object System.Windows.Threading.DispatcherTimer
        $script:apiTimer.Interval = [TimeSpan]::FromMilliseconds(250)
        $script:apiTimer.Add_Tick({ $script:apiTimer.Stop(); Invoke-ApiPass })
        $script:apiWatch = New-Object Notch2.FolderWatch($API_REQUESTS, '*.json', $false, $win.Dispatcher, [Action]{ Invoke-ApiPass })
        $script:apiOn = $true
        Write-NotchLog "API: pronta ($(if (Test-ApiEnabled) { 'ligada' } else { 'desligada nos Ajustes' }))"
    } catch { Write-NotchLog "API (iniciar): $_" }
}

# Desliga ao fechar o notch: para o vigia e esvazia as pastas
function Stop-Api {
    try { if ($script:apiTimer) { $script:apiTimer.Stop() } } catch {}
    if ($script:apiWatch) { try { $script:apiWatch.Dispose() } catch {}; $script:apiWatch = $null }
    $was = $script:apiOn
    $script:apiOn = $false
    if ($was) { Clear-ApiFolders }
}
