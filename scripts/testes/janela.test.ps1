# Teste da janela de instalação (scripts\janela\*; docs/planos/instalador-janela.md §7, notch2/CONTRATOS.md §10.12).
# Parte A, estática: montar-janela.ps1 -SoScript, ASCII, parser, recusas do montador, e o C# do exe (janela.cs + entrada + versão)
#   compilado em memória (o exe em si NÃO é gerado aqui).
# Parte B, a janela de verdade, sem nada na tela: o janela.ps1 gerado roda com --teste (NOTCH_JANELA_TESTE), que não mostra janela,
#   grava tela-1.png a tela-4.png e o resultado.json. O instalar.ps1 é trocado pelo scripts\testes\janela-instalador-falso.ps1
#   (NOTCH_JANELA_SCRIPT, só vale com NOTCH_TESTE=1), que simula sucesso, erro com código, erro sem código, 200 KB de saída, demora e limite.
#   Tudo isolado em %TEMP%: NOTCH_TESTE=1 e pastas de teste (nunca a instalação, o startup, o registro ou o ~/.claude reais).
# Parte C, só no CI: com NOTCH_JANELA_EXE=<Instalar-Notch.exe> os mesmos cenários rodam com o exe (--teste <pasta>).
# NOTCH_JANELA_PNG=<pasta> recebe os PNGs (padrão %TEMP%\notch-janela-png). No CI (variável CI) a pausa máxima da interface é 2 s; local, 1 s.
# No máximo 3 processos ao mesmo tempo. Cenário que passa do limite de tempo é repetido uma vez e o teste avisa.
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\janela.test.ps1
# Sai com código 0 se tudo passou
$ErrorActionPreference = 'Stop'
$REPO = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$PS51 = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$FALSO = Join-Path $PSScriptRoot 'janela-instalador-falso.ps1'
$script:failures = 0
$script:inicio = Get-Date
$UTF8 = New-Object System.Text.UTF8Encoding $false
$PAUSA_MAX = $(if ($env:CI) { 2000 } else { 1000 })
function Check([string]$name, $actual, $expected) {
    $ok = ($actual -join ',') -ceq ($expected -join ',')
    if ($ok) { Write-Host "ok    $name" } else { Write-Host "FALHA $name`n      esperado: $($expected -join ',')`n      veio:     $($actual -join ',')"; $script:failures++ }
}
function Assert([string]$name, [bool]$cond, [string]$detail = '') {
    if ($cond) { Write-Host "ok    $name" } else { Write-Host "FALHA $name$(if ($detail) { "`n      $detail" })"; $script:failures++ }
}
function Test-Ascii([string]$texto) { foreach ($c in $texto.ToCharArray()) { if ([int]$c -gt 127) { return $false } }; $true }

$BASE = Join-Path ([IO.Path]::GetTempPath()) ('notch-janela-teste-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Force -Path $BASE
$PNG = $(if ($env:NOTCH_JANELA_PNG) { $env:NOTCH_JANELA_PNG } else { Join-Path ([IO.Path]::GetTempPath()) 'notch-janela-png' })
if (Test-Path $PNG) { Remove-Item $PNG -Recurse -Force }
$null = New-Item -ItemType Directory -Force -Path $PNG
$script:mutexes = @()

# ============================================================ A. estático ============================================================
Write-Host '--- A. montar-janela.ps1 e o C# ---'
$tA = Get-Date
. (Join-Path $REPO 'scripts\janela\montar-janela.ps1')   # só as funções (dot-source)
$out = Join-Path $BASE 'out'
$r = & $PS51 -NoProfile -ExecutionPolicy Bypass -File (Join-Path $REPO 'scripts\janela\montar-janela.ps1') -Saida $out -Tag v9.9.9 -SoScript 2>&1
Check 'montar -SoScript sai com 0' $LASTEXITCODE 0
$ps1 = Join-Path $out 'janela.ps1'
Assert 'janela.ps1 existe e o .sha256 também' ((Test-Path $ps1) -and (Test-Path "$ps1.sha256"))
Assert '-SoScript não gera o exe' (-not (Test-Path (Join-Path $out 'Instalar-Notch.exe')))
$txt = [IO.File]::ReadAllText($ps1)
Assert 'janela.ps1 só tem ASCII' (Test-Ascii $txt)
Assert 'janela.ps1 sem BOM' ([IO.File]::ReadAllBytes($ps1)[0] -ne 0xEF)
$erros = $null
[void][Management.Automation.Language.Parser]::ParseInput($txt, [ref]$null, [ref]$erros)
Check 'janela.ps1 passa no parser' (@($erros).Count) 0
$ultima = @($txt -split "`n" | Where-Object { $_.Trim() })[-1]
Check 'a última linha só chama a função' $ultima 'Start-NotchJanela'
Assert 'o instalar.ps1 vai embutido, igual ao do repositório' ($txt.Replace("`r`n", "`n").Contains(([IO.File]::ReadAllText((Join-Path $REPO 'scripts\instalar.ps1'))).Replace("`r`n", "`n").TrimEnd("`n")))
Assert 'o C# vai com acento escapado (\u00e7)' ($txt.Contains('\u00e7'))
Assert 'o XAML vai com acento em entidade (&#xE7;)' ($txt.Contains('&#xE7;'))
$shaArq = ([IO.File]::ReadAllText("$ps1.sha256")).Trim()
$shaReal = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($ps1))) -replace '-', '').ToLower()
Check 'janela.ps1.sha256 no formato do sha256sum' $shaArq "$shaReal  janela.ps1"
Check 'o modelo não deixou marcador @@' ([regex]::Matches($txt, '@@(CS|XAML|INSTALAR|VERSAO)@@').Count) 0

# recusas do montador (raiz falsa com cópia das partes)
function New-FakeRoot([string]$nome) {
    $f = Join-Path $BASE $nome
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $f 'scripts\janela')
    Copy-Item (Join-Path $REPO 'scripts\janela\*') (Join-Path $f 'scripts\janela') -Recurse
    Copy-Item (Join-Path $REPO 'scripts\instalar.ps1') (Join-Path $f 'scripts\instalar.ps1')
    $f
}
function Test-Recusa([string]$nome, [scriptblock]$estraga, [string]$trecho) {
    $f = New-FakeRoot ("raiz-" + ($nome -replace '[^\w]', '-'))
    & $estraga $f
    $msg = ''
    try { [void](New-JanelaScript $f 'v1.0.0') } catch { $msg = $_.Exception.Message }
    Assert "montador recusa: $nome" ($msg -like "*$trecho*") "mensagem: $msg"
}
Test-Recusa 'instalar.ps1 com acento' { param($f) [IO.File]::AppendAllText((Join-Path $f 'scripts\instalar.ps1'), "`n# ação`n", $UTF8) } 'ASCII puro'
Test-Recusa 'acento em string @"..."' { param($f) $p = Join-Path $f 'scripts\janela\janela.cs'; [IO.File]::AppendAllText($p, "`nclass Z { string s = @`"ação`"; }`n", $UTF8) } '@'
Test-Recusa "linha começando com '@" { param($f) $p = Join-Path $f 'scripts\janela\janela.xaml'; [IO.File]::AppendAllText($p, "`n'@`n", $UTF8) } "'@"
Test-Recusa 'modelo sem marcador' { param($f) $p = Join-Path $f 'scripts\janela\janela.modelo.ps1'; [IO.File]::WriteAllText($p, "Start-NotchJanela`n", $UTF8) } '@@CS@@'
$ErrorActionPreference = 'Continue'
& $PS51 -NoProfile -ExecutionPolicy Bypass -File (Join-Path $REPO 'scripts\janela\montar-janela.ps1') -Saida (Join-Path $REPO 'saida-teste') -SoScript 2>&1 | Out-Null
$ErrorActionPreference = 'Stop'
Assert 'montador recusa saída dentro do repositório' ($LASTEXITCODE -ne 0 -and -not (Test-Path (Join-Path $REPO 'saida-teste')))

# O C# do exe (janela.cs + entrada + versão) compila em memória (C# 5, os mesmos assemblies do csc do Windows)
$fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$cp = New-Object System.CodeDom.Compiler.CompilerParameters
$cp.GenerateInMemory = $true
foreach ($d in 'WPF\PresentationFramework.dll', 'WPF\PresentationCore.dll', 'WPF\WindowsBase.dll', 'System.Xaml.dll', 'System.Web.Extensions.dll', 'System.Core.dll', 'System.dll') { [void]$cp.ReferencedAssemblies.Add((Join-Path $fw $d)) }
$csAscii = ConvertTo-AsciiCs ([IO.File]::ReadAllText((Join-Path $REPO 'scripts\janela\janela.cs'), [Text.Encoding]::UTF8))
$prov = New-Object Microsoft.CSharp.CSharpCodeProvider
$res = $prov.CompileAssemblyFromSource($cp, [string[]]@($csAscii, (New-EntrySource), (ConvertTo-AsciiText (New-AssemblyInfoSource (Get-Version4 'v9.9.9')) 'cs')))
$errosCs = @($res.Errors | Where-Object { -not $_.IsWarning } | ForEach-Object { "$($_.Line): $($_.ErrorText)" })
Check 'janela.cs + entrada + versão compilam (C# 5)' $errosCs @()
Check 'Get-Version4 v0.9.1' (Get-Version4 'v0.9.1') '0.9.1.0'
# o XAML é XML bem formado, antes e depois do escape
$x1 = $null; $x2 = $null
try { $x1 = [xml][IO.File]::ReadAllText((Join-Path $REPO 'scripts\janela\janela.xaml'), [Text.Encoding]::UTF8) } catch {}
try { $x2 = [xml](ConvertTo-AsciiText ([IO.File]::ReadAllText((Join-Path $REPO 'scripts\janela\janela.xaml'), [Text.Encoding]::UTF8)) 'xaml') } catch {}
Assert 'janela.xaml é XML bem formado (com acento e com entidades)' ($x1 -ne $null -and $x2 -ne $null)
$xamlTxt = [IO.File]::ReadAllText((Join-Path $REPO 'scripts\janela\janela.xaml'))
Check 'janela.xaml: as quatro telas existem' (@('Tela1', 'Tela2', 'Tela3', 'Tela4' | Where-Object { $xamlTxt.Contains("x:Name=`"$_`"") }).Count) 4
Write-Host ("      parte A: {0:N1} s" -f ((Get-Date) - $tA).TotalSeconds)

# ============================================================ B. a janela, sem tela ============================================================
Write-Host '--- B. a janela (janela.ps1, --teste) ---'

$script:pastaCenarios = $BASE   # a parte C (exe) troca: sem pasta própria, o exe acharia a versão que o janela.ps1 acabou de instalar
function New-Scenario([string]$nome, [string]$cenario, [hashtable]$extra = @{}, [string[]]$semVars = @(), [scriptblock]$prepara = $null) {
    $raiz = Join-Path $script:pastaCenarios $nome
    foreach ($d in 'dados', 'inst', 'startup', 'programs', 'res', 'res2') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $raiz $d) }
    $settings = Join-Path $raiz 'claude-settings.json'
    [IO.File]::WriteAllText($settings, "{}`n", $UTF8)
    $tag = [guid]::NewGuid().ToString('N').Substring(0, 8)
    $env2 = @{
        NOTCH_TESTE = '1'; NOTCH_DATA_DIR = (Join-Path $raiz 'dados'); NOTCH_INSTALL_DIR = (Join-Path $raiz 'inst')
        NOTCH_STARTUP_DIR = (Join-Path $raiz 'startup'); NOTCH_PROGRAMS_DIR = (Join-Path $raiz 'programs')
        NOTCH_CLAUDE_SETTINGS = $settings; NOTCH_FAKE_REGISTRY = (Join-Path $raiz 'registro.json')
        NOTCH_TASK_NAME = "NotchTeste-$tag"; NOTCH_MUTEX_NAME = "Local\notch-teste-$tag"; NOTCH_SEM_ABRIR = '1'
        NOTCH_SEM_NODE = '1'; NOTCH_JANELA_SCRIPT = $FALSO; NOTCH_JANELA_TESTE = (Join-Path $raiz 'res')
        FALSO_CENARIO = $cenario; FALSO_SAIDA = (Join-Path $raiz 'dump')
    }
    foreach ($k in $extra.Keys) { $env2[$k] = $extra[$k] }
    $sc = @{ nome = $nome; env = $env2; semVars = $semVars; raiz = $raiz; settings = $settings; res = (Join-Path $raiz 'res'); res2 = (Join-Path $raiz 'res2') }
    if ($prepara) { & $prepara $sc }
    $sc
}

# Abre o processo (ps1 ou exe) com o ambiente do cenário. Devolve o objeto de execução
function Start-Run($sc, [string]$modo, [string]$resDir) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    if ($modo -eq 'exe') { $psi.FileName = $env:NOTCH_JANELA_EXE; $psi.Arguments = "--teste `"$resDir`"" }
    else { $psi.FileName = $PS51; $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $out 'janela.ps1')`"" }
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    foreach ($k in $sc.env.Keys) { $psi.EnvironmentVariables[$k] = [string]$sc.env[$k] }
    $psi.EnvironmentVariables['NOTCH_JANELA_TESTE'] = $resDir
    foreach ($k in $sc.semVars) { if ($psi.EnvironmentVariables.ContainsKey($k)) { $psi.EnvironmentVariables.Remove($k) } }
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    @{ p = $p; o = $p.StandardOutput.ReadToEndAsync(); e = $p.StandardError.ReadToEndAsync(); sw = [Diagnostics.Stopwatch]::StartNew(); sc = $sc; modo = $modo; res = $resDir }
}

function Stop-Tree($run) { try { cmd /c "taskkill /PID $($run.p.Id) /T /F" | Out-Null } catch {} }

# Roda a lista com no máximo 3 ao mesmo tempo e devolve as execuções (um timeout repete uma vez)
function Invoke-Scenarios($lista, [string]$modo) {
    $fila = New-Object System.Collections.Generic.Queue[object]
    foreach ($s in $lista) { $fila.Enqueue(@{ sc = $s; tentativa = 1 }) }
    $rodando = New-Object System.Collections.ArrayList
    $feitos = @{}
    while ($fila.Count -gt 0 -or $rodando.Count -gt 0) {
        while ($fila.Count -gt 0 -and $rodando.Count -lt 3) {
            $it = $fila.Dequeue()
            $r = Start-Run $it.sc $modo $it.sc.res
            $r.tentativa = $it.tentativa
            [void]$rodando.Add($r)
            if ($it.sc.contains('depois')) { & $it.sc.depois $r }
        }
        Start-Sleep -Milliseconds 150
        foreach ($r in @($rodando)) {
            if ($r.p.HasExited) {
                $r.p.WaitForExit()
                $r.codigo = $r.p.ExitCode; $r.saida = $r.o.Result + "`n" + $r.e.Result; $r.seg = $r.sw.Elapsed.TotalSeconds
                $rodando.Remove($r); $feitos[$r.sc.nome] = $r
            } elseif ($r.sw.Elapsed.TotalSeconds -gt 150) {
                Stop-Tree $r
                $rodando.Remove($r)
                if ($r.tentativa -lt 2) {
                    Write-Host "AVISO $($r.sc.nome): passou de 150 s, repetindo uma vez"
                    Get-ChildItem $r.sc.res -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
                    $fila.Enqueue(@{ sc = $r.sc; tentativa = 2 }); $script:repetidos += $r.sc.nome
                } else { $r.codigo = -1; $r.saida = 'PASSOU DO TEMPO'; $r.seg = 150; $feitos[$r.sc.nome] = $r }
            }
        }
    }
    $feitos
}
$script:repetidos = @()

function Read-Resultado([string]$dir) {
    $f = Join-Path $dir 'resultado.json'
    if (-not (Test-Path $f)) { return $null }
    ConvertFrom-Json ([IO.File]::ReadAllText($f, [Text.Encoding]::UTF8))
}
function Read-Dump($sc, [string]$modo) {
    $f = "$($sc.env.FALSO_SAIDA).$modo.json"
    if (-not (Test-Path $f)) { return $null }
    ConvertFrom-Json ([IO.File]::ReadAllText($f, [Text.Encoding]::UTF8))
}
$TODAS_ETAPAS = @('verificar', 'baixar', 'conferir', 'requisitos', 'pacote', 'webview2', 'clone', 'ativar', 'node', 'claude', 'atalhos', 'registro', 'aplicativos', 'limpeza', 'abrir')

# Prepara o cenário "atualizar": já instalada a 8.0.0, clone com .git em arquivo, escolhas lembradas e notch aberto (o teste segura o mutex)
$prepAtualizar = {
    param($sc)
    $r = $sc.raiz
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $r 'inst\atual')
    [IO.File]::WriteAllText((Join-Path $r 'inst\atual\pacote.json'), "{`n  `"versao`": `"8.0.0`"`n}`n", $UTF8)
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $r 'clone')
    [IO.File]::WriteAllText((Join-Path $r 'clone\.git'), "gitdir: /em/outro/lugar`n", $UTF8)   # worktree: .git é arquivo
    $info = [ordered]@{ versao = '0.7.0'; tipo = 'clone'; raiz = (Join-Path $r 'clone'); opcoes = [ordered]@{ iniciar = $false; claude = $false }; claude = [ordered]@{ hooks = 'instalado'; statusline = 'instalado' } }
    [IO.File]::WriteAllText((Join-Path $r 'dados\instalacao.json'), (ConvertTo-Json $info), $UTF8)
    $m = New-Object System.Threading.Mutex($true, $sc.env.NOTCH_MUTEX_NAME)
    $script:mutexes += $m
}
$prepSemClaude = { param($sc) Remove-Item -LiteralPath $sc.settings -Force }
# 1,5 s depois do começo da "demora": uma segunda janela tem de trazer a primeira para a frente e sair com 0, sem gravar nada
$depoisDemora = { param($r) Start-Sleep -Milliseconds 1500; $script:segunda = Start-Run $r.sc $r.modo $r.sc.res2 }
$SEM_ISOLAMENTO = @('NOTCH_DATA_DIR', 'NOTCH_INSTALL_DIR', 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_CLAUDE_SETTINGS', 'NOTCH_FAKE_REGISTRY', 'NOTCH_TASK_NAME', 'NOTCH_MUTEX_NAME')

function New-ScenarioList {
    $l = @()
    # PSModulePath do "pwsh 7" no ambiente: a janela tem de tirar da variável antes de abrir o 5.1 que roda o instalador
    $l += New-Scenario 'sucesso' 'sucesso' @{ PSModulePath = 'C:\notch-teste-modulos-pwsh7' }
    $l += New-Scenario 'erro-codigo' 'erro-codigo'
    $l += New-Scenario 'erro-sem-codigo' 'erro-sem-codigo'
    $l += New-Scenario 'saida-grande' 'saida-grande'
    $d = New-Scenario 'demora' 'demora' @{ FALSO_PAUSA_MS = '500' }
    $d.depois = $depoisDemora
    $l += $d
    $l += New-Scenario 'limite' 'limite' @{ NOTCH_JANELA_LIMITE_S = '2' }
    $l += New-Scenario 'atualizar' 'sucesso' @{ FALSO_NOVA = '9.0.0'; NOTCH_TESTE_ABRIR = '1' } @('NOTCH_SEM_ABRIR') $prepAtualizar
    $l += New-Scenario 'sem-claude' 'sucesso' @{ FALSO_VERIFICAR_ERRO = '1' } @() $prepSemClaude
    $l += New-Scenario 'trava' 'sucesso' @{} $SEM_ISOLAMENTO
    $l
}
$cenarios = New-ScenarioList

$antesTemp = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'notch-janela-*' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^notch-janela-[0-9a-f]{32}$' } | ForEach-Object { $_.Name })

function Test-Modo([string]$modo) {
    $etiqueta = $(if ($modo -eq 'exe') { 'exe: ' } else { '' })
    $script:segunda = $null
    $tB = Get-Date
    $feitos = Invoke-Scenarios $cenarios $modo
    Write-Host ("      tempo da rodada ({0}): {1:N1} s" -f $modo, ((Get-Date) - $tB).TotalSeconds)
    foreach ($n in $feitos.Keys | Sort-Object) { Write-Host ("      {0,-16} {1,6:N1} s  saída {2}" -f $n, $feitos[$n].seg, $feitos[$n].codigo) }

    # sucesso
    $f = $feitos['sucesso']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}sucesso: sai com 0" $f.codigo 0
    Assert "${etiqueta}sucesso: resultado.json" ($r -ne $null) $f.saida
    if ($r) {
        Check "${etiqueta}sucesso: terminou na tela 3" $r.tela 3
        Check "${etiqueta}sucesso: as etapas chegaram na ordem" @($r.etapas) $TODAS_ETAPAS
        Check "${etiqueta}sucesso: código do instalador" $r.codigo 0
        Assert "${etiqueta}sucesso: aviso com acento chegou inteiro (UTF-8 sem BOM)" ((@($r.avisos) -join ' ') -like '*ação*') "avisos: $(@($r.avisos) -join '|')"
        Assert "${etiqueta}sucesso: nota reabrir-apps vira texto" ($r.notaApps -eq $true)
        Check "${etiqueta}sucesso: título" $r.textoPrincipal 'Notch instalado'
        Assert "${etiqueta}sucesso: versão instalada vem do pacote.json" ($r.subPronto -like '*Versão 9.9.9*') $r.subPronto
        Check "${etiqueta}sucesso: botão com o notch fechado" $r.botao 'Abrir o Notch'
        $a = $r.abertura
        Assert "${etiqueta}abrir: a janela avisa que está abrindo" ($a.abrindo -like 'Abrindo o Notch*Pode demorar um pouco*topo da tela*') $a.abrindo
        Check "${etiqueta}abrir: botão durante a abertura" $a.botao "Abrindo$([char]0x2026)"
        Check "${etiqueta}abrir: botão desligado durante a abertura" $a.botaoLigado $false
        Assert "${etiqueta}abrir: demorou, diz que pode fechar" ($a.demorando -like '*Ainda abrindo*feche esta janela*') $a.demorando
        Check "${etiqueta}abrir: início antigo no log não conta" $a.logAntigo $false
        Check "${etiqueta}abrir: outra linha do log não conta" $a.logOutraLinha $false
        Check "${etiqueta}abrir: início novo no log conta" $a.logNovo $true
        Check "${etiqueta}abrir: log encurtado é lido do começo" $a.logEncurtado $true
        Check "${etiqueta}abrir: não abriu, deixa tentar de novo" $a.falhouBotao $true
        Check "${etiqueta}abrir: abriu" $a.aberto 'Notch aberto'
        Check "${etiqueta}sucesso: linha da versão na tela 1" $r.linhaVersao 'Versão 9.9.9'
        Check "${etiqueta}sucesso: botão da tela 1" $r.botaoInstalar 'Instalar'
        Assert "${etiqueta}sucesso: sem Node, a opção do Claude avisa do download" ($r.dicaClaude -like '*Node.js*35 MB*') "dica: $($r.dicaClaude)"
        Assert "${etiqueta}sucesso: a linha do Claude Code aparece" ($r.linhaClaudeVisivel -eq $true)
        Assert "${etiqueta}sucesso: sem clone, sem aviso de clone" ($r.avisoClone -eq $null -and $r.notaClone -eq $null)
        Assert "${etiqueta}sucesso: maior pausa da interface < $PAUSA_MAX ms ($($r.maiorPausaMs))" ($r.maiorPausaMs -lt $PAUSA_MAX)
    }
    $d = Read-Dump $f.sc 'instalar'
    Assert "${etiqueta}sucesso: o filho rodou" ($d -ne $null)
    if ($d) {
        Check "${etiqueta}filho: NOTCH_OPCAO_INICIAR" $d.iniciar 'sim'
        Check "${etiqueta}filho: NOTCH_OPCAO_CLAUDE" $d.claude 'sim'
        Assert "${etiqueta}filho: -Sim e -SemAbrir (notch fechado)" ($d.sim -eq $true -and $d.semAbrir -eq $true)
        Assert "${etiqueta}filho: -Log aponta para dados\instalar.log" ($d.log -eq (Join-Path $f.sc.env.NOTCH_DATA_DIR 'instalar.log')) "log: $($d.log)"
        Assert "${etiqueta}filho: NOTCH_PROGRESSO é um arquivo da pasta de trabalho" ($d.progresso -match 'notch-janela-[0-9a-f]{32}\\progresso\.txt$') "progresso: $($d.progresso)"
        Assert "${etiqueta}filho: sem o PSModulePath herdado" ($d.psModulePath -notlike '*notch-teste-modulos-pwsh7*') "PSModulePath: $($d.psModulePath)"
        Check "${etiqueta}filho: o NOTCH_TESTE vai junto" $d.teste '1'
    }
    $dv = Read-Dump $f.sc 'verificar'
    Assert "${etiqueta}a tela 1 pediu -SoVerificar sem NOTCH_PROGRESSO" ($dv -ne $null -and $dv.soVerificar -eq $true -and -not $dv.progresso)
    foreach ($n in 1, 2, 3) { Assert "${etiqueta}sucesso: tela-$n.png existe e não está vazio" ((Test-Path (Join-Path $f.sc.res "tela-$n.png")) -and (Get-Item (Join-Path $f.sc.res "tela-$n.png")).Length -gt 3000) }

    # erro com código
    $f = $feitos['erro-codigo']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}erro-codigo: a janela sai com 1" $f.codigo 1
    Assert "${etiqueta}erro-codigo: resultado.json" ($r -ne $null) $f.saida
    if ($r) {
        Check "${etiqueta}erro-codigo: tela 4" $r.tela 4
        Check "${etiqueta}erro-codigo: código do erro" $r.erro 'montando'
        Assert "${etiqueta}erro-codigo: texto em português" ($r.textoPrincipal -like '*ainda está sendo publicada*') $r.textoPrincipal
        Check "${etiqueta}erro-codigo: botão" $r.botao 'Tentar de novo'
        Check "${etiqueta}erro-codigo: as etapas até o erro" @($r.etapas) @('verificar', 'baixar')
    }
    Assert "${etiqueta}erro-codigo: tela-4.png" (Test-Path (Join-Path $f.sc.res 'tela-4.png'))

    # erro sem código: vale a linha [FALHA]
    $f = $feitos['erro-sem-codigo']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}erro-sem-codigo: a janela sai com 1" $f.codigo 1
    if ($r) {
        Check "${etiqueta}erro-sem-codigo: tela 4" $r.tela 4
        Check "${etiqueta}erro-sem-codigo: código geral" $r.erro 'geral'
        Check "${etiqueta}erro-sem-codigo: mostra o motivo original" $r.textoPrincipal 'algo quebrou sem codigo'
    } else { Assert "${etiqueta}erro-sem-codigo: resultado.json" $false $f.saida }

    # 200 KB de saída
    $f = $feitos['saida-grande']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}saida-grande: sai com 0 (o filho não travou com a saída cheia)" $f.codigo 0
    if ($r) {
        Check "${etiqueta}saida-grande: tela 3" $r.tela 3
        Assert "${etiqueta}saida-grande: maior pausa da interface < $PAUSA_MAX ms ($($r.maiorPausaMs))" ($r.maiorPausaMs -lt $PAUSA_MAX)
    } else { Assert "${etiqueta}saida-grande: resultado.json" $false $f.saida }

    # demora de uns 7 s + segunda janela
    $f = $feitos['demora']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}demora: sai com 0" $f.codigo 0
    if ($r) {
        Check "${etiqueta}demora: tela 3" $r.tela 3
        Assert "${etiqueta}demora: maior pausa da interface < $PAUSA_MAX ms ($($r.maiorPausaMs))" ($r.maiorPausaMs -lt $PAUSA_MAX)
    } else { Assert "${etiqueta}demora: resultado.json" $false $f.saida }
    $seg = $script:segunda
    if ($seg -and $seg.p.WaitForExit(60000)) {
        Check "${etiqueta}segunda janela: sai com 0" $seg.p.ExitCode 0
        Assert "${etiqueta}segunda janela: não rodou nada (nenhum resultado.json)" (-not (Test-Path (Join-Path $f.sc.res2 'resultado.json')))
    } else { Assert "${etiqueta}segunda janela: terminou" $false; if ($seg) { Stop-Tree $seg } }

    # limite de tempo
    $f = $feitos['limite']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}limite: a janela sai com 1" $f.codigo 1
    if ($r) {
        Check "${etiqueta}limite: tela 4" $r.tela 4
        Assert "${etiqueta}limite: texto diz que foi encerrada" ($r.textoPrincipal -like '*encerrada*') $r.textoPrincipal
    } else { Assert "${etiqueta}limite: resultado.json" $false $f.saida }
    $sobrou = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -like "*$($f.sc.raiz)*" })
    Check "${etiqueta}limite: nenhum processo do instalador ficou vivo" $sobrou.Count 0

    # atualizar com clone e notch aberto
    $f = $feitos['atualizar']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}atualizar: sai com 0" $f.codigo 0
    if ($r) {
        Check "${etiqueta}atualizar: tela 3" $r.tela 3
        Check "${etiqueta}atualizar: botão da tela 1 (com clone)" $r.botaoInstalar 'Instalar e trocar'
        Assert "${etiqueta}atualizar: linha da versão instalada" ($r.linhaVersao -like '*Você tem a 8.0.0*') $r.linhaVersao
        Assert "${etiqueta}atualizar: aviso do clone, antes do clique" ($r.avisoClone -like '*Este PC usa o Notch da pasta*clone*A pasta não é alterada*') $r.avisoClone
        Check "${etiqueta}atualizar: título" $r.textoPrincipal 'Notch atualizado'
        Assert "${etiqueta}atualizar: notch aberto reabre sozinho" ($r.reabriu -eq $true -and $r.subPronto -like '*O notch está reabrindo na versão nova*') $r.subPronto
        Check "${etiqueta}atualizar: botão da tela 3" $r.botao 'Fechar'
        Assert "${etiqueta}atualizar: texto do clone com .git em arquivo" ($r.notaClone -like '*não é mais usada pelo notch*repositório git*') $r.notaClone
        Assert "${etiqueta}atualizar: nenhum texto sugere apagar" ($r.notaClone -notmatch 'apag' -and $r.avisoClone -notmatch 'apag')
        Assert "${etiqueta}atualizar: a linha do Claude some com a opção desligada" ($r.linhaClaudeVisivel -eq $false)
    } else { Assert "${etiqueta}atualizar: resultado.json" $false $f.saida }
    $d = Read-Dump $f.sc 'instalar'
    if ($d) {
        Check "${etiqueta}atualizar: filho recebeu a escolha lembrada (iniciar)" $d.iniciar 'nao'
        Check "${etiqueta}atualizar: filho recebeu a escolha lembrada (claude)" $d.claude 'nao'
        Check "${etiqueta}atualizar: sem -SemAbrir com o notch aberto" $d.semAbrir $false
    } else { Assert "${etiqueta}atualizar: o filho rodou" $false }

    # sem ~/.claude e a verificação falhando
    $f = $feitos['sem-claude']; $r = Read-Resultado $f.sc.res
    Check "${etiqueta}sem-claude: sai com 0" $f.codigo 0
    if ($r) {
        Assert "${etiqueta}sem-claude: erro da verificação vira texto" ($r.linhaVersao -like '*Não consegui procurar a versão*') $r.linhaVersao
        Assert "${etiqueta}sem-claude: opção desligada e travada" ($r.claudeLigado -eq $false -and $r.claudeTravado -eq $true)
        Assert "${etiqueta}sem-claude: explica" ($r.dicaClaude -like '*não está neste PC*') $r.dicaClaude
        Assert "${etiqueta}sem-claude: sem a linha do Claude" ($r.linhaClaudeVisivel -eq $false)
        Check "${etiqueta}sem-claude: tela 3 mesmo assim" $r.tela 3
    } else { Assert "${etiqueta}sem-claude: resultado.json" $false $f.saida }
    $d = Read-Dump $f.sc 'instalar'
    if ($d) { Check "${etiqueta}sem-claude: NOTCH_OPCAO_CLAUDE=auto" $d.claude 'auto' } else { Assert "${etiqueta}sem-claude: o filho rodou" $false }

    # trava
    $f = $feitos['trava']
    Check "${etiqueta}trava: NOTCH_TESTE=1 sem isolamento sai com 3" $f.codigo 3
    if ($modo -ne 'exe') { Assert "${etiqueta}trava: diz o que falta" ($f.saida -like '*sem isolamento*NOTCH_DATA_DIR*') $f.saida }
    Assert "${etiqueta}trava: nada foi gravado" (@(Get-ChildItem $f.sc.res -ErrorAction SilentlyContinue).Count -eq 0)
    $feitos
}

$feitos = Test-Modo 'ps1'
# PNGs das quatro telas, na pasta de saída
foreach ($par in @(@('sucesso', 1), @('demora', 2), @('sucesso', 3), @('erro-codigo', 4))) {
    $src = Join-Path (Join-Path $BASE $par[0]) "res\tela-$($par[1]).png"
    if (Test-Path $src) { Copy-Item $src (Join-Path $PNG "tela-$($par[1]).png") -Force }
}
foreach ($par in @(@('atualizar', 'tela-1-atualizar'), @('atualizar', 'tela-3-atualizar'), @('sem-claude', 'tela-1-sem-claude'))) {
    $n = $par[1] -replace '^tela-(\d).*$', '$1'
    $src = Join-Path (Join-Path $BASE $par[0]) "res\tela-$n.png"
    if (Test-Path $src) { Copy-Item $src (Join-Path $PNG "$($par[1]).png") -Force }
}

foreach ($n in 'abrindo', 'demorando', 'falhou', 'aberto') {
    $src = Join-Path $BASE "sucesso\res\tela-3-$n.png"
    Assert "tela-3-$n.png existe" (Test-Path $src)
    if (Test-Path $src) { Copy-Item $src (Join-Path $PNG "tela-3-$n.png") -Force }
}

# ============================================================ C. o exe (só no CI) ============================================================
if ($env:NOTCH_JANELA_EXE -and (Test-Path $env:NOTCH_JANELA_EXE)) {
    Write-Host '--- C. Instalar-Notch.exe (--teste) ---'
    $script:pastaCenarios = Join-Path $BASE 'exe'
    $cenarios = New-ScenarioList   # pastas e mutex novos
    [void](Test-Modo 'exe')
} else {
    Write-Host '--- C. Instalar-Notch.exe: pulado (sem NOTCH_JANELA_EXE; o exe é testado no CI) ---'
}

# nada vazou
foreach ($m in $script:mutexes) { try { $m.ReleaseMutex() } catch {}; $m.Dispose() }
$depoisTemp = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'notch-janela-*' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^notch-janela-[0-9a-f]{32}$' } | ForEach-Object { $_.Name })
Check 'a pasta de trabalho (%TEMP%\notch-janela-<guid>) é apagada ao fechar' @($depoisTemp | Where-Object { $antesTemp -notcontains $_ }).Count 0

$seg = ((Get-Date) - $script:inicio).TotalSeconds
if ($script:repetidos.Count -gt 0) { Write-Host "AVISO cenários repetidos por tempo limite: $($script:repetidos -join ', ')" }
Write-Host ("PNGs: $PNG")
Write-Host ("Tempo total: {0:N1} s" -f $seg)
Remove-Item -LiteralPath $BASE -Recurse -Force -ErrorAction SilentlyContinue
if ($script:failures -gt 0) { Write-Host "`n$($script:failures) falha(s)"; exit 1 }
Write-Host "`nTudo certo"
exit 0
