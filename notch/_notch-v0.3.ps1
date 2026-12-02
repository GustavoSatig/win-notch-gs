# Notch do note (v0.3) - PowerShell + WPF (so componentes assinados pela Microsoft)
# Fechada: capa da musica (se tocando) + hora + CPU
# Aberta (mouse em cima): musica com controles + barras de CPU e RAM
# Fechar: botao direito na pilula
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch.ps1

# Para se o Windows rodar o script em modo restrito
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    Write-Host "Modo restrito: $($ExecutionContext.SessionState.LanguageMode). O notch precisa de FullLanguage." -ForegroundColor Red
    exit 1
}

# Bibliotecas do Windows (ja instaladas e assinadas)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, Microsoft.VisualBasic, System.Runtime.WindowsRuntime

# APIs do Windows para controles de midia (Spotify, navegador, etc.) e leitura da capa
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

# ---------- CONFIG ----------
$INTERVALO_MS = 1000   # atualizacao de hora/CPU/RAM
$MUSICA_A_CADA = 2     # atualiza musica a cada N ticks (2 = a cada 2 s)
$LARG_FECHADA = 190    # largura fechada sem musica
$LARG_FECHADA_MUSICA = 236  # largura fechada com musica (cabe a capinha)
$ALT_FECHADA  = 34
$LARG_ABERTA  = 420
$ALT_ABERTA   = 200
$LARG_BARRA   = 250
$ANIM_MS      = 220

# Icones da fonte Segoe Fluent Icons (ja vem no Windows 11)
$ICONE_ANTERIOR = [char]0xE892
$ICONE_PLAY     = [char]0xE768
$ICONE_PAUSE    = [char]0xE769
$ICONE_PROXIMA  = [char]0xE893

# ---------- LAYOUT (XAML) ----------
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        Topmost="True" ShowInTaskbar="False" ShowActivated="False" Focusable="False"
        ResizeMode="NoResize" Width="$($LARG_ABERTA + 40)" Height="$($ALT_ABERTA + 30)">
  <Window.Resources>
    <Style TargetType="TextBlock"><Setter Property="FontFamily" Value="Segoe UI Variable Display"/></Style>
  </Window.Resources>
  <Grid VerticalAlignment="Top" HorizontalAlignment="Center">
    <Border x:Name="Pilula" Background="#000000" CornerRadius="17"
            Width="$LARG_FECHADA" Height="$ALT_FECHADA" Margin="0,6,0,0" ClipToBounds="True">
      <Grid>
        <!-- Linha compacta (sempre visivel no topo) -->
        <StackPanel Orientation="Horizontal" HorizontalAlignment="Center" VerticalAlignment="Top" Height="$ALT_FECHADA">
          <Border x:Name="CapaMini" Width="20" Height="20" CornerRadius="5" Margin="0,0,10,0"
                  VerticalAlignment="Center" Visibility="Collapsed">
            <Border.Background><ImageBrush x:Name="CapaMiniImg" Stretch="UniformToFill"/></Border.Background>
          </Border>
          <TextBlock x:Name="Hora" Text="--:--" Foreground="#F2F2F2" FontSize="13" VerticalAlignment="Center"/>
          <Ellipse Width="4" Height="4" Fill="#555" Margin="10,0" VerticalAlignment="Center"/>
          <TextBlock Foreground="#9CA3AF" FontSize="13" VerticalAlignment="Center">
            <Run Text="CPU "/><Run x:Name="CpuCurto" Text="--" Foreground="#F2F2F2" FontWeight="SemiBold"/><Run Text="%"/>
          </TextBlock>
        </StackPanel>

        <!-- Conteudo expandido -->
        <StackPanel x:Name="Expandido" Margin="22,44,22,0" Opacity="0">

          <!-- Musica: capa, titulo, artista e controles -->
          <Grid x:Name="Musica" Margin="0,0,0,12" Visibility="Collapsed">
            <Grid.ColumnDefinitions><ColumnDefinition Width="56"/><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/></Grid.ColumnDefinitions>
            <Border Width="48" Height="48" CornerRadius="10">
              <Border.Background><ImageBrush x:Name="CapaImg" Stretch="UniformToFill"/></Border.Background>
            </Border>
            <StackPanel Grid.Column="1" VerticalAlignment="Center" Margin="4,0,8,0">
              <TextBlock x:Name="Titulo" Text="" Foreground="#F2F2F2" FontSize="14" FontWeight="SemiBold" TextTrimming="CharacterEllipsis"/>
              <TextBlock x:Name="Artista" Text="" Foreground="#9CA3AF" FontSize="12" TextTrimming="CharacterEllipsis"/>
            </StackPanel>
            <StackPanel Grid.Column="2" Orientation="Horizontal" VerticalAlignment="Center">
              <TextBlock x:Name="BtnAnterior" Text="$ICONE_ANTERIOR" FontFamily="Segoe Fluent Icons" FontSize="16" Foreground="#D1D5DB" Margin="6,0" Cursor="Hand"/>
              <TextBlock x:Name="BtnPlay" Text="$ICONE_PLAY" FontFamily="Segoe Fluent Icons" FontSize="20" Foreground="#FFFFFF" Margin="8,0" Cursor="Hand"/>
              <TextBlock x:Name="BtnProxima" Text="$ICONE_PROXIMA" FontFamily="Segoe Fluent Icons" FontSize="16" Foreground="#D1D5DB" Margin="6,0" Cursor="Hand"/>
            </StackPanel>
          </Grid>

          <!-- CPU -->
          <Grid Margin="0,4">
            <Grid.ColumnDefinitions><ColumnDefinition Width="44"/><ColumnDefinition Width="*"/><ColumnDefinition Width="70"/></Grid.ColumnDefinitions>
            <TextBlock Text="CPU" Foreground="#9CA3AF" FontSize="12"/>
            <Border Grid.Column="1" Height="6" Width="$LARG_BARRA" HorizontalAlignment="Left" Background="#222" CornerRadius="3">
              <Border x:Name="BarraCpu" HorizontalAlignment="Left" Width="0" Background="#34D399" CornerRadius="3"/>
            </Border>
            <TextBlock x:Name="CpuLongo" Grid.Column="2" Text="--%" Foreground="#F2F2F2" FontSize="12" HorizontalAlignment="Right"/>
          </Grid>

          <!-- RAM -->
          <Grid Margin="0,10">
            <Grid.ColumnDefinitions><ColumnDefinition Width="44"/><ColumnDefinition Width="*"/><ColumnDefinition Width="70"/></Grid.ColumnDefinitions>
            <TextBlock Text="RAM" Foreground="#9CA3AF" FontSize="12"/>
            <Border Grid.Column="1" Height="6" Width="$LARG_BARRA" HorizontalAlignment="Left" Background="#222" CornerRadius="3">
              <Border x:Name="BarraRam" HorizontalAlignment="Left" Width="0" Background="#34D399" CornerRadius="3"/>
            </Border>
            <TextBlock x:Name="RamTxt" Grid.Column="2" Text="-- GB" Foreground="#F2F2F2" FontSize="12" HorizontalAlignment="Right"/>
          </Grid>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
"@

$janela = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
if (-not $janela) { Write-Host 'Erro ao montar a interface (XAML). Veja a mensagem acima.' -ForegroundColor Red; exit 1 }
$el = @{}   # atalho para os elementos nomeados do XAML
'Pilula','Hora','CpuCurto','CpuLongo','BarraCpu','BarraRam','RamTxt','Expandido',
'CapaMini','CapaMiniImg','Musica','CapaImg','Titulo','Artista','BtnAnterior','BtnPlay','BtnProxima' |
    ForEach-Object { $el[$_] = $janela.FindName($_) }

# Centraliza no topo da tela principal
$area = [System.Windows.SystemParameters]::WorkArea
$janela.Left = $area.Left + ($area.Width - $janela.Width) / 2
$janela.Top  = 0

# ---------- SISTEMA ----------
# CPU: contador de desempenho (rapido); se falhar, usa WMI
$contadorCpu = $null
try {
    $contadorCpu = New-Object System.Diagnostics.PerformanceCounter('Processor Information', '% Processor Utility', '_Total')
    [void]$contadorCpu.NextValue()
} catch { $contadorCpu = $null }

function Ler-Cpu {
    if ($contadorCpu) { return [math]::Min(100, [math]::Round($contadorCpu.NextValue())) }
    return [math]::Round((Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime)
}

# RAM: % usada e GB usados
$infoPc = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
function Ler-Ram {
    $total = [double]$infoPc.TotalPhysicalMemory
    $usado = $total - [double]$infoPc.AvailablePhysicalMemory
    @{ Pct = [math]::Round($usado / $total * 100); Gb = '{0:N1}' -f ($usado / 1GB) }
}

# Cor conforme o uso: verde (<60), amarelo (<85), vermelho
$conversor = New-Object System.Windows.Media.BrushConverter
function Cor-Uso($pct) {
    $hex = if ($pct -lt 60) { '#34D399' } elseif ($pct -lt 85) { '#FBBF24' } else { '#F87171' }
    $conversor.ConvertFromString($hex)
}

# ---------- MUSICA ----------
# Converte uma operacao assincrona do Windows (IAsyncOperation) em resultado .NET
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Aguardar($operacao, [Type]$tipo) {
    $tarefa = $asTask.MakeGenericMethod($tipo).Invoke($null, @($operacao))
    [void]$tarefa.Wait(1500)   # espera no maximo 1,5 s
    $tarefa.Result
}

# Gerenciador das sessoes de midia do Windows (o mesmo do painel de volume)
$gerenciador = $null
try {
    $gerenciador = Aguardar ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) `
                            ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { $gerenciador = $null }

# Le a capa do album e transforma em imagem do WPF (96 px, leve)
function Ler-Capa($propriedades) {
    try {
        if (-not $propriedades.Thumbnail) { return $null }
        $fluxoWin = Aguardar ($propriedades.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $fluxoNet = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($fluxoWin)
        $memoria = New-Object System.IO.MemoryStream
        $fluxoNet.CopyTo($memoria); $memoria.Position = 0
        $img = New-Object System.Windows.Media.Imaging.BitmapImage
        $img.BeginInit(); $img.CacheOption = 'OnLoad'; $img.DecodePixelWidth = 96; $img.StreamSource = $memoria; $img.EndInit()
        $img.Freeze()
        return $img
    } catch { return $null }
}

$sessao = $null        # sessao de midia atual (app tocando)
$ultimaFaixa = ''      # "titulo|artista" da ultima leitura (evita recarregar a capa)
$tocando = $false

function Atualizar-Musica {
    if (-not $gerenciador) { return }
    try {
        $script:sessao = $gerenciador.GetCurrentSession()
        if (-not $script:sessao) { Mostrar-Musica $false; return }

        # PlaybackStatus: 4 = tocando, 5 = pausado
        $status = [int]$script:sessao.GetPlaybackInfo().PlaybackStatus
        $script:tocando = ($status -eq 4)
        $el.BtnPlay.Text = if ($script:tocando) { $ICONE_PAUSE } else { $ICONE_PLAY }

        $props = Aguardar ($script:sessao.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        if (-not $props -or -not $props.Title) { Mostrar-Musica $false; return }

        $faixa = "$($props.Title)|$($props.Artist)"
        if ($faixa -ne $script:ultimaFaixa) {
            $script:ultimaFaixa = $faixa
            $el.Titulo.Text  = $props.Title
            $el.Artista.Text = $props.Artist
            $capa = Ler-Capa $props
            $el.CapaImg.ImageSource     = $capa
            $el.CapaMiniImg.ImageSource = $capa
        }
        Mostrar-Musica $true
    } catch { Mostrar-Musica $false }
}

# Mostra/esconde a parte de musica e ajusta a largura da pilula fechada
$larguraFechadaAtual = $LARG_FECHADA
function Mostrar-Musica([bool]$sim) {
    $vis = if ($sim) { 'Visible' } else { 'Collapsed' }
    $el.Musica.Visibility = $vis
    $el.CapaMini.Visibility = if ($sim -and $script:tocando) { 'Visible' } else { 'Collapsed' }
    $script:larguraFechadaAtual = if ($sim -and $script:tocando) { $LARG_FECHADA_MUSICA } else { $LARG_FECHADA }
    if ($el.Expandido.Opacity -eq 0 -and -not $el.Pilula.IsMouseOver) {
        Animar $el.Pilula ([System.Windows.FrameworkElement]::WidthProperty) $script:larguraFechadaAtual
    }
}

# Botoes de controle (o comando vai direto para o app que esta tocando)
$el.BtnAnterior.Add_MouseLeftButtonUp({ if ($sessao) { [void]$sessao.TrySkipPreviousAsync() } })
$el.BtnPlay.Add_MouseLeftButtonUp({     if ($sessao) { [void]$sessao.TryTogglePlayPauseAsync() } })
$el.BtnProxima.Add_MouseLeftButtonUp({  if ($sessao) { [void]$sessao.TrySkipNextAsync() } })

# ---------- ANIMACAO ----------
$suave = New-Object System.Windows.Media.Animation.CubicEase
$suave.EasingMode = 'EaseOut'
function Animar($elemento, $propriedade, $alvo) {
    $anim = New-Object System.Windows.Media.Animation.DoubleAnimation($alvo, [TimeSpan]::FromMilliseconds($ANIM_MS))
    $anim.EasingFunction = $suave
    $elemento.BeginAnimation($propriedade, $anim)
}

# Altura aberta: menor quando nao tem musica
function Altura-Aberta { if ($el.Musica.Visibility -eq 'Visible') { $ALT_ABERTA } else { $ALT_ABERTA - 64 } }

$el.Pilula.Add_MouseEnter({
    $el.Pilula.CornerRadius = 24
    Animar $el.Pilula ([System.Windows.FrameworkElement]::WidthProperty)  $LARG_ABERTA
    Animar $el.Pilula ([System.Windows.FrameworkElement]::HeightProperty) (Altura-Aberta)
    Animar $el.Expandido ([System.Windows.UIElement]::OpacityProperty) 1
})

$el.Pilula.Add_MouseLeave({
    $el.Pilula.CornerRadius = 17
    Animar $el.Pilula ([System.Windows.FrameworkElement]::WidthProperty)  $larguraFechadaAtual
    Animar $el.Pilula ([System.Windows.FrameworkElement]::HeightProperty) $ALT_FECHADA
    Animar $el.Expandido ([System.Windows.UIElement]::OpacityProperty) 0
})

# Botao direito fecha o notch
$el.Pilula.Add_MouseRightButtonUp({ $janela.Close() })

# ---------- ATUALIZACAO ----------
$tick = 0
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($INTERVALO_MS)
$timer.Add_Tick({
    $script:tick++
    $cpu = Ler-Cpu
    $el.Hora.Text     = (Get-Date).ToString('HH:mm')
    $el.CpuCurto.Text = $cpu

    # Musica a cada N ticks
    if ($script:tick % $MUSICA_A_CADA -eq 0) { Atualizar-Musica }

    # Detalhes so com a pilula aberta (economiza trabalho)
    if ($el.Expandido.Opacity -gt 0) {
        $ram = Ler-Ram
        $el.CpuLongo.Text       = "$cpu%"
        $el.RamTxt.Text         = "$($ram.Gb) GB"
        $el.BarraCpu.Width      = $LARG_BARRA * $cpu / 100
        $el.BarraCpu.Background = Cor-Uso $cpu
        $el.BarraRam.Width      = $LARG_BARRA * $ram.Pct / 100
        $el.BarraRam.Background = Cor-Uso $ram.Pct
    }
})

# ---------- INICIO ----------
Atualizar-Musica
$timer.Start()
$janela.Add_Closed({ $timer.Stop() })
[void]$janela.ShowDialog()
