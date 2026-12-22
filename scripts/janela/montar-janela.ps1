# Monta a janela de instalação do Notch 2.0 (docs/planos/instalador-janela.md, notch2/CONTRATOS.md §10.12).
#   janela.ps1          o mesmo C# + XAML + instalar.ps1, num arquivo só (uma linha no Win+R)
#   Instalar-Notch.exe  o mesmo C#, compilado com o csc do Windows (só sem -SoScript)
#   *.sha256            formato do sha256sum: "<hash>  <nome>", dois espaços, minúsculas, LF
# Nada é gravado dentro do repositório: tudo vai para -Saida (e arquivos de trabalho para %TEMP%).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\janela\montar-janela.ps1 -Saida <pasta> -Tag v0.9.0 [-SoScript] [-Raiz <repo>]
param([string]$Saida = '', [string]$Tag = 'v0.0.0', [switch]$SoScript, [string]$Raiz = '')
$ErrorActionPreference = 'Stop'
if (-not $Raiz) { $Raiz = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
$UTF8 = New-Object System.Text.UTF8Encoding $false

# Troca cada caractere acima de ASCII: \uXXXX no C#, &#xXXXX; no XAML. O arquivo sai só com ASCII, então nenhum
# charset errado (iex, csc sem BOM) estraga acento.
function ConvertTo-AsciiText([string]$texto, [string]$formato) {
    $sb = New-Object System.Text.StringBuilder
    for ($i = 0; $i -lt $texto.Length; $i++) {
        $c = $texto[$i]
        if ([int]$c -lt 128) { [void]$sb.Append($c); continue }
        if ($formato -eq 'cs') { [void]$sb.Append(('\u{0:x4}' -f [int]$c)); continue }
        $cp = [int]$c
        if ([char]::IsHighSurrogate($c) -and $i + 1 -lt $texto.Length) { $cp = [char]::ConvertToUtf32($c, $texto[$i + 1]); $i++ }
        [void]$sb.Append(('&#x{0:X};' -f $cp))
    }
    $sb.ToString()
}

function Test-Ascii([string]$texto) {
    foreach ($c in $texto.ToCharArray()) { if ([int]$c -gt 127) { return $false } }
    $true
}

# Texto C# -> só ASCII. Recusa acento dentro de @"..." (lá o \uXXXX não vale)
function ConvertTo-AsciiCs([string]$cs) {
    foreach ($m in [regex]::Matches($cs, '@"(?:[^"]|"")*"')) {
        if (-not (Test-Ascii $m.Value)) { throw "janela.cs tem acento dentro de uma string @`"...`": $($m.Value.Substring(0, [Math]::Min(60, $m.Value.Length)))" }
    }
    ConvertTo-AsciiText $cs 'cs'
}

# Fonte do Main do exe: lê o XAML e o instalar.ps1 dos recursos embutidos e chama a janela
function New-EntrySource {
    @'
using System;
using System.IO;
using System.Reflection;
using System.Text;

namespace NotchSetup
{
    public static class Program
    {
        static string Resource(string name)
        {
            Assembly a = Assembly.GetExecutingAssembly();
            using (Stream s = a.GetManifestResourceStream(name))
            {
                if (s == null) throw new InvalidOperationException("Faltou o recurso " + name);
                using (StreamReader r = new StreamReader(s, new UTF8Encoding(false))) { return r.ReadToEnd(); }
            }
        }

        [STAThread]
        public static int Main(string[] args)
        {
            return App.Run(Resource("janela.xaml"), Resource("instalar.ps1"), args);
        }
    }
}
'@
}

# Nome, editor e versão do exe (a aba Detalhes das Propriedades e o que o antivírus lê)
function New-AssemblyInfoSource([string]$versao4) {
    @"
using System.Reflection;
[assembly: AssemblyTitle("Instalador do Notch 2.0")]
[assembly: AssemblyDescription("Instala o Notch 2.0 s\u00f3 para o seu usu\u00e1rio, sem administrador.")]
[assembly: AssemblyCompany("Gustavo Satig")]
[assembly: AssemblyProduct("Notch 2.0")]
[assembly: AssemblyCopyright("Gustavo Satig")]
[assembly: AssemblyVersion("$versao4")]
[assembly: AssemblyFileVersion("$versao4")]
"@
}

function Get-Version4([string]$tag) {
    if ($tag -match '^v?(\d+)\.(\d+)\.(\d+)$') { return "$($Matches[1]).$($Matches[2]).$($Matches[3]).0" }
    '0.0.0.0'
}

function Write-Sha256([string]$arquivo) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($arquivo)
    try { $h = ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLower() } finally { $fs.Dispose(); $sha.Dispose() }
    [IO.File]::WriteAllText("$arquivo.sha256", "$h  $(Split-Path $arquivo -Leaf)`n", $UTF8)
    $h
}

# Monta o janela.ps1 a partir do modelo e das três partes. Devolve o texto (só ASCII)
function New-JanelaScript([string]$raiz, [string]$tag) {
    $dir = Join-Path $raiz 'scripts\janela'
    $cs = ConvertTo-AsciiCs ([IO.File]::ReadAllText((Join-Path $dir 'janela.cs'), [Text.Encoding]::UTF8))
    $xaml = ConvertTo-AsciiText ([IO.File]::ReadAllText((Join-Path $dir 'janela.xaml'), [Text.Encoding]::UTF8)) 'xaml'
    $instalar = [IO.File]::ReadAllText((Join-Path $raiz 'scripts\instalar.ps1'), [Text.Encoding]::UTF8)
    if ($instalar.Length -gt 0 -and [int]$instalar[0] -eq 0xFEFF) { $instalar = $instalar.Substring(1) }
    $modelo = [IO.File]::ReadAllText((Join-Path $dir 'janela.modelo.ps1'), [Text.Encoding]::UTF8)
    if (-not (Test-Ascii $instalar)) { throw 'scripts\instalar.ps1 tem caractere acima de ASCII (ele precisa ser ASCII puro).' }
    if (-not (Test-Ascii $modelo)) { throw 'janela.modelo.ps1 tem caractere acima de ASCII.' }
    foreach ($parte in @(@('janela.cs', $cs), @('janela.xaml', $xaml), @('instalar.ps1', $instalar))) {
        if ($parte[1] -match "(?m)^'@") { throw "$($parte[0]) tem uma linha começando com '@: fecharia o texto embutido antes da hora." }
    }
    foreach ($marca in '@@CS@@', '@@XAML@@', '@@INSTALAR@@') { if ($modelo.IndexOf($marca) -lt 0) { throw "O modelo não tem $marca." } }
    $saida = $modelo.Replace('@@VERSAO@@', $tag).Replace('@@CS@@', $cs.TrimEnd("`r", "`n")).Replace('@@XAML@@', $xaml.TrimEnd("`r", "`n")).Replace('@@INSTALAR@@', $instalar.TrimEnd("`r", "`n"))
    $saida = $saida -replace "`r`n", "`n"
    if (-not (Test-Ascii $saida)) { throw 'O janela.ps1 montado ficou com caractere acima de ASCII.' }
    $erros = $null
    [void][Management.Automation.Language.Parser]::ParseInput($saida, [ref]$null, [ref]$erros)
    if ($erros -and $erros.Count -gt 0) { throw "O janela.ps1 montado não passa no parser: $($erros[0].Message) (linha $($erros[0].Extent.StartLineNumber))." }
    $saida
}

function Build-Exe([string]$raiz, [string]$tag, [string]$saidaDir) {
    $dir = Join-Path $raiz 'scripts\janela'
    $fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
    $csc = Join-Path $fw 'csc.exe'
    if (-not (Test-Path $csc)) { throw "Não achei o csc.exe em $fw." }
    $icone = Join-Path $raiz 'notch2\notch.ico'
    if (-not (Test-Path $icone)) { throw "Não achei o ícone $icone." }
    $trab = Join-Path ([IO.Path]::GetTempPath()) ('notch-janela-montar-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Force -Path $trab
    try {
        [IO.File]::WriteAllText((Join-Path $trab 'janela.cs'), (ConvertTo-AsciiCs ([IO.File]::ReadAllText((Join-Path $dir 'janela.cs'), [Text.Encoding]::UTF8))), $UTF8)
        [IO.File]::WriteAllText((Join-Path $trab 'janela.xaml'), (ConvertTo-AsciiText ([IO.File]::ReadAllText((Join-Path $dir 'janela.xaml'), [Text.Encoding]::UTF8)) 'xaml'), $UTF8)
        [IO.File]::WriteAllText((Join-Path $trab 'entrada.cs'), (New-EntrySource), $UTF8)
        [IO.File]::WriteAllText((Join-Path $trab 'versao.cs'), (ConvertTo-AsciiText (New-AssemblyInfoSource (Get-Version4 $tag)) 'cs'), $UTF8)
        Copy-Item (Join-Path $raiz 'scripts\instalar.ps1') (Join-Path $trab 'instalar.ps1')
        $refs = @(
            (Join-Path $fw 'WPF\PresentationFramework.dll'), (Join-Path $fw 'WPF\PresentationCore.dll'), (Join-Path $fw 'WPF\WindowsBase.dll'),
            (Join-Path $fw 'System.Xaml.dll'), (Join-Path $fw 'System.Web.Extensions.dll'), (Join-Path $fw 'System.Core.dll'), (Join-Path $fw 'System.dll')
        )
        foreach ($r in $refs) { if (-not (Test-Path $r)) { throw "Faltou a referência $r." } }
        $exe = Join-Path $saidaDir 'Instalar-Notch.exe'
        if (Test-Path $exe) { Remove-Item $exe -Force }
        $csArgs = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/debug-', '/warn:3', "/out:$exe", "/win32icon:$icone", "/win32manifest:$(Join-Path $dir 'Instalar-Notch.manifest')",
            "/resource:$(Join-Path $trab 'janela.xaml'),janela.xaml", "/resource:$(Join-Path $trab 'instalar.ps1'),instalar.ps1")
        foreach ($r in $refs) { $csArgs += "/reference:$r" }
        $csArgs += @((Join-Path $trab 'janela.cs'), (Join-Path $trab 'entrada.cs'), (Join-Path $trab 'versao.cs'))
        $saidaCsc = & $csc @csArgs 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path $exe)) { throw "O csc falhou:`n$saidaCsc" }
        if ($saidaCsc.Trim()) { Write-Host $saidaCsc.Trim() }
        $exe
    } finally { Remove-Item -LiteralPath $trab -Recurse -Force -ErrorAction SilentlyContinue }
}

# Dot-source (testes): só as funções
if ($MyInvocation.InvocationName -eq '.') { return }

if (-not $Saida) { throw 'Falta -Saida <pasta>.' }
$Saida = [IO.Path]::GetFullPath($Saida)
if ($Saida.TrimEnd('\') -ieq [IO.Path]::GetFullPath($Raiz).TrimEnd('\') -or $Saida.StartsWith([IO.Path]::GetFullPath($Raiz).TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'A saída não pode ficar dentro do repositório.' }
$null = New-Item -ItemType Directory -Force -Path $Saida

$texto = New-JanelaScript $Raiz $Tag
$ps1 = Join-Path $Saida 'janela.ps1'
[IO.File]::WriteAllText($ps1, $texto, $UTF8)
$h = Write-Sha256 $ps1
Write-Host "janela.ps1  $([Math]::Round($texto.Length / 1024)) KB  sha256 $h"

if (-not $SoScript) {
    $exe = Build-Exe $Raiz $Tag $Saida
    $h2 = Write-Sha256 $exe
    Write-Host "Instalar-Notch.exe  $([Math]::Round((Get-Item $exe).Length / 1024)) KB  sha256 $h2"
}
