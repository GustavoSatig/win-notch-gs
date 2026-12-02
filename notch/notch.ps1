# Notch do note (v0.6) - central de controle no topo da tela (PowerShell + WPF, so componentes assinados)
# Fechado: capinhas do que toca + hora + status do Claude Code
# Alerta: quando uma sessao do Claude pede algo ou termina, o notch cresce sozinho e avisa
# Aberto: abas Agora (midia + Claude) | Controles (brilho, volume, Wi-Fi, Bluetooth, atalhos) | Sistema (CPU, RAM, GPU, bateria)
# Fechar: botao direito no notch
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch.ps1
# Log de erros: %LOCALAPPDATA%\gustavo-notch\notch.log

if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    Write-Host "Modo restrito: $($ExecutionContext.SessionState.LanguageMode). O notch precisa de FullLanguage." -ForegroundColor Red
    exit 1
}

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing, Microsoft.VisualBasic, System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
$null = [Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType = WindowsRuntime]
$null = [Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime]

# ---------- CONFIG ----------
$INTERVALO_MS     = 1000  # relogio do notch (1 s)
$DADOS_A_CADA     = 2     # midia/Claude/sistema atualizam a cada N ticks
$ALT_FECHADA      = 30
$LARG_ABERTA      = 400
$LARG_BARRA       = 210
$ANIM_MS          = 320
$ATRASO_ABRIR_MS  = 180
$ATRASO_FECHAR_MS = 350
$MAX_MIDIAS       = 3
$ALERTA_SEGUNDOS  = 7       # quanto tempo o aviso do Claude fica aberto
$ALERTA_NO_JOGO   = $false  # avisos do Claude durante o Modo Jogo

# Pastas
$RAIZ         = Split-Path $PSScriptRoot -Parent          # pasta note-setup
$PASTA        = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$PASTA_CLAUDE = Join-Path $PASTA 'claude'
$LOG          = Join-Path $PASTA 'notch.log'
New-Item -ItemType Directory -Force -Path $PASTA_CLAUDE | Out-Null
function Log($msg) { try { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Add-Content -Path $LOG } catch {} }

# Icones (Segoe Fluent Icons)
$I = @{
    Anterior = [char]0xE892; Play = [char]0xE768; Pause = [char]0xE769; Proxima = [char]0xE893
    Brilho = [char]0xE706; Volume = [char]0xE767; Mudo = [char]0xE74F; Menos = [char]0xE738; Mais = [char]0xE710
    Wifi = [char]0xE701; Bluetooth = [char]0xE702; Jogo = [char]0xE7FC; Config = [char]0xE713
    Tarefas = [char]0xE9D9; Captura = [char]0xE722; Bloquear = [char]0xE72E; Raio = [char]0xE945; Pasta = [char]0xE8B7
    Office = [char]0xE708; Balance = [char]0xE9E9
}

# Cores
$conv = New-Object System.Windows.Media.BrushConverter
function Pincel($hex) { $conv.ConvertFromString($hex) }
$COR_TEXTO  = '#EDEDF2'
$COR_SUAVE  = '#8E8E9C'
$COR_CARTAO = '#24242D'    # fundo de botoes/blocos
$COR_ATIVO  = '#7C5CFF'    # destaque (roxo)
$COR_CLAUDE = '#D97757'
$COR_ESTADO = @{ esperando = '#F87171'; trabalhando = '#FBBF24'; pronto = '#34D399' }
$TXT_ESTADO = @{ esperando = 'esperando voce'; trabalhando = 'trabalhando...'; pronto = 'pronto' }
$PRIORIDADE = @{ esperando = 3; trabalhando = 2; pronto = 1 }

# ---------- LAYOUT BASE (XAML) ----------
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        Topmost="True" ShowInTaskbar="False" ShowActivated="False" Focusable="False"
        ResizeMode="NoResize" Width="$($LARG_ABERTA + 60)" Height="520">
  <Window.Resources>
    <Style TargetType="TextBlock"><Setter Property="FontFamily" Value="Segoe UI Variable Display"/></Style>
  </Window.Resources>
  <Grid VerticalAlignment="Top" HorizontalAlignment="Center" Margin="0,6,0,24">
    <Border x:Name="Pilula" CornerRadius="15" Width="130" Height="$ALT_FECHADA" BorderThickness="1" ClipToBounds="True">
      <Border.Background>
        <LinearGradientBrush StartPoint="0,0" EndPoint="0,1">
          <GradientStop Color="#1F1F27" Offset="0"/>
          <GradientStop Color="#141419" Offset="1"/>
        </LinearGradientBrush>
      </Border.Background>
      <Border.BorderBrush>
        <LinearGradientBrush StartPoint="0,0" EndPoint="1,1">
          <GradientStop Color="#55556A" Offset="0"/>
          <GradientStop Color="#2A2A34" Offset="0.5"/>
          <GradientStop Color="#4A3F66" Offset="1"/>
        </LinearGradientBrush>
      </Border.BorderBrush>
      <Border.Effect><DropShadowEffect BlurRadius="18" ShadowDepth="3" Opacity="0.5" Color="#000000"/></Border.Effect>
      <Grid>
        <StackPanel x:Name="Compacto" Orientation="Horizontal" HorizontalAlignment="Center" VerticalAlignment="Top" Height="28">
          <StackPanel x:Name="MiniCapas" Orientation="Horizontal" VerticalAlignment="Center"/>
          <TextBlock x:Name="Hora" Text="--:--" Foreground="$COR_TEXTO" FontSize="12.5" VerticalAlignment="Center"/>
          <StackPanel x:Name="ClaudeMini" Orientation="Horizontal" VerticalAlignment="Center" Margin="10,0,0,0" Visibility="Collapsed">
            <TextBlock Text="&#x2733;" Foreground="$COR_CLAUDE" FontSize="12" VerticalAlignment="Center"/>
            <Ellipse x:Name="ClaudePonto" Width="7" Height="7" Margin="5,0,0,0" VerticalAlignment="Center" Fill="#34D399"/>
          </StackPanel>
          <TextBlock x:Name="JogoMini" Text="$($I.Jogo)" FontFamily="Segoe Fluent Icons" Foreground="$COR_ATIVO" FontSize="13"
                     Margin="10,0,0,0" VerticalAlignment="Center" Visibility="Collapsed"/>
        </StackPanel>

        <!-- Aviso do Claude (mini agente): aparece sozinho e some depois de alguns segundos -->
        <Grid x:Name="Alerta" Visibility="Collapsed" Margin="16,0" VerticalAlignment="Center">
          <Grid.ColumnDefinitions><ColumnDefinition Width="34"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
          <TextBlock x:Name="AlertaIcone" Text="&#x2733;" FontSize="22" Foreground="$COR_CLAUDE" VerticalAlignment="Center"/>
          <StackPanel Grid.Column="1" VerticalAlignment="Center">
            <TextBlock x:Name="AlertaTitulo" Foreground="$COR_TEXTO" FontSize="13" FontWeight="SemiBold" TextTrimming="CharacterEllipsis"/>
            <TextBlock x:Name="AlertaTexto" Foreground="$COR_SUAVE" FontSize="11.5" TextTrimming="CharacterEllipsis" TextWrapping="Wrap" MaxHeight="32"/>
          </StackPanel>
        </Grid>

        <StackPanel x:Name="Expandido" Margin="16,36,16,0" Opacity="0" VerticalAlignment="Top">
          <StackPanel x:Name="Abas" Orientation="Horizontal" HorizontalAlignment="Center" Margin="0,0,0,12"/>
          <StackPanel x:Name="PainelAgora">
            <StackPanel x:Name="ListaMidia"/>
            <StackPanel x:Name="ListaClaude"/>
            <TextBlock x:Name="AgoraVazio" Text="Nada tocando agora" Foreground="$COR_SUAVE" FontSize="12"
                       HorizontalAlignment="Center" Margin="0,4,0,10"/>
          </StackPanel>
          <StackPanel x:Name="PainelControles" Visibility="Collapsed"/>
          <StackPanel x:Name="PainelSistema" Visibility="Collapsed"/>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
"@

$janela = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
if (-not $janela) { Write-Host 'Erro ao montar a interface (XAML).' -ForegroundColor Red; exit 1 }
$el = @{}
'Pilula','Compacto','MiniCapas','Hora','ClaudeMini','ClaudePonto','JogoMini','Expandido','Abas',
'PainelAgora','ListaMidia','ListaClaude','AgoraVazio','PainelControles','PainelSistema',
'Alerta','AlertaIcone','AlertaTitulo','AlertaTexto' |
    ForEach-Object { $el[$_] = $janela.FindName($_) }

$area = [System.Windows.SystemParameters]::WorkArea
$janela.Left = $area.Left + ($area.Width - $janela.Width) / 2
$janela.Top  = 0

# ---------- HELPERS DE INTERFACE ----------
function Texto($t, $tam, $cor, $peso = 'Normal') {
    $tb = New-Object System.Windows.Controls.TextBlock
    $tb.Text = $t; $tb.FontSize = $tam; $tb.Foreground = (Pincel $cor); $tb.FontWeight = $peso
    $tb.TextTrimming = 'CharacterEllipsis'; $tb.VerticalAlignment = 'Center'
    $tb
}
function Icone($glifo, $tam, $cor) {
    $tb = Texto $glifo $tam $cor
    $tb.FontFamily = 'Segoe Fluent Icons'
    $tb
}
# Grid com colunas: numero = px fixo, '*' = resto, 'a' = automatico
function Grade($colunas) {
    $g = New-Object System.Windows.Controls.Grid
    foreach ($c in $colunas) {
        $cd = New-Object System.Windows.Controls.ColumnDefinition
        $cd.Width = if ($c -eq '*') { New-Object System.Windows.GridLength(1, 'Star') } elseif ($c -eq 'a') { [System.Windows.GridLength]::Auto } else { New-Object System.Windows.GridLength($c) }
        $g.ColumnDefinitions.Add($cd)
    }
    $g
}
function Por($g, $filho, $coluna) { [System.Windows.Controls.Grid]::SetColumn($filho, $coluna); [void]$g.Children.Add($filho) }

# Bloco clicavel arredondado; Tag = nome da acao (tratada em Executar-Acao)
function Cartao($acao, $conteudo, $raio = 12) {
    $b = New-Object System.Windows.Controls.Border
    $b.Background = Pincel $COR_CARTAO; $b.CornerRadius = $raio; $b.Cursor = 'Hand'; $b.Tag = $acao
    $b.Child = $conteudo
    $b.Add_MouseLeftButtonUp($cliqueAcao)
    $b.Add_MouseEnter({ param($s) if ($s.Tag -notlike 'liga:*' -or -not $s.Tag.EndsWith('1')) { $s.Opacity = 0.85 } })
    $b.Add_MouseLeave({ param($s) $s.Opacity = 1 })
    $b
}

# Barra de progresso: devolve @{ Linha; Barra; Valor; Fundo }
function Barra($rotulo, $clicavel = $null) {
    $g = Grade @(54, '*', 56)
    $g.Margin = '0,5'
    Por $g (Texto $rotulo 11.5 $COR_SUAVE) 0
    $fundo = New-Object System.Windows.Controls.Border
    $fundo.Height = 6; $fundo.Width = $LARG_BARRA; $fundo.HorizontalAlignment = 'Left'; $fundo.Background = Pincel '#2A2A34'; $fundo.CornerRadius = 3
    $barra = New-Object System.Windows.Controls.Border
    $barra.HorizontalAlignment = 'Left'; $barra.Width = 0; $barra.CornerRadius = 3; $barra.Background = Pincel '#34D399'
    $fundo.Child = $barra
    if ($clicavel) { $fundo.Height = 10; $fundo.CornerRadius = 5; $barra.CornerRadius = 5; $fundo.Cursor = 'Hand'; $fundo.Tag = $clicavel; $fundo.Add_MouseLeftButtonUp($cliqueBarra) }
    Por $g $fundo 1
    $valor = Texto '--' 11.5 $COR_TEXTO
    $valor.HorizontalAlignment = 'Right'
    Por $g $valor 2
    @{ Linha = $g; Barra = $barra; Valor = $valor; Fundo = $fundo }
}
function Definir-Barra($b, $pct, $texto, $cor = $null) {
    $pct = [math]::Max(0, [math]::Min(100, $pct))
    $b.Barra.Width = $b.Fundo.Width * $pct / 100
    $b.Valor.Text = $texto
    $b.Barra.Background = if ($cor) { Pincel $cor } else { Cor-Uso $pct }
}
function Cor-Uso($pct) { if ($pct -lt 60) { Pincel '#34D399' } elseif ($pct -lt 85) { Pincel '#FBBF24' } else { Pincel '#F87171' } }

# ---------- ICONE DO APP (no lugar da capa quando ela nao vem) ----------
$cacheIcones = @{}
function Icone-App($idApp) {
    if ($cacheIcones.ContainsKey($idApp)) { return $cacheIcones[$idApp] }
    $img = $null
    try {
        # Nome do processo a partir do id da sessao (ex.: Spotify.exe -> spotify, Opera GX -> opera)
        $nome = switch -Regex ($idApp) { 'spotify' { 'spotify' } 'opera' { 'opera' } 'chrome' { 'chrome' } 'msedge' { 'msedge' } 'firefox' { 'firefox' } 'discord' { 'discord' } default { ($idApp -replace '\.exe$', '') } }
        $proc = Get-Process -Name $nome -ErrorAction SilentlyContinue | Where-Object Path | Select-Object -First 1
        if ($proc) {
            $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($proc.Path)
            $img = [System.Windows.Interop.Imaging]::CreateBitmapSourceFromHIcon($ico.Handle, [System.Windows.Int32Rect]::Empty, [System.Windows.Media.Imaging.BitmapSizeOptions]::FromEmptyOptions())
            $img.Freeze()
        }
    } catch { Log "Icone do app ($idApp): $_" }
    $cacheIcones[$idApp] = $img
    $img
}

# Quadradinho da midia: capa (preenche) ou icone do app centralizado num fundo escuro
function Capa($m, $tam, $raio) {
    $b = New-Object System.Windows.Controls.Border
    $b.Width = $tam; $b.Height = $tam; $b.CornerRadius = $raio; $b.VerticalAlignment = 'Center'
    if ($m.Capa) {
        $p = New-Object System.Windows.Media.ImageBrush $m.Capa
        $p.Stretch = 'UniformToFill'
        $b.Background = $p
    } else {
        $b.Background = Pincel '#2C2C36'
        $ico = Icone-App $m.IdApp
        if ($ico) {
            $im = New-Object System.Windows.Controls.Image
            $im.Source = $ico; $im.Width = $tam * 0.62; $im.Height = $tam * 0.62
            $b.Child = $im
        } else {
            $b.Child = (Icone $I.Volume ($tam * 0.45) $COR_SUAVE)
            $b.Child.HorizontalAlignment = 'Center'
        }
    }
    $b
}

# ---------- MIDIA ----------
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
# Espera uma operacao assincrona do Windows (max 1,5 s) e devolve o resultado
function Aguardar($operacao, [Type]$tipo) {
    $tarefa = $asTask.MakeGenericMethod($tipo).Invoke($null, @($operacao))
    [void]$tarefa.Wait(1500)
    $tarefa.Result
}

$gerenciador = $null
try {
    $gerenciador = Aguardar ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) `
                            ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { Log "Midia indisponivel: $_" }

# Capa do album: tenta 2 jeitos de ler; registra no log se falhar
$cacheCapas = @{}
function Ler-Capa($props, $chave) {
    if ($cacheCapas.ContainsKey($chave)) { return $cacheCapas[$chave] }
    $img = $null
    $bytes = $null
    if ($props.Thumbnail) {
        try {
            $fluxo = Aguardar ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            try {
                # Jeito 1: DataReader do Windows
                $tamanho = [uint32]$fluxo.Size
                $leitor = [Windows.Storage.Streams.DataReader]::new($fluxo.GetInputStreamAt(0))
                [void](Aguardar ($leitor.LoadAsync($tamanho)) ([uint32]))
                $bytes = New-Object byte[] $tamanho
                $leitor.ReadBytes($bytes)
            } catch {
                Log "Capa jeito 1 ($chave): $($_.Exception.InnerException.Message) | $_"
                # Jeito 2: converte para Stream do .NET
                $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead([Windows.Storage.Streams.IInputStream]$fluxo)
                $mem = New-Object System.IO.MemoryStream
                $net.CopyTo($mem)
                $bytes = $mem.ToArray()
            }
            if ($bytes -and $bytes.Length -gt 0) {
                $img = New-Object System.Windows.Media.Imaging.BitmapImage
                $img.BeginInit(); $img.CacheOption = 'OnLoad'; $img.DecodePixelWidth = 96
                $img.StreamSource = New-Object System.IO.MemoryStream(, $bytes); $img.EndInit(); $img.Freeze()
            }
        } catch { Log "Capa ($chave): $($_.Exception.InnerException.Message) | $_"; $img = $null }
    }
    if ($cacheCapas.Count -gt 30) { $cacheCapas.Clear() }
    $cacheCapas[$chave] = $img
    $img
}

$midias = @()   # midias exibidas agora (os botoes usam o indice)
function Ler-Midias {
    $lista = @()
    if (-not $gerenciador) { return $lista }
    try {
        foreach ($s in $gerenciador.GetSessions()) {
            $props = Aguardar ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            if (-not $props -or -not $props.Title) { continue }
            $id = $s.SourceAppUserModelId
            $app = switch -Regex ($id) { 'spotify' { 'Spotify' } 'opera' { 'Opera' } 'chrome' { 'Chrome' } 'msedge' { 'Edge' } 'firefox' { 'Firefox' } 'discord' { 'Discord' } default { ($id -split '[\\!.]')[0] } }
            $lista += [pscustomobject]@{
                Sessao = $s; IdApp = $id; App = $app
                Titulo = $props.Title; Artista = $props.Artist
                Tocando = ([int]$s.GetPlaybackInfo().PlaybackStatus -eq 4)   # 4 = tocando
                Capa = Ler-Capa $props "$id|$($props.Title)"
            }
        }
    } catch { Log "Ler midias: $_" }
    @($lista | Sort-Object -Property @{ Expression = 'Tocando'; Descending = $true } | Select-Object -First $MAX_MIDIAS)
}

function Linha-Midia($m, $indice) {
    $g = Grade @(48, '*', 'a')
    $g.Margin = '0,0,0,10'
    Por $g (Capa $m 42 10) 0
    $info = New-Object System.Windows.Controls.StackPanel
    $info.VerticalAlignment = 'Center'; $info.Margin = '10,0,6,0'
    [void]$info.Children.Add((Texto $m.Titulo 13 $COR_TEXTO 'SemiBold'))
    $sub = if ($m.Artista) { "$($m.Artista) · $($m.App)" } else { $m.App }
    [void]$info.Children.Add((Texto $sub 11.5 $COR_SUAVE))
    Por $g $info 1
    $ctrl = New-Object System.Windows.Controls.StackPanel
    $ctrl.Orientation = 'Horizontal'
    foreach ($par in @(@('anterior', $I.Anterior, 13), @('playpause', $(if ($m.Tocando) { $I.Pause } else { $I.Play }), 16), @('proxima', $I.Proxima, 13))) {
        $ic = Icone $par[1] $par[2] '#D1D1DB'
        $ic.Margin = '7,0'; $ic.Cursor = 'Hand'; $ic.Tag = "midia:$($par[0]):$indice"
        $ic.Add_MouseLeftButtonUp($cliqueAcao)
        [void]$ctrl.Children.Add($ic)
    }
    Por $g $ctrl 2
    $g
}

# ---------- CLAUDE CODE ----------
# claude\hook.js grava um .json por sessao: estado (trabalhando|esperando|pronto) + projeto
function Ler-Claude {
    $agora = Get-Date
    $lista = @()
    foreach ($f in Get-ChildItem -Path $PASTA_CLAUDE -Filter '*.json' -ErrorAction SilentlyContinue) {
        try { $d = Get-Content $f.FullName -Raw | ConvertFrom-Json } catch { continue }
        $min = ($agora - [datetime]$d.atualizado).TotalMinutes
        if ($min -gt 360) { Remove-Item $f.FullName -ErrorAction SilentlyContinue; continue }
        if ($d.estado -eq 'pronto' -and $min -gt 15) { continue }
        $d | Add-Member -NotePropertyName id -NotePropertyValue $f.BaseName -Force   # id = nome do arquivo (sessao)
        $lista += $d
    }
    @($lista | Sort-Object { $PRIORIDADE[$_.estado] } -Descending)
}
function Linha-Claude($c) {
    $g = Grade @(16, '*', 'a')
    $g.Margin = '4,2,0,8'
    $p = New-Object System.Windows.Shapes.Ellipse
    $p.Width = 8; $p.Height = 8; $p.Fill = Pincel $COR_ESTADO[$c.estado]
    Por $g $p 0
    $nome = if ($c.projeto) { $c.projeto } else { 'Claude Code' }
    Por $g (Texto "$([char]0x2733)  $nome" 12.5 $COR_TEXTO) 1
    Por $g (Texto $TXT_ESTADO[$c.estado] 11.5 $COR_ESTADO[$c.estado]) 2
    $g
}

# ---------- CONTROLES DO NOTE ----------
# Volume: teclas de midia do Windows (cada toque = 2%)
$shell = New-Object -ComObject WScript.Shell
function Volume($tipo) {
    $tecla = switch ($tipo) { 'menos' { [char]174 } 'mais' { [char]175 } 'mudo' { [char]173 } }
    $vezes = if ($tipo -eq 'mudo') { 1 } else { 3 }
    1..$vezes | ForEach-Object { $shell.SendKeys([string]$tecla) }
}

# Brilho da tela do note (WMI)
function Ler-Brilho { try { (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch { $null } }
function Definir-Brilho($pct) {
    try {
        Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop |
            Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$pct } | Out-Null
    } catch { Log "Brilho: $_" }
}

# Wi-Fi e Bluetooth (radios do Windows)
$radios = @{}
try {
    [void](Aguardar ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
    $todos = Aguardar ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    foreach ($r in $todos) {
        if ($r.Kind -eq 'WiFi' -and -not $radios.Wifi) { $radios.Wifi = $r }
        if ($r.Kind -eq 'Bluetooth' -and -not $radios.Bluetooth) { $radios.Bluetooth = $r }
    }
} catch { Log "Radios: $_" }
function Radio-Ligado($nome) { $radios[$nome] -and ($radios[$nome].State -eq 'On') }
function Alternar-Radio($nome) {
    $r = $radios[$nome]; if (-not $r) { return }
    $novo = if ($r.State -eq 'On') { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
    try { [void](Aguardar ($r.SetStateAsync($novo)) ([Windows.Devices.Radios.RadioAccessStatus])) } catch { Log "Radio $nome : $_" }
}

# Modo Jogo (scripts\modo-jogo.ps1 / modo-normal.ps1)
$modoJogo = $false
$modoAvell = ''   # ultimo modo escolhido no notch (Office/Balance/Turbo)
$MARCA_JOGO = Join-Path $PASTA 'modo-jogo.ativo'   # existe enquanto o Modo Jogo esta ativo
function Rodar-Script($arquivo, [string[]]$argumentos = @()) {
    $caminho = Join-Path $RAIZ "scripts\$arquivo"
    if (Test-Path $caminho) {
        Start-Process powershell -WindowStyle Hidden -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$caminho`"") + $argumentos)
    } else { Log "Script nao encontrado: $caminho" }
}

# Executa a acao de um botao (Tag do elemento clicado)
function Executar-Acao($tag) {
    switch -Regex ($tag) {
        '^aba:(.+)$'        { Mostrar-Aba $Matches[1]; return }
        '^midia:(\w+):(\d)' {
            $s = $script:midias[[int]$Matches[2]].Sessao
            if ($s) { switch ($Matches[1]) { 'anterior' { [void]$s.TrySkipPreviousAsync() } 'playpause' { [void]$s.TryTogglePlayPauseAsync() } 'proxima' { [void]$s.TrySkipNextAsync() } } }
            $script:assinaturaMidia = ''   # forca redesenhar
            return
        }
        '^volume:(\w+)$'    { Volume $Matches[1]; return }
        '^liga:wifi'        { Alternar-Radio 'Wifi'; Montar-Controles; return }
        '^liga:bluetooth'   { Alternar-Radio 'Bluetooth'; Montar-Controles; return }
        '^jogo$' {
            if ($script:modoJogo) { Rodar-Script 'modo-normal.ps1' } else { Rodar-Script 'modo-jogo.ps1' }
            $script:modoJogo = -not $script:modoJogo
            $script:ultimaTroca = Get-Date   # da tempo do script criar/apagar o marcador
            $el.JogoMini.Visibility = if ($script:modoJogo) { 'Visible' } else { 'Collapsed' }
            Montar-Controles; return
        }
        '^avell:(\w+)$'     { Rodar-Script 'avell-modo.ps1' @('-Modo', $Matches[1]); $script:modoAvell = $Matches[1]; Montar-Controles; return }
        '^abrir:(.+)$'      { try { Start-Process $Matches[1] } catch { Log "Abrir $($Matches[1]): $_" }; return }
        '^bloquear$'        { Start-Process rundll32.exe 'user32.dll,LockWorkStation'; return }
    }
}
# Handlers compartilhados: leem a Tag do elemento clicado
$cliqueAcao  = { param($s, $e) try { Executar-Acao $s.Tag } catch { Log "Acao $($s.Tag): $_" } }
$cliqueBarra = { param($s, $e)
    $pct = [math]::Round($e.GetPosition($s).X / $s.ActualWidth * 100)
    if ($s.Tag -eq 'brilho') { Definir-Brilho $pct; Definir-Barra $script:barraBrilho $pct "$pct%" $COR_ATIVO }
}

# Chip de liga/desliga (Wi-Fi, Bluetooth, Modo Jogo)
function Chip($acao, $glifo, $rotulo, [bool]$ligado) {
    $sp = New-Object System.Windows.Controls.StackPanel
    $sp.Orientation = 'Horizontal'; $sp.Margin = '12,9'
    [void]$sp.Children.Add((Icone $glifo 14 $(if ($ligado) { '#FFFFFF' } else { $COR_TEXTO })))
    $t = Texto $rotulo 12 $(if ($ligado) { '#FFFFFF' } else { $COR_TEXTO }) 'SemiBold'
    $t.Margin = '8,0,0,0'
    [void]$sp.Children.Add($t)
    $c = Cartao $acao $sp 14
    if ($ligado) { $c.Background = Pincel $COR_ATIVO }
    $c.Margin = '0,0,8,8'
    $c
}

# Atalho quadrado: icone + nome
function Atalho($acao, $glifo, $rotulo) {
    $sp = New-Object System.Windows.Controls.StackPanel
    $sp.Margin = '0,9'; $sp.Width = 62
    $ic = Icone $glifo 17 $COR_TEXTO; $ic.HorizontalAlignment = 'Center'
    [void]$sp.Children.Add($ic)
    $t = Texto $rotulo 10.5 $COR_SUAVE; $t.HorizontalAlignment = 'Center'; $t.Margin = '0,5,0,0'
    [void]$sp.Children.Add($t)
    $c = Cartao $acao $sp 12
    $c.Margin = '0,0,7,0'
    $c
}

$barraBrilho = $null
function Montar-Controles {
    $p = $el.PainelControles
    $p.Children.Clear()

    # Brilho (clique na barra para ajustar) + volume
    $script:barraBrilho = Barra 'Brilho' 'brilho'
    $b = Ler-Brilho
    if ($null -ne $b) { Definir-Barra $script:barraBrilho $b "$b%" $COR_ATIVO } else { $script:barraBrilho.Valor.Text = 'n/d' }
    [void]$p.Children.Add($script:barraBrilho.Linha)

    $vol = Grade @(54, '*')
    $vol.Margin = '0,6,0,12'
    Por $vol (Texto 'Volume' 11.5 $COR_SUAVE) 0
    $botoes = New-Object System.Windows.Controls.StackPanel
    $botoes.Orientation = 'Horizontal'
    foreach ($par in @(@('volume:menos', $I.Menos), @('volume:mudo', $I.Mudo), @('volume:mais', $I.Mais))) {
        $ic = Icone $par[1] 13 $COR_TEXTO; $ic.Margin = '14,6'
        $c = Cartao $par[0] $ic 10; $c.Margin = '0,0,8,0'
        [void]$botoes.Children.Add($c)
    }
    Por $vol $botoes 1
    [void]$p.Children.Add($vol)

    # Chips de liga/desliga
    $chips = New-Object System.Windows.Controls.WrapPanel
    if ($radios.Wifi)      { [void]$chips.Children.Add((Chip 'liga:wifi' $I.Wifi 'Wi-Fi' (Radio-Ligado 'Wifi'))) }
    if ($radios.Bluetooth) { [void]$chips.Children.Add((Chip 'liga:bluetooth' $I.Bluetooth 'Bluetooth' (Radio-Ligado 'Bluetooth'))) }
    [void]$chips.Children.Add((Chip 'jogo' $I.Jogo 'Modo Jogo' $script:modoJogo))
    [void]$p.Children.Add($chips)

    # Desempenho da Avell (Office / Balance / Turbo)
    $des = Grade @(54, '*')
    $des.Margin = '0,4,0,4'
    Por $des (Texto 'Modo' 11.5 $COR_SUAVE) 0
    $opcoes = New-Object System.Windows.Controls.WrapPanel
    foreach ($par in @(@('Office', $I.Office), @('Balance', $I.Balance), @('Turbo', $I.Raio))) {
        [void]$opcoes.Children.Add((Chip "avell:$($par[0])" $par[1] $par[0] ($script:modoAvell -eq $par[0])))
    }
    Por $des $opcoes 1
    [void]$p.Children.Add($des)

    # Atalhos
    $atalhos = New-Object System.Windows.Controls.WrapPanel
    $atalhos.Margin = '0,4,0,0'
    [void]$atalhos.Children.Add((Atalho 'abrir:shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App' $I.Raio 'Avell'))
    [void]$atalhos.Children.Add((Atalho 'abrir:ms-settings:' $I.Config 'Config.'))
    [void]$atalhos.Children.Add((Atalho 'abrir:taskmgr.exe' $I.Tarefas 'Tarefas'))
    [void]$atalhos.Children.Add((Atalho 'abrir:ms-screenclip:' $I.Captura 'Captura'))
    [void]$atalhos.Children.Add((Atalho 'bloquear' $I.Bloquear 'Bloquear'))
    [void]$p.Children.Add($atalhos)

    if ($script:aberta) { Abrir }
}

# ---------- SISTEMA ----------
$contadorCpu = $null
try {
    $contadorCpu = New-Object System.Diagnostics.PerformanceCounter('Processor Information', '% Processor Utility', '_Total')
    [void]$contadorCpu.NextValue()
} catch { Log "Contador de CPU: $_" }
function Ler-Cpu {
    if ($contadorCpu) { return [math]::Min(100, [math]::Round($contadorCpu.NextValue())) }
    [math]::Round((Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime)
}
$infoPc = New-Object Microsoft.VisualBasic.Devices.ComputerInfo

# GPU NVIDIA: uso %, temperatura, memoria usada/total (MB) via nvidia-smi
function Ler-Gpu {
    try {
        $linha = & nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1
        if (-not $linha) { return $null }
        $v = $linha -split ',\s*'
        @{ Uso = [int]$v[0]; Temp = [int]$v[1]; MemUsada = [int]$v[2]; MemTotal = [int]$v[3] }
    } catch { $null }
}

# Bateria: % e se esta na tomada (BatteryStatus 2 = carregando/na tomada)
function Ler-Bateria {
    $b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($b) { @{ Pct = [int]$b.EstimatedChargeRemaining; Tomada = ($b.BatteryStatus -eq 2) } }
}

$sis = @{}
function Montar-Sistema {
    $p = $el.PainelSistema
    $p.Children.Clear()
    foreach ($nome in 'CPU', 'RAM', 'GPU', 'GPU temp', 'VRAM', 'Bateria') {
        $script:sis[$nome] = Barra $nome
        [void]$p.Children.Add($script:sis[$nome].Linha)
    }
}
function Atualizar-Sistema {
    $cpu = Ler-Cpu
    Definir-Barra $sis.CPU $cpu "$cpu%"
    $total = [double]$infoPc.TotalPhysicalMemory
    $usado = $total - [double]$infoPc.AvailablePhysicalMemory
    Definir-Barra $sis.RAM ($usado / $total * 100) ('{0:N1} GB' -f ($usado / 1GB))
    $gpu = Ler-Gpu
    if ($gpu) {
        Definir-Barra $sis.GPU $gpu.Uso "$($gpu.Uso)%"
        Definir-Barra $sis.'GPU temp' $gpu.Temp "$($gpu.Temp) °C"     # barra: 100% = 100 °C
        Definir-Barra $sis.VRAM ($gpu.MemUsada / $gpu.MemTotal * 100) ('{0:N1} GB' -f ($gpu.MemUsada / 1024))
    }
    $bat = Ler-Bateria
    if ($bat) {
        $txt = if ($bat.Tomada) { "$($bat.Pct)% $([char]0x26A1)" } else { "$($bat.Pct)%" }
        Definir-Barra $sis.Bateria $bat.Pct $txt $(if ($bat.Pct -lt 20) { '#F87171' } else { '#34D399' })
    }
}

# ---------- ABAS ----------
$abaAtual = 'Agora'
function Montar-Abas {
    $el.Abas.Children.Clear()
    foreach ($nome in 'Agora', 'Controles', 'Sistema') {
        $t = Texto $nome 12 $(if ($nome -eq $abaAtual) { '#FFFFFF' } else { $COR_SUAVE }) 'SemiBold'
        $t.Margin = '14,5'
        $c = Cartao "aba:$nome" $t 12
        $c.Margin = '3,0'
        if ($nome -ne $abaAtual) { $c.Background = [System.Windows.Media.Brushes]::Transparent }
        [void]$el.Abas.Children.Add($c)
    }
}
function Mostrar-Aba($nome) {
    $script:abaAtual = $nome
    $el.PainelAgora.Visibility     = if ($nome -eq 'Agora') { 'Visible' } else { 'Collapsed' }
    $el.PainelControles.Visibility = if ($nome -eq 'Controles') { 'Visible' } else { 'Collapsed' }
    $el.PainelSistema.Visibility   = if ($nome -eq 'Sistema') { 'Visible' } else { 'Collapsed' }
    Montar-Abas
    if ($nome -eq 'Controles') { Montar-Controles }
    if ($nome -eq 'Sistema') { Atualizar-Sistema }
    if ($script:aberta) { Abrir }
}

# ---------- ATUALIZAR CONTEUDO ----------
$assinaturaMidia = ''
$assinaturaClaude = ''
function Atualizar-Dados {
    $mudou = $false
    $lista = Ler-Midias
    $ass = ($lista | ForEach-Object { "$($_.IdApp)|$($_.Titulo)|$($_.Tocando)|$([bool]$_.Capa)" }) -join ';'
    if ($ass -ne $script:assinaturaMidia) {
        $script:assinaturaMidia = $ass; $mudou = $true
        $script:midias = $lista
        $el.ListaMidia.Children.Clear()
        for ($i = 0; $i -lt $lista.Count; $i++) { [void]$el.ListaMidia.Children.Add((Linha-Midia $lista[$i] $i)) }
        $el.MiniCapas.Children.Clear()
        foreach ($m in @($lista | Where-Object Tocando | Select-Object -First 2)) {
            $mini = Capa $m 18 5
            $mini.Margin = '0,0,6,0'
            [void]$el.MiniCapas.Children.Add($mini)
        }
        $el.MiniCapas.Margin = if ($el.MiniCapas.Children.Count) { '0,0,4,0' } else { '0' }
    }

    $sessoes = Ler-Claude
    Checar-Alertas $sessoes
    $ass = ($sessoes | ForEach-Object { "$($_.projeto)|$($_.estado)" }) -join ';'
    if ($ass -ne $script:assinaturaClaude) {
        $script:assinaturaClaude = $ass; $mudou = $true
        $el.ListaClaude.Children.Clear()
        foreach ($c in $sessoes) { [void]$el.ListaClaude.Children.Add((Linha-Claude $c)) }
        $el.ClaudeMini.Visibility = if ($sessoes.Count) { 'Visible' } else { 'Collapsed' }
        if ($sessoes.Count) { $el.ClaudePonto.Fill = Pincel $COR_ESTADO[$sessoes[0].estado] }
    }
    $el.AgoraVazio.Visibility = if ($el.ListaMidia.Children.Count -or $el.ListaClaude.Children.Count) { 'Collapsed' } else { 'Visible' }

    if ($script:aberta -and $script:abaAtual -eq 'Sistema') { Atualizar-Sistema }
    if ($mudou) { if ($script:aberta) { Abrir } else { Fechar } }
}

# ---------- MINI AGENTE (avisos do Claude) ----------
$estadosClaude = @{}      # ultimo estado visto de cada sessao (id -> estado)
$primeiraLeitura = $true  # na abertura do notch nao avisa sobre sessoes antigas
$alertando = $false

# Traduz o pedido do Claude Code para portugues
function Traduzir($msg) {
    if ($msg -match 'permission to use (.+)$') { return "Pedindo permissao para usar $($Matches[1])" }
    if ($msg -match 'waiting for your input')  { return 'Esperando sua resposta' }
    if ($msg) { return $msg }
    'Precisa de voce'
}

# Compara com a leitura anterior e avisa: pediu algo (esperando) ou terminou (trabalhando -> pronto)
function Checar-Alertas($sessoes) {
    foreach ($c in $sessoes) {
        $antes = $script:estadosClaude[$c.id]
        $script:estadosClaude[$c.id] = $c.estado
        if ($script:primeiraLeitura -or $antes -eq $c.estado) { continue }
        $nome = if ($c.projeto) { $c.projeto } else { 'Claude Code' }
        if ($c.estado -eq 'esperando') {
            Mostrar-Alerta "$nome precisa de voce" (Traduzir $c.mensagem) $COR_ESTADO.esperando
        } elseif ($c.estado -eq 'pronto' -and $antes -eq 'trabalhando') {
            $texto = if ($c.resumo) { $c.resumo } else { 'Resposta pronta' }
            Mostrar-Alerta "$nome terminou" $texto $COR_ESTADO.pronto
        }
    }
    $script:primeiraLeitura = $false
}

# Icone do aviso pulsando enquanto aberto
$pulso = New-Object System.Windows.Media.Animation.DoubleAnimation(1, 0.35, [TimeSpan]::FromMilliseconds(700))
$pulso.AutoReverse = $true
$pulso.RepeatBehavior = [System.Windows.Media.Animation.RepeatBehavior]::Forever

$timerAlerta = New-Object System.Windows.Threading.DispatcherTimer
$timerAlerta.Interval = [TimeSpan]::FromSeconds($ALERTA_SEGUNDOS)
$timerAlerta.Add_Tick({ Esconder-Alerta })

# Cresce o notch e mostra o aviso (nao aparece com o notch aberto pelo mouse)
function Mostrar-Alerta($titulo, $texto, $cor) {
    if ($script:aberta) { return }
    if ($script:modoJogo -and -not $ALERTA_NO_JOGO) { return }
    $script:alertando = $true
    $el.AlertaTitulo.Text = $titulo
    $el.AlertaTexto.Text = $texto
    $el.AlertaIcone.Foreground = Pincel $cor
    $el.Compacto.Visibility = 'Collapsed'
    $el.Alerta.Visibility = 'Visible'
    $el.AlertaIcone.BeginAnimation($O, $pulso)
    $el.Pilula.CornerRadius = 22
    Animar $el.Pilula $W 360
    Animar $el.Pilula $H 64
    $timerAlerta.Stop(); $timerAlerta.Start()
}

# Volta ao notch compacto (-Manter: nao fecha, usado quando o mouse entra)
function Esconder-Alerta([switch]$Manter) {
    $timerAlerta.Stop()
    if (-not $script:alertando) { return }
    $script:alertando = $false
    $el.AlertaIcone.BeginAnimation($O, $null)
    $el.Alerta.Visibility = 'Collapsed'
    $el.Compacto.Visibility = 'Visible'
    if (-not $Manter) { Fechar }
}

# ---------- ABRIR / FECHAR ----------
$suave = New-Object System.Windows.Media.Animation.CubicEase
$suave.EasingMode = 'EaseInOut'
function Animar($elemento, $propriedade, $alvo) {
    $anim = New-Object System.Windows.Media.Animation.DoubleAnimation($alvo, [TimeSpan]::FromMilliseconds($ANIM_MS))
    $anim.EasingFunction = $suave
    $elemento.BeginAnimation($propriedade, $anim)
}
$W = [System.Windows.FrameworkElement]::WidthProperty
$H = [System.Windows.FrameworkElement]::HeightProperty
$O = [System.Windows.UIElement]::OpacityProperty
$infinito = New-Object System.Windows.Size([double]::PositiveInfinity, [double]::PositiveInfinity)
function Largura-Fechada { $el.Compacto.Measure($infinito); [math]::Max(110, $el.Compacto.DesiredSize.Width + 30) }
function Altura-Aberta {
    $el.Expandido.Measure((New-Object System.Windows.Size(($LARG_ABERTA - 32), [double]::PositiveInfinity)))
    36 + $el.Expandido.DesiredSize.Height + 8
}

$aberta = $false
function Abrir {
    Esconder-Alerta -Manter
    $script:aberta = $true
    $el.Pilula.CornerRadius = 22
    Animar $el.Pilula $W $LARG_ABERTA
    Animar $el.Pilula $H (Altura-Aberta)
    Animar $el.Expandido $O 1
}
function Fechar {
    if ($script:alertando) { return }   # aviso na tela: espera ele sumir
    $script:aberta = $false
    $el.Pilula.CornerRadius = 15
    Animar $el.Pilula $W (Largura-Fechada)
    Animar $el.Pilula $H $ALT_FECHADA
    Animar $el.Expandido $O 0
}

$timerAbrir = New-Object System.Windows.Threading.DispatcherTimer
$timerAbrir.Interval = [TimeSpan]::FromMilliseconds($ATRASO_ABRIR_MS)
$timerAbrir.Add_Tick({ $timerAbrir.Stop(); if ($abaAtual -eq 'Sistema') { Atualizar-Sistema }; Abrir })
$timerFechar = New-Object System.Windows.Threading.DispatcherTimer
$timerFechar.Interval = [TimeSpan]::FromMilliseconds($ATRASO_FECHAR_MS)
$timerFechar.Add_Tick({ $timerFechar.Stop(); Fechar })

$el.Pilula.Add_MouseEnter({
    $timerFechar.Stop()
    if ($alertando) { Mostrar-Aba 'Agora' }   # passou o mouse no aviso: abre direto na aba Agora
    if (-not $aberta) { $timerAbrir.Start() }
})
$el.Pilula.Add_MouseLeave({ $timerAbrir.Stop(); if ($aberta) { $timerFechar.Start() } })
$el.Pilula.Add_MouseRightButtonUp({ $janela.Close() })

# ---------- RELOGIO PRINCIPAL ----------
$tick = 0
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($INTERVALO_MS)
$timer.Add_Tick({
    $script:tick++
    $el.Hora.Text = (Get-Date).ToString('HH:mm')
    if ($script:tick % $DADOS_A_CADA -ne 0) { return }
    Atualizar-Modo
    if ($script:modoJogo -and -not $script:aberta) { return }   # Modo Jogo: notch quase parado
    try { Atualizar-Dados } catch { Log "Atualizar dados: $_" }
})

# Le o marcador do Modo Jogo e mostra o icone no notch fechado
$ultimaTroca = [datetime]::MinValue
function Atualizar-Modo {
    if (((Get-Date) - $script:ultimaTroca).TotalSeconds -lt 15) { return }   # troca recente: espera o script terminar
    $script:modoJogo = Test-Path $MARCA_JOGO
    $el.JogoMini.Visibility = if ($script:modoJogo) { 'Visible' } else { 'Collapsed' }
}

# ---------- INICIO ----------
$el.Hora.Text = (Get-Date).ToString('HH:mm')
Montar-Abas
Montar-Sistema
try { Atualizar-Dados } catch { Log "Inicio: $_" }
Fechar
$timer.Start()
$janela.Add_Closed({ $timer.Stop() })
[void]$janela.ShowDialog()
