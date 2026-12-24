# ---------- PERFIS: TROCAR SOZINHO ----------
# Encaixe da parte 3 (docs/planos/perfis.md §5): o resto do host já chama estas funções; por enquanto elas não fazem nada e a capacidade profilesAuto é falsa.
# Usa:       nada por enquanto
# Expõe:     $PROFILE_AUTO_READY, Select-BootProfile, Sync-ProfileAuto, Stop-ProfileAuto, Set-ProfileChoice, Invoke-ProfileAutoAction
# Mensagens: profileAutoAsk, profileAuto (da interface); profileAutoState (para a interface)

$PROFILE_AUTO_READY = $false   # capacidade profilesAuto (capabilities.ps1)

# Na abertura, entre a leitura dos ajustes e a hora de aplicá-los: decide o perfil antes de desenhar (trocar com Switch-NotchProfile -Boot)
function Select-BootProfile { }

# Fim de Update-ScreenState: Modo Jogo, tela cheia ou telas mudaram
function Sync-ProfileAuto { }

# Notch fechando: para timers e vigias
function Stop-ProfileAuto { }

# Escolha manual do perfil $id: anota em $section (cópia de "perfis" que será gravada logo em seguida) o campo `escolha`
function Set-ProfileChoice($section, [string]$id) { }

function Invoke-ProfileAutoAction($msg) { }
