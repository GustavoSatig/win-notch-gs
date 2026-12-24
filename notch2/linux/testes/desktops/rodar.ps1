# Bateria dos desktops no Docker: um container por gerenciador de janelas e rodada, um de cada vez.
#   -Construir   constrói a imagem (baixa da internet; só na primeira vez ou quando mudar o Dockerfile ou o package-lock.json);
#                sozinho, só constrói; com -Wm, constrói e roda
#   -Wm          i3, openbox, xfwm4, marco, mutter, muffin, kwin ou todos (padrão: i3, o primeiro critério)
#   -Casos       só estes casos, ex.: '6,8' (padrão: todos)
#   -Repo        repositório com a interface já compilada (padrão: o deste script)
#   -Saida       pasta das capturas e dos logs (padrão: uma nova em %TEMP%\notch-desktops)
#   -Simular     só mostra os comandos do docker, sem rodar nada
# O container roda sem rede, com 2 CPUs e 2 GB, sem privilégio e com o repositório só leitura.
# Saída: 0 tudo como o esperado.json, 1 falha sem marca, 2 não deu para rodar, 3 só marcas para tirar do esperado.json.
param(
  [ValidateSet('i3', 'openbox', 'xfwm4', 'marco', 'mutter', 'muffin', 'kwin', 'todos')][string]$Wm = 'i3',
  [ValidatePattern('^[0-9,]*$')][string]$Casos = '',
  [string]$Repo = '',
  [string]$Saida = '',
  [switch]$Construir,
  [switch]$Simular
)

$IMAGE = 'notch-desktops'
# A mesma tabela do regras.js: i3 e Openbox não têm compositor próprio
$ROUNDS = [ordered]@{
  i3 = @('sem', 'picom'); openbox = @('sem', 'picom')
  xfwm4 = @('nativo'); marco = @('nativo'); mutter = @('nativo'); muffin = @('nativo'); kwin = @('nativo')
}

if (-not $Repo) { $Repo = Join-Path $PSScriptRoot '..\..\..\..' }
$Repo = [IO.Path]::GetFullPath($Repo)
$linux = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))

# Mostra o comando e, sem -Simular, roda; devolve o código de saída do docker
function Invoke-Docker([string[]]$DockerArgs) {
  if ($Simular) { Write-Host ('docker ' + (($DockerArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' ')); return 0 }
  & docker @DockerArgs | Out-Host
  return $LASTEXITCODE
}

if ($Construir) {
  $code = Invoke-Docker @('build', '--platform', 'linux/amd64', '-t', $IMAGE, '-f', (Join-Path $PSScriptRoot 'Dockerfile'), $linux)
  if ($code -ne 0) { Write-Host 'A imagem não foi construída.'; exit 2 }
  if (-not $PSBoundParameters.ContainsKey('Wm')) { exit 0 }
}

if (-not $Simular) {
  if (-not (Test-Path -LiteralPath (Join-Path $Repo 'notch2\ui\dist\index.html'))) {
    Write-Host "Falta a interface pronta em $Repo\notch2\ui\dist. Rode o build em notch2\ui ou aponte -Repo para um clone que já a tenha."
    exit 2
  }
  & docker image inspect $IMAGE *> $null
  if ($LASTEXITCODE -ne 0) { Write-Host "A imagem $IMAGE não existe (ou o Docker está parado). Construa com: rodar.ps1 -Construir"; exit 2 }
}

if (-not $Saida) { $Saida = Join-Path $env:TEMP ('notch-desktops\' + (Get-Date -Format 'yyyyMMdd-HHmmss')) }
$Saida = [IO.Path]::GetFullPath($Saida)
if (-not $Simular) { New-Item -ItemType Directory -Force -Path $Saida | Out-Null }

$list = if ($Wm -eq 'todos') { @($ROUNDS.Keys) } else { @($Wm) }
$codes = @{}
foreach ($name in $list) {
  foreach ($round in $ROUNDS[$name]) {
    $runArgs = @(
      'run', '--rm', '--init', '--name', "$IMAGE-$name-$round",
      '--cpus', '2', '--memory', '2g', '--shm-size', '512m', '--network', 'none',
      '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      '--mount', "type=bind,source=$Repo,target=/repo,readonly",
      '--mount', "type=bind,source=$Saida,target=/saida",
      '--env', "NOTCH_CASOS=$Casos",
      $IMAGE, 'sh', '/repo/notch2/linux/testes/desktops/entrada.sh', $name, $round
    )
    $codes["$name $round"] = Invoke-Docker $runArgs
  }
}
if ($Simular) { exit 0 }

Write-Host ''
$words = @{ 0 = 'como esperado'; 1 = 'FALHOU'; 3 = 'como esperado, com marcas para tirar do esperado.json' }
foreach ($key in ($codes.Keys | Sort-Object)) {
  $code = [int]$codes[$key]
  $text = if ($words.ContainsKey($code)) { $words[$code] } else { "não rodou (código $code)" }
  Write-Host ('{0,-15} {1}' -f $key, $text)
}
Write-Host "Capturas e logs: $Saida"
$values = @($codes.Values | ForEach-Object { [int]$_ })
if ($values -contains 1) { exit 1 }
if (@($values | Where-Object { $_ -ne 0 -and $_ -ne 3 }).Count) { exit 2 }
if ($values -contains 3) { exit 3 }
exit 0
