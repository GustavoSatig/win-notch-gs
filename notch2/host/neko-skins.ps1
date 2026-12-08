# ---------- PACOTES DO NEKO ----------
# Bichos e enfeites importados: arquivos .json na pasta neko\ da pasta de dados (NOTCH_DATA_DIR vale).
# Um arquivo = um bicho ({"format":1,"id":...}) ou um enfeite ({"format":1,"slot":...}): tem "slot" = enfeite, senão bicho.
# O host só confere quantidade, tamanho e se é JSON; quem valida as formas é a interface (parseSkin/parseAccessory em ui/src/lib/neko-skin.ts).
# O JSON sai regravado pelo JavaScriptSerializer (JSON estrito): texto cru do arquivo nunca vai direto para a interface.
# Mensagens: host -> UI 'nekoSkins' { skins: { file; data }[]; accessories: { file; data }[]; errors: { file; message }[] }
#            UI -> host 'nekoSkins' (pedir ou recarregar) e 'nekoSkinsFolder' (cria a pasta e abre no Explorer)
# Carregado pelo notch2.ps1 ($DATA, $win, $script:core, Write-NotchLog e Notch2.FolderWatch já existem).
$NEKO_SKINS_DIR       = Join-Path $DATA 'neko'
$NEKO_SKINS_MAX_FILES = 32       # arquivos lidos por vez (em ordem de nome)
$NEKO_SKINS_MAX_BYTES = 64KB     # arquivo maior que isso é ignorado com aviso

$script:nekoSkinsWatch = $null

# Lê a pasta e devolve o texto JSON da mensagem 'nekoSkins' (função pura sobre a pasta: os testes chamam direto)
function Get-NekoSkinsJson([string]$Dir = $NEKO_SKINS_DIR) {
    Add-Type -AssemblyName System.Web.Extensions   # do .NET (assinado); carregado só quando lê
    $serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $serializer.MaxJsonLength = 16MB
    $serializer.RecursionLimit = 32
    $skins = New-Object System.Collections.Generic.List[object]
    $accessories = New-Object System.Collections.Generic.List[object]
    $errors = New-Object System.Collections.Generic.List[object]
    $addError = { param($file, $message) $errors.Add(@{ file = $file; message = $message }) }
    if ([IO.Directory]::Exists($Dir)) {
        $files = @([IO.Directory]::GetFiles($Dir, '*.json') | Where-Object { [IO.Path]::GetExtension($_) -eq '.json' } | Sort-Object { [IO.Path]::GetFileName($_).ToLowerInvariant() })
        $read = 0
        foreach ($f in $files) {
            $name = [IO.Path]::GetFileName($f)
            if ($read -ge $NEKO_SKINS_MAX_FILES) { & $addError $name "ignorado: só os $NEKO_SKINS_MAX_FILES primeiros arquivos são lidos"; continue }
            $read++
            try {
                $info = New-Object IO.FileInfo $f
                if ($info.Length -gt $NEKO_SKINS_MAX_BYTES) { & $addError $name ('ignorado: arquivo com mais de {0} KB' -f ($NEKO_SKINS_MAX_BYTES / 1KB)); continue }
                $text = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8)
                try { $obj = $serializer.DeserializeObject($text) } catch { & $addError $name 'não é um JSON válido'; continue }
                if ($obj -isnot [System.Collections.Generic.Dictionary[string, object]]) { & $addError $name 'não é um bicho nem um enfeite (esperado um objeto { ... })'; continue }
                $item = @{ file = $name; data = $obj }
                if ($obj.ContainsKey('slot')) { $accessories.Add($item) } else { $skins.Add($item) }
            } catch { & $addError $name 'não deu para ler o arquivo'; Write-NotchLog "Neko ($name): $_" }
        }
    }
    $serializer.Serialize(@{ type = 'nekoSkins'; skins = $skins.ToArray(); accessories = $accessories.ToArray(); errors = $errors.ToArray() })
}

# Manda a leitura da pasta para a interface
function Send-NekoSkins {
    try {
        $json = Get-NekoSkinsJson
        if ($script:core) { $script:core.PostWebMessageAsJson($json) }
    } catch { Write-NotchLog "Neko (pacotes): $_" }
}

# Cria a pasta neko\, (re)liga a vigia e manda a leitura (chamado no 'ready' e no "Recarregar": a vigia volta mesmo se a pasta foi apagada)
function Start-NekoSkinsWatch {
    try {
        New-Item -ItemType Directory -Force -Path $NEKO_SKINS_DIR | Out-Null
        Stop-NekoSkinsWatch
        $script:nekoSkinsWatch = New-Object Notch2.FolderWatch($NEKO_SKINS_DIR, '*.json', $false, $win.Dispatcher, [Action]{ Send-NekoSkins })
    } catch { Write-NotchLog "Neko (vigia): $_" }
    Send-NekoSkins
}

# Para a vigia (chamado no Closed da janela)
function Stop-NekoSkinsWatch {
    if ($script:nekoSkinsWatch) { try { $script:nekoSkinsWatch.Dispose() } catch {}; $script:nekoSkinsWatch = $null }
}

# Cria a pasta neko\, liga a vigia e abre a pasta no Explorer
function Open-NekoSkinsFolder {
    Start-NekoSkinsWatch
    try {
        [void](Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$NEKO_SKINS_DIR`"")
    } catch { Write-NotchLog "Neko (abrir pasta): $_" }
}

# Mensagens da interface: nekoSkins (relê e manda) | nekoSkinsFolder (cria e abre a pasta)
function Invoke-NekoSkinsAction($msg) {
    switch ($msg.type) {
        'nekoSkins'       { Start-NekoSkinsWatch }
        'nekoSkinsFolder' { Open-NekoSkinsFolder }
    }
}
