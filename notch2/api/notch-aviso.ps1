# Aviso vindo de script: mostra um aviso no Notch 2.0 (build terminou, merge feito, backup falhou).
# Uso:    powershell -NoProfile -ExecutionPolicy Bypass -File notch-aviso.ps1 <titulo> [<texto>] [-Tipo ok|erro|info] [-Origem npm] [-Estrito]
#         (dentro do PowerShell, 5.1 ou 7: & notch-aviso.ps1 'Build terminou' -Tipo ok). Sem versão .cmd de propósito: o cmd interpretaria & e aspas do título
# Titulo: até 60 caracteres; Texto: até 160 (o que passa é cortado). Texto puro, uma linha: sem link, sem botão
# Tipo:   info (padrão, sem som), ok (som de pronto) ou erro (som de atenção); outro valor vale info
# Origem: quem avisa (letras minúsculas, números e "-", até 24; padrão "script"). Aparece na primeira linha: "Script · npm". Nomes como claude, notch e windows não aparecem
# Saída:  sempre 0, para o aviso nunca quebrar um build; o motivo de não ter avisado vai para o stderr
#         Com -Estrito: 0 = avisou · 1 = recusado (desligada, valor, limite...) ou sem título · 2 = o notch não respondeu em 2 s
# A API local precisa estar ligada (Ajustes › Sobre). Em jogo, chamada, silêncio ou Modo fino o aviso vai só para o sino. Contrato: CONTRATOS.md §3.1
# Só .NET, sem cmdlet de módulo e sem mexer no PSModulePath: roda também dentro da sessão aberta do PowerShell e a partir do PowerShell 7
param(
    [string]$Titulo,
    [string]$Texto,
    [string]$Tipo = 'info',
    [string]$Origem = 'script',
    [switch]$Estrito
)
$ErrorActionPreference = 'Stop'

$WAIT_S = 2   # quanto espera a resposta do notch

# Uma linha só, até $max caracteres, sem partir emoji
function Limit-NoticeText([string]$value, [int]$max) {
    $clean = [regex]::Replace($value, '\s+', ' ').Trim()
    if ($clean.Length -le $max) { return $clean }
    if ([char]::IsHighSurrogate($clean[$max - 1])) { $max-- }
    $clean.Substring(0, $max)
}

# Texto -> literal JSON só com ASCII (o resto vira \uXXXX)
function ConvertTo-JsonText([string]$value) {
    $sb = [Text.StringBuilder]::new('"')
    foreach ($c in $value.ToCharArray()) {
        $code = [int]$c
        if ($code -lt 0x20 -or $code -gt 0x7E -or $c -eq '"' -or $c -eq '\') { [void]$sb.Append('\u').Append($code.ToString('x4')) } else { [void]$sb.Append($c) }
    }
    $sb.Append('"').ToString()
}

# O notch está de pé? Batimento com menos de 15 s ou, na pasta de dados padrão, a trava de instância única dele (igual ao notch-acao.ps1)
function Test-NotchAlive([string]$heartbeat) {
    if ([IO.File]::Exists($heartbeat) -and (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($heartbeat)).TotalSeconds -le 15)) { return $true }
    if ($env:NOTCH_DATA_DIR) { return $false }
    $mutex = $null
    try { return [Threading.Mutex]::TryOpenExisting('Local\gustavo-notch2', [ref]$mutex) } catch { return $false } finally { if ($mutex) { $mutex.Dispose() } }
}

# Manda o aviso. Devolve @{ code; why } (why = motivo, sem acento: o stderr pode ir para qualquer terminal)
function Send-Notice {
    $title = Limit-NoticeText $Titulo 60
    if (-not $title) { return @{ code = 1; why = 'falta dizer o que avisar' } }
    $kind = $Tipo.ToLowerInvariant()
    if ('info', 'ok', 'erro' -cnotcontains $kind) { $kind = 'info' }
    $origin = if ($Origem -cmatch '^[a-z0-9-]{1,24}\z') { $Origem } else { 'script' }

    $data = $env:NOTCH_DATA_DIR
    if (-not $data) { $data = [IO.Path]::Combine($(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [IO.Path]::GetTempPath() }), 'gustavo-notch') }
    $requests = [IO.Path]::Combine($data, 'api', 'pedidos')
    $closed = @{ code = 2; why = 'notch fechado ou sem resposta' }
    if (-not (Test-NotchAlive ([IO.Path]::Combine($data, 'notch2.vivo'))) -or -not [IO.Directory]::Exists($requests)) { return $closed }

    $id = [guid]::NewGuid().ToString('N')
    $json = '{"formato":1,"acao":"notice.show","valor":{"titulo":' + (ConvertTo-JsonText $title) + ',"texto":' + (ConvertTo-JsonText (Limit-NoticeText $Texto 160)) + ',"tipo":"' + $kind + '"},"origem":"' + $origin + '"}'
    $tmp = [IO.Path]::Combine($requests, "$id.tmp")
    $final = [IO.Path]::Combine($requests, "$id.json")
    $answer = [IO.Path]::Combine($data, 'api', 'respostas', "$id.json")
    try {
        [IO.File]::WriteAllText($tmp, $json, [Text.UTF8Encoding]::new($false))
        [IO.File]::Move($tmp, $final)   # o notch só enxerga o arquivo inteiro
    } catch {
        try { [IO.File]::Delete($tmp) } catch {}
        return @{ code = 2; why = 'nao deu para gravar o pedido' }
    }

    $sw = [Diagnostics.Stopwatch]::StartNew()
    $reply = ''
    while (-not $reply -and $sw.Elapsed.TotalSeconds -lt $WAIT_S) {
        [Threading.Thread]::Sleep(50)
        if ([IO.File]::Exists($answer)) { try { $reply = [IO.File]::ReadAllText($answer) } catch { $reply = '' } }
    }
    try { [IO.File]::Delete($answer) } catch {}
    if (-not $reply) {
        try { [IO.File]::Delete($final) } catch {}   # ninguém atendeu: não pode aparecer tarde
        return $closed
    }
    if ($reply -cmatch '"ok":true') { return @{ code = 0; why = '' } }
    @{ code = 1; why = 'recusado (' + $(if ($reply -cmatch '"erro":"([a-z]{1,12})"') { $Matches[1] } else { 'falhou' }) + ')' }
}

try { $result = Send-Notice } catch { $result = @{ code = 2; why = 'erro (' + $_.Exception.GetType().Name + ')' } }
if ($result.why) { [Console]::Error.WriteLine('notch-aviso: ' + $result.why) }
exit $(if ($Estrito) { $result.code } else { 0 })
