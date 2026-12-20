#!/usr/bin/env bash
# Teste de fumaça da release, rodado pelo workflow (job "linux", .github/workflows/release-ui.yml) DEPOIS de montar os anexos:
# o pacote que vai ser publicado instala, "de novo" não faz nada, e desinstala. Nada toca no sistema do runner (HOME e XDG_* temporários).
#   NOTCH_PACOTE_DIR=<pasta com os anexos> TAG=vX.Y.Z bash notch2/linux/testes/pacote-linux.smoke.sh
# Os anexos usados: notch-linux.tar.gz e instalar-linux.sh (cada um com o seu .sha256). O Electron real não é baixado (100 MB): o teste
# regrava só o endereço e o sha256 do Electron no pacote.json (que fica fora do arquivos.sha256) para um zip falso local.
# Casos: 1 instala · 2 de novo, nada a fazer · 8 desinstala (os números são os do testes/instalar-linux.test.sh, o teste completo).
set -u

PACOTE_DIR=${NOTCH_PACOTE_DIR:-}
TAG=${TAG:-}
[ -n "$PACOTE_DIR" ] && [ -d "$PACOTE_DIR" ] || { echo "faltou NOTCH_PACOTE_DIR (pasta com os anexos montados)"; exit 2; }
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "faltou TAG no formato vX.Y.Z (veio '$TAG')"; exit 2; }
PACOTE_DIR=$(cd "$PACOTE_DIR" && pwd)
SH=$(command -v dash || command -v sh)
NODE_REAL=$(command -v node) || { echo "precisa do node"; exit 2; }

T=$(mktemp -d "${TMPDIR:-/tmp}/notch-fumaca.XXXXXX")
trap 'rm -rf "$T"' EXIT
FALHAS=0
ok() { echo "  ok   $1"; }
nok() { FALHAS=$((FALHAS + 1)); echo "  FALHOU  $1"; }
confere() { local d=$1; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else nok "$d"; fi; }
igual() { if [ "$2" = "$3" ]; then ok "$1"; else nok "$1 (esperado '$2', veio '$3')"; fi; }
tem_texto() { if printf '%s' "$2" | grep -Fq -- "$3"; then ok "$1"; else nok "$1 (não achei '$3' em: $(printf '%s' "$2" | tail -n 4 | tr '\n' '|'))"; fi; }
json() { "$NODE_REAL" -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); let v=o; for (const k of process.argv[2].split(".")) v=v?.[k]; console.log(v===null?"null":String(v))' "$1" "$2"; }

echo "== Anexos"
for f in notch-linux.tar.gz instalar-linux.sh; do
  confere "$f e o .sha256 existem" test -s "$PACOTE_DIR/$f" -a -s "$PACOTE_DIR/$f.sha256"
  confere "$f bate com o .sha256" bash -c "cd '$PACOTE_DIR' && sha256sum -c --quiet '$f.sha256'"
done
confere "instalar-linux.sh passa no sh -n" "$SH" -n "$PACOTE_DIR/instalar-linux.sh"

echo "== Conteúdo do pacote"
tar -tzf "$PACOTE_DIR/notch-linux.tar.gz" | grep -Eq '^\./pacote\.json$' && ok "pacote.json na raiz" || nok "pacote.json na raiz"
mkdir -p "$T/conteudo"
tar -xzf "$PACOTE_DIR/notch-linux.tar.gz" -C "$T/conteudo"
igual "plataforma linux" linux "$(json "$T/conteudo/pacote.json" plataforma)"
igual "tag do pacote = a tag da release" "$TAG" "$(json "$T/conteudo/pacote.json" tag)"
igual "versão do pacote = a tag sem o v" "${TAG#v}" "$(json "$T/conteudo/pacote.json" versao)"
confere "sha256 do Electron no pacote.json" bash -c "json='$(json "$T/conteudo/pacote.json" electronSha256)'; [[ \$json =~ ^[0-9a-f]{64}\$ ]]"
confere "notch.sh, instalar-linux.sh e notch-node executáveis" test -x "$T/conteudo/notch2/linux/notch.sh" -a -x "$T/conteudo/notch2/linux/instalar-linux.sh" -a -x "$T/conteudo/notch/claude/notch-node"
confere "a interface pronta está dentro" test -f "$T/conteudo/notch2/ui/dist/index.html"
confere "x11 (dependência de produção) está dentro" test -d "$T/conteudo/notch2/linux/node_modules/x11"
confere "electron NÃO está no pacote" test ! -e "$T/conteudo/notch2/linux/node_modules/electron/package.json"
confere "o instalar-linux.sh do pacote é o mesmo do anexo" cmp -s "$T/conteudo/notch2/linux/instalar-linux.sh" "$PACOTE_DIR/instalar-linux.sh"

echo "== Release de mentira (Electron falso)"
rm -rf "$T/zipsrc" "$T/release" && mkdir -p "$T/zipsrc" "$T/release/$TAG" "$T/api"
printf '#!/bin/sh\necho "electron falso"\n' > "$T/zipsrc/electron"
printf 'x\n' > "$T/zipsrc/chrome-sandbox"
python3 -I - "$T/zipsrc" "$T/electron.zip" <<'PY'
import sys, os, zipfile
src, dest = sys.argv[1:3]
with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED) as z:
    for nome in sorted(os.listdir(src)):
        info = zipfile.ZipInfo(nome)
        info.external_attr = 0o755 << 16
        z.writestr(info, open(os.path.join(src, nome), 'rb').read())
PY
ELSHA=$(sha256sum "$T/electron.zip" | cut -d' ' -f1)
sed -i -e "s|\"electronUrl\": *\"[^\"]*\"|\"electronUrl\": \"file://$T/electron.zip\"|" -e "s|\"electronSha256\": *\"[^\"]*\"|\"electronSha256\": \"$ELSHA\"|" "$T/conteudo/pacote.json"
tar --owner=0 --group=0 --numeric-owner -czf "$T/release/$TAG/notch-linux.tar.gz" -C "$T/conteudo" .
( cd "$T/release/$TAG" && sha256sum --text notch-linux.tar.gz > notch-linux.tar.gz.sha256 )
printf '{"tag_name":"%s"}' "$TAG" > "$T/api/latest.json"

unset DISPLAY XDG_SESSION_TYPE XDG_CONFIG_HOME NOTCH_DATA_DIR NOTCH_INSTALL_DIR NOTCH_APP_DIR NOTCH_NODE_CMD ELECTRON_RUN_AS_NODE
export HOME="$T/home" XDG_DATA_HOME="$T/home/.local/share" XDG_STATE_HOME="$T/home/.local/state"
export NOTCH_CLAUDE_SETTINGS="$HOME/.claude/settings.json" NOTCH_SEM_ABRIR=1
export NOTCH_RELEASE_BASE="file://$T/release" NOTCH_RELEASE_API="file://$T/api/latest.json"
mkdir -p "$HOME/.claude"
INSTALL="$XDG_DATA_HOME/gustavo-notch"; DATA="$XDG_STATE_HOME/gustavo-notch"
INSTALADOR="$PACOTE_DIR/instalar-linux.sh"   # o anexo de verdade, o mesmo que o "curl | sh" vai baixar

echo "== 1. Instala"
OUT=$("$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
igual "saiu com 0" 0 "$RC"
igual "atual -> versoes/${TAG#v}" "versoes/${TAG#v}" "$(readlink "$INSTALL/atual")"
confere "lançador notch" test -x "$INSTALL/notch"
confere "Electron no lugar" test -x "$INSTALL/atual/electron/electron"
igual "hooks gravados (12 eventos)" 12 "$(grep -cF -- "notch/claude/hook.js" "$NOTCH_CLAUDE_SETTINGS")"
igual "instalacao.json: tipo pacote" pacote "$(json "$DATA/instalacao.json" tipo)"
tem_texto "notch --diagnostico diz pacote" "$("$INSTALL/notch" --diagnostico 2>&1)" "Instalação: pacote $TAG"

echo "== 2. De novo: nada a fazer"
SHA_ANTES=$(sha256sum "$NOTCH_CLAUDE_SETTINGS" | cut -d' ' -f1)
OUT=$("$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
igual "saiu com 0" 0 "$RC"
tem_texto "diz que não há nada a fazer" "$OUT" "nada a fazer"
igual "settings.json igual" "$SHA_ANTES" "$(sha256sum "$NOTCH_CLAUDE_SETTINGS" | cut -d' ' -f1)"

echo "== 8. Desinstala"
OUT=$("$SH" "$INSTALADOR" --desinstalar 2>&1 </dev/null); RC=$?
igual "saiu com 0" 0 "$RC"
confere "a pasta da instalação sumiu" test ! -e "$INSTALL"
igual "settings.json sem hook do notch" 0 "$(grep -cF -- "notch/claude/hook.js" "$NOTCH_CLAUDE_SETTINGS")"
confere "os dados ficaram" test -f "$DATA/instalacao.json"

echo
if [ "$FALHAS" -eq 0 ]; then echo "FUMAÇA OK"; exit 0; fi
echo "FUMAÇA FALHOU: $FALHAS conferência(s)"
exit 1
