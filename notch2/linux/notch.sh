#!/bin/sh
# Lançador do Notch 2.0 no Linux.
#   notch.sh           abre o notch (se já estiver aberto, a segunda instância sai sozinha)
#   notch.sh --reabrir fecha o notch aberto e abre de novo (sem resposta em 15 s, encerra à força)
#   notch.sh --dev     usa a interface do `npm run dev` (http://127.0.0.1:5173/)
#   notch.sh --diagnostico   imprime o que o notch enxerga (sistema, hooks, sessões, uso, log) para colar numa conversa; só leitura
# --ozone-platform=x11: o Electron recente tenta Wayland sozinho; o notch só funciona no X11.
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ELECTRON="$DIR/node_modules/electron/dist/electron"
# Raiz estável da instalação (pasta com notch/claude; no pacote, a ligação "atual"): o host grava ela nos hooks e na status line
NOTCH_APP_DIR=$(CDPATH= cd -- "$DIR/../.." && pwd)
export NOTCH_APP_DIR

if [ "$1" = "--diagnostico" ]; then
  # não abre janela: usa o node do PATH ou, sem ele, o próprio Electron rodando como node
  if command -v node >/dev/null 2>&1; then exec node "$DIR/diagnostico.js"; fi
  if [ -x "$ELECTRON" ]; then ELECTRON_RUN_AS_NODE=1 exec "$ELECTRON" "$DIR/diagnostico.js"; fi
  echo "Nem node nem Electron encontrados. Rode: $DIR/instalar.sh" >&2
  exit 1
fi

if [ ! -x "$ELECTRON" ]; then
  echo "Electron não instalado. Rode: $DIR/instalar.sh" >&2
  exit 1
fi
unset ELECTRON_RUN_AS_NODE

DATA="${NOTCH_DATA_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/gustavo-notch}"
PIDFILE="$DATA/notch-linux.pid"

if [ "$1" = "--reabrir" ]; then
  shift
  old=$(cat "$PIDFILE" 2>/dev/null)
  if [ -n "$old" ] && kill -0 "$old" 2>/dev/null && grep -q electron "/proc/$old/cmdline" 2>/dev/null; then
    # a instância aberta recebe o pedido (second-instance), reinicia sozinha e sai
    "$ELECTRON" --ozone-platform=x11 "$DIR" --reabrir >/dev/null 2>&1
    i=0
    while kill -0 "$old" 2>/dev/null && [ "$i" -lt 30 ]; do sleep 0.5; i=$((i + 1)); done
    if kill -0 "$old" 2>/dev/null; then
      echo "notch travado: encerrando à força ($old)" >&2
      kill -9 "$old" 2>/dev/null
      rm -f "$PIDFILE"
    else
      exit 0
    fi
  fi
fi

exec "$ELECTRON" --ozone-platform=x11 "$DIR" "$@"
