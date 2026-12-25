#!/bin/sh
# Lançador do Notch 2.0 no Linux.
#   notch.sh           abre o notch (se já estiver aberto, a segunda instância sai sozinha)
#   notch.sh --reabrir fecha o notch aberto (SIGTERM; sem sair em 15 s, encerra à força) e abre ESTA versão
#   notch.sh --dev     usa a interface do `npm run dev` (http://127.0.0.1:5173/)
#   notch.sh --diagnostico   imprime o que o notch enxerga (sistema, desktop, hooks, sessões, uso, log) para colar numa conversa; só leitura
# Numa sessão Wayland não abre: avisa e sai com 3. NOTCH_XWAYLAND=1 abre assim mesmo, pelo XWayland e sem garantia.
# --ozone-platform=x11: o Electron recente tenta Wayland sozinho; o notch só funciona no X11.
# Electron: o do clone (node_modules/electron/dist) ou, no pacote, o da versão (a ligação electron/ criada pelo instalar-linux.sh).
DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
ELECTRON="$DIR/node_modules/electron/dist/electron"
if [ ! -x "$ELECTRON" ]; then ELECTRON="$DIR/../../electron/electron"; fi
# Raiz estável da instalação (pasta com notch/claude; no pacote, a ligação "atual"): o host grava ela nos hooks e na status line
NOTCH_APP_DIR=$(CDPATH='' cd -- "$DIR/../.." && pwd)
export NOTCH_APP_DIR

# O que dizer quando falta o Electron: o pacote se conserta pelo comando de instalar; o clone, pelo instalar.sh
sem_electron() {
  if [ -f "$NOTCH_APP_DIR/pacote.json" ]; then
    echo "Electron não encontrado. Rode de novo o comando de instalar: curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh" >&2
  else
    echo "Electron não instalado. Rode: $DIR/instalar.sh" >&2
  fi
}

# dica_x11: como ter uma sessão X11 no desktop de agora (função igual no instalar-linux.sh e no notch.sh; diag-desktop.test.js compara)
dica_x11() {
  outros="Para usar o notch, escolha no login (ou instale) um desktop que ainda tem X11: Cinnamon, Xfce, MATE ou i3."
  case "$(printf '%s' "${XDG_CURRENT_DESKTOP:-}" | tr '[:upper:]' '[:lower:]')" in
    *cinnamon*) echo "Na tela de login, escolha a sessão 'Cinnamon' (a que não diz 'on Wayland')." ;;
    *xfce*) echo "Na tela de login, escolha a sessão 'Xfce Session' (a que não diz 'Wayland')." ;;
    *mate*) echo "Na tela de login, escolha a sessão 'MATE' (a que não diz 'Wayland')." ;;
    *kde*)
      # "plasmashell 6.7.2" -> 607
      v=$(plasmashell --version 2>/dev/null </dev/null | sed -n 's/^[^0-9]*\([0-9][0-9]*\)\.\([0-9][0-9]*\).*/\1 \2/p' | head -n 1)
      if [ -n "$v" ] && [ $((${v% *} * 100 + ${v#* })) -ge 608 ]; then
        echo "O KDE Plasma 6.8 em diante não tem mais sessão X11. $outros"
      else
        echo "Na tela de login, escolha a sessão 'Plasma (X11)'. Se ela não aparece, instale o pacote dela (plasma-session-x11 ou plasma-workspace-x11). O Plasma 6.8 em diante não tem mais sessão X11."
      fi
      ;;
    *budgie*) echo "$outros" ;;
    *gnome*)
      v=$(gnome-shell --version 2>/dev/null </dev/null | sed -n 's/^[^0-9]*\([0-9][0-9]*\).*/\1/p' | head -n 1)
      if [ "${v:-0}" -ge 50 ]; then
        echo "O GNOME 50 em diante não tem mais sessão X11. $outros"
      else
        echo "Na tela de login, clique na engrenagem e escolha 'GNOME on Xorg' (ou 'Ubuntu on Xorg'). Se ela não aparece, o seu sistema já tirou a sessão X11. $outros"
      fi
      ;;
    *) echo "$outros" ;;
  esac
}

if [ "$1" = "--diagnostico" ]; then
  # não abre janela: usa o node do PATH ou, sem ele, o próprio Electron rodando como node
  if command -v node >/dev/null 2>&1; then exec node "$DIR/diagnostico.js"; fi
  if [ -x "$ELECTRON" ]; then ELECTRON_RUN_AS_NODE=1 exec "$ELECTRON" "$DIR/diagnostico.js"; fi
  echo "Nem node nem Electron encontrados." >&2
  sem_electron
  exit 1
fi

if [ "${XDG_SESSION_TYPE:-}" = "wayland" ] && [ "${NOTCH_XWAYLAND:-}" != "1" ]; then
  recado="O notch não funciona no Wayland. $(dica_x11)"
  echo "$recado" >&2
  echo "Para abrir assim mesmo, sem garantia: NOTCH_XWAYLAND=1 $0" >&2
  # no início automático não há terminal: o aviso vai como notificação (em segundo plano: sem quem a mostre, o notify-send demora)
  if command -v notify-send >/dev/null 2>&1; then notify-send "Notch" "$recado" </dev/null >/dev/null 2>&1 & fi
  exit 3
fi

if [ ! -x "$ELECTRON" ]; then
  sem_electron
  exit 1
fi
unset ELECTRON_RUN_AS_NODE

DATA="${NOTCH_DATA_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/gustavo-notch}"
PIDFILE="$DATA/notch-linux.pid"

# vivo <pid>: o processo existe e não é zumbi (um filho já morto que ninguém recolheu ainda responde ao kill -0)
vivo() {
  kill -0 "$1" 2>/dev/null || return 1
  if grep -q '^State:[[:space:]]*Z' "/proc/$1/status" 2>/dev/null; then return 1; fi
  return 0
}

if [ "$1" = "--reabrir" ]; then
  shift
  old=$(cat "$PIDFILE" 2>/dev/null)
  if [ -n "$old" ] && vivo "$old" && grep -q electron "/proc/$old/cmdline" 2>/dev/null; then
    # O notch aberto recebe SIGTERM (o main.js trata com app.quit), e ESTE script abre a versão certa. Não usa o relançamento
    # do próprio Electron (app.relaunch): depois de uma atualização ele reabriria o Electron e a pasta da versão ANTIGA.
    kill -TERM "$old" 2>/dev/null
    i=0
    while vivo "$old" && [ "$i" -lt 30 ]; do sleep 0.5; i=$((i + 1)); done
    if vivo "$old"; then
      echo "notch travado: encerrando à força ($old)" >&2
      kill -9 "$old" 2>/dev/null
      rm -f "$PIDFILE"
      sleep 0.5
    fi
  fi
fi

exec "$ELECTRON" --ozone-platform=x11 "$DIR" "$@"
