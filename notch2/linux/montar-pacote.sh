#!/usr/bin/env bash
# Monta o pacote do Notch 2.0 para Linux (notch-linux.tar.gz + .sha256), o que a release anexa.
# Uso: notch2/linux/montar-pacote.sh --tag v0.7.0 --saida <pasta> [opções]
#   --tag             tag da release (a versão do pacote é a tag sem o "v")
#   --saida           pasta que recebe notch-linux.tar.gz e notch-linux.tar.gz.sha256 (criada se faltar)
#   --raiz            repositório de onde copiar (padrão: o deste script)
#   --node-modules    node_modules de notch2/linux (padrão: <raiz>/notch2/linux/node_modules); precisa do "npm ci"
#   --versao-falsa    só para teste: troca a versão (e a tag) do pacote, ex.: 9.9.9
#   --electron-url / --electron-sha   só para teste: trocam o endereço e o sha256 do Electron gravados no pacote.json
# O que entra vem de scripts/pacote-conteudo.json (lista do git + interface pronta + dependências de produção).
# Copia da árvore de trabalho (git ls-files -co), não do commit. Precisa de bash, git, node, tar e sha256sum.
set -euo pipefail

die() { echo "erro: $*" >&2; exit 1; }

TAG=""; SAIDA=""; RAIZ=""; NM=""; FALSA=""; ELECTRON_URL=""; ELECTRON_SHA=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tag) TAG="${2:-}"; shift 2 ;;
    --saida) SAIDA="${2:-}"; shift 2 ;;
    --raiz) RAIZ="${2:-}"; shift 2 ;;
    --node-modules) NM="${2:-}"; shift 2 ;;
    --versao-falsa) FALSA="${2:-}"; shift 2 ;;
    --electron-url) ELECTRON_URL="${2:-}"; shift 2 ;;
    --electron-sha) ELECTRON_SHA="${2:-}"; shift 2 ;;
    *) die "opção desconhecida: $1" ;;
  esac
done
[ -n "$TAG" ] || die "faltou --tag"
[ -n "$SAIDA" ] || die "faltou --saida"
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "tag inválida: '$TAG' (esperado vX.Y.Z)"

if [ -z "$RAIZ" ]; then RAIZ=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd); fi
RAIZ=$(CDPATH= cd -- "$RAIZ" && pwd)
[ -n "$NM" ] || NM="$RAIZ/notch2/linux/node_modules"
CONTEUDO="$RAIZ/scripts/pacote-conteudo.json"
[ -f "$CONTEUDO" ] || die "faltou $CONTEUDO"

if [ -n "$FALSA" ]; then
  [[ "$FALSA" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "versão falsa inválida: '$FALSA'"
  VERSAO="$FALSA"; TAG_FINAL="v$FALSA"
else
  VERSAO="${TAG#v}"; TAG_FINAL="$TAG"
fi

mkdir -p "$SAIDA"
SAIDA=$(CDPATH= cd -- "$SAIDA" && pwd)
STAGE=$(mktemp -d "${TMPDIR:-/tmp}/notch-pacote.XXXXXX")
trap 'rm -rf "$STAGE"' EXIT
LISTA="$STAGE.lista"
trap 'rm -rf "$STAGE" "$LISTA"' EXIT

# --- 1. Arquivos do git (a lista sai do JSON; ** = qualquer coisa, * = qualquer coisa menos /) ---
echo "== Arquivos do repositório (git ls-files -co)"
git -C "$RAIZ" -c core.quotepath=false ls-files -co --exclude-standard -z > "$LISTA.git"
node - "$RAIZ" "$CONTEUDO" linux "$LISTA.git" > "$LISTA" <<'JS'
const fs = require('fs'), path = require('path')
const [raiz, conteudoArq, plataforma, gitLista] = process.argv.slice(2)
const c = JSON.parse(fs.readFileSync(conteudoArq, 'utf8'))[plataforma]
if (!c) { console.error('pacote-conteudo.json não tem a plataforma ' + plataforma); process.exit(1) }
function globRe(g) {
  let s = '', i = 0
  while (i < g.length) {
    const ch = g[i]
    if (ch === '*' && g[i + 1] === '*') { if (g[i + 2] === '/') { s += '(?:.*/)?'; i += 3 } else { s += '.*'; i += 2 } }
    else if (ch === '*') { s += '[^/]*'; i++ }
    else if (ch === '?') { s += '[^/]'; i++ }
    else { s += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&'); i++ }
  }
  return new RegExp('^' + s + '$')
}
const excluir = c.excluir.map(globRe)
const todos = fs.readFileSync(gitLista, 'utf8').split('\0').filter(Boolean)
const saida = new Set()
for (const entrada of c.incluir) {
  let achou = 0
  for (const f of todos) {
    if (f !== entrada && !f.startsWith(entrada + '/')) continue
    if (excluir.some(re => re.test(f))) continue
    let st
    try { st = fs.statSync(path.join(raiz, f)) } catch { continue }   // apagado e ainda no índice
    if (!st.isFile()) continue
    saida.add(f); achou++
  }
  if (!achou) { console.error("pacote-conteudo.json: '" + entrada + "' não tem nenhum arquivo no repositório"); process.exit(1) }
}
process.stdout.write([...saida].join('\0') + '\0')
JS
rm -f "$LISTA.git"
tar -C "$RAIZ" --null -T "$LISTA" -cf - | tar -C "$STAGE" -xf -
echo "   $(tr -cd '\0' < "$LISTA" | wc -c | tr -d ' ') arquivos"

# Scripts de shell em LF (o Avell converte para CRLF no checkout) e executáveis
for f in "$STAGE"/notch2/linux/*.sh "$STAGE/notch/claude/notch-node"; do
  [ -f "$f" ] || continue
  sed -i 's/\r$//' "$f"
  chmod +x "$f"
done

# --- 2. Interface pronta (notch2/ui/dist) ---
echo "== Interface pronta (notch2/ui/dist)"
DIST="$RAIZ/notch2/ui/dist"
[ -f "$DIST/index.html" ] || die "notch2/ui/dist/index.html não existe: rode o build da interface antes"
[ -f "$DIST/phone/index.html" ] || die "notch2/ui/dist/phone/index.html não existe: rode o build da interface antes"
mkdir -p "$STAGE/notch2/ui/dist"
tar -C "$DIST" -cf - . | tar -C "$STAGE/notch2/ui/dist" -xf -
COMMIT=$(git -C "$RAIZ" rev-parse HEAD)
QUANDO=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '{"origem":"release","release":"%s","commit":"%s","quando":"%s"}\n' "$TAG_FINAL" "$COMMIT" "$QUANDO" > "$STAGE/notch2/ui/dist/.notch-build.json"

# --- 3. Dependências de produção (o que o package-lock não marca como dev; o electron nunca entra) ---
echo "== Dependências de produção (notch2/linux/node_modules)"
[ -d "$NM" ] || die "$NM não existe: rode 'npm ci' em notch2/linux antes"
node - "$RAIZ/notch2/linux/package-lock.json" "$NM" > "$LISTA" <<'JS'
const fs = require('fs'), path = require('path')
const [lockArq, nm] = process.argv.slice(2)
const lock = JSON.parse(fs.readFileSync(lockArq, 'utf8'))
const prefixo = 'node_modules/'
const saida = []
for (const [chave, info] of Object.entries(lock.packages || {})) {
  if (!chave.startsWith(prefixo) || info.dev === true) continue
  const rel = chave.slice(prefixo.length)
  if (rel === 'electron' || rel.startsWith('electron/')) { console.error('electron não pode ser dependência de produção: ' + chave); process.exit(1) }
  if (!fs.existsSync(path.join(nm, rel))) {
    if (info.optional === true) continue
    console.error('falta em node_modules: ' + rel + ' (rode npm ci em notch2/linux)'); process.exit(1)
  }
  // dependência aninhada vai junto com a pasta do pai; só entra a de cima
  if (rel.includes('/node_modules/')) { const pai = rel.slice(0, rel.indexOf('/node_modules/')); if (saida.includes(pai)) continue }
  saida.push(rel)
}
if (!saida.length) { console.error('nenhuma dependência de produção achada no package-lock'); process.exit(1) }
process.stdout.write(saida.join('\0') + '\0')
JS
mkdir -p "$STAGE/notch2/linux/node_modules"
tar -C "$NM" --null -T "$LISTA" -cf - | tar -C "$STAGE/notch2/linux/node_modules" -xf -
echo "   $(tr -cd '\0' < "$LISTA" | wc -c | tr -d ' ') pacotes"
rm -f "$LISTA"

# Tudo o que o JSON diz que é gerado precisa estar no pacote
for g in $(node -e "for (const g of JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).linux.gerados) console.log(g)" "$CONTEUDO"); do
  [ -d "$STAGE/$g" ] || die "gerado '$g' não está no pacote"
done

# --- 4. Electron: versão e sha256 do zip oficial (o instalador baixa e confere; o pacote não leva o Electron) ---
echo "== Electron"
EV=""
if [ -f "$NM/electron/package.json" ]; then
  EV=$(node -p "require(process.argv[1]).version" "$NM/electron/package.json")
else
  EV=$(node -p "(require(process.argv[1]).devDependencies||{}).electron||''" "$RAIZ/notch2/linux/package.json")
fi
[ -n "$EV" ] || die "não achei a versão do Electron"
EARQ="electron-v$EV-linux-x64.zip"
if [ -z "$ELECTRON_URL" ]; then ELECTRON_URL="https://github.com/electron/electron/releases/download/v$EV/$EARQ"; fi
if [ -z "$ELECTRON_SHA" ]; then
  [ -f "$NM/electron/checksums.json" ] || die "faltou $NM/electron/checksums.json (npm ci com ELECTRON_SKIP_BINARY_DOWNLOAD=1 já traz)"
  ELECTRON_SHA=$(node -p "(require(process.argv[1])[process.argv[2]])||''" "$NM/electron/checksums.json" "$EARQ")
fi
[[ "$ELECTRON_SHA" =~ ^[0-9a-f]{64}$ ]] || die "sha256 do Electron inválido ou ausente para $EARQ"
echo "   $EV  $ELECTRON_SHA"

# --- 5. arquivos.sha256 e pacote.json ---
echo "== arquivos.sha256 e pacote.json"
( cd "$STAGE" && find . -type f ! -path ./pacote.json ! -path ./arquivos.sha256 | sed 's|^\./||' | LC_ALL=C sort | tr '\n' '\0' | xargs -0 sha256sum --text > arquivos.sha256 )
cat > "$STAGE/pacote.json" <<JSON
{
  "formato": 1,
  "plataforma": "linux",
  "versao": "$VERSAO",
  "tag": "$TAG_FINAL",
  "commit": "$COMMIT",
  "quando": "$QUANDO",
  "webview2": null,
  "nodeVersao": null,
  "nodeArquivo": null,
  "nodeUrl": null,
  "nodeSha256": null,
  "electronVersao": "$EV",
  "electronUrl": "$ELECTRON_URL",
  "electronSha256": "$ELECTRON_SHA"
}
JSON

# --- 6. tar.gz e sha256 ---
echo "== tar.gz e sha256"
ARQ="$SAIDA/notch-linux.tar.gz"
rm -f "$ARQ" "$ARQ.sha256"
tar --owner=0 --group=0 --numeric-owner --sort=name -czf "$ARQ" -C "$STAGE" .
[ -s "$ARQ" ] || die "o tar.gz saiu vazio"
( cd "$SAIDA" && sha256sum --text notch-linux.tar.gz > notch-linux.tar.gz.sha256 )
echo "   $ARQ"
echo "   $(cut -d' ' -f1 "$ARQ.sha256")"
echo "   $(du -k "$ARQ" | cut -f1) KB, versão $VERSAO, electron $EV"
