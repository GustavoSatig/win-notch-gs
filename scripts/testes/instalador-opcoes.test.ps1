# Teste das escolhas da janela de instalação (NOTCH_OPCAO_INICIAR, NOTCH_OPCAO_CLAUDE e o campo "opcoes" do instalacao.json;
# notch2\CONTRATOS.md 10.6 e 10.11): scripts\notch.ps1 no modo pacote, scripts\notch-pacote.ps1 e scripts\notch-atalhos.ps1.
# Um pacote falso (montar-pacote.ps1 -VersaoFalsa), a "release" por file: e tudo isolado em %TEMP% (veja apoio-instalador.ps1).
# Primeiro as funções puras (texto da pasta do clone, escolha lembrada, ordem ambiente > lembrada, atalho de outra coisa não sai), depois:
#   r1  instalar.ps1 com sim/sim: 4 atalhos, hooks no settings, opcoes true/true
#   r2  notch.ps1 -Sim com nao/nao: sai o atalho de Inicializar (ficam 3), saem os hooks, opcoes false/false
#   r3  notch.ps1 -Sim SEM as variáveis (é o Atualizar do Sobre): continua desligado, nada volta
#   r4  notch.ps1 -Sim com sim/sim: volta tudo, opcoes true/true
#   r5  sem Node, Claude "nao": o Node portátil não é baixado e conta como recusa (nodeOrigem recusado)
#   r6  sem Node, Claude "auto" (PC sem ~/.claude): não baixa e NÃO conta como recusa (nodeOrigem sem)
#   m   migração do clone com .git: o texto novo, sem convite a apagar
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\instalador-opcoes.test.ps1   (NOTCH_TESTE_ZIP reaproveita um pacote pronto)
# Sai com código 0 se tudo passou
. (Join-Path $PSScriptRoot 'apoio-instalador.ps1')

# Atalhos de Inicializar e Menu Iniciar de um ambiente de teste: { nome = existe }
function Get-ShortcutNames($env_) {
    @{
        inicializar = (Test-Path (Join-Path $env_.NOTCH_STARTUP_DIR 'Notch.lnk'))
        menu = (Test-Path (Join-Path $env_.NOTCH_PROGRAMS_DIR 'Notch.lnk'))
        manutencao = (Test-Path (Join-Path $env_.NOTCH_PROGRAMS_DIR 'Notch - manutenção.lnk'))
        barra = (Test-Path (Join-Path $env_.NOTCH_PROGRAMS_DIR 'Notch - devolver a barra.lnk'))
    }
}
function Get-ShortcutCount($env_) { @((Get-ShortcutNames $env_).Values | Where-Object { $_ }).Count }
function Get-Opcoes($env_) { $j = Get-Json (Join-Path $env_.NOTCH_DATA_DIR 'instalacao.json'); "$($j.opcoes.iniciar)/$($j.opcoes.claude)" }

try {
    # ---------- sintaxe ----------
    Write-Host '# sintaxe'
    foreach ($s in 'notch.ps1', 'notch-pacote.ps1', 'notch-atalhos.ps1', 'testes\apoio-instalador.ps1', 'testes\instalador-opcoes.test.ps1') {
        $erros = $null; [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $REPO "scripts\$s"), [ref]$null, [ref]$erros)
        Check "parser: scripts\$s" $erros.Count 0
    }
    foreach ($s in 'notch.ps1', 'notch-pacote.ps1', 'notch-atalhos.ps1') {
        $b = [IO.File]::ReadAllBytes((Join-Path $REPO "scripts\$s"))
        Assert "$s tem BOM (tem acento)" ($b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
    }

    # ---------- funções puras ----------
    Write-Host '# funções puras'
    . (Join-Path $REPO 'scripts\notch-pacote.ps1')
    $com = Join-Path $BASE 'pura\com-git-pasta'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $com '.git')
    $arq = Join-Path $BASE 'pura\com-git-arquivo'; $null = New-Item -ItemType Directory -Force -Path $arq; [IO.File]::WriteAllText((Join-Path $arq '.git'), 'gitdir: ../x')
    $sem = Join-Path $BASE 'pura\sem-git'; $null = New-Item -ItemType Directory -Force -Path $sem
    foreach ($c in @(@('.git pasta', $com), @('.git arquivo (worktree)', $arq))) {
        $t = Get-OldFolderMessage $c[1]
        Assert "texto, $($c[0]): repositório git, continue usando para desenvolver" ($t -like '*repositório git*' -and $t -like '*continue usando para desenvolver*' -and $t -like "*$($c[1])*") $t
    }
    $t = Get-OldFolderMessage $sem
    Assert 'texto, sem .git: a pasta antiga, o instalador não mexeu' ($t -like 'A pasta antiga (*não é mais usada pelo notch. O instalador não mexeu nela.' -and $t.Replace($sem, '') -notlike '*git*') $t
    foreach ($c in @($com, $arq, $sem)) {
        $t = Get-OldFolderMessage $c
        Assert "texto: tem o trecho que o teste da migração procura ($(Split-Path $c -Leaf))" ($t -match 'n.o . mais usada pelo notch') $t
        Assert "texto: nunca sugere apagar ($(Split-Path $c -Leaf))" ($t -notmatch '(?i)apag|delet|remov|exclu') $t
    }

    $semOpc = $null
    Check 'guardadas: sem arquivo' ((Read-StoredOptions $semOpc).iniciar -eq $null -and (Read-StoredOptions $semOpc).claude -eq $null) $true
    $antigo = ConvertFrom-Json '{"versao":"0.5.0","claude":{"hooks":"recusado","statusline":"ok"}}'
    Check 'guardadas: arquivo antigo com hooks recusado = claude false' ("$((Read-StoredOptions $antigo).claude)/$((Read-StoredOptions $antigo).iniciar)") 'False/'
    $antigoOk = ConvertFrom-Json '{"versao":"0.5.0","claude":{"hooks":"ok","statusline":"ok"}}'
    Check 'guardadas: arquivo antigo com hooks ok = nunca escolheu' ((Read-StoredOptions $antigoOk).claude -eq $null) $true
    $novo = ConvertFrom-Json '{"claude":{"hooks":"recusado"},"opcoes":{"iniciar":true,"claude":null}}'
    Check 'guardadas: com opcoes vale o campo (null = nunca escolheu, mesmo com hooks recusado)' ("$((Read-StoredOptions $novo).iniciar)/$((Read-StoredOptions $novo).claude -eq $null)") 'True/True'

    $salvoEnv = @{ i = $env:NOTCH_OPCAO_INICIAR; c = $env:NOTCH_OPCAO_CLAUDE }
    try {
        $env:NOTCH_OPCAO_INICIAR = $null; $env:NOTCH_OPCAO_CLAUDE = $null
        $g = Get-InstallChoice 'claude' $antigo
        Check 'escolha: sem variável, vale a lembrada' "$($g.valor)/$($g.origem)" 'nao/lembrada'
        $g = Get-InstallChoice 'claude' $antigoOk
        Check 'escolha: sem variável e sem lembrada, vazio' "$($g.valor)/$($g.origem)" '/'
        $env:NOTCH_OPCAO_CLAUDE = 'sim'
        $g = Get-InstallChoice 'claude' $antigo
        Check 'escolha: a variável vence a lembrada' "$($g.valor)/$($g.origem)" 'sim/ambiente'
        $env:NOTCH_OPCAO_CLAUDE = 'AUTO'
        Check 'escolha: auto vale para o Claude (sem diferenciar maiúsculas)' ((Get-InstallChoice 'claude' $null).valor) 'auto'
        $env:NOTCH_OPCAO_CLAUDE = 'talvez'
        $g = Get-InstallChoice 'claude' $antigo
        Check 'escolha: valor inválido é ignorado' "$($g.valor)/$($g.origem)" 'nao/lembrada'
        $env:NOTCH_OPCAO_INICIAR = 'auto'
        Check 'escolha: auto não existe para iniciar' ((Get-InstallChoice 'iniciar' $null).valor) ''
        $env:NOTCH_OPCAO_INICIAR = 'nao'
        $g = Get-InstallChoice 'iniciar' (ConvertFrom-Json '{"opcoes":{"iniciar":true,"claude":true}}')
        Check 'escolha: iniciar vem da própria variável' "$($g.valor)/$($g.origem)" 'nao/ambiente'
    } finally { $env:NOTCH_OPCAO_INICIAR = $salvoEnv.i; $env:NOTCH_OPCAO_CLAUDE = $salvoEnv.c }

    # Remove-NotchAutostart só tira o que abre o host do notch
    $salvo = @{}; foreach ($k in 'NOTCH_STARTUP_DIR', 'NOTCH_PROGRAMS_DIR', 'NOTCH_TASK_NAME') { $salvo[$k] = [Environment]::GetEnvironmentVariable($k) }
    try {
        $tmp = New-TestEnv 'autostart'
        foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $tmp[$k]) }
        . (Join-Path $REPO 'scripts\notch-atalhos.ps1')
        $lnk = Join-Path $tmp.NOTCH_STARTUP_DIR 'Notch.lnk'
        $l = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $l.TargetPath = "$env:WINDIR\System32\cmd.exe"; $l.Arguments = '/c echo outra coisa'; $l.Save()
        Check 'autostart: atalho de outra coisa com o mesmo nome fica' (@(Remove-NotchAutostart).Count, (Test-Path $lnk)) @(0, $true)
        Remove-Item $lnk
        [void](Install-NotchShortcuts (Join-Path $BASE 'raiz-qualquer') -SemInicializar)
        Assert 'autostart: -SemInicializar não cria o de Inicializar e cria os outros 3' (-not (Test-Path $lnk) -and (Get-ShortcutCount $tmp) -eq 3)
        [void](Install-NotchShortcuts (Join-Path $BASE 'raiz-qualquer'))
        Assert 'autostart: sem -SemInicializar cria o de Inicializar' (Test-Path $lnk)
        $tirados = @(Remove-NotchAutostart)
        Check 'autostart: o atalho do notch sai' ($tirados -join '|') 'Notch (abre com o Windows)'
        Assert 'autostart: o arquivo foi apagado' (-not (Test-Path $lnk))
    } finally { foreach ($k in $salvo.Keys) { [Environment]::SetEnvironmentVariable($k, $salvo[$k]) } }

    # ---------- o pacote falso ----------
    Write-Host '# montando o pacote de teste'
    $pkg = Get-TestPackage '0.6.0'
    Write-Host "pacote $($pkg.versao): $($pkg.zip)"
    $api = New-FileRelease 'ok' $pkg
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    # r5 e r6 (sem Node) rodam em paralelo com a cadeia r1 a r4: pacote extraído à mão, instalado só com -Sim
    $extr = Join-Path $BASE 'extraido'
    [IO.Compression.ZipFile]::ExtractToDirectory($pkg.zip, $extr)
    $envR5 = New-TestEnv 'r5' $api; $envR5.NOTCH_SEM_NODE = '1'; $envR5.NOTCH_OPCAO_CLAUDE = 'nao'
    $envR6 = New-TestEnv 'r6' $api; $envR6.NOTCH_SEM_NODE = '1'; $envR6.NOTCH_OPCAO_CLAUDE = 'auto'
    $h5 = Start-NotchFrom $extr $envR5 '-Acao Instalar -Sim'
    $h6 = Start-NotchFrom $extr $envR6 '-Acao Instalar -Sim'

    # ---------- r1: sim/sim ----------
    Write-Host '# r1: instalar com sim/sim'
    $E = New-TestEnv 'cadeia' $api; $E.NOTCH_OPCAO_INICIAR = 'sim'; $E.NOTCH_OPCAO_CLAUDE = 'sim'
    $r = Invoke-InstallerFile $E
    Check 'r1: código 0' $r.code 0
    Check 'r1: 4 atalhos' (Get-ShortcutCount $E) 4
    Assert 'r1: hooks no settings' (Test-HooksInSettings $E) $r.out
    Check 'r1: opcoes iniciar/claude' (Get-Opcoes $E) 'True/True'
    $atual = Join-Path $E.NOTCH_INSTALL_DIR 'atual'

    # ---------- r2: nao/nao ----------
    Write-Host '# r2: nao/nao pelo notch.ps1 -Sim'
    $E2 = $E.Clone(); $E2.NOTCH_OPCAO_INICIAR = 'nao'; $E2.NOTCH_OPCAO_CLAUDE = 'nao'
    $r = Invoke-NotchFrom $atual $E2 '-Acao Instalar -Sim'
    Check 'r2: código 0' $r.code 0
    Check 'r2: sobram 3 atalhos' (Get-ShortcutCount $E) 3
    Assert 'r2: saiu o atalho de Inicializar e ficaram os do Menu Iniciar' (-not (Get-ShortcutNames $E).inicializar -and (Get-ShortcutNames $E).menu -and (Get-ShortcutNames $E).manutencao -and (Get-ShortcutNames $E).barra)
    Assert 'r2: os hooks saíram do settings' (-not (Test-HooksInSettings $E)) $r.out
    Check 'r2: opcoes iniciar/claude' (Get-Opcoes $E) 'False/False'
    Check 'r2: claude.hooks = recusado' (Get-Json (Join-Path $E.NOTCH_DATA_DIR 'instalacao.json')).claude.hooks 'recusado'

    # ---------- r3: -Sim sem variável (Atualizar do Sobre) ----------
    Write-Host '# r3: -Sim sem as variáveis (o Atualizar do Sobre)'
    $E3 = $E.Clone(); $E3.Remove('NOTCH_OPCAO_INICIAR'); $E3.Remove('NOTCH_OPCAO_CLAUDE')
    $r = Invoke-NotchFrom $atual $E3 '-Acao Instalar -Sim'
    Check 'r3: código 0' $r.code 0
    Assert 'r3: o atalho de Inicializar não voltou' (-not (Get-ShortcutNames $E).inicializar) $r.out
    Assert 'r3: os hooks não voltaram' (-not (Test-HooksInSettings $E)) $r.out
    Check 'r3: opcoes continuam' (Get-Opcoes $E) 'False/False'

    # ---------- r4: sim/sim de novo ----------
    Write-Host '# r4: sim/sim de novo'
    $r = Invoke-NotchFrom $atual $E '-Acao Instalar -Sim'
    Check 'r4: código 0' $r.code 0
    Check 'r4: 4 atalhos' (Get-ShortcutCount $E) 4
    Assert 'r4: hooks de volta' (Test-HooksInSettings $E) $r.out
    Check 'r4: opcoes iniciar/claude' (Get-Opcoes $E) 'True/True'

    # ---------- r5 e r6 ----------
    Write-Host '# r5 e r6: sem Node, Claude nao e auto'
    $r5 = Wait-Proc $h5; $r6 = Wait-Proc $h6
    Check 'r5: código 0' $r5.code 0
    Check 'r5: nodeOrigem recusado (nao conta como recusa)' (Get-Json (Join-Path $envR5.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'recusado'
    Assert 'r5: o Node portátil não foi baixado' (-not (Test-Path (Join-Path $envR5.NOTCH_INSTALL_DIR 'node'))) $r5.out
    Assert 'r5: não tentou baixar' ($r5.out -notmatch 'Baixando o Node') $r5.out
    Check 'r5: opcoes claude false' (Get-Opcoes $envR5) '/False'
    Check 'r6: código 0' $r6.code 0
    Check 'r6: nodeOrigem sem (auto não conta como recusa)' (Get-Json (Join-Path $envR6.NOTCH_DATA_DIR 'instalacao.json')).nodeOrigem 'sem'
    Assert 'r6: o Node portátil não foi baixado' (-not (Test-Path (Join-Path $envR6.NOTCH_INSTALL_DIR 'node'))) $r6.out
    Check 'r6: opcoes claude continua sem escolha' (Get-Opcoes $envR6) '/'

    # ---------- m: migração do clone (com .git) ----------
    Write-Host '# m: migração do clone, com .git'
    $M = New-TestEnv 'm' $api
    $clone = Join-Path $M._raiz 'clone'; $null = New-Item -ItemType Directory -Force -Path (Join-Path $clone '.git')
    [IO.File]::WriteAllText((Join-Path $M.NOTCH_DATA_DIR 'instalacao.json'), (ConvertTo-Json @{ versao = '0.5.0'; commit = $null; quando = '2026-12-01T00:00:00'; raiz = $clone; node = $null; claude = @{ hooks = 'ok'; statusline = 'ok' } }))
    $r = Invoke-InstallerFile $M
    Check 'm: código 0' $r.code 0
    $linha = @(($r.out -split "`r?`n") | Where-Object { $_ -match 'n.o . mais usada pelo notch' })
    Check 'm: uma linha de aviso da pasta' $linha.Count 1
    Assert 'm: diz que é um repositório git e não mexeu' ($linha[0] -match 'reposit.+rio git' -and $linha[0] -match 'n.+o mexeu') $linha[0]
    Assert 'm: não manda apagar' ($linha[0] -notmatch '(?i)apag') $linha[0]
    Assert 'm: a pasta do clone continua' (Test-Path (Join-Path $clone '.git'))
} catch {
    Write-Host "FALHA inesperada: $($_.Exception.Message)`n$($_.ScriptStackTrace)"
    $script:failures++
} finally {
    Remove-TestTree $BASE
}
exit (Write-TestDone)
