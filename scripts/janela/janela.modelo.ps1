# Instalador do Notch 2.0 em janela (@@VERSAO@@). Uma linha no Win+R:
#   powershell -nop -c "irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/janela.ps1|iex"
# Compila a janela (C# + WPF) em memoria e abre. A janela roda o instalar.ps1 embutido (o mesmo da release) com -Sim.
# Gerado por scripts\janela\montar-janela.ps1: nao edite o anexo da release.
# IMPORTANTE: so ASCII (o iex le o texto sem charset). Tudo fica dentro de uma funcao chamada na ultima linha:
# download cortado nao compila e nao roda pela metade. Nunca "exit" fora do -File (fecharia o terminal de quem colou a linha).
function Start-NotchJanela {
    param([string[]]$Argumentos = @())
    $ErrorActionPreference = 'Stop'
    $teste = ($env:NOTCH_TESTE -eq '1')
    $codigo = 1
    try {
        if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { throw ('O PowerShell esta em modo ' + $ExecutionContext.SessionState.LanguageMode + ': a politica da empresa bloqueia. Fale com o TI.') }
        if ([Threading.Thread]::CurrentThread.GetApartmentState() -ne [Threading.ApartmentState]::STA) { throw 'Abra o PowerShell 5.1 normal (powershell.exe): este precisa de STA para desenhar a janela.' }
        Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Web.Extensions
        if (-not ('NotchSetup.App' -as [type])) {
            $cs = @'
@@CS@@
'@
            Add-Type -TypeDefinition $cs -ReferencedAssemblies @('PresentationFramework', 'PresentationCore', 'WindowsBase', 'System.Xaml', 'System.Web.Extensions', 'System.Core')
        }
        $xaml = @'
@@XAML@@
'@
        $instalar = @'
@@INSTALAR@@
'@
        $argsApp = @($Argumentos)
        if ($teste -and $env:NOTCH_JANELA_TESTE) { $argsApp = @('--teste', $env:NOTCH_JANELA_TESTE) }
        $codigo = [int][NotchSetup.App]::Run($xaml, $instalar, [string[]]$argsApp)
    } catch {
        $arq = Join-Path ([IO.Path]::GetTempPath()) 'notch-instalador-erro.txt'
        $texto = "O instalador do Notch 2.0 nao conseguiu abrir a janela.`r`n`r`n$($_.Exception.Message)`r`n`r`nPara instalar pelo console, veja notch2\INSTALAR.md.`r`n"
        try { [IO.File]::WriteAllText($arq, $texto, (New-Object Text.UTF8Encoding $true)) } catch {}
        Write-Host $texto -ForegroundColor Red
        if (-not $teste) { try { Start-Process notepad.exe -ArgumentList ('"' + $arq + '"') } catch {} }
        $codigo = 1
    }
    if ($PSCommandPath) { exit $codigo }
    return $codigo
}
Start-NotchJanela
