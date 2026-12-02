# Notch do note (v0.4) - PowerShell + WPF (so componentes assinados pela Microsoft)
# Fechado: capinhas do que esta tocando + hora + status do Claude Code
# Aberto (mouse em cima): todas as midias (Spotify, navegador...) com controles, sessoes do Claude, CPU e RAM
# Fechar: botao direito no notch
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch.ps1
# Erros ficam em: %LOCALAPPDATA%\gustavo-notch\notch.log

if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    Write-Host "Modo restrito: $($ExecutionContext.SessionState.LanguageMode). O notch precisa de FullLanguage." -ForegroundColor Red
    exit 1
}

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, Microsoft.VisualBasic, System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

# ---------- CONFIG ----------
$INTERVALO_MS    = 1000  # relogio do notch (1 s)
$DADOS_A_CADA    = 2     # midia e Claude atualizam a cada N ticks
$ALT_FECHADA     = 30    # altura fechada
$LARG_ABERTA     = 380   # largura aberta
$LARG_BARRA      = 220   # largura das barras de CPU/RAM
$ANIM_MS         = 320   # animacao de abrir/fechar (mais lenta = mais calma)
$ATRASO_ABRIR_MS = 180   # espera antes de abrir (evita abrir sem querer)
$ATRASO_FECHAR_MS= 280   # espera antes de fechar
$MAX_MIDIAS      = 3     # quantas midias aparecem abertas

# Pastas de dados (status do Claude e log)
$PASTA        = Join-Path $env:LOCALAPPDATA 'gustavo-notch'
$PASTA_CLAUDE = Join-Path $PASTA 'claude'
$LOG          = Join-Path $PASTA 'notch.log'
New-Item -ItemType Directory -Force -Path $PASTA_CLAUDE | Out-Null

# Registra erro no log (com data) sem travar o notch
function Log($msg) { try { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Add-Content -Path $LOG } catch {} }

# Icones (fonte Segoe Fluent Icons, ja vem no Windows 11)
$ICONE_ANTERIOR = [char]0xE892
$ICONE_PLAY     = [char]0xE768
$ICONE_PAUSE    = [char]0xE769
$ICONE_PROXIMA  = [char]0xE893

# Cores
$conv = New-Object System.Windows.Media.BrushConverter
function Pincel($hex) { $conv.ConvertFromString($hex) }
$COR_TEXTO   = '#EDEDF2'
$COR_SUAVE   = '#8E8E9C'
$COR_CLAUDE  = '#D97757'   # laranja do Claude
$COR_ESTADO  = @{ esperando = '#F87171'; trabalhando = '#FBBF24'; pronto = '#34D399' }
$TXT_ESTADO  = @{ esperando = 'esperando voce'; trabalhando = 'trabalhando...'; pronto = 'pronto' }
$PRIORIDADE  = @{ esperando = 3; trabalhando = 2; pronto = 1 }

# ---------- LAYOUT (XAML) ----------
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        Topmost="True" ShowInTaskbar="False" ShowActivated="False" Focusable="False"
        ResizeMode="NoResize" Width="$($LARG_ABERTA + 60)" Height="460">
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
        <!-- Linha compacta: capinhas + hora + Claude -->
        <StackPanel x:Name="Compacto" Orientation="Horizontal" HorizontalAlignment="Center" VerticalAlignment="Top" Height="28">
          <StackPanel x:Name="MiniCapas" Orientation="Horizontal" VerticalAlignment="Center"/>
          <TextBlock x:Name="Hora" Text="--:--" Foreground="$COR_TEXTO" FontSize="12.5" VerticalAlignment="Center"/>
          <StackPanel x:Name="ClaudeMini" Orientation="Horizontal" VerticalAlignment="Center" Margin="10,0,0,0" Visibility="Collapsed">
            <TextBlock Text="&#x2733;" Foreground="$COR_CLAUDE" FontSize="12" VerticalAlignment="Center"/>
            <Ellipse x:Name="ClaudePonto" Width="7" Height="7" Margin="5,0,0,0" VerticalAlignment="Center" Fill="#34D399"/>
          </StackPanel>
        </StackPanel>

        <!-- Conteudo aberto -->
        <StackPanel x:Name="Expandido" Margin="18,38,18,0" Opacity="0" VerticalAlignment="Top">
          <StackPanel x:Name="ListaMidia"/>
          <StackPanel x:Name="ListaClaude"/>
          <Border Height="1" Background="#2A2A34" Margin="0,4,0,8"/>
          <Grid Margin="0,2">
            <Grid.ColumnDefinitions><ColumnDefinition Width="40"/><ColumnDefinition Width="*"/><ColumnDefinition Width="60"/></Grid.ColumnDefinitions>
            <TextBlock Text="CPU" Foreground="$COR_SUAVE" FontSize="11.5"/>
            <Border Grid.Column="1" Height="5" Width="$LARG_BARRA" HorizontalAlignment="Left" VerticalAlignment="Center" Background="#2A2A34" CornerRadius="3">
              <Border x:Name="BarraCpu" HorizontalAlignment="Left" Width="0" Background="#34D399" CornerRadius="3"/>
            </Border>
            <TextBlock x:Name="CpuTxt" Grid.Column="2" Text="--%" Foreground="$COR_TEXTO" FontSize="11.5" HorizontalAlignment="Right"/>
          </Grid>
          <Grid Margin="0,8,0,0">
            <Grid.ColumnDefinitions><ColumnDefinition Width="40"/><ColumnDefinition Width="*"/><ColumnDefinition Width="60"/></Grid.ColumnDefinitions>
            <TextBlock Text="RAM" Foreground="$COR_SUAVE" FontSize="11.5"/>
            <Border Grid.Column="1" Height="5" Width="$LARG_BARRA" HorizontalAlignment="Left" VerticalAlignment="Center" Background="#2A2A34" CornerRadius="3">
              <Border x:Name="BarraRam" HorizontalAlignment="Left" Width="0" Background="#34D399" CornerRadius="3"/>
            </Border>
            <TextBlock x:Name="RamTxt" Grid.Column="2" Text="-- GB" Foreground="$COR_TEXTO" FontSize="11.5" HorizontalAlignment="Right"/>
          </Grid>
        </StackPanel>
      </Grid>
    </Border>
  </Grid>
</Window>
"@

$janela = [Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
if (-not $janela) { Write-Host 'Erro ao montar a interface (XAML). Veja a mensagem acima.' -ForegroundColor Red; exit 1 }
$el = @{}
'Pilula','Compacto','MiniCapas','Hora','ClaudeMini','ClaudePonto','Expandido','ListaMidia','ListaClaude',
'BarraCpu','CpuTxt','BarraRam','RamTxt' | ForEach-Object { $el[$_] = $janela.FindName($_) }

$area = [System.Windows.SystemParameters]::WorkArea
$janela.Left = $area.Left + ($area.Width - $janela.Width) / 2
$janela.Top  = 0

# ---------- SISTEMA ----------
$contadorCpu = $null
try {
    $contadorCpu = New-Object System.Diagnostics.PerformanceCounter('Processor Information', '% Processor Utility', '_Total')
    [void]$contadorCpu.NextValue()
} catch { $contadorCpu = $null; Log "Contador de CPU: $_" }

function Ler-Cpu {
    if ($contadorCpu) { return [math]::Min(100, [math]::Round($contadorCpu.NextValue())) }
    return [math]::Round((Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime)
}

$infoPc = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
function Ler-Ram {
    $total = [double]$infoPc.TotalPhysicalMemory
    $usado = $total - [double]$infoPc.AvailablePhysicalMemory
    @{ Pct = [math]::Round($usado / $total * 100); Gb = '{0:N1}' -f ($usado / 1GB) }
}

function Cor-Uso($pct) { if ($pct -lt 60) { Pincel '#34D399' } elseif ($pct -lt 85) { Pincel '#FBBF24' } else { Pincel '#F87171' } }

# ---------- HELPERS DE INTERFACE ----------
# Cria um TextBlock simples
function Texto($t, $tam, $cor, $peso = 'Normal') {
    $tb = New-Object System.Windows.Controls.TextBlock
    $tb.Text = $t; $tb.FontSize = $tam; $tb.Foreground = (Pincel $cor); $tb.FontWeight = $peso
    $tb.TextTrimming = 'CharacterEllipsis'
    $tb
}

# Quadradinho com a capa; sem capa usa a inicial do app numa cor
function Capa($img, $app, $tam, $raio) {
    $b = New-Object System.Windows.Controls.Border
    $b.Width = $tam; $b.Height = $tam; $b.CornerRadius = $raio; $b.VerticalAlignment = 'Center'
    if ($img) {
        $pincel = New-Object System.Windows.Media.ImageBrush $img
        $pincel.Stretch = 'UniformToFill'
        $b.Background = $pincel
    } else {
        $b.Background = Pincel (Cor-App $app)
        $letra = Texto ($app.Substring(0, 1)) ($tam * 0.45) '#FFFFFF' 'SemiBold'
        $letra.HorizontalAlignment = 'Center'; $letra.VerticalAlignment = 'Center'
        $b.Child = $letra
    }
    $b
}

# Nome e cor do app a partir do id da sessao de midia
function Nome-App($id) {
    switch -Regex ($id) {
        'spotify' { 'Spotify'; break }
        'opera'   { 'Opera'; break }
        'chrome'  { 'Chrome'; break }
        'msedge'  { 'Edge'; break }
        'firefox' { 'Firefox'; break }
        'discord' { 'Discord'; break }
        default   { ($id -split '[\\!.]')[0] }
    }
}
function Cor-App($app) {
    switch ($app) { 'Spotify' { '#1DB954' } 'Opera' { '#FF1B2D' } 'Chrome' { '#4285F4' } 'Edge' { '#0078D4' } default { '#6B6B80' } }
}

# Botao de icone (TextBlock clicavel)
function Botao($icone, $tam, $acao) {
    $tb = Texto $icone $tam '#D1D1DB'
    $tb.FontFamily = 'Segoe Fluent Icons'; $tb.Margin = '7,0'; $tb.Cursor = 'Hand'; $tb.VerticalAlignment = 'Center'
    $tb.Add_MouseLeftButtonUp($acao)
    $tb
}

# ---------- MIDIA ----------
# Converte operacao assincrona do Windows em resultado (espera no max 1,5 s)
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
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

# Le a capa como bytes (DataReader) e monta a imagem (96 px)
$cacheCapas = @{}   # chave "app|titulo" -> imagem (evita recarregar)
function Ler-Capa($props, $chave) {
    if ($cacheCapas.ContainsKey($chave)) { return $cacheCapas[$chave] }
    $img = $null
    try {
        if ($props.Thumbnail) {
            $fluxo = Aguardar ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            $tamanho = [uint32]$fluxo.Size
            $leitor = [Windows.Storage.Streams.DataReader]::new($fluxo.GetInputStreamAt(0))
            [void](Aguardar ($leitor.LoadAsync($tamanho)) ([uint32]))
            $bytes = New-Object byte[] $tamanho
            $leitor.ReadBytes($bytes)
            $img = New-Object System.Windows.Media.Imaging.BitmapImage
            $img.BeginInit(); $img.CacheOption = 'OnLoad'; $img.DecodePixelWidth = 96
            $img.StreamSource = New-Object System.IO.MemoryStream(, $bytes); $img.EndInit(); $img.Freeze()
        }
    } catch { Log "Capa ($chave): $_"; $img = $null }
    if ($cacheCapas.Count -gt 30) { $cacheCapas.Clear() }
    $cacheCapas[$chave] = $img
    $img
}

# Le todas as sessoes de midia: app, titulo, artista, tocando, capa
function Ler-Midias {
    $lista = @()
    if (-not $gerenciador) { return $lista }
    try {
        foreach ($s in $gerenciador.GetSessions()) {
            $props = Aguardar ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            if (-not $props -or -not $props.Title) { continue }
            $app = Nome-App $s.SourceAppUserModelId
            $lista += [pscustomobject]@{
                Sessao  = $s
                App     = $app
                Titulo  = $props.Title
                Artista = $props.Artist
                Tocando = ([int]$s.GetPlaybackInfo().PlaybackStatus -eq 4)   # 4 = tocando
                Capa    = Ler-Capa $props "$app|$($props.Title)"
            }
        }
    } catch { Log "Ler midias: $_" }
    # Tocando primeiro
    @($lista | Sort-Object -Property @{ Expression = 'Tocando'; Descending = $true } | Select-Object -First $MAX_MIDIAS)
}

# Monta uma linha de midia: capa, titulo, artista/app e controles
function Linha-Midia($m) {
    $g = New-Object System.Windows.Controls.Grid
    $g.Margin = '0,0,0,10'
    foreach ($w in 44, -1, -2) {
        $c = New-Object System.Windows.Controls.ColumnDefinition
        $c.Width = if ($w -eq -1) { New-Object System.Windows.GridLength(1, 'Star') } elseif ($w -eq -2) { [System.Windows.GridLength]::Auto } else { New-Object System.Windows.GridLength($w) }
        $g.ColumnDefinitions.Add($c)
    }
    [void]$g.Children.Add((Capa $m.Capa $m.App 40 9))

    $info = New-Object System.Windows.Controls.StackPanel
    $info.VerticalAlignment = 'Center'; $info.Margin = '10,0,6,0'
    [void]$info.Children.Add((Texto $m.Titulo 13 $COR_TEXTO 'SemiBold'))
    $sub = if ($m.Artista) { "$($m.Artista) · $($m.App)" } else { $m.App }
    [void]$info.Children.Add((Texto $sub 11.5 $COR_SUAVE))
    [System.Windows.Controls.Grid]::SetColumn($info, 1)
    [void]$g.Children.Add($info)

    # Controles: cada botao guarda a sua propria sessao
    $s = $m.Sessao
    $ctrl = New-Object System.Windows.Controls.StackPanel
    $ctrl.Orientation = 'Horizontal'; $ctrl.VerticalAlignment = 'Center'
    [void]$ctrl.Children.Add((Botao $ICONE_ANTERIOR 13 ({ [void]$s.TrySkipPreviousAsync() }.GetNewClosure())))
    [void]$ctrl.Children.Add((Botao ($(if ($m.Tocando) { $ICONE_PAUSE } else { $ICONE_PLAY })) 16 ({ [void]$s.TryTogglePlayPauseAsync() }.GetNewClosure())))
    [void]$ctrl.Children.Add((Botao $ICONE_PROXIMA 13 ({ [void]$s.TrySkipNextAsync() }.GetNewClosure())))
    [System.Windows.Controls.Grid]::SetColumn($ctrl, 2)
    [void]$g.Children.Add($ctrl)
    $g
}

# ---------- CLAUDE CODE ----------
# Os hooks do Claude Code (claude\hook.js) gravam um .json por sessao em $PASTA_CLAUDE
# estado: trabalhando | esperando | pronto ; projeto: pasta onde a sessao roda
function Ler-Claude {
    $agora = Get-Date
    $lista = @()
    foreach ($f in Get-ChildItem -Path $PASTA_CLAUDE -Filter '*.json' -ErrorAction SilentlyContinue) {
        try { $d = Get-Content $f.FullName -Raw | ConvertFrom-Json } catch { continue }
        $minutos = ($agora - [datetime]$d.atualizado).TotalMinutes
        if ($minutos -gt 360) { Remove-Item $f.FullName -ErrorAction SilentlyContinue; continue }   # sessao abandonada
        if ($d.estado -eq 'pronto' -and $minutos -gt 15) { continue }                                # pronto ha muito tempo: esconde
        $lista += $d
    }
    @($lista | Sort-Object { $PRIORIDADE[$_.estado] } -Descending)
}

# Linha de sessao do Claude: ponto colorido + projeto + estado
function Linha-Claude($c) {
    $g = New-Object System.Windows.Controls.Grid
    $g.Margin = '2,0,0,8'
    foreach ($w in 18, -1, -2) {
        $col = New-Object System.Windows.Controls.ColumnDefinition
        $col.Width = if ($w -eq -1) { New-Object System.Windows.GridLength(1, 'Star') } elseif ($w -eq -2) { [System.Windows.GridLength]::Auto } else { New-Object System.Windows.GridLength($w) }
        $g.ColumnDefinitions.Add($col)
    }
    $ponto = New-Object System.Windows.Shapes.Ellipse
    $ponto.Width = 8; $ponto.Height = 8; $ponto.Fill = Pincel $COR_ESTADO[$c.estado]; $ponto.VerticalAlignment = 'Center'
    [void]$g.Children.Add($ponto)

    $nome = if ($c.projeto) { $c.projeto } else { 'Claude Code' }
    $tNome = Texto "$([char]0x2733) $nome" 12.5 $COR_TEXTO
    [System.Windows.Controls.Grid]::SetColumn($tNome, 1)
    [void]$g.Children.Add($tNome)

    $tEstado = Texto $TXT_ESTADO[$c.estado] 11.5 $COR_ESTADO[$c.estado]
    [System.Windows.Controls.Grid]::SetColumn($tEstado, 2)
    [void]$g.Children.Add($tEstado)
    $g
}

# ---------- ATUALIZAR CONTEUDO ----------
$assinaturaMidia  = ''   # evita redesenhar se nada mudou
$assinaturaClaude = ''

function Atualizar-Dados {
    $mudou = $false
    # Midia
    $midias = Ler-Midias
    $ass = ($midias | ForEach-Object { "$($_.App)|$($_.Titulo)|$($_.Tocando)" }) -join ';'
    if ($ass -ne $script:assinaturaMidia) {
        $script:assinaturaMidia = $ass
        $mudou = $true
        $el.ListaMidia.Children.Clear()
        foreach ($m in $midias) { [void]$el.ListaMidia.Children.Add((Linha-Midia $m)) }
        $el.MiniCapas.Children.Clear()
        foreach ($m in @($midias | Where-Object Tocando | Select-Object -First 2)) {
            $mini = Capa $m.Capa $m.App 18 5
            $mini.Margin = '0,0,6,0'
            [void]$el.MiniCapas.Children.Add($mini)
        }
        if ($el.MiniCapas.Children.Count -gt 0) { $el.MiniCapas.Margin = '0,0,4,0' } else { $el.MiniCapas.Margin = '0' }
    }

    # Claude
    $sessoes = Ler-Claude
    $ass = ($sessoes | ForEach-Object { "$($_.projeto)|$($_.estado)" }) -join ';'
    if ($ass -ne $script:assinaturaClaude) {
        $script:assinaturaClaude = $ass
        $mudou = $true
        $el.ListaClaude.Children.Clear()
        foreach ($c in $sessoes) { [void]$el.ListaClaude.Children.Add((Linha-Claude $c)) }
        if ($sessoes.Count -gt 0) {
            $el.ClaudeMini.Visibility = 'Visible'
            $el.ClaudePonto.Fill = Pincel $COR_ESTADO[$sessoes[0].estado]   # estado mais urgente
        } else {
            $el.ClaudeMini.Visibility = 'Collapsed'
        }
    }

    # Reajusta o tamanho so se algo mudou
    if ($mudou) { if ($script:aberta) { Abrir } else { Fechar } }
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

# Largura fechada = tamanho do conteudo compacto + folga
function Largura-Fechada {
    $el.Compacto.Measure($infinito)
    [math]::Max(110, $el.Compacto.DesiredSize.Width + 30)
}

# Altura aberta = conteudo expandido + margens
function Altura-Aberta {
    $el.Expandido.Measure((New-Object System.Windows.Size(($LARG_ABERTA - 36), [double]::PositiveInfinity)))
    38 + $el.Expandido.DesiredSize.Height + 12
}

$aberta = $false
function Abrir {
    $script:aberta = $true
    $el.Pilula.CornerRadius = 22
    Animar $el.Pilula $W $LARG_ABERTA
    Animar $el.Pilula $H (Altura-Aberta)
    Animar $el.Expandido $O 1
    Atualizar-Sistema
}
function Fechar {
    $script:aberta = $false
    $el.Pilula.CornerRadius = 15
    Animar $el.Pilula $W (Largura-Fechada)
    Animar $el.Pilula $H $ALT_FECHADA
    Animar $el.Expandido $O 0
}

# Atrasos de abrir/fechar (deixa o notch calmo)
$timerAbrir = New-Object System.Windows.Threading.DispatcherTimer
$timerAbrir.Interval = [TimeSpan]::FromMilliseconds($ATRASO_ABRIR_MS)
$timerAbrir.Add_Tick({ $timerAbrir.Stop(); Abrir })
$timerFechar = New-Object System.Windows.Threading.DispatcherTimer
$timerFechar.Interval = [TimeSpan]::FromMilliseconds($ATRASO_FECHAR_MS)
$timerFechar.Add_Tick({ $timerFechar.Stop(); Fechar })

$el.Pilula.Add_MouseEnter({ $timerFechar.Stop(); if (-not $aberta) { $timerAbrir.Start() } })
$el.Pilula.Add_MouseLeave({ $timerAbrir.Stop(); if ($aberta) { $timerFechar.Start() } })
$el.Pilula.Add_MouseRightButtonUp({ $janela.Close() })

# ---------- CPU / RAM (so com o notch aberto) ----------
function Atualizar-Sistema {
    $cpu = Ler-Cpu
    $ram = Ler-Ram
    $el.CpuTxt.Text = "$cpu%"
    $el.RamTxt.Text = "$($ram.Gb) GB"
    $el.BarraCpu.Width = $LARG_BARRA * $cpu / 100; $el.BarraCpu.Background = Cor-Uso $cpu
    $el.BarraRam.Width = $LARG_BARRA * $ram.Pct / 100; $el.BarraRam.Background = Cor-Uso $ram.Pct
}

# ---------- RELOGIO PRINCIPAL ----------
$tick = 0
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($INTERVALO_MS)
$timer.Add_Tick({
    $script:tick++
    $el.Hora.Text = (Get-Date).ToString('HH:mm')
    if ($script:tick % $DADOS_A_CADA -eq 0) {
        try { Atualizar-Dados } catch { Log "Atualizar dados: $_" }
    } elseif ($aberta) {
        Atualizar-Sistema
    }
})

# ---------- INICIO ----------
$el.Hora.Text = (Get-Date).ToString('HH:mm')
try { Atualizar-Dados } catch { Log "Inicio: $_" }
$timer.Start()
$janela.Add_Closed({ $timer.Stop() })
[void]$janela.ShowDialog()
