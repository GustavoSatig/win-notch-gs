# Teste do progresso por arquivo do instalador (NOTCH_PROGRESSO; notch2\CONTRATOS.md 10.11): scripts\instalar.ps1, scripts\notch.ps1 e
# Send-NotchProgress de scripts\notch-pacote.ps1. Um pacote falso (montar-pacote.ps1 -VersaoFalsa), a "release" por file: e tudo isolado
# em %TEMP% (veja apoio-instalador.ps1). Casos:
#   p  Send-NotchProgress: sem a variável não cria arquivo, TAB e quebra de linha viram espaço, falha ao gravar é ignorada
#   a  instalar com NOTCH_PROGRESSO: código 0, etapas na ordem, 3 campos por linha, sem BOM, nenhum erro
#   d  o mesmo SEM a variável (rodando junto com o a): nenhum arquivo de progresso e [ok] / [FALHA] / RESULTADO: iguais aos do a
#   b  sha256 errado: erro "hash"        c  endereço inexistente: erro "github"        e  release sem o pacote: erro "montando"
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\testes\instalador-progresso.test.ps1   (NOTCH_TESTE_ZIP reaproveita um pacote pronto)
# Sai com código 0 se tudo passou
. (Join-Path $PSScriptRoot 'apoio-instalador.ps1')

try {
    # ---------- sintaxe e ASCII ----------
    Write-Host '# sintaxe e ASCII'
    foreach ($s in 'instalar.ps1', 'notch.ps1', 'notch-pacote.ps1', 'notch-atalhos.ps1') {
        $erros = $null; [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $REPO "scripts\$s"), [ref]$null, [ref]$erros)
        Check "parser: scripts\$s" $erros.Count 0
    }
    $bytes = [IO.File]::ReadAllBytes((Join-Path $REPO 'scripts\instalar.ps1'))
    Check 'instalar.ps1: nenhum byte acima de 0x7F' @($bytes | Where-Object { $_ -gt 0x7F }).Count 0
    Assert 'instalar.ps1: sem BOM' (-not ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF))

    # ---------- p: Send-NotchProgress ----------
    Write-Host '# p: Send-NotchProgress'
    . (Join-Path $REPO 'scripts\notch-pacote.ps1')
    $salvo = $env:NOTCH_PROGRESSO
    try {
        $arq = Join-Path $BASE 'unit\progresso.txt'
        $env:NOTCH_PROGRESSO = $null
        Send-NotchProgress 'etapa' 'verificar'
        Assert 'p: sem a variável, nenhum arquivo' (-not (Test-Path (Join-Path $BASE 'unit')))
        $env:NOTCH_PROGRESSO = $arq
        Send-NotchProgress 'etapa' 'baixar'
        Send-NotchProgress 'aviso' 'WebView2 Runtime' "com`ttab e`r`nquebra de linha: ação"
        Send-NotchProgress 'nota' 'reabrir-apps'
        $b = [IO.File]::ReadAllBytes($arq)
        Assert 'p: UTF-8 sem BOM' (-not ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB))
        Assert 'p: uma linha por evento, terminada em LF' ((New-Object Text.UTF8Encoding $false).GetString($b) -ceq "etapa`tbaixar`t`naviso`tWebView2 Runtime`tcom tab e quebra de linha: ação`nnota`treabrir-apps`t`n")
        $evs = @(Read-ProgressFile $arq)
        Check 'p: 3 campos em cada linha' (($evs | ForEach-Object { $_.campos }) -join ',') '3,3,3'
        # pasta que não dá para criar (o "pai" é um arquivo): ignora, não lança
        $arqPai = Join-Path $BASE 'arquivo-comum.txt'; [IO.File]::WriteAllText($arqPai, 'x')
        $env:NOTCH_PROGRESSO = Join-Path $arqPai 'sub\progresso.txt'
        $lancou = $false
        try { Send-NotchProgress 'etapa' 'x' } catch { $lancou = $true }
        Assert 'p: falha ao gravar é ignorada' (-not $lancou)
    } finally { $env:NOTCH_PROGRESSO = $salvo }

    # ---------- o pacote falso e as "releases" ----------
    Write-Host '# montando o pacote de teste'
    $pkg = Get-TestPackage '0.6.0'
    Write-Host "pacote $($pkg.versao): $($pkg.zip)"
    $apiOk = New-FileRelease 'ok' $pkg
    $envA = New-TestEnv 'a' $apiOk; $envA.NOTCH_PROGRESSO = (Join-Path $envA._raiz 'progresso.txt')
    $envD = New-TestEnv 'd' $apiOk

    # ---------- a e d: instalar com e sem a variável, ao mesmo tempo ----------
    Write-Host '# a e d: instalar.ps1 com e sem NOTCH_PROGRESSO'
    $ha = Start-InstallerFile $envA
    $hd = Start-InstallerFile $envD
    $ra = Wait-Proc $ha; $rd = Wait-Proc $hd
    Check 'a: código 0' $ra.code 0
    Check 'd: código 0' $rd.code 0
    $evA = @(Read-ProgressFile $envA.NOTCH_PROGRESSO)
    $etapas = @($evA | Where-Object { $_.tipo -eq 'etapa' } | ForEach-Object { $_.id })
    Check 'a: etapas na ordem' ($etapas -join ',') 'verificar,baixar,conferir,requisitos,pacote,webview2,ativar,node,claude,atalhos,registro,aplicativos,limpeza,abrir'
    Check 'a: nenhum erro' @($evA | Where-Object { $_.tipo -eq 'erro' }).Count 0
    Assert 'a: todas as linhas têm 3 campos' (@($evA | Where-Object { $_.campos -ne 3 }).Count -eq 0)
    Assert 'a: sem BOM' (-not ([IO.File]::ReadAllBytes($envA.NOTCH_PROGRESSO)[0] -eq 0xEF))
    Assert 'a: nenhum aviso de nota (o Node é o do sistema: o PATH não mudou)' (@($evA | Where-Object { $_.tipo -eq 'nota' }).Count -eq 0)
    foreach ($v in @($evA | Where-Object { $_.tipo -eq 'aviso' })) { Write-Host "      (aviso do notch.ps1: $($v.id) - $($v.texto))" }
    Assert 'a: instalou' ((Get-Target (Join-Path $envA.NOTCH_INSTALL_DIR 'atual')) -like '*\versoes\0.6.0')
    $arqsD = @(Get-ChildItem -LiteralPath $envD._raiz -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'progresso' })
    Check 'd: nenhum arquivo de progresso criado' $arqsD.Count 0
    # as marcas que o Sobre e o teste de hoje leem, sem a variável e com ela, são as mesmas (sem os caminhos e hashes de cada cenário)
    $norm = { param($r, $raiz) @(($r.out -split "`r?`n") | Where-Object { $_ -match '^\[(ok|aviso|FALHA|info)\]|^RESULTADO:' } | ForEach-Object { ($_.Replace($raiz, '<RAIZ>')) -replace '[0-9a-f]{8,}', '<H>' }) }
    $linhasA = & $norm $ra $envA._raiz; $linhasD = & $norm $rd $envD._raiz
    Assert 'd: [ok]/[aviso]/[FALHA]/RESULTADO iguais aos do a' (($linhasA -join "`n") -ceq ($linhasD -join "`n")) ("a:`n" + ($linhasA -join "`n") + "`nd:`n" + ($linhasD -join "`n"))
    Assert 'a: a comparação tem linhas de verdade (não está vazia)' ($linhasA.Count -ge 8 -and $linhasA -contains 'RESULTADO: ok') ($linhasA -join "`n")
    Assert 'a: imprime RESULTADO: ok' ($ra.out -match 'RESULTADO: ok') $ra.out

    # ---------- b: sha256 errado ----------
    Write-Host '# b: sha256 errado -> erro "hash"'
    $shaRuim = Join-Path $BASE 'ruim.sha256'; [IO.File]::WriteAllText($shaRuim, ('0' * 64) + "  notch-windows.zip`n")
    $envB = New-TestEnv 'b' (New-FileRelease 'ruim' $pkg $shaRuim); $envB.NOTCH_PROGRESSO = (Join-Path $envB._raiz 'progresso.txt')
    $r = Invoke-InstallerFile $envB
    Assert 'b: código diferente de 0' ($r.code -ne 0) $r.out
    Assert 'b: [FALHA] e RESULTADO: falha continuam' ($r.out -match '\[FALHA\] O sha256 do pacote baixado' -and $r.out -match 'RESULTADO: falha') $r.out
    $ev = @(Read-ProgressFile $envB.NOTCH_PROGRESSO)
    Check 'b: etapas até conferir' (@($ev | Where-Object { $_.tipo -eq 'etapa' } | ForEach-Object { $_.id }) -join ',') 'verificar,baixar,conferir'
    $erros = @($ev | Where-Object { $_.tipo -eq 'erro' })
    Check 'b: um erro, do tipo hash' ($erros | ForEach-Object { $_.id }) 'hash'
    Assert 'b: o texto do erro é o motivo original' ($erros[0].texto -like 'O sha256 do pacote baixado*') $erros[0].texto
    Assert 'b: nada instalado' (-not (Test-Path (Join-Path $envB.NOTCH_INSTALL_DIR 'atual')))

    # ---------- c: endereço inexistente ----------
    Write-Host '# c: endereço inexistente -> erro "github"'
    $envC = New-TestEnv 'c' ([Uri](Join-Path $BASE 'nao-existe.json')).AbsoluteUri; $envC.NOTCH_PROGRESSO = (Join-Path $envC._raiz 'progresso.txt')
    $r = Invoke-InstallerFile $envC
    Assert 'c: código diferente de 0' ($r.code -ne 0) $r.out
    Assert 'c: [FALHA] e RESULTADO: falha continuam' ($r.out -match '\[FALHA\] Nao consegui falar com o GitHub' -and $r.out -match 'RESULTADO: falha') $r.out
    $ev = @(Read-ProgressFile $envC.NOTCH_PROGRESSO)
    Check 'c: só a etapa verificar' (@($ev | Where-Object { $_.tipo -eq 'etapa' } | ForEach-Object { $_.id }) -join ',') 'verificar'
    Check 'c: erro github' (@($ev | Where-Object { $_.tipo -eq 'erro' } | ForEach-Object { $_.id }) -join ',') 'github'

    # ---------- e: release sem o pacote ----------
    Write-Host '# e: release sem o pacote -> erro "montando"'
    $envE = New-TestEnv 'e' (New-FileRelease 'sem-pacote' $pkg '' $false); $envE.NOTCH_PROGRESSO = (Join-Path $envE._raiz 'progresso.txt')
    $r = Invoke-InstallerFile $envE
    Assert 'e: código diferente de 0' ($r.code -ne 0) $r.out
    Check 'e: erro montando' (@(Read-ProgressFile $envE.NOTCH_PROGRESSO | Where-Object { $_.tipo -eq 'erro' } | ForEach-Object { $_.id }) -join ',') 'montando'

    # ---------- -SoVerificar não escreve progresso ----------
    Write-Host '# -SoVerificar não mexe no arquivo de progresso'
    $envV = New-TestEnv 'v' $apiOk; $envV.NOTCH_PROGRESSO = (Join-Path $envV._raiz 'progresso.txt')
    $r = Invoke-InstallerFile $envV '-SoVerificar'
    Check 'verificar: código 0' $r.code 0
    Assert 'verificar: nenhum arquivo de progresso' (-not (Test-Path $envV.NOTCH_PROGRESSO))
} catch {
    Write-Host "FALHA inesperada: $($_.Exception.Message)`n$($_.ScriptStackTrace)"
    $script:failures++
} finally {
    Remove-TestTree $BASE
}
exit (Write-TestDone)
