# Confere o host do notch (notch2\host) sem abrir nada: só lê e analisa os .ps1 (parser do PowerShell, sem executar)
# Rodar:  powershell.exe -NoProfile -ExecutionPolicy Bypass -File notch2\host\testes\host-lint.ps1 [-Base <commit>] [-Eol Any|CRLF|LF]
#         (tem que ser o Windows PowerShell 5.1: o parser do pwsh 7 aceita coisas que o 5.1 recusa)
# Confere:
#   1. parser: zero erros em todo .ps1
#   2. BOM em todo .ps1 (sem BOM o 5.1 lê acento como ANSI) e fim de linha sem mistura (-Eol CRLF/LF exige um dos dois)
#   3. nenhuma função definida duas vezes
#   4. nenhum nome de variável de topo (sem diferenciar maiúsculas) atribuído em dois arquivos
#   5. $PSCommandPath e $MyInvocation só no notch2.ps1 (num módulo carregado com ".", apontam para o módulo)
#   6. nenhum módulo carrega outro (exceção: maintenance -> git-head, que o scripts\notch.ps1 também usa)
#   7. ordem de carga: expande a lista de ". (Join-Path $PSScriptRoot 'x.ps1')" e percorre as instruções de topo (fora de
#      scriptblocks e de corpos de função): toda função chamada e toda variável de topo lida já têm que existir
#   8. todo módulo .ps1 da pasta é carregado por alguém
#   9. imprime a sequência de Add-Type; com -Base, ela tem que ser igual à do commit (o texto C# entra pelo hash,
#      então mudar o C# de lugar - here-string para .cs - não conta como diferença)
#  10. nenhuma tabela @{ } com valor que vira {} no JSON do 5.1: "chave = $(if (...) { ... })" sem else, ou "$x = if ..." sem else usado direto como valor
# Sai com 0 se passou, 1 se algo falhou.
param(
    [string]$HostDir,
    [string]$Base,
    [ValidateSet('Any', 'CRLF', 'LF')][string]$Eol = 'Any'
)

if ($PSVersionTable.PSVersion.Major -ne 5) { Write-Host 'Rode com o Windows PowerShell 5.1 (powershell.exe).' -ForegroundColor Red; exit 2 }
if (-not $HostDir) { $HostDir = Split-Path $PSScriptRoot -Parent }
$HostDir = (Get-ChildItem -LiteralPath $HostDir -Filter notch2.ps1 -File).DirectoryName   # caminho longo, igual ao que o Get-ChildItem devolve

# Exceções (cada uma justificada)
$ALLOW_DUP_VARS = @{
    'apps_max_pinned' = 'o dock.ps1 regrava o limite (24) depois do apps.ps1 (16): hoje o limite real é 24 nos dois; a ordem apps -> dock tem que ficar'
    'notchsettings'   = 'o settings.ps1 só inicia com $null; o notch2.ps1 (ciclo de vida) grava o valor real (Get-NotchSettings) depois de tudo carregado'
}
$ALLOW_LOAD_FROM_MODULE = @{ 'maintenance.ps1' = 'git-head.ps1' }   # módulo -> único arquivo que ele pode carregar
$STANDALONE = @('baixar-webview2.ps1')                              # script avulso (baixa as DLLs): só confere BOM, fim de linha e parser
$NOT_MODULES = @('git-head.ps1')                                    # carregado por outro módulo, não pelo notch2.ps1
$AUTOMATIC = @('null', 'true', 'false', '_', 'args', 'input', 'this', 'pid', 'psscriptroot', 'pscommandpath', 'error', 'matches', 'lastexitcode')   # variáveis do PowerShell: nunca contam

$errors = New-Object System.Collections.Generic.List[string]
function Add-LintError([string]$message) { $script:errors.Add($message) }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$AstNs = 'System.Management.Automation.Language'
$TFunction = [type]"$AstNs.FunctionDefinitionAst"
$TAssign   = [type]"$AstNs.AssignmentStatementAst"
$TVariable = [type]"$AstNs.VariableExpressionAst"
$TCommand  = [type]"$AstNs.CommandAst"
$TForEach  = [type]"$AstNs.ForEachStatementAst"
$TConvert  = [type]"$AstNs.ConvertExpressionAst"
$TPipeline = [type]"$AstNs.PipelineAst"
$TCommandExpr = [type]"$AstNs.CommandExpressionAst"
$TParen    = [type]"$AstNs.ParenExpressionAst"
$TSubExpr  = [type]"$AstNs.SubExpressionAst"
$TIf       = [type]"$AstNs.IfStatementAst"
$THash     = [type]"$AstNs.HashtableAst"
$TDot      = [System.Management.Automation.Language.TokenKind]::Dot

function Read-HostScript([string]$path) {
    $tokens = $null; $perr = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$perr)
    [pscustomobject]@{ Name = [IO.Path]::GetFileName($path); Path = $path; Ast = $ast; ParseErrors = @($perr) }
}

# Nodes do tipo dado, sem entrar em scriptblocks nem em corpos de função
function Find-Top($node, [type]$type) {
    @($node.FindAll({ param($n) $n -is $type }, $false))
}

function Get-VarName($v) {
    $p = $v.VariablePath
    if ($p.IsDriveQualified) { return $null }   # $env:X e parecidos
    $n = $p.UserPath
    if ($p.IsScript -or $p.IsGlobal -or $p.IsLocal -or $p.IsPrivate) { $n = $n.Substring($n.IndexOf(':') + 1) }
    $n = $n.ToLowerInvariant()
    if ($script:AUTOMATIC -contains $n) { return $null }
    $n
}

# Variável simples que recebe uma atribuição ($x = ..., $script:x += ..., [int]$x = ...); $null se o alvo é membro/índice
function Get-AssignTarget($assign) {
    $left = $assign.Left
    while ($left -is $TConvert) { $left = $left.Child }
    if ($left -is $TVariable) { $left } else { $null }
}

function Get-TextHash([string]$text) {
    $t = $text.Replace("`r`n", "`n").TrimStart([char]0xFEFF).TrimEnd()
    $sha = [Security.Cryptography.SHA256]::Create()
    $bytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($t))
    (($bytes | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 12)
}

# Instrução de topo que é ". (Join-Path $PSScriptRoot 'x.ps1')": devolve o nome do arquivo
function Get-LoadTarget($statement) {
    if ($statement -is $TPipeline -and $statement.PipelineElements.Count -eq 1 -and $statement.PipelineElements[0] -is $TCommand -and $statement.PipelineElements[0].InvocationOperator -eq $TDot) {
        if ($statement.Extent.Text -match "'([^']+\.ps1)'") { return $matches[1] }
    }
    $null
}

# Resumo de um Add-Type: o que ele compila (por hash do texto C#, venha de here-string ou de .cs) e como
function Get-AddTypeSummary($command, [string]$dir) {
    $parts = New-Object System.Collections.Generic.List[string]
    $els = $command.CommandElements
    for ($i = 1; $i -lt $els.Count; $i++) {
        $el = $els[$i]
        if ($el -isnot [System.Management.Automation.Language.CommandParameterAst]) { continue }
        $value = $el.Argument
        if (-not $value -and ($i + 1) -lt $els.Count -and $els[$i + 1] -isnot [System.Management.Automation.Language.CommandParameterAst]) { $value = $els[$i + 1]; $i++ }
        $name = $el.ParameterName
        $text = if ($value) { ($value.Extent.Text -replace '\s+', ' ') } else { '' }
        if ($name -in 'TypeDefinition', 'MemberDefinition') {
            $source = $null
            if ($value -is [System.Management.Automation.Language.StringConstantExpressionAst]) { $source = $value.Value }
            elseif ($value.Extent.Text -match "ReadAllText\(\(Join-Path \`$PSScriptRoot '([^']+)'\)\)") {
                $csPath = Join-Path $dir $matches[1]
                if (Test-Path $csPath) { $source = [IO.File]::ReadAllText($csPath) } else { Add-LintError "Add-Type lê '$($matches[1])', que não existe em $dir" }
            }
            $text = if ($null -ne $source) { 'texto#' + (Get-TextHash $source) } else { '?' + $text }
        }
        $parts.Add("-$name $text")
    }
    'Add-Type ' + ($parts -join ' ')
}

# Percorre as instruções de topo na ordem em que o PowerShell as executa (expandindo as cargas com ".")
# e devolve: erros de ordem, a sequência de Add-Type e a ordem dos arquivos
function Test-LoadOrder([string]$dir, [object[]]$scripts, [bool]$report) {
    $byName = @{}
    foreach ($s in $scripts) { $byName[$s.Name] = $s }
    $entry = $byName['notch2.ps1']
    $order = New-Object System.Collections.Generic.List[string]
    $addTypes = New-Object System.Collections.Generic.List[object]
    $problems = New-Object System.Collections.Generic.List[string]

    # funções e variáveis de topo que existem em algum lugar do host
    $allFuncs = @{}
    $allVars = @{}
    foreach ($s in $scripts) {
        foreach ($f in (Find-Top $s.Ast $TFunction)) { $allFuncs[$f.Name.ToLowerInvariant()] = $true }
        foreach ($a in (Find-Top $s.Ast $TAssign)) {
            $t = Get-AssignTarget $a
            if ($t) { $n = Get-VarName $t; if ($n) { $allVars[$n] = $true } }
        }
    }

    $definedVars = @{}
    $definedFuncs = @{}
    if ($entry.Ast.ParamBlock) { foreach ($p in $entry.Ast.ParamBlock.Parameters) { $definedVars[$p.Name.VariablePath.UserPath.ToLowerInvariant()] = $true } }

    $walk = $null
    $walk = {
        param($file, [int]$depth)
        $order.Add(('  ' * $depth) + $file.Name)
        $block = $file.Ast.EndBlock
        if (-not $block) { return }
        foreach ($st in $block.Statements) {
            $load = Get-LoadTarget $st
            if ($load) {
                if ($byName.ContainsKey($load)) { & $walk $byName[$load] ($depth + 1) }
                else { $problems.Add("$($file.Name):$($st.Extent.StartLineNumber): carrega '$load', que não existe") }
                continue
            }
            if ($st -is $TFunction) { $definedFuncs[$st.Name.ToLowerInvariant()] = $true; continue }

            # atribuições desta instrução contam como definidas já (uma instrução composta pode atribuir e ler)
            $skip = New-Object 'System.Collections.Generic.HashSet[object]'
            foreach ($a in (Find-Top $st $TAssign)) {
                $t = Get-AssignTarget $a
                if ($t) { [void]$skip.Add($t); $n = Get-VarName $t; if ($n) { $definedVars[$n] = $true } }
            }
            foreach ($fe in (Find-Top $st $TForEach)) { if ($fe.Variable) { [void]$skip.Add($fe.Variable) } }

            foreach ($v in (Find-Top $st $TVariable)) {
                if ($skip.Contains($v)) { continue }
                $n = Get-VarName $v
                if ($n -and $allVars.ContainsKey($n) -and -not $definedVars.ContainsKey($n)) {
                    $problems.Add("$($file.Name):$($v.Extent.StartLineNumber): lê `$$n na carga, antes de ele ser atribuído")
                    $definedVars[$n] = $true   # um aviso por variável
                }
            }
            foreach ($c in (Find-Top $st $TCommand)) {
                $cn = $c.GetCommandName()
                if (-not $cn) { continue }
                $key = $cn.ToLowerInvariant()
                if ($allFuncs.ContainsKey($key) -and -not $definedFuncs.ContainsKey($key)) {
                    $problems.Add("$($file.Name):$($c.Extent.StartLineNumber): chama $cn na carga, antes de ela ser definida")
                    $definedFuncs[$key] = $true
                }
                if ($key -eq 'add-type') { $addTypes.Add([pscustomobject]@{ File = $file.Name; Line = $c.Extent.StartLineNumber; Summary = (Get-AddTypeSummary $c $dir) }) }
            }
        }
    }
    & $walk $entry 0
    [pscustomobject]@{ Problems = $problems; AddTypes = $addTypes; Order = $order; Loaded = $order | ForEach-Object { $_.Trim() } }
}

# Copia o notch2\host de um commit para uma pasta temporária (git archive)
function Export-BaseHost([string]$commit) {
    $root = (& git -C $PSScriptRoot rev-parse --show-toplevel).Trim()
    $tmp = Join-Path $env:TEMP ('host-lint-base-' + [guid]::NewGuid().ToString('n'))
    $zip = "$tmp.zip"
    & git -C $root archive --format=zip -o $zip $commit notch2/host
    if ($LASTEXITCODE -ne 0) { throw "git archive falhou para $commit" }
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
    Remove-Item $zip
    $tmp
}

# ---------- 1 e 2: arquivos, parser, BOM, fim de linha ----------
$files = @(Get-ChildItem $HostDir -Recurse -Filter *.ps1 -File | Where-Object { $_.FullName -notmatch '\\lib\\' })
$topFiles = @($files | Where-Object { $_.DirectoryName -eq $HostDir })
$scripts = @()
foreach ($f in $files) {
    $bytes = [IO.File]::ReadAllBytes($f.FullName)
    $rel = $f.FullName.Substring($HostDir.Length + 1)
    if (-not ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)) { Add-LintError "$rel`: sem BOM UTF-8" }
    $text = [Text.Encoding]::UTF8.GetString($bytes)
    $crlf = [regex]::Matches($text, "\r\n").Count
    $lf = [regex]::Matches($text, "(?<!\r)\n").Count
    $cr = [regex]::Matches($text, "\r(?!\n)").Count
    if ($crlf -gt 0 -and ($lf -gt 0 -or $cr -gt 0)) { Add-LintError "$rel`: fim de linha misturado (CRLF: $crlf, LF: $lf, CR solto: $cr)" }
    elseif ($cr -gt 0) { Add-LintError "$rel`: CR solto ($cr)" }
    elseif ($Eol -eq 'CRLF' -and $lf -gt 0) { Add-LintError "$rel`: só LF, e -Eol CRLF exige CRLF" }
    elseif ($Eol -eq 'LF' -and $crlf -gt 0) { Add-LintError "$rel`: tem CRLF, e -Eol LF exige LF" }
    $s = Read-HostScript $f.FullName
    foreach ($pe in $s.ParseErrors) { Add-LintError "$rel`:$($pe.Extent.StartLineNumber): parser: $($pe.Message)" }
    if ($f.DirectoryName -eq $HostDir -and $STANDALONE -notcontains $f.Name) { $scripts += $s }
}
Write-Host ("Arquivos .ps1: {0} ({1} na pasta do host, {2} analisados como módulos)" -f $files.Count, $topFiles.Count, $scripts.Count)

# ---------- 3 e 4: duplicados ----------
$funcDefs = @{}
$varDefs = @{}
foreach ($s in $scripts) {
    foreach ($f in (Find-Top $s.Ast $TFunction)) {
        $k = $f.Name.ToLowerInvariant()
        if (-not $funcDefs.ContainsKey($k)) { $funcDefs[$k] = @() }
        $funcDefs[$k] += "$($s.Name):$($f.Extent.StartLineNumber)"
    }
    foreach ($a in (Find-Top $s.Ast $TAssign)) {
        $t = Get-AssignTarget $a
        if (-not $t) { continue }
        $n = Get-VarName $t
        if (-not $n) { continue }
        if (-not $varDefs.ContainsKey($n)) { $varDefs[$n] = @{} }
        $varDefs[$n][$s.Name] = $true
    }
}
foreach ($k in $funcDefs.Keys) { if ($funcDefs[$k].Count -gt 1) { Add-LintError "função $k definida mais de uma vez: $($funcDefs[$k] -join ', ')" } }
foreach ($k in $varDefs.Keys) {
    if ($varDefs[$k].Count -le 1) { continue }
    if ($ALLOW_DUP_VARS.ContainsKey($k)) { continue }
    Add-LintError "variável de topo `$$k atribuída em mais de um arquivo: $((@($varDefs[$k].Keys) | Sort-Object) -join ', ')"
}
Write-Host ("Funções: {0}; variáveis de topo: {1}" -f $funcDefs.Count, $varDefs.Count)

# ---------- 5 e 6: $PSCommandPath e cargas dentro de módulos ----------
foreach ($s in $scripts) {
    if ($s.Name -eq 'notch2.ps1') { continue }
    foreach ($v in @($s.Ast.FindAll({ param($n) $n -is $TVariable }, $true))) {
        $n = $v.VariablePath.UserPath
        if ($n -eq 'PSCommandPath' -or $n -eq 'MyInvocation') { Add-LintError "$($s.Name):$($v.Extent.StartLineNumber): `$$n só pode ser usado no notch2.ps1 (em módulo carregado com '.', aponta para o módulo)" }
    }
    foreach ($c in @($s.Ast.FindAll({ param($n) $n -is $TCommand -and $n.InvocationOperator -eq $TDot }, $true))) {
        $allowed = $ALLOW_LOAD_FROM_MODULE[$s.Name]
        if (-not ($allowed -and $c.Extent.Text.Contains($allowed))) { Add-LintError "$($s.Name):$($c.Extent.StartLineNumber): módulo carregando outro módulo ($($c.Extent.Text)); só o notch2.ps1 carrega" }
    }
}

# ---------- 10: valor de tabela que vira {} no JSON ----------
# No 5.1, um "if" sem "else" que não tem valor (condição falsa) vira {} no ConvertTo-Json, não null. Vale para
# "chave = $(if (...) { ... })" e também para "$x = if (...) { ... }" cujo $x entra direto como valor de uma tabela.
# Conserto: "$x = $null" antes e o "if" só atribui; ou "else { $null }"
function Test-IfWithoutElse($rhs) {
    $r = $rhs
    if ($r -is $TPipeline -and $r.PipelineElements.Count -eq 1 -and $r.PipelineElements[0] -is $TCommandExpr) { $r = $r.PipelineElements[0].Expression }
    if ($r -is $TParen) { $r = $r.Pipeline; if ($r -is $TPipeline -and $r.PipelineElements.Count -eq 1 -and $r.PipelineElements[0] -is $TCommandExpr) { $r = $r.PipelineElements[0].Expression } }
    if ($r -is $TSubExpr) { $st = @($r.SubExpression.Statements); if ($st.Count -eq 1) { $r = $st[0] } else { return $false } }
    if ($r -is $TPipeline -and $r.PipelineElements.Count -eq 1 -and $r.PipelineElements[0] -is $TCommandExpr) { $r = $r.PipelineElements[0].Expression }
    ($r -is $TIf) -and (-not $r.ElseClause)
}
foreach ($s in $scripts) {
    $noElseVars = @{}   # variável -> linha da atribuição "$x = if (...) { ... }" sem else (escopo: o arquivo)
    foreach ($a in @($s.Ast.FindAll({ param($n) $n -is $TAssign }, $true))) {
        $t = Get-AssignTarget $a
        if ($t -and $a.Operator -eq 'Equals' -and (Test-IfWithoutElse $a.Right)) { $n = Get-VarName $t; if ($n) { $noElseVars[$n] = $a.Extent.StartLineNumber } }
    }
    foreach ($h in @($s.Ast.FindAll({ param($n) $n -is $THash }, $true))) {
        foreach ($kv in $h.KeyValuePairs) {
            $key = $kv.Item1.Extent.Text
            $val = $kv.Item2
            $inner = $val
            if ($inner -is $TPipeline -and $inner.PipelineElements.Count -eq 1 -and $inner.PipelineElements[0] -is $TCommandExpr) { $inner = $inner.PipelineElements[0].Expression }
            if (Test-IfWithoutElse $val) {
                Add-LintError "$($s.Name):$($val.Extent.StartLineNumber): chave '$key' recebe um 'if' sem 'else': com a condição falsa vira {} no JSON (use uma variável `$null antes ou 'else { `$null }')"
            }
            elseif ($inner -is $TVariable) {
                $n = Get-VarName $inner
                if ($n -and $noElseVars.ContainsKey($n)) { Add-LintError "$($s.Name):$($inner.Extent.StartLineNumber): chave '$key' recebe `$$n, atribuída por um 'if' sem 'else' na linha $($noElseVars[$n]): sem valor vira {} no JSON (comece com `$$n = `$null)" }
            }
        }
    }
}

# ---------- 7, 8, 9: ordem de carga, módulos soltos, Add-Type ----------
$result = Test-LoadOrder $HostDir $scripts $true
foreach ($p in $result.Problems) { Add-LintError "ordem de carga: $p" }
foreach ($s in $scripts) {
    if ($s.Name -eq 'notch2.ps1' -or $NOT_MODULES -contains $s.Name) { continue }
    if ($result.Loaded -notcontains $s.Name) { Add-LintError "$($s.Name): módulo que ninguém carrega" }
}
Write-Host ''
Write-Host 'Ordem de carga:'
$result.Order | ForEach-Object { Write-Host "  $_" }
Write-Host ''
Write-Host 'Add-Type, na ordem em que rodam na carga:'
$n = 0
foreach ($a in $result.AddTypes) { $n++; Write-Host ('  {0,2}. {1,-18} {2}' -f $n, $a.File, $a.Summary) }

if ($Base) {
    $baseHost = Join-Path (Export-BaseHost $Base) 'notch2\host'
    $baseScripts = @(Get-ChildItem $baseHost -Filter *.ps1 -File | ForEach-Object { Read-HostScript $_.FullName })
    $baseResult = Test-LoadOrder $baseHost $baseScripts $false
    $now = @($result.AddTypes | ForEach-Object { $_.Summary })
    $then = @($baseResult.AddTypes | ForEach-Object { $_.Summary })
    $same = ($now.Count -eq $then.Count)
    if ($same) { for ($i = 0; $i -lt $now.Count; $i++) { if ($now[$i] -ne $then[$i]) { $same = $false; Add-LintError "Add-Type #$($i + 1) difere do commit ${Base}:`n    agora:  $($now[$i])`n    antes:  $($then[$i])"; break } } }
    else { Add-LintError "Add-Type: $($now.Count) agora contra $($then.Count) no commit $Base" }
    Write-Host ''
    Write-Host ("Sequência de Add-Type {0} a do commit {1} ({2} itens)" -f $(if ($same) { 'IGUAL' } else { 'DIFERENTE d' }), $Base, $now.Count)
    Remove-Item (Split-Path (Split-Path $baseHost -Parent) -Parent) -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ''
if ($errors.Count) {
    Write-Host "LINT FALHOU ($($errors.Count) erro(s)):" -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    exit 1
}
Write-Host 'LINT OK' -ForegroundColor Green
exit 0
