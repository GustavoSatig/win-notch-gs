#!/usr/bin/env bash
# Instala (ou atualiza) o Notch 2.0 no Linux. Não precisa de root e não edita o config do i3 nem do picom: só MOSTRA as linhas.
# Faz: compila a interface (notch2/ui), instala o host Electron (notch2/linux), instala os hooks do Claude Code
# (notch/claude/instalar-hooks.js, com backup) e liga o início automático (~/.config/autostart).
# Variáveis para testar sem tocar no sistema: NOTCH_CLAUDE_SETTINGS (settings.json do Claude), XDG_CONFIG_HOME, XDG_DATA_HOME, NOTCH_SKIP_UI=1.
set -euo pipefail

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO=$(CDPATH= cd -- "$DIR/../.." && pwd)

# 1. Node 22 ou mais novo (compila a interface e roda o instalador dos hooks)
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  echo "Precisa do Node 22 ou mais novo (achei: $(node -v 2>/dev/null || echo nenhum)). Instale e rode de novo." >&2
  exit 1
fi

# 2. Interface
if [ "${NOTCH_SKIP_UI:-}" != "1" ]; then
  echo "== Interface (notch2/ui)"
  (cd "$REPO/notch2/ui" && npm ci --no-audit --no-fund && npm run build)
fi

# 3. Host Electron. O pacote do Electron não baixa o programa sozinho no npm ci: install.js baixa e confere o SHA256.
echo "== Host Electron (notch2/linux)"
(cd "$DIR" && npm ci --no-audit --no-fund && node node_modules/electron/install.js)

# 4. Hooks do Claude Code (settings.json; faz backup antes). Os comandos gravados usam o lançador notch-node
#    (node do PATH ou, sem ele, o Electron do notch como node) e a raiz do clone.
echo "== Hooks do Claude Code"
chmod +x "$REPO/notch/claude/notch-node" 2>/dev/null || true
NOTCH_APP_DIR="$REPO" NOTCH_NODE_CMD="$REPO/notch/claude/notch-node" node "$REPO/notch/claude/instalar-hooks.js"

# 5. Início automático (sessão do Cinnamon/GNOME/XFCE) e atalho no menu para reabrir
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
mkdir -p "$CONFIG/autostart" "$DATA_HOME/applications"
cat > "$CONFIG/autostart/gustavo-notch.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Notch
Comment=Notch 2.0: Claude Code, mídia e sistema
Exec="$DIR/notch.sh"
Terminal=false
X-GNOME-Autostart-enabled=true
DESKTOP
cat > "$DATA_HOME/applications/gustavo-notch.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Notch (reabrir)
Comment=Fecha o notch aberto e abre de novo
Exec="$DIR/notch.sh" --reabrir
Terminal=false
Categories=Utility;
DESKTOP

DATA_DIR=$(node -e 'console.log(require(process.argv[1]).dataDir())' "$REPO/notch/claude/dados.js")

cat <<TEXTO

== Pronto. Falta só (se usa i3, o início automático acima não vale: o i3 não lê ~/.config/autostart sozinho):

1) No ~/.config/i3/config, adicione:

   exec --no-startup-id "$DIR/notch.sh"

   Depois recarregue o i3 (mod+Shift+r) ou saia e entre. Para abrir agora: "$DIR/notch.sh" &

2) Se usa o picom (compositor), para o notch não ganhar sombra nem animação de entrada, no picom.conf:

   shadow-exclude = [ "class_g = 'notch-linux'" ];
   fade-exclude = [ "class_g = 'notch-linux'" ];

   Sem picom o notch funciona do mesmo jeito, só fica opaco e sem o brilho em volta (não precisa fazer nada).

3) Notch por cima ou por baixo da polybar: o notch fica por cima, no topo da tela principal. Para descê-lo,
   crie/edite $DATA_DIR/config.json:
   { "linux": { "offsetY": 32 } }   (pixels; padrão 0) e rode "$DIR/notch.sh" --reabrir.

Para conferir: $DIR/notch.sh --diagnostico (mostra o que o notch enxerga) e o log em $DATA_DIR/notch-linux.log. Detalhes em $DIR/LEIAME.md.
TEXTO
