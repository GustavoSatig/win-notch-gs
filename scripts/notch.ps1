# Notch 2.0: instalar, atualizar, verificar, desinstalar e devolver a barra do Windows, num passo só e sem admin.
# Uso normal: dois cliques no Notch.cmd (menu). Direto:
#   powershell -ExecutionPolicy Bypass -File scripts\notch.ps1 [-Acao Menu|Instalar|Atualizar|Verificar|Desinstalar|DevolverBarra] [opções]
# Opções:
#   -Sim          não pergunta nada (usa a resposta padrão de cada pergunta)
#   -SemClaude    não mexe nos hooks nem na status line do Claude Code
#   -SemIniciar   não cria os atalhos (Inicializar e Menu Iniciar)
#   -SemAbrir     não abre o notch no fim
#   -Pull         (Atualizar) puxa do GitHub sem perguntar (só com repositório limpo e upstream)
#   -Simular      só mostra o que faria (vale para DevolverBarra; nas outras ações roda como Verificar)
#   -Log <arquivo> grava a saída num arquivo (usado pelo botão de atualizar do notch)
#   -Versao <x>   (Atualizar no pacote) instala essa versão em vez da última
# Cada etapa só refaz o que mudou e diz "ok, nada a fazer" quando não há o que fazer.
# Dois modos: CLONE (pasta do git: o que o Avell usa) e PACOTE (existe pacote.json na raiz: instalado por scripts\instalar.ps1
#   em %LOCALAPPDATA%\Programs\Notch\versoes\<versão>, com a junção "atual"; veja scripts\notch-pacote.ps1).
# Variáveis de ambiente para testes (sem mexer no sistema): NOTCH_STARTUP_DIR, NOTCH_PROGRAMS_DIR, NOTCH_CLAUDE_SETTINGS,
#   NOTCH_DATA_DIR, NOTCH_INSTALL_DIR, NOTCH_MUTEX_NAME, NOTCH_TASK_NAME; NOTCH_RELEASE_API troca o endereço da última release do GitHub;
#   NOTCH_SEM_NODE=1 finge que o sistema não tem Node (o portátil de <instalação>\node ainda vale); NOTCH_NODE_RESPOSTA=s|n responde a
#   pergunta do Node portátil (só com NOTCH_TESTE=1); NOTCH_SEM_ABRIR=1 = -SemAbrir; NOTCH_TESTE=1 trava o teste: exige as pastas de teste
#   (NOTCH_DATA_DIR, NOTCH_INSTALL_DIR, NOTCH_STARTUP_DIR, NOTCH_PROGRAMS_DIR, NOTCH_CLAUDE_SETTINGS, NOTCH_FAKE_REGISTRY,
#   NOTCH_TASK_NAME, NOTCH_MUTEX_NAME) e o "sem abrir"; faltou uma, sai antes de tocar em qualquer coisa.
# Janela de instalação (só no pacote; veja notch2\CONTRATOS.md 10.11): NOTCH_PROGRESSO=<arquivo> recebe uma linha por etapa, aviso e erro;
#   NOTCH_OPCAO_INICIAR=sim|nao (abrir com o Windows) e NOTCH_OPCAO_CLAUDE=sim|nao|auto (hooks, status line e Node portátil; auto = PC sem
#   ~/.claude, não baixa o Node e não registra recusa) trazem a escolha da janela. Sem elas vale a escolha lembrada no instalacao.json ("opcoes").
param(
    [ValidateSet('Menu', 'Instalar', 'Atualizar', 'Verificar', 'Desinstalar', 'DevolverBarra')][string]$Acao = 'Menu',
    [switch]$Sim, [switch]$SemClaude, [switch]$SemIniciar, [switch]$SemAbrir, [switch]$Pull, [switch]$Simular,
    [string]$Log = '', [string]$Versao = ''
)

$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"

# O host só roda no Windows PowerShell 5.1 (WPF + WinRT): no pwsh 7, roda de novo no 5.1
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    $reexec = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-Acao', $Acao)
    foreach ($n in 'Sim', 'SemClaude', 'SemIniciar', 'SemAbrir', 'Pull', 'Simular') { if ($PSBoundParameters[$n]) { $reexec += "-$n" } }
    if ($Log) { $reexec += @('-Log', $Log) }
    if ($Versao) { $reexec += @('-Versao', $Versao) }
    & $PS51 @reexec | Out-Host
    exit $LASTEXITCODE
}

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest fica muito mais rápido sem a barra
$RAIZ    = Split-Path $PSScriptRoot -Parent
$UI      = Join-Path $RAIZ 'notch2\ui'
$DIST    = Join-Path $UI 'dist'
$LIB     = Join-Path $RAIZ 'notch2\host\lib'
$HOST_PS = Join-Path $RAIZ 'notch2\host\notch2.ps1'
$CLAUDE_TOOLS = Join-Path $RAIZ 'notch\claude'
$DADOS   = $(if ($env:NOTCH_DATA_DIR) { $env:NOTCH_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'gustavo-notch' })
$ARQ_INSTALACAO = Join-Path $DADOS 'instalacao.json'
$ARQ_BARRA = Join-Path $DADOS 'barra.json'
$NODE_MIN = [version]'20.19'
$RELEASE_REPO = 'GustavoSatig/win-notch-gs'
$RELEASE_ASSET = 'notch-ui-dist.zip'
$RELEASE_API = $(if ($env:NOTCH_RELEASE_API) { $env:NOTCH_RELEASE_API } else { "https://api.github.com/repos/$RELEASE_REPO/releases/latest" })
$MUTEX_HOST = $(if ($env:NOTCH_MUTEX_NAME) { $env:NOTCH_MUTEX_NAME } else { 'Local\gustavo-notch2' })   # NOTCH_MUTEX_NAME: testes não enxergam o notch real
$MUTEX_VIGIA = 'Local\gustavo-notch-vigia'

. (Join-Path $PSScriptRoot 'notch-atalhos.ps1')
. (Join-Path $PSScriptRoot 'notch-pacote.ps1')
. (Join-Path $RAIZ 'notch2\host\git-head.ps1')

# NOTCH_SEM_ABRIR=1 vale o mesmo que -SemAbrir (o iex do instalar.ps1 não recebe parâmetro)
if ($env:NOTCH_SEM_ABRIR -eq '1') { $SemAbrir = [switch]$true }
# Trava de teste: antes de criar ou tocar em qualquer coisa
$problemasTeste = @(Get-TestIsolationProblems ([bool]$SemAbrir))
if ($problemasTeste.Count -gt 0) {
    Write-Host "[FALHA] NOTCH_TESTE=1 sem isolamento: $($problemasTeste -join '; '). Nada foi tocado." -ForegroundColor Red
    exit 3
}
# Teste que não abre o notch também não precisa do WebView2 Runtime (só o host usa; ex.: o CI não tem)
$TESTE_SEM_ABRIR = ($env:NOTCH_TESTE -eq '1' -and $env:NOTCH_TESTE_ABRIR -ne '1')

# Modo pacote: existe pacote.json na raiz. $APP = raiz que atalhos, hooks e registro usam (clone: a própria pasta; pacote: a junção "atual")
$PACOTE = [IO.File]::Exists((Join-Path $RAIZ 'pacote.json'))
$INSTALL_DIR = Get-NotchInstallDir
$APP = $RAIZ
$PACOTE_FORA = $false   # pacote extraído à mão, fora da pasta de instalação
$PACOTE_ATIVO = $false  # esta cópia É a junção "atual"
if ($PACOTE) {
    $raizCheia = [IO.Path]::GetFullPath($RAIZ).TrimEnd('\')
    $atualCheia = [IO.Path]::GetFullPath((Join-Path $INSTALL_DIR 'atual')).TrimEnd('\')
    $paiCheio = [IO.Path]::GetFullPath((Split-Path $raizCheia -Parent)).TrimEnd('\')
    $naPasta = ((Split-Path $paiCheio -Leaf) -ieq 'versoes') -and ([IO.Path]::GetFullPath((Split-Path $paiCheio -Parent)).TrimEnd('\') -ieq $INSTALL_DIR)
    $APP = $atualCheia
    if ($raizCheia -ieq $atualCheia) { $PACOTE_ATIVO = $true; $APP = $RAIZ }
    elseif (-not $naPasta) { $PACOTE_FORA = $true }
    $CLAUDE_TOOLS = Join-Path $APP 'notch\claude'
    $env:NOTCH_APP_DIR = $APP   # os hooks e a status line gravam o caminho estável (a junção), não o da versão
}

$script:falhas = 0
$script:avisos = 0
$script:node = $null           # caminho do node.exe (null = sem Node utilizável)
$script:nodeVersao = $null
$script:nodeRecusado = $false  # a pessoa recusou o Node portátil (vai para o instalacao.json: nodeOrigem 'recusado')
$script:interativo = (-not $Sim) -and (-not [Console]::IsInputRedirected)

# ---------- saída e perguntas ----------

# codigo (só para falha): o tipo do erro que a janela de instalação traduz (sistema, politica, webview2, pacote, em-uso; vazio = geral)
function Write-Check([string]$nome, [string]$estado, [string]$detalhe = '', [string]$codigo = '') {
    $cor = @{ ok = 'Green'; aviso = 'Yellow'; falha = 'Red'; info = 'Gray' }[$estado]
    $marca = @{ ok = '[ok]   '; aviso = '[aviso]'; falha = '[FALHA]'; info = '[info] ' }[$estado]
    Write-Host "$marca $nome" -ForegroundColor $cor -NoNewline
    if ($detalhe) { Write-Host " - $detalhe" -ForegroundColor DarkGray } else { Write-Host '' }
    if ($estado -eq 'falha') {
        $script:falhas++
        Send-NotchProgress 'erro' $(if ($codigo) { $codigo } else { 'geral' }) $(if ($detalhe) { "$nome - $detalhe" } else { $nome })
    }
    if ($estado -eq 'aviso') { $script:avisos++; Send-NotchProgress 'aviso' $nome $detalhe }
}

# id (opcional): a etapa que a janela de instalação marca (requisitos, pacote, webview2, clone, ativar, node, claude, atalhos, registro, aplicativos, limpeza, abrir)
function Write-Step([string]$titulo, [string]$id = '') {
    Write-Host "`n> $titulo" -ForegroundColor Cyan
    if ($id) { Send-NotchProgress 'etapa' $id }
}

# Pergunta sim/não. Sem terminal para responder (ou com -Sim), vale o padrão
function Read-YesNo([string]$pergunta, [bool]$padrao) {
    if (-not $script:interativo) { return $padrao }
    $dica = $(if ($padrao) { '(S/n)' } else { '(s/N)' })
    $r = (Read-Host "$pergunta $dica").Trim().ToLower()
    if (-not $r) { return $padrao }
    $r -in 's', 'sim', 'y', 'yes'
}

# Roda um programa sem janela e devolve { code; out; err } (o stderr não vira erro do PowerShell)
function Invoke-Capture([string]$exe, [string[]]$argList, [int]$timeoutMs = 60000) {
    $quoted = foreach ($a in $argList) { if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '"', '\"') + '"' } else { $a } }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe
    $psi.Arguments = ($quoted -join ' ')
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($psi)
    $o = $p.StandardOutput.ReadToEndAsync(); $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($timeoutMs)) {
        try { $p.Kill() } catch {}
        return @{ code = -1; out = ''; err = 'passou do tempo' }
    }
    @{ code = $p.ExitCode; out = $o.Result.Trim(); err = $e.Result.Trim() }
}

# JSON da última linha com chaves de uma saída
function ConvertFrom-LastJsonLine([string]$text) {
    $line = @($text -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_.StartsWith('{') }) | Select-Object -Last 1
    if (-not $line) { return $null }
    try { $line | ConvertFrom-Json } catch { $null }
}

function Get-NotchVersion {
    if ($PACOTE) { $pi = Read-PackageInfo $RAIZ; if ($pi -and $pi.versao) { return [string]$pi.versao } }   # pacote: a versão vem do pacote.json
    try { if ((Get-Content $HOST_PS -TotalCount 40 -Encoding UTF8 | Out-String) -match "\`$VERSION\s*=\s*'([^']+)'") { return $Matches[1] } } catch {}
    'desconhecida'
}

# O notch está aberto? (o mutex do host existe)
function Test-MutexOpen([string]$name) {
    $m = $null
    try { if ([Threading.Mutex]::TryOpenExisting($name, [ref]$m)) { $m.Dispose(); return $true } } catch {}
    $false
}

# ---------- requisitos ----------

# Procura um node.exe válido (20.19+). Define $script:node e $script:nodeVersao; devolve $true se achou.
# Ordem: o do sistema (PATH, Program Files, Programs\nodejs) e, no pacote, o portátil de <instalação>\node\node.exe
function Find-NodeTool {
    $script:node = $null; $script:nodeVersao = $null
    $candidates = @()
    if (-not $env:NOTCH_SEM_NODE) {   # teste: finge que o sistema não tem Node (o portátil continua valendo)
        $cmd = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($cmd) { $candidates += $cmd.Source }
        $candidates += (Join-Path $env:ProgramFiles 'nodejs\node.exe'), (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe')
    }
    if ($PACOTE) { $candidates += (Join-Path $INSTALL_DIR 'node\node.exe') }
    foreach ($c in $candidates) {
        if (-not $c -or -not [IO.File]::Exists($c)) { continue }
        try {
            $r = Invoke-Capture $c @('--version') 10000
            $v = [version]($r.out -replace '^v', '')
            $script:nodeVersao = $v
            if ($v -ge $NODE_MIN) {
                $script:node = $c
                $dir = Split-Path $c -Parent
                if (($env:PATH -split ';') -notcontains $dir) { $env:PATH = "$dir;$env:PATH" }   # para o npm.cmd achar o node
                return $true
            }
        } catch {}
    }
    $false
}

# Confere o que o notch precisa. Mostra cada item; o Node é só aviso (sem ele a interface vem pronta do GitHub)
function Test-Requirements {
    $os = Get-CimInstance Win32_OperatingSystem
    if ([Environment]::Is64BitOperatingSystem) { Write-Check 'Windows 64 bits' ok "$($os.Caption) (build $($os.BuildNumber))" }
    else { Write-Check 'Windows 64 bits' falha 'o WebView2Loader usado é x64' 'sistema' }

    $modo = $ExecutionContext.SessionState.LanguageMode
    if ($modo -eq 'FullLanguage') { Write-Check 'PowerShell liberado' ok 'FullLanguage' }
    else { Write-Check 'PowerShell liberado' falha "$modo (política da empresa: AppLocker/WDAC). Precisa de liberação do TI" 'politica' }

    $gpo = @(try { Get-ExecutionPolicy -List -ErrorAction Stop } catch { @() }) | Where-Object { $_.Scope -in 'MachinePolicy', 'UserPolicy' -and $_.ExecutionPolicy -ne 'Undefined' }
    $gpo = @($gpo)
    $gpoTexto = ($gpo | ForEach-Object { "$($_.Scope)=$($_.ExecutionPolicy)" }) -join ', '
    if ($gpo | Where-Object { $_.ExecutionPolicy -in 'AllSigned', 'Restricted' }) { Write-Check 'Política de execução' falha "GPO: $gpoTexto" 'politica' }
    elseif ($gpo.Count -gt 0) { Write-Check 'Política de execução' ok "GPO: $gpoTexto (scripts locais rodam)" }
    else { Write-Check 'Política de execução' ok 'sem GPO (os atalhos usam -ExecutionPolicy Bypass)' }

    try {
        Add-Type -TypeDefinition 'namespace NotchInstall { public static class Probe { public static int One() { return 1; } } }' -ErrorAction Stop
        if ([NotchInstall.Probe]::One() -eq 1) { Write-Check 'Add-Type (C# em memória)' ok }
    } catch { Write-Check 'Add-Type (C# em memória)' falha "$($_.Exception.Message)" 'politica' }

    try { Add-Type -AssemblyName PresentationFramework -ErrorAction Stop; Write-Check 'WPF' ok }
    catch { Write-Check 'WPF' falha "$($_.Exception.Message)" 'sistema' }

    $wvId = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    $wv = @(
        "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$wvId",
        "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$wvId"
    ) | ForEach-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).pv } | Where-Object { $_ -and $_ -ne '0.0.0.0' } | Select-Object -First 1
    if ($wv) { Write-Check 'WebView2 Runtime' ok $wv }
    else { Write-Check 'WebView2 Runtime' $(if ($TESTE_SEM_ABRIR) { 'aviso' } else { 'falha' }) 'instalar: winget install --id Microsoft.EdgeWebView2Runtime -e' 'webview2' }

    if (Find-NodeTool) { Write-Check 'Node.js' ok "v$($script:nodeVersao) ($($script:node))" }
    elseif ($script:nodeVersao) { Write-Check 'Node.js' aviso "v$($script:nodeVersao) é velho (precisa de 20.19 ou mais): tratado como sem Node" }
    elseif ($PACOTE) { Write-Check 'Node.js' aviso 'não encontrado: o instalador oferece o Node.js portátil oficial (sem admin); sem ele a integração com o Claude Code e o celular fica desligada' }
    else { Write-Check 'Node.js' aviso 'não encontrado: a interface vem pronta do GitHub e a integração do Claude fica desligada' }

    $sac = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -ErrorAction SilentlyContinue).VerifiedAndReputablePolicyState
    $sacTexto = switch ($sac) { 0 { 'desligado' } 1 { 'ligado' } 2 { 'em avaliação' } default { 'n/d' } }
    Write-Check 'Smart App Control' info $sacTexto

    $temAvell = Test-Path (Join-Path $env:LOCALAPPDATA 'Packages\ControlCenter3_h329z55cwnj8g')
    Write-Check 'App da Avell' info $(if ($temAvell) { 'sim: modos Office/Balance/Turbo' } else { 'não: usa o modo de energia do Windows' })
    Write-Check 'GPU NVIDIA' info $(if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) { 'sim: GPU e VRAM na aba Note' } else { 'não: linhas de GPU somem' })
    Write-Check 'Claude Code' info $(if (Test-ClaudePresent) { 'sim: hooks mostram as sessões no notch' } else { 'pasta ~/.claude não existe ainda' })
}

function Test-ClaudePresent { [bool]($env:NOTCH_CLAUDE_SETTINGS -or (Test-Path (Join-Path $env:USERPROFILE '.claude'))) }

# Sem Node: explica e oferece o winget. $true se passou a ter Node
function Resolve-MissingNode {
    if ($script:node) { return $true }
    Write-Host '  Sem o Node.js 20.19+ não dá para compilar a interface nem instalar os hooks do Claude.' -ForegroundColor Yellow
    Write-Host '  A interface pronta vem do GitHub Releases; a integração do Claude fica desligada até ter o Node.' -ForegroundColor Yellow
    $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue
    if ($winget -and $script:interativo) {
        if (Read-YesNo '  Instalar o Node.js agora (winget install --id OpenJS.NodeJS.LTS -e; pode pedir admin)?' $false) {
            & winget.exe install --id OpenJS.NodeJS.LTS -e | Out-Host
            if (Find-NodeTool) { Write-Check 'Node.js' ok "v$($script:nodeVersao)"; return $true }
            Write-Check 'Node.js' aviso 'instalado, mas só aparece num terminal novo: rode o Notch.cmd de novo depois'
        }
    } elseif (-not $winget) {
        Write-Host '  winget não encontrado: instale o Node LTS por https://nodejs.org (ou peça ao TI).' -ForegroundColor DarkGray
    } else {
        Write-Host '  Para instalar: winget install --id OpenJS.NodeJS.LTS -e (abra um terminal novo depois).' -ForegroundColor DarkGray
    }
    $false
}

# Pacote: resposta à pergunta do Node portátil. $true ou $false; $null = não perguntar (a pessoa recusou antes e não há terminal
# para responder, ou -Sim). Só com NOTCH_TESTE=1, NOTCH_NODE_RESPOSTA=s|n responde no lugar da pessoa
function Get-PortableNodeConsent([string]$versao, $anterior) {
    if ($env:NOTCH_TESTE -eq '1' -and $env:NOTCH_NODE_RESPOSTA -in 's', 'n') { return ($env:NOTCH_NODE_RESPOSTA -eq 's') }
    $daJanela = Get-InstallChoice 'claude' $null   # a janela com o Claude ligado: baixa sem perguntar (mesmo se recusou antes)
    if ($daJanela.origem -eq 'ambiente' -and $daJanela.valor -eq 'sim') { return $true }
    $recusadoAntes = [bool]($anterior -and [string]$anterior.nodeOrigem -eq 'recusado')
    if ($recusadoAntes -and -not $script:interativo) { return $null }
    Read-YesNo "  A integração com o Claude Code e o celular precisam do Node.js. Baixar o Node.js portátil oficial (nodejs.org, v$versao, ~35 MB, sem admin)?" $true
}

# Pacote: a pasta do Node portátil no PATH do usuário (uma vez só) e o aviso de um Node velho que vence o portátil
function Step-NodePath {
    $portatilDir = Join-Path $INSTALL_DIR 'node'
    try {
        $r = Add-NodeToUserPath $INSTALL_DIR
        if ($r.estado -eq 'adicionado') {
            Write-Host "  PATH do usuário: acrescentei $($r.entrada)" -ForegroundColor Green
            Write-Host '  Feche e abra de novo o VS Code, os terminais e o Claude Desktop (só os abertos depois enxergam o Node).' -ForegroundColor Yellow
            Send-NotchProgress 'nota' 'reabrir-apps'
        } else { Write-Host '  PATH do usuário: ok, nada a fazer (a pasta do Node portátil já está lá)' -ForegroundColor Green }
        if ($env:NOTCH_FAKE_REGISTRY) { Write-Host "  (registro de teste: $($env:NOTCH_FAKE_REGISTRY))" -ForegroundColor DarkGray }
    } catch { Write-Check 'PATH do usuário' aviso "não consegui acrescentar: $($_.Exception.Message). Os hooks podem não achar o Node em programas abertos fora do notch" }
    $velho = $null
    try {
        $velho = Find-ShadowingNode $portatilDir $NODE_MIN { param($exe) $x = Invoke-Capture $exe @('--version') 10000; try { [version](($x.out -split "`n" | Select-Object -First 1).Trim() -replace '^v', '') } catch { $null } }
    } catch {}
    if ($velho) { Write-Check 'Node.js no PATH' aviso "o Node.js v$($velho.versao) em $(Split-Path $velho.caminho -Parent) vem antes do portátil e vence: os hooks vão usar ele e não funcionam (precisa de 20.19 ou mais). Atualize ou tire esse Node do PATH" }
}

# Pacote: sem Node 20.19+ no sistema, oferece o Node.js portátil oficial (zip do nodejs.org conferido por sha256 e Authenticode).
# Com o portátil já em uso, só garante o PATH. Define $script:node (e $script:nodeRecusado quando a pessoa disse não)
function Step-PortableNode {
    Write-Step 'Node.js (integração com o Claude Code e o celular)' 'node'
    if ($script:node) {
        if (Test-IsPortableNode $script:node $INSTALL_DIR) {
            Write-Host "  ok, nada a fazer (Node.js portátil v$($script:nodeVersao) em $(Split-Path $script:node -Parent))" -ForegroundColor Green
            Step-NodePath
        } else { Write-Host "  ok, nada a fazer (Node.js v$($script:nodeVersao) do sistema: $($script:node))" -ForegroundColor Green }
        return
    }
    # a janela com o Claude desligado não baixa o Node: "nao" conta como recusa, "auto" (PC sem ~/.claude) não conta
    $daJanela = Get-InstallChoice 'claude' $null
    if ($daJanela.origem -eq 'ambiente' -and $daJanela.valor -eq 'nao') {
        $script:nodeRecusado = $true
        Write-Host '  pulado: o Claude Code está desligado no notch, então o Node.js portátil não é baixado. A integração com o celular fica desligada.' -ForegroundColor Yellow
        return
    }
    if ($daJanela.origem -eq 'ambiente' -and $daJanela.valor -eq 'auto') {
        Write-Host '  pulado: este PC não tem o Claude Code, então o Node.js portátil não é baixado. A integração com o celular fica desligada.' -ForegroundColor Yellow
        return
    }
    $pi = Read-PackageInfo $RAIZ
    $spec = Get-PortableNodeSpec $pi
    if (-not $spec.ok) {
        Write-Check 'Node portátil' aviso "$($spec.motivo). A integração com o Claude Code e o celular fica desligada"
        return
    }
    $resposta = Get-PortableNodeConsent $spec.versao (Read-JsonFile $ARQ_INSTALACAO)
    if ($null -eq $resposta) {
        $script:nodeRecusado = $true
        Write-Host '  Você recusou o Node.js portátil antes: não pergunto de novo com -Sim. A integração com o Claude Code e o celular segue desligada.' -ForegroundColor Yellow
        Write-Host '  Para reconsiderar: rode o Notch.cmd (opção 1) e responda S.' -ForegroundColor DarkGray
        return
    }
    if (-not $resposta) {
        $script:nodeRecusado = $true
        Write-Host '  Mantive sem Node.js: a integração com o Claude Code e o celular fica desligada (o notch abre normalmente).' -ForegroundColor Yellow
        Write-Host '  Para ligar depois: rode o Notch.cmd (opção 1) e responda S, ou instale com winget install --id OpenJS.NodeJS.LTS -e.' -ForegroundColor DarkGray
        return
    }
    $r = $null
    try { $r = Install-PortableNode $spec $INSTALL_DIR }
    catch { $r = @{ ok = $false; motivo = $_.Exception.Message } }
    if (-not $r.ok) {
        Write-Check 'Node portátil' aviso "$($r.motivo). A integração com o Claude Code e o celular fica desligada; rode de novo para tentar outra vez"
        return
    }
    if (-not (Find-NodeTool)) {
        Write-Check 'Node portátil' aviso "instalado em $(Join-Path $INSTALL_DIR 'node'), mas não passou como Node 20.19+ ($(if ($script:nodeVersao) { "v$($script:nodeVersao)" } else { 'não rodou' }))"
        return
    }
    Write-Check 'Node.js' ok "portátil v$($script:nodeVersao) instalado em $(Split-Path $script:node -Parent)"
    Step-NodePath
}

# ---------- DLLs do WebView2 ----------

function Get-WebView2WantedVersion {
    $f = Join-Path $RAIZ 'notch2\host\webview2-versao.txt'
    if ([IO.File]::Exists($f)) { return ([IO.File]::ReadAllText($f)).Trim() }
    ''
}

# 'ok' | 'falta' | 'outra versao'
function Get-WebView2State {
    $dlls = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll'
    if (@($dlls | Where-Object { -not (Test-Path (Join-Path $LIB $_)) }).Count -gt 0) { return 'falta' }
    $want = Get-WebView2WantedVersion
    $have = $(try { ([IO.File]::ReadAllText((Join-Path $LIB 'versao.txt'))).Trim() } catch { '' })
    if ($want -and $have -ne $want) { return 'outra versao' }
    'ok'
}

function Step-WebView2 {
    Write-Step 'DLLs do WebView2' 'webview2'
    $state = Get-WebView2State
    if ($state -eq 'ok') { Write-Host "  ok, nada a fazer (SDK $(Get-WebView2WantedVersion))" -ForegroundColor Green; return }
    Write-Host "  Baixando o SDK $(Get-WebView2WantedVersion) (nuget.org; a assinatura da Microsoft é conferida)"
    try { & (Join-Path $RAIZ 'notch2\host\baixar-webview2.ps1') }
    catch { throw "Não consegui baixar as DLLs do WebView2: $($_.Exception.Message). Se a rede é de empresa, o proxy pode estar barrando o nuget.org." }
}

# ---------- interface (React): hashes, npm ci, build, release pronta ----------

function Get-Sha256OfFile([string]$path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($path)
    try { ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLower() } finally { $fs.Dispose(); $sha.Dispose() }
}

# Hash do que muda o build: src\**, public\**, index.html, vite.config.ts, package.json, tsconfig*.json e o lock (node_modules fica de fora)
function Get-UiSourceHash {
    $files = New-Object System.Collections.Generic.List[string]
    foreach ($d in 'src', 'public') {
        $p = Join-Path $UI $d
        if (Test-Path $p) { Get-ChildItem $p -Recurse -File | ForEach-Object { $files.Add($_.FullName) } }
    }
    foreach ($f in 'index.html', 'vite.config.ts', 'package.json', 'package-lock.json') {
        $p = Join-Path $UI $f
        if ([IO.File]::Exists($p)) { $files.Add($p) }
    }
    Get-ChildItem $UI -Filter 'tsconfig*.json' -File | ForEach-Object { $files.Add($_.FullName) }
    $map = @{}
    foreach ($f in $files) { $map[$f.Substring($UI.Length + 1).Replace('\', '/')] = $f }
    $keys = [string[]]@($map.Keys)
    [Array]::Sort($keys, [StringComparer]::Ordinal)
    $sb = New-Object System.Text.StringBuilder
    foreach ($k in $keys) { [void]$sb.Append($k).Append(':').Append((Get-Sha256OfFile $map[$k])).Append("`n") }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($sb.ToString()))) -replace '-', '').ToLower() } finally { $sha.Dispose() }
}

function Get-LockHash {
    $p = Join-Path $UI 'package-lock.json'
    if ([IO.File]::Exists($p)) { Get-Sha256OfFile $p } else { '' }
}

function Read-JsonFile([string]$path) {
    try { if ([IO.File]::Exists($path)) { return (Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json) } } catch {}
    $null
}

function Write-JsonFile([string]$path, $data) {
    $null = New-Item -ItemType Directory -Force -Path (Split-Path $path -Parent)
    [IO.File]::WriteAllText($path, ((ConvertTo-Json $data -Depth 6) + "`n"), (New-Object System.Text.UTF8Encoding $false))
}

# Estado da interface buildada: 'ok' (bate com o código) | 'velha' (código mudou) | 'release' (veio do GitHub) | 'falta'
function Get-UiState([string]$srcHash) {
    if (-not [IO.File]::Exists((Join-Path $DIST 'index.html'))) { return 'falta' }
    $info = Read-JsonFile (Join-Path $DIST '.notch-build.json')
    if ($info -and $info.srcHash -and $info.srcHash -eq $srcHash) { return 'ok' }
    if ($info -and $info.origem -eq 'release') { return 'release' }
    'velha'
}

function Step-NpmCi {
    Write-Step 'Dependências da interface (npm ci)'
    $lockHash = Get-LockHash
    $marker = Join-Path $UI 'node_modules\.notch-lock-hash'
    $have = $(try { ([IO.File]::ReadAllText($marker)).Trim() } catch { '' })
    if ((Test-Path (Join-Path $UI 'node_modules')) -and $have -eq $lockHash) { Write-Host '  ok, nada a fazer (node_modules já bate com o lock)' -ForegroundColor Green; return }
    Push-Location $UI
    try {
        & npm.cmd ci --no-audit --no-fund | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'npm ci falhou. Se a rede é de empresa, o proxy pode estar barrando o registry do npm (npm config set proxy ...).' }
    } finally { Pop-Location }
    [IO.File]::WriteAllText($marker, $lockHash)
}

function Step-Build([string]$srcHash) {
    Write-Step 'Interface (npm run build)'
    $state = Get-UiState $srcHash
    if ($state -eq 'ok') { Write-Host '  ok, nada a fazer (a interface já bate com o código)' -ForegroundColor Green; return }
    Push-Location $UI
    try {
        & npm.cmd run build | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'npm run build falhou' }
    } finally { Pop-Location }
    $head = Get-GitHeadInfo $RAIZ
    Write-JsonFile (Join-Path $DIST '.notch-build.json') ([ordered]@{
        srcHash = $srcHash; lockHash = (Get-LockHash); commit = $(if ($head) { $head.commit } else { $null })
        quando = (Get-Date).ToString('s'); origem = 'local'
    })
}

# Confere o sha256 de um arquivo; $true se bate
function Test-FileSha256([string]$path, [string]$expected) {
    if (-not $expected -or $expected -notmatch '^[0-9a-fA-F]{64}$') { return $false }
    (Get-Sha256OfFile $path) -ieq $expected
}

# Primeiro hash de 64 dígitos de um .sha256 ("<hash>  nome")
function Get-ExpectedSha256([string]$text) {
    if ($text -match '(?i)\b([0-9a-f]{64})\b') { return $Matches[1].ToLower() }
    $null
}

# Extrai o zip na pasta, recusando entradas que saiam dela (zip slip)
function Expand-ZipSafe([string]$zipPath, [string]$targetDir) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $null = New-Item -ItemType Directory -Force -Path $targetDir
    $targetFull = [IO.Path]::GetFullPath($targetDir).TrimEnd('\') + '\'
    $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
        foreach ($entry in $zip.Entries) {
            $dest = [IO.Path]::GetFullPath((Join-Path $targetDir $entry.FullName))
            if (-not $dest.StartsWith($targetFull, [StringComparison]::OrdinalIgnoreCase)) { throw "O zip tem um caminho suspeito ($($entry.FullName)); não extraí." }
            if (-not $entry.Name) { $null = New-Item -ItemType Directory -Force -Path $dest; continue }
            $null = New-Item -ItemType Directory -Force -Path (Split-Path $dest -Parent)
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest, $true)
        }
    } finally { $zip.Dispose() }
}

# Baixa a interface pronta da última release do GitHub (sem token), confere o sha256 e extrai em ui\dist.
# Devolve { tag; changed }: changed = $false quando a pasta já tem esta release (nada baixado)
function Install-UiFromRelease([string]$currentTag = '') {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $headers = @{ 'User-Agent' = 'notch-installer'; 'Accept' = 'application/vnd.github+json' }
    $release = $null
    try { $release = Invoke-RestMethod -Uri $RELEASE_API -Headers $headers -TimeoutSec 30 }
    catch { throw "Não consegui falar com o GitHub ($RELEASE_API): $($_.Exception.Message). Sem Node, a interface pronta só vem de lá; se a rede é de empresa, o proxy pode estar barrando." }
    if ($currentTag -and $currentTag -eq [string]$release.tag_name) { return @{ tag = [string]$release.tag_name; changed = $false } }
    $zipAsset = @($release.assets | Where-Object { $_.name -eq $RELEASE_ASSET }) | Select-Object -First 1
    if (-not $zipAsset) { throw "A última release ($($release.tag_name)) não tem o arquivo $RELEASE_ASSET. Instale o Node.js e rode de novo para compilar a interface." }
    $shaAsset = @($release.assets | Where-Object { $_.name -eq "$RELEASE_ASSET.sha256" }) | Select-Object -First 1
    $work = Join-Path ([IO.Path]::GetTempPath()) "notch-ui-$([guid]::NewGuid().ToString('N'))"
    $null = New-Item -ItemType Directory -Force -Path $work
    try {
        $zipFile = Join-Path $work $RELEASE_ASSET
        Write-Host "  Baixando $RELEASE_ASSET da release $($release.tag_name)"
        Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $zipFile -UseBasicParsing -Headers @{ 'User-Agent' = 'notch-installer' } -TimeoutSec 180
        $expected = $null
        if ($shaAsset) {
            $shaFile = Join-Path $work 'sha256.txt'   # em arquivo: o .Content de um anexo sem tipo de texto vem como bytes
            Invoke-WebRequest -Uri $shaAsset.browser_download_url -OutFile $shaFile -UseBasicParsing -Headers @{ 'User-Agent' = 'notch-installer' } -TimeoutSec 60
            $expected = Get-ExpectedSha256 ([IO.File]::ReadAllText($shaFile))
        }
        if (-not $expected -and $zipAsset.digest -and ([string]$zipAsset.digest) -match '^sha256:([0-9a-fA-F]{64})$') { $expected = $Matches[1] }
        if (-not $expected) { throw 'A release não traz o hash sha256 do arquivo: não instalo sem conferir.' }
        if (-not (Test-FileSha256 $zipFile $expected)) { throw 'O sha256 do arquivo baixado não bate com o da release: arquivo descartado, nada foi instalado.' }
        Write-Host '  sha256 conferido' -ForegroundColor Green
        $out = Join-Path $work 'dist'
        Expand-ZipSafe $zipFile $out
        if (-not [IO.File]::Exists((Join-Path $out 'index.html'))) { throw 'O zip não tem index.html: arquivo estranho, nada foi instalado.' }
        $extra = Read-JsonFile (Join-Path $out '.notch-build.json')
        Write-JsonFile (Join-Path $out '.notch-build.json') ([ordered]@{
            srcHash = $null; lockHash = $null; commit = $(if ($extra) { $extra.commit } else { $null })
            quando = (Get-Date).ToString('s'); origem = 'release'; release = [string]$release.tag_name
        })
        if (Test-Path $DIST) { Remove-Item $DIST -Recurse -Force }
        Move-Item $out $DIST
        @{ tag = [string]$release.tag_name; changed = $true }
    } finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}

# Sem Node: usa o que já existe ou baixa a interface pronta
function Step-UiWithoutNode([string]$srcHash) {
    Write-Step 'Interface (sem Node: pacote pronto do GitHub)'
    $state = Get-UiState $srcHash
    if ($state -eq 'ok') { Write-Host '  ok, nada a fazer' -ForegroundColor Green; return }
    $info = Read-JsonFile (Join-Path $DIST '.notch-build.json')
    if ($state -in 'velha', 'release' -and $info -and $info.origem -eq 'local') {
        Write-Check 'Interface' aviso 'foi compilada aqui e o código mudou, mas sem Node não dá para recompilar. Vou buscar o pacote pronto'
    }
    $r = Install-UiFromRelease $(if ($info -and $info.origem -eq 'release') { [string]$info.release } else { '' })
    if ($r.changed) { Write-Check 'Interface' ok "pacote da release $($r.tag) instalado em notch2\ui\dist" }
    else { Write-Host "  ok, nada a fazer (já é a release $($r.tag))" -ForegroundColor Green }
}

# ---------- Claude Code: hooks e status line ----------

function Get-ToolJson([string]$scriptName, [string[]]$extra) {
    $r = Invoke-Capture $script:node (@((Join-Path $CLAUDE_TOOLS $scriptName)) + $extra) 30000
    @{ code = $r.code; obj = (ConvertFrom-LastJsonLine $r.out); err = $r.err; out = $r.out }
}

# { valido; total; ok; faltam[]; duplicados } do instalar-hooks.js --verificar ; $null se não deu para ler
function Get-HooksSummary {
    $r = Get-ToolJson 'instalar-hooks.js' @('--verificar')
    if (-not $r.obj) { return $null }
    $o = $r.obj
    if ($o.valido -ne $true) { return @{ valido = $false; total = 0; ok = 0; faltam = @(); duplicados = @() } }
    $total = 0; $ok = 0; $faltam = @()
    foreach ($p in $o.eventos.PSObject.Properties) { $total++; if ($p.Value -eq 'ok') { $ok++ } else { $faltam += "$($p.Name) ($($p.Value))" } }
    @{ valido = $true; total = $total; ok = $ok; faltam = $faltam; duplicados = @($o.duplicados) }
}

function Get-StatusLineSummary {
    $r = Get-ToolJson 'instalar-statusline.js' @('--verificar')
    if (-not $r.obj) { return $null }
    $r.obj
}

# Escolhas da janela de instalação (iniciar, claude): $true, $false ou $null. Lidas do instalacao.json anterior na primeira vez
# (antes de qualquer gravação) e gravadas no fim pelo Write-InstallInfo
function Get-OptionState {
    if (-not $script:opcoes) { $script:opcoes = Read-StoredOptions (Read-JsonFile $ARQ_INSTALACAO) }
    $script:opcoes
}

# Escolha de uma opção só no pacote (no clone nada muda: vazio)
function Get-PackageChoice([string]$nome) {
    if (-not $PACOTE) { return @{ valor = ''; origem = '' } }
    Get-InstallChoice $nome (Read-JsonFile $ARQ_INSTALACAO)
}

# Claude desligado na janela: tira os hooks e a status line do notch (com backup, como o Desinstalar), só o que for dele
function Remove-ClaudeIntegration([hashtable]$result) {
    $h = Get-HooksSummary
    $temHooks = $false
    if (-not $h) { Write-Check 'Hooks' aviso 'não consegui conferir (instalar-hooks.js --verificar falhou): não removi' }
    elseif (-not $h.valido) { Write-Check 'Hooks' aviso 'o settings.json do Claude está inválido: não mexo' }
    else { $temHooks = ($h.ok -gt 0) -or (@($h.faltam | Where-Object { $_ -notmatch '\(falta\)$' }).Count -gt 0) -or ($h.duplicados.Count -gt 0) }
    $s = Get-StatusLineSummary
    $temStatus = [bool]($s -and $s.estado -in 'ours', 'chained')
    if (-not $temHooks -and -not $temStatus) { Write-Host '  ok, nada a fazer (o notch não tem hooks nem status line no Claude Code)' -ForegroundColor Green; return }
    foreach ($t in @(@{ nome = 'hooks'; arq = 'instalar-hooks.js'; tem = $temHooks }, @{ nome = 'statusline'; arq = 'instalar-statusline.js'; tem = $temStatus })) {
        if (-not $t.tem) { continue }
        $r = Invoke-Capture $script:node @((Join-Path $CLAUDE_TOOLS $t.arq), '--remover') 30000
        if ($r.out) { Write-Host "  $($r.out -replace "`n", "`n  ")" -ForegroundColor DarkGray }
        if ($r.code -ne 0) { Write-Check $t.arq aviso "saiu com código $($r.code): $($r.err)"; $result[$t.nome] = 'erro' }
    }
}

function Step-Claude([hashtable]$result) {
    Write-Step 'Claude Code (hooks e status line)' 'claude'
    $result.hooks = 'pulado'; $result.statusline = 'pulado'
    if ($SemClaude) { Write-Host '  pulado (-SemClaude)' -ForegroundColor DarkGray; return }
    $opcoes = Get-OptionState
    $escolha = Get-PackageChoice 'claude'
    $daJanela = ($escolha.origem -eq 'ambiente')

    # Janela com o Claude desligado: remove o que o notch pôs lá (a escolha vale para as próximas atualizações)
    if ($daJanela -and $escolha.valor -eq 'nao') {
        $opcoes.claude = $false
        $result.hooks = 'recusado'; $result.statusline = 'recusado'
        if (-not (Test-ClaudePresent)) { Write-Host '  Claude Code não encontrado (~/.claude): nada a remover' -ForegroundColor DarkGray; return }
        if (-not $script:node) { Write-Check 'Integração do Claude' aviso 'sem o Node.js 20.19+ não dá para tirar os hooks e a status line do notch: ficaram como estavam'; $result.hooks = 'sem-node'; $result.statusline = 'sem-node'; return }
        Remove-ClaudeIntegration $result
        return
    }
    $forcaSim = ($daJanela -and $escolha.valor -eq 'sim')
    if ($forcaSim) { $opcoes.claude = $true }

    if (-not $script:node) { Write-Check 'Integração do Claude' aviso 'desligada: precisa do Node.js 20.19+. Instale e rode o Notch.cmd de novo'; $result.hooks = 'sem-node'; $result.statusline = 'sem-node'; return }
    if (-not (Test-ClaudePresent)) { Write-Host '  Claude Code não encontrado (~/.claude): nada a instalar' -ForegroundColor DarkGray; $result.hooks = 'sem-claude'; $result.statusline = 'sem-claude'; return }
    # Atualizar pelo Sobre (-Sim) respeita a recusa lembrada: não reinstala o que a pessoa desligou
    if ($escolha.origem -eq 'lembrada' -and $escolha.valor -eq 'nao' -and -not $script:interativo) {
        Write-Host '  pulado: você desligou o Claude Code no notch (para ligar de novo, use a janela de instalação ou rode o Notch.cmd e responda S)' -ForegroundColor DarkGray
        $result.hooks = 'recusado'; $result.statusline = 'recusado'
        return
    }
    $perguntou = $false

    $h = Get-HooksSummary
    if (-not $h) { Write-Check 'Hooks' aviso 'não consegui conferir (instalar-hooks.js --verificar falhou)'; $result.hooks = 'erro' }
    elseif (-not $h.valido) { Write-Check 'Hooks' aviso 'o settings.json do Claude está inválido: não mexo'; $result.hooks = 'invalido' }
    elseif ($h.ok -eq $h.total -and $h.duplicados.Count -eq 0) { Write-Host "  hooks: ok, nada a fazer ($($h.ok) de $($h.total))" -ForegroundColor Green; $result.hooks = 'ok' }
    else {
        Write-Host "  hooks: $($h.ok) de $($h.total) instalados$(if ($h.faltam.Count) { '; faltam: ' + ($h.faltam -join ', ') })" -ForegroundColor Yellow
        $quer = $forcaSim
        if (-not $forcaSim) { $quer = Read-YesNo '  Instalar hooks? (faz backup do ~/.claude/settings.json)' $true; $perguntou = $script:interativo; if ($perguntou) { $opcoes.claude = $quer } }
        if ($quer) {
            $r = Invoke-Capture $script:node @((Join-Path $CLAUDE_TOOLS 'instalar-hooks.js')) 30000
            if ($r.out) { Write-Host "  $($r.out -replace "`n", "`n  ")" -ForegroundColor DarkGray }
            if ($r.code -eq 0) { $result.hooks = 'instalados' } else { Write-Check 'Hooks' aviso "o instalador saiu com código $($r.code): $($r.err)"; $result.hooks = 'erro' }
        } else { $result.hooks = 'recusado' }
    }

    $s = Get-StatusLineSummary
    if (-not $s) { Write-Check 'Status line' aviso 'não consegui conferir (instalar-statusline.js --verificar falhou)'; $result.statusline = 'erro' }
    elseif ($s.estado -in 'ours', 'chained' -and $s.caminhoCerto) { Write-Host '  status line: ok, nada a fazer' -ForegroundColor Green; $result.statusline = 'ok' }
    else {
        $texto = switch ($s.estado) {
            'other' { 'você já tem uma status line: o notch encadeia a sua (ela continua aparecendo)' }
            'ours' { 'a status line do notch aponta para outra pasta (será atualizada)' }
            'chained' { 'a status line do notch aponta para outra pasta (será atualizada)' }
            default { 'não instalada' }
        }
        Write-Host "  status line: $texto" -ForegroundColor Yellow
        $quer = $forcaSim
        if (-not $forcaSim) { $quer = Read-YesNo '  Instalar status line? Ela só funciona em sessões no terminal, não no painel do VS Code' $true }
        if ($quer) {
            $r = Invoke-Capture $script:node @((Join-Path $CLAUDE_TOOLS 'instalar-statusline.js')) 30000
            if ($r.out) { Write-Host "  $($r.out -replace "`n", "`n  ")" -ForegroundColor DarkGray }
            if ($r.code -eq 0) { $result.statusline = 'instalada' } else { Write-Check 'Status line' aviso "o instalador saiu com código $($r.code): $($r.err)"; $result.statusline = 'erro' }
        } else { $result.statusline = 'recusado' }
    }
}

# ---------- atalhos, registro, abrir ----------

function Step-Shortcuts([string]$alvo = $RAIZ) {
    Write-Step 'Atalhos (abrir com o Windows e Menu Iniciar)' 'atalhos'
    if ($SemIniciar) { Write-Host '  pulado (-SemIniciar)' -ForegroundColor DarkGray; return }
    $opcoes = Get-OptionState
    $escolha = Get-PackageChoice 'iniciar'
    $daJanela = ($escolha.origem -eq 'ambiente')
    if ($daJanela) { $opcoes.iniciar = ($escolha.valor -eq 'sim') }
    # "nao" (da janela ou lembrado, com -Sim) não cria o atalho de abrir com o Windows; só a escolha da janela tira o que já existe
    $semInicializar = ($escolha.valor -eq 'nao')
    $feitos = @(Install-NotchShortcuts $alvo -SemInicializar:$semInicializar)
    if (@($feitos | Where-Object { $_.state -ne 'ok' }).Count -eq 0) { Write-Host "  ok, nada a fazer (os $($feitos.Count) atalhos já apontam para esta pasta)" -ForegroundColor Green }
    else { foreach ($f in $feitos) { Write-Host ("  {0,-11} {1}" -f $f.state, $f.name) -ForegroundColor $(if ($f.state -eq 'ok') { 'DarkGray' } else { 'Green' }) } }
    if ($semInicializar) {
        if ($daJanela) { foreach ($t in @(Remove-NotchAutostart)) { Write-Host "  desligado    $t" -ForegroundColor Green } }
        Write-Host '  abrir com o Windows: desligado por escolha (não criei esse atalho)' -ForegroundColor DarkGray
    }
    # No pacote a tarefa de logon só é atualizada se a pessoa já a tinha (o clone não mexe nela aqui)
    if ($PACOTE -and (Get-NotchLogonTask)) {
        $t = Install-NotchLogonTask $alvo
        if ($t -eq 'ok') { Write-Host "  tarefa '$NOTCH_TASK_NAME': ok, nada a fazer" -ForegroundColor DarkGray } else { Write-Host "  tarefa '$NOTCH_TASK_NAME': $t" -ForegroundColor Green }
    }
}

# Pacote: entrada do notch em Configurações > Aplicativos > Aplicativos instalados (a cada Instalar ou Atualizar)
function Step-UninstallEntry {
    Write-Step 'Aplicativos instalados (Configurações)' 'aplicativos'
    try {
        $versao = Get-NotchVersion
        $e = Set-UninstallEntry $INSTALL_DIR $versao
        Write-Host "  Notch 2.0 v$versao registrado ($([Math]::Round([double]$e['EstimatedSize'] / 1024, 1)) MB): Configurações > Aplicativos > Aplicativos instalados" -ForegroundColor Green
        if ($env:NOTCH_FAKE_REGISTRY) { Write-Host "  (registro de teste: $($env:NOTCH_FAKE_REGISTRY))" -ForegroundColor DarkGray }
    } catch { Write-Check 'Aplicativos instalados' aviso "não consegui gravar a entrada: $($_.Exception.Message). O notch funciona, só não aparece na lista" }
}

function Write-InstallInfo([hashtable]$claude) {
    # tudo calculado antes, começando em $null (o PowerShell 5.1 grava {} no lugar de null para "$(if ...)" sem valor numa tabela)
    $tipo = 'clone'; $commit = $null; $tag = $null; $pasta = $null; $versaoPasta = $null; $anterior = $null; $pacoteSha = $null
    $nodeOrigem = 'sem'
    if ($script:node) {
        $nodeOrigem = 'sistema'
        if (Test-IsPortableNode $script:node $INSTALL_DIR) { $nodeOrigem = 'portatil' }
    } elseif ($script:nodeRecusado) { $nodeOrigem = 'recusado' }
    $nodeTexto = $null
    if ($script:node) { $nodeTexto = "v$($script:nodeVersao)" }
    $opcIniciar = $null; $opcClaude = $null   # $null = nunca escolheu (calculado antes: "$(if ...)" sem valor numa tabela vira {})
    $opc = Get-OptionState
    if ($opc.iniciar -is [bool]) { $opcIniciar = [bool]$opc.iniciar }
    if ($opc.claude -is [bool]) { $opcClaude = [bool]$opc.claude }
    $head = Get-GitHeadInfo $RAIZ
    if ($head) { $commit = $head.commit }
    if ($PACOTE) {
        $pi = Read-PackageInfo $RAIZ
        $tipo = 'pacote'
        if ($pi) { $commit = [string]$pi.commit; $tag = [string]$pi.tag }
        $pasta = $INSTALL_DIR
        $alvoAtual = Get-JunctionTarget (Join-Path $INSTALL_DIR 'atual')
        if ($alvoAtual) { $versaoPasta = Split-Path $alvoAtual -Leaf }
        if ($script:anterior) { $anterior = [string]$script:anterior }
        $shaArq = Join-Path $RAIZ '.pacote-sha256'
        if ([IO.File]::Exists($shaArq)) { $pacoteSha = ([IO.File]::ReadAllText($shaArq)).Trim() }
    }
    Write-JsonFile $ARQ_INSTALACAO ([ordered]@{
        versao = (Get-NotchVersion)
        commit = $commit
        quando = (Get-Date).ToString('s')
        raiz = $APP
        node = $nodeTexto
        claude = [ordered]@{ hooks = $claude.hooks; statusline = $claude.statusline }
        tipo = $tipo
        tag = $tag
        pasta = $pasta
        versaoPasta = $versaoPasta
        anterior = $anterior
        nodeOrigem = $nodeOrigem
        pacoteSha256 = $pacoteSha
        opcoes = [ordered]@{ iniciar = $opcIniciar; claude = $opcClaude }
    })
}

# (Re)abre o notch fora deste terminal. -Reabrir: o que estiver aberto fecha sozinho e o novo abre com a interface nova
function Open-Notch {
    Write-Step 'Abrir o notch' 'abrir'
    if ($SemAbrir) { Write-Host '  pulado (-SemAbrir)' -ForegroundColor DarkGray; return }
    $linha = Get-NotchHostCommandLine $APP ' -Reabrir'
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $linha }
    if ($r.ReturnValue -ne 0) { throw "Não consegui abrir o notch (código $($r.ReturnValue))" }
    Write-Host '  Notch abrindo (leva uns 10 s). Log: ' -NoNewline; Write-Host (Join-Path $DADOS 'notch2.log') -ForegroundColor DarkGray
}

# ---------- git pull (Atualizar) ----------

function Find-GitExe {
    $c = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($c) { return $c.Source }
    foreach ($p in (Join-Path $env:ProgramFiles 'Git\cmd\git.exe'), (Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd\git.exe')) { if ([IO.File]::Exists($p)) { return $p } }
    $null
}

# Puxa do GitHub (--ff-only) só com repositório limpo e upstream. Devolve $true se mudou o código
function Step-GitPull {
    Write-Step 'Atualizar o código (git pull --ff-only)'
    $git = Find-GitExe
    if (-not $git -or -not (Get-GitHeadInfo $RAIZ)) { Write-Host '  sem git ou esta pasta não é um repositório: pulado' -ForegroundColor DarkGray; return $false }
    $st = Invoke-Capture $git @('-C', $RAIZ, 'status', '--porcelain') 30000
    if ($st.code -ne 0) { Write-Check 'git' aviso "não consegui ler o estado: $($st.err)"; return $false }
    if ($st.out) { Write-Check 'git' aviso 'o repositório tem alterações não commitadas: não puxo'; return $false }
    $up = Invoke-Capture $git @('-C', $RAIZ, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}') 15000
    if ($up.code -ne 0) { Write-Check 'git' aviso 'a branch não tem upstream: não puxo'; return $false }
    $fe = Invoke-Capture $git @('-C', $RAIZ, 'fetch', '--quiet') 120000
    if ($fe.code -ne 0) { Write-Check 'git' aviso "fetch falhou: $($fe.err)"; return $false }
    $cnt = Invoke-Capture $git @('-C', $RAIZ, 'rev-list', '--count', 'HEAD..@{u}') 15000
    $behind = $(try { [int]$cnt.out } catch { 0 })
    if ($behind -eq 0) { Write-Host "  ok, nada a fazer (já está igual a $($up.out))" -ForegroundColor Green; return $false }
    Write-Host "  Chegaram $behind commit(s) de $($up.out):" -ForegroundColor Yellow
    $lg = Invoke-Capture $git @('-C', $RAIZ, 'log', '--oneline', '-n', '8', 'HEAD..@{u}') 15000
    if ($lg.out) { Write-Host "    $($lg.out -replace "`n", "`n    ")" -ForegroundColor DarkGray }
    if (-not $Pull -and -not (Read-YesNo '  Rodar git pull --ff-only?' $true)) { return $false }
    if (-not $Pull -and -not $script:interativo) { return $false }   # -Sim sem -Pull não puxa
    $pl = Invoke-Capture $git @('-C', $RAIZ, 'pull', '--ff-only') 180000
    if ($pl.code -ne 0) { Write-Check 'git' aviso "pull falhou (a branch divergiu?): $($pl.err)"; return $false }
    Write-Host "  $($pl.out -replace "`n", "`n  ")" -ForegroundColor DarkGray
    $true
}

# ---------- ações ----------

# Clone: avisa se há uma versão instalada por pacote (os atalhos e os hooks vão para o clone)
function Write-InstalledPackageWarning {
    if ([IO.File]::Exists((Join-Path $INSTALL_DIR 'atual\pacote.json'))) {
        Write-Check 'Versão instalada' aviso "há uma versão instalada em $INSTALL_DIR; os atalhos voltam para o clone ao instalar daqui. Para tirar a instalada: Aplicativos instalados"
    }
}

# Pacote: roda a partir da pasta da versão (ou da "atual"); não baixa nada (quem baixa é o scripts\instalar.ps1)
function Invoke-InstalarPacote {
    Write-Host "`nNotch 2.0 - instalação (pacote)" -ForegroundColor Cyan
    Write-Host "Pacote: $RAIZ" -ForegroundColor DarkGray
    Write-Host "Instalação: $INSTALL_DIR" -ForegroundColor DarkGray
    Write-Step 'Requisitos' 'requisitos'
    Test-Requirements
    if ($script:falhas -gt 0) { Write-Host "`n$($script:falhas) requisito(s) com falha. Resolva e rode de novo." -ForegroundColor Red; return 1 }

    Write-Step 'Conferir o pacote' 'pacote'
    $conf = Test-PackageFiles $RAIZ
    if ($conf.problemas.Count -gt 0) {
        Write-Check 'Arquivos do pacote' falha "$($conf.problemas.Count) problema(s); o pacote foi mexido ou veio incompleto. Baixe de novo (comando de instalar)" 'pacote'
        foreach ($p in ($conf.problemas | Select-Object -First 5)) { Write-Host "         $p" -ForegroundColor DarkGray }
        return 1
    }
    Write-Check 'Arquivos do pacote' ok "$($conf.total) arquivos conferem com o arquivos.sha256"
    $sigs = @(Test-PackageDllSignatures $RAIZ)
    if ($sigs.Count -gt 0) { foreach ($s in $sigs) { Write-Check 'DLLs do WebView2' falha $s 'pacote' }; return 1 }
    Write-Check 'DLLs do WebView2' ok 'assinadas pela Microsoft'
    Step-WebView2

    # Migração: quem instalou pelo clone troca pela instalada (os atalhos e os hooks passam a apontar para a "atual")
    $raizAntiga = $null
    $ant = Read-JsonFile $ARQ_INSTALACAO
    if ($ant -and $ant.raiz -and (@($ant.PSObject.Properties.Name) -notcontains 'tipo' -or [string]$ant.tipo -eq 'clone')) {
        $r0 = [IO.Path]::GetFullPath([string]$ant.raiz).TrimEnd('\')
        if ($r0 -ine ([IO.Path]::GetFullPath($APP).TrimEnd('\'))) { $raizAntiga = $r0 }
    }
    if ($raizAntiga) {
        Write-Step 'Instalação anterior (clone)' 'clone'
        if (-not (Read-YesNo "  Trocar a instalação do clone ($raizAntiga) pela instalada?" $true)) {
            Write-Host '  Mantive a instalação do clone: nada foi trocado.' -ForegroundColor Yellow
            return 0
        }
    }

    Write-Step 'Ativar a versão' 'ativar'
    $prev = Read-JsonFile $ARQ_INSTALACAO
    $anteriorGravado = $null
    if ($prev -and $prev.PSObject.Properties.Name -contains 'anterior' -and $prev.anterior) { $anteriorGravado = [string]$prev.anterior }
    $atualAlvo = Get-JunctionTarget (Join-Path $INSTALL_DIR 'atual')
    $ativaAgora = $null
    if ($atualAlvo) { $ativaAgora = Split-Path $atualAlvo -Leaf }
    if ($PACOTE_ATIVO) { $nome = $ativaAgora } else { $nome = Split-Path ([IO.Path]::GetFullPath($RAIZ).TrimEnd('\')) -Leaf }
    if (-not $nome) { Write-Check 'Versão ativa' falha 'a junção "atual" não existe: rode o comando de instalar de novo'; return 1 }
    $nomeAnterior = $null
    if ($ativaAgora -and $ativaAgora -ieq $nome) {
        Write-Host "  ok, nada a fazer (atual já aponta para versoes\$nome)" -ForegroundColor Green
        $nomeAnterior = $anteriorGravado
    } else {
        $nomeAnterior = Set-ActiveVersion $INSTALL_DIR $nome
        $infoNova = Read-PackageInfo $RAIZ
        if ($nomeAnterior) {   # reinstalar a mesma versão (estragada) não deixa a cópia ruim como "anterior"
            $ai = Read-PackageInfo (Join-Path $INSTALL_DIR "versoes\$nomeAnterior")
            if ($ai -and $infoNova -and [string]$ai.versao -eq [string]$infoNova.versao) { $nomeAnterior = $null }
        }
        if (-not $nomeAnterior) { $nomeAnterior = $anteriorGravado }
        Write-Host "  atual -> versoes\$nome$(if ($ativaAgora) { " (era $ativaAgora)" })" -ForegroundColor Green
    }
    if ($nomeAnterior -and ($nomeAnterior -ieq $nome -or -not [IO.Directory]::Exists((Join-Path $INSTALL_DIR "versoes\$nomeAnterior")))) { $nomeAnterior = $null }
    $script:anterior = $nomeAnterior

    $claude = @{ hooks = 'pulado'; statusline = 'pulado' }
    Step-PortableNode
    Step-Claude $claude
    Step-Shortcuts $APP
    Write-Step 'Registro da instalação' 'registro'
    Write-InstallInfo $claude
    Write-Host "  gravado em $ARQ_INSTALACAO" -ForegroundColor DarkGray
    Step-UninstallEntry

    Write-Step 'Versões guardadas' 'limpeza'
    $manter = @($nome)
    if ($nomeAnterior) { $manter += $nomeAnterior }
    $apagadas = @(Remove-OldVersions $INSTALL_DIR $manter)
    if ($apagadas.Count -gt 0) { Write-Host "  apagada(s): $($apagadas -join ', ')" -ForegroundColor DarkGray } else { Write-Host '  ok, nada a apagar' -ForegroundColor Green }
    Write-Host "  guardadas: $($manter -join ', ')" -ForegroundColor DarkGray
    Open-Notch

    Write-Host "`nPronto!" -ForegroundColor Green
    if ($raizAntiga) { Write-Host (Get-OldFolderMessage $raizAntiga) -ForegroundColor Yellow }
    if ($script:avisos -gt 0) { Write-Host "$($script:avisos) aviso(s) acima." -ForegroundColor Yellow }
    0
}

# Pacote, Atualizar: o scripts\instalar.ps1 baixa a versão nova, confere e chama o Instalar dela. Sem argumento de terminal no filho (usa este console)
function Invoke-AtualizarPacote {
    Write-Host "`nNotch 2.0 - atualização (pacote)" -ForegroundColor Cyan
    $instalador = Join-Path $RAIZ 'scripts\instalar.ps1'
    if (-not [IO.File]::Exists($instalador)) { Write-Check 'instalar.ps1' falha "não está em $instalador"; return 1 }
    $a = @()
    foreach ($n in 'Sim', 'SemAbrir', 'SemClaude') { if ([bool](Get-Variable -Name $n -ValueOnly)) { $a += "-$n" } }
    if ($Versao) { $a += @('-Versao', $Versao) }
    # com -Log este processo já grava a saída: repete a do filho aqui em vez de dois processos no mesmo arquivo
    [int](@(Invoke-Ps51File $instalador $a -Capture:([bool]$Log)) | Select-Object -Last 1)
}

# Pacote extraído à mão (fora da pasta de instalação): copia para versoes\<versão> e roda de novo de lá
function Invoke-InstalarDeFora {
    Write-Host "`nNotch 2.0 - instalação (pacote extraído à mão)" -ForegroundColor Cyan
    Write-Host "Esta cópia ($RAIZ) está fora da pasta de instalação ($INSTALL_DIR): vou copiá-la para lá e seguir de lá." -ForegroundColor DarkGray
    $pi = Read-PackageInfo $RAIZ
    $versao = $(if ($pi) { [string]$pi.versao } else { '' })
    if ($versao -notmatch '^\d+\.\d+\.\d+$') { Write-Check 'pacote.json' falha 'versão ilegível' 'pacote'; return 1 }
    $nome = Get-VersionFolderName $INSTALL_DIR $versao
    $destino = Join-Path $INSTALL_DIR "versoes\$nome"
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $INSTALL_DIR 'versoes')
    if (Test-PathEntry $destino) {
        if (-not (Remove-VersionDir $destino $INSTALL_DIR)) { Write-Check 'Pasta da versão' falha "não consegui apagar $destino (arquivo em uso?)" 'em-uso'; return 1 }
    }
    $null = New-Item -ItemType Directory -Force -Path $destino
    Copy-Item -Path (Join-Path $RAIZ '*') -Destination $destino -Recurse -Force
    try { Get-ChildItem -LiteralPath $destino -Recurse -File -Force | Unblock-File } catch {}
    Write-Host "  copiado para $destino" -ForegroundColor Green
    $a = @('-Acao', 'Instalar')
    foreach ($n in 'Sim', 'SemClaude', 'SemIniciar', 'SemAbrir') { if ([bool](Get-Variable -Name $n -ValueOnly)) { $a += "-$n" } }
    [int](@(Invoke-Ps51File (Join-Path $destino 'scripts\notch.ps1') $a -Capture:([bool]$Log)) | Select-Object -Last 1)
}

function Invoke-Instalar([string]$modo) {
    if ($PACOTE) { return [int](@(Invoke-InstalarPacote) | Select-Object -Last 1) }
    Write-Host "`nNotch 2.0 - $(if ($modo -eq 'Atualizar') { 'atualização' } else { 'instalação' })" -ForegroundColor Cyan
    Write-Host "Pasta: $RAIZ" -ForegroundColor DarkGray
    Write-Step 'Requisitos'
    Test-Requirements
    if ($script:falhas -gt 0) { Write-Host "`n$($script:falhas) requisito(s) com falha. Resolva e rode de novo." -ForegroundColor Red; return 1 }
    Write-InstalledPackageWarning

    if ($modo -eq 'Atualizar' -or $Pull) {
        $changed = Step-GitPull
        if ($changed) {
            # O próprio script pode ter mudado no pull: roda a versão nova, sem repetir o pull
            $again = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-Acao', $modo)
            foreach ($n in 'Sim', 'SemClaude', 'SemIniciar', 'SemAbrir') { if ([bool](Get-Variable -Name $n -ValueOnly)) { $again += "-$n" } }
            Write-Host '  Código novo: seguindo com a versão atualizada deste script' -ForegroundColor DarkGray
            & $PS51 @again | Out-Host
            return $LASTEXITCODE
        }
    }

    $claude = @{ hooks = 'pulado'; statusline = 'pulado' }
    $semNodeOk = Resolve-MissingNode
    Step-WebView2
    $srcHash = Get-UiSourceHash
    if ($script:node) { Step-NpmCi; Step-Build $srcHash }
    else { [void]$semNodeOk; Step-UiWithoutNode $srcHash }
    Step-Claude $claude
    Step-Shortcuts
    Write-Step 'Registro da instalação' 'registro'
    Write-InstallInfo $claude
    Write-Host "  gravado em $ARQ_INSTALACAO" -ForegroundColor DarkGray
    Open-Notch

    Write-Host "`nPronto!" -ForegroundColor Green
    if ($script:avisos -gt 0) { Write-Host "$($script:avisos) aviso(s) acima." -ForegroundColor Yellow }
    Write-Host 'Opcional, só para FPS em jogo (pede admin): scripts\fps-permissao.ps1' -ForegroundColor DarkGray
    0
}

function Invoke-Verificar {
    Write-Host "`nNotch 2.0 - verificação" -ForegroundColor Cyan
    Write-Host "Pasta: $RAIZ" -ForegroundColor DarkGray
    Write-Step 'Requisitos'
    Test-Requirements

    Write-Step 'Instalação'
    switch (Get-WebView2State) {
        'ok' { Write-Check 'DLLs do WebView2' ok "SDK $(Get-WebView2WantedVersion)" }
        'outra versao' { Write-Check 'DLLs do WebView2' aviso "versão diferente da esperada ($(Get-WebView2WantedVersion)): o Notch.cmd corrige" }
        default { Write-Check 'DLLs do WebView2' falha 'faltam em notch2\host\lib: rode o Notch.cmd (opção 1)' }
    }
    $inst = Read-JsonFile $ARQ_INSTALACAO
    if ($PACOTE) {
        Write-Step 'Pacote'
        $pi = Read-PackageInfo $RAIZ
        Write-Check 'Pacote' ok "versão $($pi.versao) ($($pi.tag)), commit $(([string]$pi.commit).Substring(0, [Math]::Min(7, ([string]$pi.commit).Length)))"
        if ($PACOTE_FORA) { Write-Check 'Pasta' aviso "esta cópia está fora da pasta de instalação ($INSTALL_DIR): rode o Notch.cmd (opção 1) para instalar" }
        $conf = Test-PackageFiles $RAIZ
        if ($conf.problemas.Count -eq 0) { Write-Check 'Arquivos do pacote' ok "$($conf.total) arquivos conferem com o arquivos.sha256" }
        else {
            Write-Check 'Arquivos do pacote' falha "$($conf.problemas.Count) arquivo(s) faltando ou mexido(s); baixe de novo com o comando de instalar (Notch.cmd, opção 1)"
            foreach ($p in ($conf.problemas | Select-Object -First 5)) { Write-Host "         $p" -ForegroundColor DarkGray }
        }
        $atualAlvo = Get-JunctionTarget (Join-Path $INSTALL_DIR 'atual')
        if (-not $atualAlvo) { Write-Check 'Junção atual' falha "$(Join-Path $INSTALL_DIR 'atual') não existe ou não é uma junção" }
        else {
            Write-Check 'Junção atual' ok "-> $atualAlvo"
            if (-not $PACOTE_FORA -and -not $PACOTE_ATIVO -and [IO.Path]::GetFullPath($atualAlvo).TrimEnd('\') -ine [IO.Path]::GetFullPath($RAIZ).TrimEnd('\')) { Write-Check 'Versão ativa' aviso "esta cópia ($RAIZ) não é a ativa" }
        }
        $guardadas = @($(if ([IO.Directory]::Exists((Join-Path $INSTALL_DIR 'versoes'))) { [IO.Directory]::GetDirectories((Join-Path $INSTALL_DIR 'versoes')) | ForEach-Object { Split-Path $_ -Leaf } }))
        Write-Check 'Versões guardadas' info $(if ($guardadas.Count) { $guardadas -join ', ' } else { 'nenhuma' })
        if (-not $inst) { Write-Check 'Registro (instalacao.json)' aviso 'não existe: o Notch.cmd (opção 1) grava' }
        elseif ([string]$inst.tipo -ne 'pacote') { Write-Check 'Registro (instalacao.json)' aviso "diz tipo '$($inst.tipo)': o Notch.cmd (opção 1) regrava" }
        elseif ($inst.versao -ne $pi.versao) { Write-Check 'Registro (instalacao.json)' aviso "diz versão $($inst.versao); o pacote é $($pi.versao): o Notch.cmd (opção 1) regrava" }
        else { Write-Check 'Registro (instalacao.json)' ok "versão $($inst.versao) em $($inst.quando)" }
        $probEntrada = $null
        try { $probEntrada = Get-UninstallEntryProblem $INSTALL_DIR ([string]$pi.versao) } catch { $probEntrada = "não consegui ler: $($_.Exception.Message)" }
        if ($probEntrada) { Write-Check 'Aplicativos instalados' aviso "${probEntrada}: o Notch.cmd (opção 1) regrava" }
        else { Write-Check 'Aplicativos instalados' ok "Notch 2.0 $($pi.versao) em Configurações > Aplicativos > Aplicativos instalados" }
        $nodePortatil = Join-Path $INSTALL_DIR 'node\node.exe'
        if ([IO.File]::Exists($nodePortatil)) {
            $verNode = $(try { ([IO.File]::ReadAllText((Join-Path $INSTALL_DIR 'node\versao.txt'))).Trim() } catch { '' })
            $noPath = $null
            try { $noPath = -not (Add-PathEntryText (Get-UserPathValue).valor (Get-NodePathEntry $INSTALL_DIR)).mudou } catch { $noPath = $null }
            if ($noPath -eq $false) { Write-Check 'Node portátil' aviso "$(if ($verNode) { "v$verNode, " })a pasta node\ não está no PATH do usuário: o Notch.cmd (opção 1) acrescenta" }
            else { Write-Check 'Node portátil' ok "$(if ($verNode) { "v$verNode, " })$(Join-Path $INSTALL_DIR 'node')$(if ($noPath) { ', no PATH do usuário' })" }
        } elseif ($inst -and [string]$inst.nodeOrigem -eq 'recusado') {
            Write-Check 'Node portátil' info 'recusado na instalação: a integração com o Claude Code e o celular está desligada (Notch.cmd, opção 1, para reconsiderar)'
        }
    } else {
        $srcHash = Get-UiSourceHash
        $uiInfo = Read-JsonFile (Join-Path $DIST '.notch-build.json')
        switch (Get-UiState $srcHash) {
            'ok' { Write-Check 'Interface (dist)' ok "atualizada ($($uiInfo.quando))" }
            'release' { Write-Check 'Interface (dist)' ok "pacote pronto da release $($uiInfo.release)" }
            'velha' { Write-Check 'Interface (dist)' aviso 'o código mudou depois do último build: rode o Notch.cmd (opção 1)' }
            default { Write-Check 'Interface (dist)' falha 'não buildada: rode o Notch.cmd (opção 1)' }
        }
        $lockMarker = Join-Path $UI 'node_modules\.notch-lock-hash'
        if (-not (Test-Path (Join-Path $UI 'node_modules'))) { Write-Check 'node_modules' info 'não instalado (só é preciso para compilar a interface)' }
        elseif (([IO.File]::Exists($lockMarker)) -and ([IO.File]::ReadAllText($lockMarker)).Trim() -eq (Get-LockHash)) { Write-Check 'node_modules' ok 'bate com o lock' }
        else { Write-Check 'node_modules' aviso 'não bate com o lock: o Notch.cmd roda o npm ci' }

        $head = Get-GitHeadInfo $RAIZ
        if (-not $inst) { Write-Check 'Registro (instalacao.json)' aviso 'não existe: o Notch.cmd (opção 1) grava' }
        elseif ($head -and $inst.commit -and $inst.commit -ne $head.commit) { Write-Check 'Registro (instalacao.json)' aviso "instalado no commit $($inst.commit.Substring(0, 7)); o código está em $($head.commit.Substring(0, 7))" }
        else { Write-Check 'Registro (instalacao.json)' ok "versão $($inst.versao) em $($inst.quando)" }
        Write-InstalledPackageWarning
    }

    Write-Step 'Atalhos'
    $opcoesGravadas = Read-StoredOptions $inst
    foreach ($s in (Get-NotchShortcutStatus $APP)) {
        switch ($s.state) {
            'ok' { Write-Check $s.name ok }
            'errado' { Write-Check $s.name aviso 'aponta para outra pasta ou está diferente: o Notch.cmd corrige' }
            default {
                if ($s.name -eq 'Notch (abre com o Windows)' -and $opcoesGravadas.iniciar -eq $false) { Write-Check $s.name info 'desligado por escolha (Abrir junto com o Windows)' }
                else { Write-Check $s.name aviso 'não existe' }
            }
        }
    }
    switch (Get-NotchLogonTaskState $APP) {
        'ok' { Write-Check $NOTCH_TASK_NAME ok 'abre o notch ~3 s depois do login' }
        'errado' { Write-Check $NOTCH_TASK_NAME aviso 'aponta para outra pasta: rode scripts\iniciar-com-windows.ps1 -Tarefa' }
        default { Write-Check $NOTCH_TASK_NAME info 'não existe (opcional: scripts\iniciar-com-windows.ps1 -Tarefa abre o notch ~10 s mais cedo)' }
    }

    Write-Step 'Em execução'
    Write-Check 'Notch aberto' $(if (Test-MutexOpen $MUTEX_HOST) { 'ok' } else { 'info' }) $(if (Test-MutexOpen $MUTEX_HOST) { 'sim' } else { 'não' })
    Write-Check 'Vigia' info $(if (Test-MutexOpen $MUTEX_VIGIA) { 'ligado (reabre o notch se ele cair com a barra escondida)' } else { 'parado (só roda com a barra escondida)' })

    Write-Step 'Claude Code'
    if ($SemClaude) { Write-Host '  pulado (-SemClaude)' -ForegroundColor DarkGray }
    elseif (-not $script:node) { Write-Check 'Integração do Claude' aviso 'desligada (sem Node)' }
    elseif (-not (Test-ClaudePresent)) { Write-Check 'Claude Code' info 'não encontrado' }
    else {
        $h = Get-HooksSummary
        if (-not $h) { Write-Check 'Hooks' aviso 'não consegui conferir' }
        elseif (-not $h.valido) { Write-Check 'Hooks' aviso 'settings.json inválido' }
        elseif ($h.ok -eq $h.total -and $h.duplicados.Count -eq 0) { Write-Check 'Hooks' ok "$($h.ok) de $($h.total)" }
        else { Write-Check 'Hooks' aviso "$($h.ok) de $($h.total)$(if ($h.faltam.Count) { '; faltam: ' + ($h.faltam -join ', ') })" }
        $s = Get-StatusLineSummary
        if (-not $s) { Write-Check 'Status line' aviso 'não consegui conferir' }
        elseif ($s.estado -in 'ours', 'chained' -and $s.caminhoCerto) { Write-Check 'Status line' ok $(if ($s.estado -eq 'chained') { 'do notch, encadeada com a sua' } else { 'do notch' }) }
        elseif ($s.estado -eq 'other') { Write-Check 'Status line' info 'é de outra pessoa (o notch não instalou a dele)' }
        elseif ($s.estado -eq 'none') { Write-Check 'Status line' info 'não instalada' }
        else { Write-Check 'Status line' aviso 'aponta para outra pasta' }
    }

    Write-Step 'Log do notch'
    $logFile = Join-Path $DADOS 'notch2.log'
    if (-not [IO.File]::Exists($logFile)) { Write-Host '  ainda não existe (o notch nunca abriu aqui)' -ForegroundColor DarkGray }
    else {
        $erros = @(Get-Content $logFile -Tail 300 -Encoding UTF8 | Where-Object { $_ -match '(?i)erro|falhou|falha|exception|n[ãa]o iniciou' } | Select-Object -Last 5)
        if ($erros.Count -eq 0) { Write-Check 'notch2.log' ok 'sem erros nas últimas 300 linhas' }
        else { Write-Check 'notch2.log' aviso 'últimas linhas com erro:'; foreach ($e in $erros) { Write-Host "         $e" -ForegroundColor DarkGray } }
    }

    if ($script:falhas -gt 0) { Write-Host "`n$($script:falhas) item(ns) com falha." -ForegroundColor Red; return 1 }
    if ($script:avisos -gt 0) { Write-Host "`nTudo certo, com $($script:avisos) aviso(s)." -ForegroundColor Yellow } else { Write-Host "`nTudo certo." -ForegroundColor Green }
    0
}

# Devolve a barra do Windows: aplica o estado salvo em barra.json (ou oferece desligar o "ocultar automaticamente")
function Invoke-DevolverBarra {
    Write-Host "`nNotch 2.0 - devolver a barra do Windows$(if ($Simular) { ' (simulação: nada será alterado)' })" -ForegroundColor Cyan
    try { $null = [Notch2.Taskbar.Bars] } catch { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $RAIZ 'notch2\host\taskbar.cs'))) -ErrorAction Stop }
    $atual = [Notch2.Taskbar.Bars]::GetState()
    $nomes = @{ 0 = 'sempre visível'; 1 = 'ocultar automaticamente'; 2 = 'sempre visível, por cima'; 3 = 'ocultar automaticamente, por cima' }
    Write-Host "  Estado atual da barra: $atual ($($nomes[[int]$atual]))" -ForegroundColor DarkGray
    if (Test-MutexOpen $MUTEX_HOST) { Write-Host '  O notch está aberto: se ele ainda esconde a barra, feche-o (botão direito > Fechar) ou desligue "Esconder a barra" nos Ajustes.' -ForegroundColor Yellow }
    # A janela da barra fica escondida enquanto o notch esconde a barra: volta a aparecer aqui (depois de uma queda, ela continua escondida)
    $ocultas = @([Notch2.Taskbar.Bars]::List() | Where-Object { -not $_.Visible }).Count
    if ($ocultas -gt 0) {
        if ($Simular) { Write-Host "  [simulado] mostraria $ocultas barra(s) escondida(s)" -ForegroundColor Yellow }
        else { $null = [Notch2.Taskbar.Bars]::SetHidden($false); Write-Host "  $ocultas barra(s) escondida(s) de novo à vista." -ForegroundColor Green }
    }

    if ([IO.File]::Exists($ARQ_BARRA)) {
        $saved = Read-JsonFile $ARQ_BARRA
        $estado = $(if ($saved -and $saved.estado -is [ValueType]) { [int]$saved.estado } else { 0 })
        if (-not ($saved -and $saved.estado -is [ValueType])) { Write-Host '  barra.json ilegível: uso "sempre visível"' -ForegroundColor Yellow }
        if ($Simular) { Write-Host "  [simulado] aplicaria o estado salvo ($estado, $($nomes[$estado])) e apagaria $ARQ_BARRA" -ForegroundColor Yellow; return 0 }
        [Notch2.Taskbar.Bars]::SetState($estado)
        Remove-Item $ARQ_BARRA -ErrorAction SilentlyContinue
        Write-Host "  Barra devolvida ao estado salvo ($estado, $($nomes[$estado]))." -ForegroundColor Green
        return 0
    }
    if (($atual -band 1) -ne 0) {
        Write-Host '  Não há registro do notch, mas a barra está em "ocultar automaticamente".' -ForegroundColor Yellow
        if ($Simular) { Write-Host '  [simulado] perguntaria se desliga o ocultar automaticamente' -ForegroundColor Yellow; return 0 }
        if (Read-YesNo '  Desligar o "ocultar automaticamente" (barra sempre visível)?' $false) {
            [Notch2.Taskbar.Bars]::SetState(($atual -band (-bnot 1)))
            Write-Host '  Barra sempre visível.' -ForegroundColor Green
        } else { Write-Host '  Deixei como está.' -ForegroundColor DarkGray }
        return 0
    }
    Write-Host '  ok, nada a fazer (a barra já está visível e o notch não deixou registro)' -ForegroundColor Green
    0
}

# Fecha o notch aberto sem abrir outro (o host fecha e devolve a barra); espera até 15 s. $true se fechou
function Close-Notch {
    if (-not (Test-MutexOpen $MUTEX_HOST)) { return $true }
    $null = New-Item -ItemType Directory -Force -Path $DADOS
    [IO.File]::WriteAllText((Join-Path $DADOS 'fechado.pedido'), '')   # o vigia não reabre
    [IO.File]::WriteAllText((Join-Path $DADOS 'reabrir.pedido'), '')   # o host fecha ao ver este arquivo
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; if (-not (Test-MutexOpen $MUTEX_HOST)) { break } }
    Remove-Item (Join-Path $DADOS 'reabrir.pedido') -ErrorAction SilentlyContinue
    -not (Test-MutexOpen $MUTEX_HOST)
}

# Pacote, passos 5 e 6 do Desinstalar: a pasta do programa (atual, versoes, node) e a entrada em Aplicativos instalados.
# Os dados (passo 4) já foram tratados. Devolve o código de saída
function Remove-PacoteProgramaEEntrada {
    Write-Step '5. Programa'
    # esta pasta pode ser a cwd de quem chamou (ou a que vai ser apagada): sai dela antes
    try { Set-Location -LiteralPath ([IO.Path]::GetTempPath()) } catch {}
    # a pasta do Node portátil sai do PATH do usuário (o resto do PATH não muda)
    try { if (Remove-NodeFromUserPath $INSTALL_DIR) { Write-Host '  PATH do usuário: tirei a pasta do Node portátil' -ForegroundColor Green } }
    catch { Write-Check 'PATH do usuário' aviso "não consegui tirar a pasta do Node portátil: $($_.Exception.Message). Tire à mão em Variáveis de ambiente" }
    $r = $null
    $temPrograma = (Test-PathEntry (Join-Path $INSTALL_DIR 'atual')) -or (Test-PathEntry (Join-Path $INSTALL_DIR 'versoes')) -or (Test-PathEntry (Join-Path $INSTALL_DIR 'node'))
    if (-not $temPrograma) { Write-Host "  ok, nada a fazer (não há programa em $INSTALL_DIR)" -ForegroundColor Green }
    else {
        $r = Remove-InstallProgram $INSTALL_DIR
        if ($r.removidos.Count -gt 0) { Write-Host "  removido: $($r.removidos -join ', ')" -ForegroundColor Green }
        if ($r.pastaSaiu) { Write-Host "  pasta $INSTALL_DIR apagada" -ForegroundColor Green }
    }
    # a descrição da instalação some junto com o programa (os dados de uso ficam)
    $info = Read-JsonFile $ARQ_INSTALACAO
    if ($info -and [string]$info.tipo -eq 'pacote' -and $info.pasta -and ([string]$info.pasta).TrimEnd('\') -ieq $INSTALL_DIR.TrimEnd('\')) {
        Remove-Item -LiteralPath $ARQ_INSTALACAO -ErrorAction SilentlyContinue
    }

    Write-Step '6. Aplicativos instalados (Configurações)'
    try {
        if (Remove-UninstallEntry) { Write-Host '  entrada do Notch 2.0 removida da lista' -ForegroundColor Green }
        else { Write-Host '  ok, nada a fazer (não havia entrada)' -ForegroundColor Green }
    } catch { Write-Check 'Aplicativos instalados' aviso "não consegui remover a entrada: $($_.Exception.Message)" }

    Write-Host "`nDesinstalado. Os dados do notch ficaram (se você não pediu para apagar)." -ForegroundColor Green
    if ($r -and $r.sobras.Count -gt 0) {
        Write-Host '  Ficou para apagar depois (arquivo em uso ou fora do que é do notch); feche o que estiver usando e apague à mão:' -ForegroundColor Yellow
        foreach ($x in $r.sobras) { Write-Host "    $x" -ForegroundColor Yellow }
    }
    Write-Host 'Para instalar de novo: o comando de instalar do GitHub.' -ForegroundColor DarkGray
    0
}

function Invoke-Desinstalar {
    Write-Host "`nNotch 2.0 - desinstalar" -ForegroundColor Cyan
    if (-not $PACOTE) { Write-Host 'Nunca apaga o repositório (esta pasta).' -ForegroundColor DarkGray }

    Write-Step '1. Fechar o notch'
    if (-not (Test-MutexOpen $MUTEX_HOST)) { Write-Host '  ok, o notch não está aberto' -ForegroundColor Green }
    elseif (Read-YesNo '  Fechar o notch agora?' $true) {
        if (Close-Notch) { Write-Host '  notch fechado (a barra do Windows volta com ele)' -ForegroundColor Green }
        else { Write-Check 'Notch' aviso 'não fechou em 15 s: feche pelo menu (botão direito > Fechar notch)' }
    }
    if ([IO.File]::Exists($ARQ_BARRA)) { Write-Host '  A barra do Windows ficou escondida: devolvendo' -ForegroundColor Yellow; [void](Invoke-DevolverBarra) }

    Write-Step '2. Atalhos'
    # no pacote só saem os atalhos e a tarefa que passam pela pasta da instalação (os do clone ficam)
    $soDaPasta = $(if ($PACOTE) { $INSTALL_DIR } else { '' })
    $existentes = @(Remove-NotchShortcuts $APP -Simulate -OnlyUnder $soDaPasta)
    if ($existentes.Count -eq 0) { Write-Host '  ok, nada a fazer (não há atalhos)' -ForegroundColor Green }
    elseif (Read-YesNo "  Apagar os atalhos ($($existentes -join ', '))?" $true) { [void](Remove-NotchShortcuts $APP -OnlyUnder $soDaPasta); Write-Host '  atalhos apagados' -ForegroundColor Green }

    Write-Step '3. Hooks e status line do Claude Code'
    if ($PACOTE -and -not [IO.File]::Exists((Join-Path $CLAUDE_TOOLS 'instalar-hooks.js'))) { Write-Host '  ok, nada a fazer (a instalação já não tem as ferramentas do Claude Code)' -ForegroundColor Green }
    elseif (-not $script:node) { Write-Check 'Claude Code' aviso 'sem Node não dá para remover: depois de instalar o Node, rode node notch\claude\instalar-hooks.js --remover e instalar-statusline.js --remover' }
    elseif (-not (Test-ClaudePresent)) { Write-Host '  ok, nada a fazer (sem Claude Code)' -ForegroundColor Green }
    elseif (Read-YesNo '  Remover os hooks e a status line do notch (faz backup do settings.json)?' $true) {
        foreach ($t in 'instalar-hooks.js', 'instalar-statusline.js') {
            $r = Invoke-Capture $script:node @((Join-Path $CLAUDE_TOOLS $t), '--remover') 30000
            if ($r.out) { Write-Host "  $($r.out -replace "`n", "`n  ")" -ForegroundColor DarkGray }
            if ($r.code -ne 0) { Write-Check $t aviso "saiu com código $($r.code): $($r.err)" }
        }
    }

    Write-Step '4. Dados (config, agenda, fixados, fila)'
    if (-not (Test-Path $DADOS)) { Write-Host '  ok, nada a fazer' -ForegroundColor Green }
    elseif (Read-YesNo "  Apagar $DADOS ?" $false) { Remove-Item $DADOS -Recurse -Force; Write-Host '  dados apagados' -ForegroundColor Green }
    else { Write-Host '  mantidos' -ForegroundColor DarkGray }

    if ($PACOTE) { return (Remove-PacoteProgramaEEntrada) }
    Write-Step '5. node_modules e dist'
    $temBuild = (Test-Path (Join-Path $UI 'node_modules')) -or (Test-Path $DIST)
    if (-not $temBuild) { Write-Host '  ok, nada a fazer' -ForegroundColor Green }
    elseif (Read-YesNo '  Apagar node_modules e dist da interface?' $false) {
        foreach ($p in (Join-Path $UI 'node_modules'), $DIST) { if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
        Write-Host '  apagados' -ForegroundColor Green
    } else { Write-Host '  mantidos' -ForegroundColor DarkGray }

    Write-Host "`nDesinstalado. Para usar de novo: Notch.cmd (opção 1)." -ForegroundColor Green
    0
}

function Show-Menu {
    Write-Host "`nNotch 2.0" -ForegroundColor Cyan
    Write-Host "Pasta: $RAIZ`n" -ForegroundColor DarkGray
    if ($PACOTE) { Write-Host '  1  Atualizar (baixa a versão nova do GitHub)' } else { Write-Host '  1  Instalar ou atualizar (recomendado)' }
    Write-Host '  2  Só verificar'
    Write-Host '  3  Devolver a barra do Windows'
    Write-Host '  4  Desinstalar'
    Write-Host '  0  Sair'
    if ([Console]::IsInputRedirected) { return '0' }
    (Read-Host "`nEscolha").Trim()
}

# ---------- início ----------

$exitCode = 0
$transcript = $false
if ($Log) { try { Start-Transcript -Path $Log -Force | Out-Null; $transcript = $true } catch {} }
try {
    $acaoFinal = $Acao
    if ($Acao -eq 'Menu') {
        $acaoFinal = switch (Show-Menu) { '1' { 'Atualizar' } '2' { 'Verificar' } '3' { 'DevolverBarra' } '4' { 'Desinstalar' } default { '' } }
    }
    # Simular só tem efeito na devolução da barra: nas outras ações roda a verificação
    if ($Simular -and $acaoFinal -in 'Instalar', 'Atualizar', 'Desinstalar') { Write-Host '-Simular: nada será alterado; mostrando só a verificação.' -ForegroundColor Yellow; $acaoFinal = 'Verificar' }
    if ($acaoFinal -in 'Verificar', 'Desinstalar', 'DevolverBarra') { [void](Find-NodeTool) }
    if ($PACOTE -and $acaoFinal -in 'Instalar', 'Atualizar' -and $PACOTE_FORA) { $exitCode = [int](@(Invoke-InstalarDeFora) | Select-Object -Last 1) }
    elseif ($PACOTE -and $acaoFinal -eq 'Atualizar') { $exitCode = [int](@(Invoke-AtualizarPacote) | Select-Object -Last 1) }
    elseif ($acaoFinal -eq 'Instalar' -or $acaoFinal -eq 'Atualizar') { $exitCode = [int](@(Invoke-Instalar $acaoFinal) | Select-Object -Last 1) }
    elseif ($acaoFinal -eq 'Verificar') { $exitCode = [int](@(Invoke-Verificar) | Select-Object -Last 1) }
    elseif ($acaoFinal -eq 'Desinstalar') { $exitCode = [int](@(Invoke-Desinstalar) | Select-Object -Last 1) }
    elseif ($acaoFinal -eq 'DevolverBarra') { $exitCode = [int](@(Invoke-DevolverBarra) | Select-Object -Last 1) }
    if ($exitCode -eq 0 -and $acaoFinal) { Write-Host 'RESULTADO: ok' -ForegroundColor DarkGray } elseif ($acaoFinal) { Write-Host "RESULTADO: falha (código $exitCode)" -ForegroundColor DarkGray }
} catch {
    Write-Host "`n[FALHA] $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'RESULTADO: falha' -ForegroundColor DarkGray
    $codigoErro = [string]$_.Exception.Data['codigo']
    if (-not $codigoErro) { $codigoErro = 'geral' }
    Send-NotchProgress 'erro' $codigoErro $_.Exception.Message
    $exitCode = 1
} finally {
    if ($transcript) { try { Stop-Transcript | Out-Null } catch {} }
}

if ($script:interativo -and ($Acao -eq 'Menu' -or $PSBoundParameters.ContainsKey('Acao'))) { [void](Read-Host "`nEnter para fechar") }
exit $exitCode
