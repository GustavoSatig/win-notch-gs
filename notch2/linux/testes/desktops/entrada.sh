#!/bin/sh
# Bateria dos desktops: sobe um Xvfb próprio com UM gerenciador de janelas e roda o casos.js nele. Quem chama: rodar.ps1, no container.
#   entrada.sh <i3|openbox|xfwm4|marco|mutter|muffin|kwin> <sem|picom|nativo>
# Variáveis (os padrões são os do container):
#   NOTCH_REPO=/repo                          repositório (só leitura; o que se usa é copiado para uma pasta temporária)
#   NOTCH_MODULOS=/opt/notch/node_modules     dependências do notch, com o Electron
#   NOTCH_SAIDA=/saida                        onde ficam as capturas e os logs
#   NOTCH_CASOS=1,3                           só estes casos (padrão: todos)
#   NOTCH_X=99                                número do display do Xvfb (90 a 99)
#   NOTCH_DESKTOPS_FORA=1                     deixa rodar fora de um container (ex.: WSL); aí o Electron mantém o sandbox dele
# Saída: o código do casos.js (0 como esperado, 1 falha sem marca, 3 só marcas para tirar) ou 2 se não deu para rodar.
set -u

falhar() { echo "entrada.sh: $*" >&2; exit 2; }

# --- Segunda metade: já dentro do dbus-run-session (barramento de sessão só desta rodada) ---
if [ "${1:-}" = "--sessao" ]; then
  exec 2>&4 4>&-
  WM=$2; RODADA=$3; T=$4
  LOGWM="$NOTCH_SAIDA/$WM-$RODADA-wm.log"

  # opcao <programa> <opção>: devolve a opção só se o programa a conhece (muda entre versões do WM)
  opcao() {
    if { timeout 10 "$1" --help; timeout 10 "$1" --help-all; } </dev/null 2>&1 | grep -q -e "$2"; then printf '%s' "$2"; fi
  }
  # ajuste <esquema> <chave> <valor>: gsettings no arquivo desta rodada; chave que não existe só avisa
  ajuste() { gsettings set "$1" "$2" "$3" 2>>"$LOGWM" || echo "aviso: gsettings $1 $2 não existe aqui"; }

  : > "$LOGWM"
  case "$WM" in
    i3)
      printf '%s\n' '# i3 config file (v4)' 'font pango:monospace 9' 'focus_follows_mouse no' > "$T/i3.conf"
      i3 -c "$T/i3.conf" >>"$LOGWM" 2>&1 & ;;
    openbox) openbox >>"$LOGWM" 2>&1 & ;;
    xfwm4) xfwm4 >>"$LOGWM" 2>&1 & ;;
    marco)
      ajuste org.mate.Marco.general num-workspaces 2
      # shellcheck disable=SC2046 # opção ausente = nenhum argumento
      marco $(opcao marco --sm-disable) >>"$LOGWM" 2>&1 & ;;
    mutter)
      ajuste org.gnome.mutter dynamic-workspaces false
      ajuste org.gnome.desktop.wm.preferences num-workspaces 2
      # shellcheck disable=SC2046
      mutter $(opcao mutter --x11) $(opcao mutter --sm-disable) >>"$LOGWM" 2>&1 & ;;
    muffin)
      ajuste org.cinnamon.muffin dynamic-workspaces false
      ajuste org.cinnamon.desktop.wm.preferences num-workspaces 2
      # shellcheck disable=SC2046
      muffin $(opcao muffin --x11) $(opcao muffin --sm-disable) >>"$LOGWM" 2>&1 & ;;
    kwin)
      printf '%s\n' '[Desktops]' 'Number=2' 'Rows=1' > "$XDG_CONFIG_HOME/kwinrc"
      QT_QPA_PLATFORM=xcb kwin_x11 >>"$LOGWM" 2>&1 & ;;
  esac
  PIDWM=$!
  PIDPICOM=
  if [ "$RODADA" = picom ]; then
    picom --backend xrender --config /dev/null >"$NOTCH_SAIDA/$WM-$RODADA-picom.log" 2>&1 &
    PIDPICOM=$!
  fi

  "${NOTCH_NODE:-node}" "$NOTCH_LINUX/testes/desktops/casos.js" "$WM" "$RODADA"
  RC=$?
  if [ "$RC" -eq 2 ]; then echo "--- fim do log do $WM"; tail -n 25 "$LOGWM"; fi
  # shellcheck disable=SC2086 # sem picom = nenhum argumento
  kill $PIDPICOM "$PIDWM" 2>/dev/null
  exit "$RC"
fi

# --- Primeira metade: conferências, cópia, Xvfb ---
WM=${1:-}; RODADA=${2:-nativo}
case "$WM:$RODADA" in
  i3:sem|i3:picom|openbox:sem|openbox:picom) ;;
  xfwm4:nativo|marco:nativo|mutter:nativo|muffin:nativo|kwin:nativo) ;;
  *) falhar "não conheço '$WM' com a rodada '$RODADA'" ;;
esac

# --no-sandbox só dentro do container: fora dele o Electron fica com o sandbox normal
NOTCH_SEM_SANDBOX=
if [ -f /.dockerenv ]; then
  NOTCH_SEM_SANDBOX=1
elif [ "${NOTCH_DESKTOPS_FORA:-}" != 1 ]; then
  falhar "isto é para rodar no container (rodar.ps1). Fora dele, só com NOTCH_DESKTOPS_FORA=1"
fi

REPO=${NOTCH_REPO:-/repo}
MODULOS=${NOTCH_MODULOS:-/opt/notch/node_modules}
NOTCH_SAIDA=${NOTCH_SAIDA:-/saida}
[ -f "$REPO/notch2/linux/main.js" ] || falhar "não achei o notch em $REPO"
[ -f "$REPO/notch2/ui/dist/index.html" ] || falhar "falta a interface pronta em $REPO/notch2/ui/dist (npm run build em notch2/ui)"
[ -x "$MODULOS/electron/dist/electron" ] || falhar "não achei o Electron em $MODULOS"
mkdir -p "$NOTCH_SAIDA" && [ -w "$NOTCH_SAIDA" ] || falhar "não dá para gravar em $NOTCH_SAIDA"

T=$(mktemp -d "${TMPDIR:-/tmp}/notch-desktops.XXXXXX") || falhar "sem pasta temporária"
PIDX=
terminar() { [ -n "$PIDX" ] && kill "$PIDX" 2>/dev/null; rm -rf "$T"; }
trap terminar EXIT
trap 'exit 130' INT TERM

# Só o que o notch usa, sem o node_modules da máquina (é de Windows); as dependências são as da imagem
mkdir -p "$T/repo"
tar -C "$REPO" --exclude=notch2/linux/node_modules -cf - notch2/linux notch2/ui/dist notch/claude | tar -C "$T/repo" -xf - || falhar "não consegui copiar o notch"
ln -s "$MODULOS" "$T/repo/notch2/linux/node_modules"

# Tudo do usuário vai para a pasta temporária; o D-Bus do sistema aponta para o nada (nenhum serviço real é tocado)
export NOTCH_SAIDA NOTCH_SEM_SANDBOX NOTCH_LINUX="$T/repo/notch2/linux" NOTCH_TEMP="$T"
export HOME="$T/home" XDG_CONFIG_HOME="$T/home/.config" XDG_DATA_HOME="$T/home/.local/share" XDG_STATE_HOME="$T/home/.local/state" XDG_CACHE_HOME="$T/home/.cache" XDG_RUNTIME_DIR="$T/run"
export DBUS_SYSTEM_BUS_ADDRESS="unix:path=$T/sem-barramento" GSETTINGS_BACKEND=keyfile XDG_SESSION_TYPE=x11 LIBGL_ALWAYS_SOFTWARE=1 LC_ALL=C.UTF-8
unset WAYLAND_DISPLAY PULSE_SERVER XDG_CURRENT_DESKTOP I3SOCK NOTCH_DATA_DIR NOTCH_DIST NOTCH_APP_DIR ELECTRON_RUN_AS_NODE
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME"
mkdir -m 700 "$XDG_RUNTIME_DIR"

# Xvfb próprio, de :90 a :99: nunca o DISPLAY que veio de fora
N=${NOTCH_X:-99}
case "$N" in 9[0-9]) ;; *) falhar "NOTCH_X vai de 90 a 99" ;; esac
if [ -e "/tmp/.X$N-lock" ]; then falhar "já existe um X em :$N"; fi
export DISPLAY=":$N"
Xvfb "$DISPLAY" -screen 0 1920x1080x24 -nolisten tcp -noreset >"$NOTCH_SAIDA/$WM-$RODADA-xvfb.log" 2>&1 &
PIDX=$!
i=0
until xdotool getdisplaygeometry >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 50 ] || ! kill -0 "$PIDX" 2>/dev/null; then falhar "o Xvfb não subiu (veja $WM-$RODADA-xvfb.log)"; fi
  sleep 0.2
done

# As mensagens do dbus-daemon vão para um log; as dos scripts voltam para a tela pelo descritor 4
dbus-run-session -- sh "$0" --sessao "$WM" "$RODADA" "$T" 4>&2 2>"$NOTCH_SAIDA/$WM-$RODADA-dbus.log"
exit $?
