#!/bin/sh
# Lançador do Notch 2.0 no Linux.
#   notch.sh           abre o notch (se já estiver aberto, a segunda instância sai sozinha)
#   notch.sh --reabrir fecha o notch aberto (SIGTERM; sem sair em 15 s, encerra à força) e abre ESTA versão
#   notch.sh --dev     usa a interface do `npm run dev` (http://127.0.0.1:5173/)
#   notch.sh --diagnostico   imprime o que o notch enxerga (sistema, hooks, sessões, uso, log) para colar numa conversa; só leitura
# --ozone-platform=x11: o Electron recente tenta Wayland sozinho; o notch só funciona no X11.
# Electron: o do clone (node_modules/electron/dist) ou, no pacote, o da versão (a ligação electron/ criada pelo instalar-linux.sh).
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ELECTRON="$DIR/node_modules/electron/dist/electron"
if [ ! -x "$ELECTRON" ]; then ELECTRON="$DIR/../../electron/electron"; fi
# Raiz estável da instalação (pasta com notch/claude; no pacote, a ligação "atual"): o host grava ela nos hooks e na status line
NOTCH_APP_DIR=$(CDPATH= cd -- "$DIR/../.." && pwd)
export NOTCH_APP_DIR

# O que dizer quando falta o Electron: o pacote se conserta pelo comando de instalar; o clone, pelo instalar.sh
sem_electron() {
  if [ -f "$NOTCH_APP_DIR/pacote.json" ]; then
    echo "Electron não encontrado. Rode de novo o comando de instalar: curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh" >&2
  else
    echo "Electron não instalado. Rode: $DIR/instalar.sh" >&2
  fi
}

if [ "$1" = "--diagnostico" ]; then
  # não abre janela: usa o node do PATH ou, sem ele, o próprio Electron rodando como node
  if command -v node >/dev/null 2>&1; then exec node "$DIR/diagnostico.js"; fi
  if [ -x "$ELECTRON" ]; then ELECTRON_RUN_AS_NODE=1 exec "$ELECTRON" "$DIR/diagnostico.js"; fi
  echo "Nem node nem Electron encontrados." >&2
  sem_electron
  exit 1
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
