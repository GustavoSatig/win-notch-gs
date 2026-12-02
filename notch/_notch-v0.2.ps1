# Notch do note (v0.2) - PowerShell + WPF (so componentes assinados pela Microsoft)
# Pilula preta no topo da tela: hora + CPU; com o mouse em cima expande e mostra CPU e RAM
# Fechar: botao direito na pilula
# Rodar: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File notch.ps1

# Para se o Windows rodar o script em modo restrito (Smart App Control / politicas)
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    Write-Host "Modo restrito: $($ExecutionContext.SessionState.LanguageMode). O notch precisa de FullLanguage." -ForegroundColor Red
    exit 1
}

# Bibliotecas de interface do Windows (ja instaladas e assinadas)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, Microsoft.VisualBasic

# ---------- CONFIG ----------
$INTERVALO_MS   = 1000   # atualizacao dos dados
$LARG_FECHADA   = 190    # largura da pilula fechada
$ALT_FECHADA    = 34     # altura da pilula fechada
$LARG_ABERTA    = 420    # largura da pilula aberta
$ALT_ABERTA     = 130    # altura da pilula aberta
$LARG_BARRA     = 250    # largura das barras de uso
$ANIM_MS        = 220    # duracao da animacao de abrir/fechar

# ---------- LAYOUT (XAML) ----------
# Janela transparente sem borda; so a pilula (Border preta) aparece
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        Topmost="True" ShowInTaskbar="False" ShowActivated="False" Focusable="False"
        ResizeMode="NoResize" Width="$($LARG_ABERTA + 40)" Height="$($ALT_ABERTA + 30)">
  <Grid VerticalAlignment="Top" HorizontalAlignment="Center">
    <Border x:Name="Pilula" Background="#000000" CornerRadius="17"
            Width="$LARG_FECHADA" Height="$ALT_FECHADA" Margin="0,6,0,0" ClipToBounds="True">
      <Grid>
        <StackPanel x:Name="Compacto" Orientation="Horizontal" HorizontalAlignment="Center"
                    VerticalAlignment="Top" Height="$ALT_FECHADA">
          <TextBlock x:Name="Hora" Text="--:--" Foreground="#F2F2F2" FontFamily="Segoe UI Variable Display"
                     FontSize="13" VerticalAlignment="Center"/>
          <Ellipse Width="4" Height="4" Fill="#555" Margin="10,0" VerticalAlignment="Center"/>
          <TextBlock Foreground="#9CA3AF" FontSize="13" VerticalAlignment="Center" FontFamily="Segoe UI Variable Display">
            <Run Text="CPU "/><Run x:Name="CpuCurto" Text="--" Foreground="#F2F2F2" FontWeight="SemiBold"/><Run Text="%"/>
          </TextBlock>
        </StackPanel>

        <StackPanel x:Name="Expandido" Margin="24,44,24,0" Opacity="0">
          <Grid Margin="0,4">
            <Grid.ColumnDefinitions><ColumnDefinition Width="44"/><ColumnDefinition Width="*"/><ColumnDefinition Width="70"/></Grid.ColumnDefinitions>
            <TextBlock Text="CPU" Foreground="#9CA3AF" FontSize="12"/>
            <Border Grid.Column="1" Height="6" Width="$LARG_BARRA" HorizontalAlignment="Left" Background="#222" CornerRadius="3">
              <Border x:Name="BarraCpu" HorizontalAlignment="Left" Width="0" Background="#34D399" CornerRadius="3"/>
            </Border>
            <TextBlock x:Name="CpuLongo" Grid.Column="2" Text="--%" Foreground="#F2F2F2" FontSize="12" HorizontalAlignment="Right"/>
          </Grid>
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
$el = @{}   # atalho para os elementos nomeados do XAML
'Pilula','Hora','CpuCurto','CpuLongo','BarraCpu','BarraRam','RamTxt','Expandido' | ForEach-Object { $el[$_] = $janela.FindName($_) }

# Centraliza no topo da tela principal
$area = [System.Windows.SystemParameters]::WorkArea
$janela.Left = $area.Left + ($area.Width - $janela.Width) / 2
$janela.Top  = 0

# ---------- DADOS DO SISTEMA ----------
# CPU: contador de desempenho do Windows (leitura rapida); se falhar, usa WMI
$contadorCpu = $null
try {
    $contadorCpu = New-Object System.Diagnostics.PerformanceCounter('Processor Information', '% Processor Utility', '_Total')
    [void]$contadorCpu.NextValue()   # primeira leitura sempre vem 0
} catch { $contadorCpu = $null }

function Ler-Cpu {
    if ($contadorCpu) { return [math]::Min(100, [math]::Round($contadorCpu.NextValue())) }
    return [math]::Round((Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime)
}

# RAM: total e disponivel em bytes
$infoPc = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
function Ler-Ram {
    $total = [double]$infoPc.TotalPhysicalMemory
    $usado = $total - [double]$infoPc.AvailablePhysicalMemory
    @{ Pct = [math]::Round($usado / $total * 100); Gb = '{0:N1}' -f ($usado / 1GB) }
}

# Cor conforme o uso: verde (<60), amarelo (<85), vermelho
function Cor-Uso($pct) {
    $hex = if ($pct -lt 60) { '#34D399' } elseif ($pct -lt 85) { '#FBBF24' } else { '#F87171' }
    [System.Windows.Media.BrushConverter]::new().ConvertFromString($hex)
}

# ---------- ATUALIZACAO ----------
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds($INTERVALO_MS)
$timer.Add_Tick({
    $cpu = Ler-Cpu
    $ram = Ler-Ram
    $el.Hora.Text     = (Get-Date).ToString('HH:mm')
    $el.CpuCurto.Text = $cpu
    $el.CpuLongo.Text = "$cpu%"
    $el.RamTxt.Text   = "$($ram.Gb) GB"

    # Barras so sao atualizadas com a pilula aberta (economiza trabalho)
    if ($el.Expandido.Opacity -gt 0) {
        $el.BarraCpu.Width      = $LARG_BARRA * $cpu / 100
        $el.BarraCpu.Background = Cor-Uso $cpu
        $el.BarraRam.Width      = $LARG_BARRA * $ram.Pct / 100
        $el.BarraRam.Background = Cor-Uso $ram.Pct
    }
})

# ---------- ANIMACAO ABRIR/FECHAR ----------
# Anima uma propriedade numerica do elemento ate o valor alvo
$suave = New-Object System.Windows.Media.Animation.CubicEase
$suave.EasingMode = 'EaseOut'
function Animar($elemento, $propriedade, $alvo) {
    $anim = New-Object System.Windows.Media.Animation.DoubleAnimation($alvo, [TimeSpan]::FromMilliseconds($ANIM_MS))
    $anim.EasingFunction = $suave
    $elemento.BeginAnimation($propriedade, $anim)
}

$el.Pilula.Add_MouseEnter({
    $el.Pilula.CornerRadius = 24
    Animar $el.Pilula ([System.Windows.FrameworkElement]::WidthProperty)  $LARG_ABERTA
    Animar $el.Pilula ([System.Windows.FrameworkElement]::HeightProperty) $ALT_ABERTA
    Animar $el.Expandido ([System.Windows.UIElement]::OpacityProperty) 1
})

$el.Pilula.Add_MouseLeave({
    $el.Pilula.CornerRadius = 17
    Animar $el.Pilula ([System.Windows.FrameworkElement]::WidthProperty)  $LARG_FECHADA
    Animar $el.Pilula ([System.Windows.FrameworkElement]::HeightProperty) $ALT_FECHADA
    Animar $el.Expandido ([System.Windows.UIElement]::OpacityProperty) 0
})

# Botao direito fecha o notch
$el.Pilula.Add_MouseRightButtonUp({ $janela.Close() })

# ---------- INICIO ----------
$timer.Start()
$janela.Add_Closed({ $timer.Stop() })
[void]$janela.ShowDialog()
