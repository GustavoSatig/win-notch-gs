#!/usr/bin/env bash
# Teste de ponta a ponta do instalar-linux.sh (rodar no Linux ou no WSL; nada toca na sua máquina de verdade).
#   bash notch2/linux/testes/instalar-linux.test.sh
# Tudo roda em pastas temporárias: HOME, XDG_*, settings.json do Claude e a "release" (URLs file://). O pacote é montado de verdade
# pelo montar-pacote.sh a partir deste repositório (precisa ser um repositório git; o git do WSL não lê pasta do Windows: use uma cópia
# em /tmp). O Electron é falso: um zip com um script que grava os argumentos e vira node quando ELECTRON_RUN_AS_NODE=1.
# Variáveis: NOTCH_TESTE_NODE_MODULES (node_modules de verdade de notch2/linux, para um caso extra; sem ela só se usa um falso),
#            NOTCH_TESTE_RAPIDO=1 (pula o caso dos 15 s do "encerrar à força").
# Casos: 1 instala · 2 de novo, nada a fazer · 3 versão nova sem baixar o Electron · 4 sha errado recusa · 5 tar maligno recusa
#        6 migração do ~/note-setup (i3 intocado) · 7 --so-verificar · 8 --desinstalar · 9 Wayland recusa
#        10 notch.sh --reabrir (SIGTERM e à força) · 11 hooks sem node (Electron como node) · 12 pacote com node_modules de verdade
#        14 --diagnostico (Wayland, sem instalação, com instalação) · 15 notch.sh em Wayland · 16 dica do AppArmor
set -u

AQUI=$(cd "$(dirname "$0")" && pwd)
RAIZ=$(cd "$AQUI/../../.." && pwd)
INSTALADOR="$RAIZ/notch2/linux/instalar-linux.sh"
MONTADOR="$RAIZ/notch2/linux/montar-pacote.sh"
SH=$(command -v dash || command -v sh)
NODE_REAL=$(command -v node) || { echo "este teste precisa do node (para montar o pacote)"; exit 2; }
export NODE_REAL

T=$(mktemp -d /tmp/notch-teste-instalar.XXXXXX)
DIST_FALSO=""
FALHAS=0
TOTAL=0
PIDS_FAKE=""

limpar() {
  exec 2>/dev/null   # o bash avisa "Killed" ao recolher os notches falsos
  for p in $PIDS_FAKE; do kill -9 "$p" 2>/dev/null; done
  # a pasta de dados e as de instalação do teste ficam dentro de $T
  [ -n "$DIST_FALSO" ] && rm -rf "$DIST_FALSO"
  rm -rf "$T"
}
trap limpar EXIT

ok() { TOTAL=$((TOTAL + 1)); echo "  ok   $1"; }
nok() { TOTAL=$((TOTAL + 1)); FALHAS=$((FALHAS + 1)); echo "  FALHOU  $1"; }
# confere <descrição> <comando...>: ok se o comando sai com 0
confere() { local d=$1; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else nok "$d"; fi; }
# morto <pid>: o processo não existe mais (ou é um zumbi que o bash ainda não recolheu)
morto() { [ ! -d "/proc/$1" ] || [ "$(awk '/^State:/{print $2}' "/proc/$1/status" 2>/dev/null)" = Z ]; }
igual() { if [ "$2" = "$3" ]; then ok "$1"; else nok "$1 (esperado '$2', veio '$3')"; fi; }
tem_texto() { if printf '%s' "$2" | grep -Fq -- "$3"; then ok "$1"; else nok "$1 (não achei '$3' em: $(printf '%s' "$2" | tail -n 5 | tr '\n' '|'))"; fi; }
sem_texto() { if printf '%s' "$2" | grep -Fq -- "$3"; then nok "$1 (achei '$3')"; else ok "$1"; fi; }
caso() { echo; echo "== $*"; }

# ---------- Ambiente isolado ----------
unset DISPLAY XDG_SESSION_TYPE XDG_CONFIG_HOME NOTCH_DATA_DIR NOTCH_INSTALL_DIR NOTCH_APP_DIR NOTCH_NODE_CMD ELECTRON_RUN_AS_NODE FAKE_IGNORA_TERM NOTCH_XWAYLAND NOTCH_APPARMOR_ARQ XDG_CURRENT_DESKTOP
export NOTCH_SEM_ABRIR=1
export FAKE_LOG="$T/fake.log"
: > "$FAKE_LOG"

# usar_home <pasta>: HOME, XDG_*, settings.json do Claude e as pastas derivadas (INSTALL, DATA, CFG...)
usar_home() {
  export HOME="$1"
  export XDG_DATA_HOME="$HOME/.local/share" XDG_STATE_HOME="$HOME/.local/state"
  export NOTCH_CLAUDE_SETTINGS="$HOME/.claude/settings.json"
  mkdir -p "$HOME/.claude" "$XDG_DATA_HOME" "$XDG_STATE_HOME"
  INSTALL="$XDG_DATA_HOME/gustavo-notch"
  DATA="$XDG_STATE_HOME/gustavo-notch"
  AUTOSTART="$HOME/.config/autostart/gustavo-notch.desktop"
  APPSD="$XDG_DATA_HOME/applications/gustavo-notch.desktop"
}

# ---------- Peças falsas ----------
# node_modules falso (só as dependências de produção do package-lock, vazias) e Electron falso
fazer_nm() { # fazer_nm <pasta> <versão do electron>
  "$NODE_REAL" - "$RAIZ/notch2/linux/package-lock.json" "$1" "$2" <<'JS'
const fs = require('fs'), path = require('path')
const [lockArq, nm, ev] = process.argv.slice(2)
const lock = JSON.parse(fs.readFileSync(lockArq, 'utf8'))
for (const [chave, info] of Object.entries(lock.packages || {})) {
  if (!chave.startsWith('node_modules/') || info.dev === true) continue
  const rel = chave.slice('node_modules/'.length)
  if (rel === 'electron' || rel.includes('/node_modules/')) continue
  fs.mkdirSync(path.join(nm, rel), { recursive: true })
  fs.writeFileSync(path.join(nm, rel, 'package.json'), JSON.stringify({ name: rel, version: info.version || '0.0.0' }))
}
fs.mkdirSync(path.join(nm, 'electron'), { recursive: true })
fs.writeFileSync(path.join(nm, 'electron', 'package.json'), JSON.stringify({ name: 'electron', version: ev }))
JS
}
EV_A="45.6.1"
EV_B="46.0.0"
NM_A="$T/nm-a"; NM_B="$T/nm-b"
fazer_nm "$NM_A" "$EV_A"
fazer_nm "$NM_B" "$EV_B"

ELZIP="$T/electron-falso.zip"
fazer_zip_electron() {
  rm -rf "$T/zipsrc"; mkdir -p "$T/zipsrc"
  cat > "$T/zipsrc/electron" <<'FAKE'
#!/bin/sh
# Electron falso do teste. Como node (ELECTRON_RUN_AS_NODE=1) roda o node de verdade; senão finge ser o notch aberto.
if [ "$ELECTRON_RUN_AS_NODE" = 1 ]; then
  printf 'como-node|%s\n' "$*" >> "$FAKE_LOG"
  exec "$NODE_REAL" "$@"
fi
printf 'abriu|%s\n' "$*" >> "$FAKE_LOG"
DADOS="${NOTCH_DATA_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/gustavo-notch}"
mkdir -p "$DADOS"
echo $$ > "$DADOS/notch-linux.pid"
if [ -n "${FAKE_IGNORA_TERM:-}" ]; then trap '' TERM; else trap 'exit 0' TERM; fi
while :; do sleep 0.2; done
FAKE
  printf 'binario falso\n' > "$T/zipsrc/chrome-sandbox"
  printf '#!/bin/sh\n' > "$T/zipsrc/chrome_crashpad_handler"
  python3 -I - "$T/zipsrc" "$ELZIP" <<'PY'
import sys, os, zipfile
src, dest = sys.argv[1:3]
with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED) as z:
    for nome in sorted(os.listdir(src)):
        info = zipfile.ZipInfo(nome)
        info.external_attr = 0o755 << 16
        z.writestr(info, open(os.path.join(src, nome), 'rb').read())
PY
  ELSHA=$(sha256sum "$ELZIP" | cut -d' ' -f1)
}
fazer_zip_electron

# dist falso, se o repositório não tiver a interface compilada
if [ ! -f "$RAIZ/notch2/ui/dist/index.html" ] || [ ! -f "$RAIZ/notch2/ui/dist/phone/index.html" ]; then
  DIST_FALSO="$RAIZ/notch2/ui/dist"
  mkdir -p "$DIST_FALSO/phone"
  echo '<!doctype html><title>notch</title>' > "$DIST_FALSO/index.html"
  echo '<!doctype html><title>phone</title>' > "$DIST_FALSO/phone/index.html"
fi

REL="$T/release"
# montar_release <X.Y.Z> [node_modules] [sha do Electron]: pacote verdadeiro do montar-pacote.sh em $REL/vX.Y.Z
montar_release() {
  local v=$1 nm=${2:-$NM_A} sha=${3:-$ELSHA}
  mkdir -p "$REL/v$v"
  if ! bash "$MONTADOR" --tag "v$v" --saida "$REL/v$v" --raiz "$RAIZ" --node-modules "$nm" --electron-url "file://$ELZIP" --electron-sha "$sha" > "$T/montar-$v.log" 2>&1; then
    echo "montar-pacote.sh falhou para v$v:"; cat "$T/montar-$v.log"; exit 2
  fi
}
# api <vX.Y.Z>: o JSON da "release mais recente"
api() { mkdir -p "$T/api"; printf '{"url":"x","tag_name":"%s","name":"Notch","assets":[]}' "$1" > "$T/api/latest.json"; }
export NOTCH_RELEASE_BASE="file://$REL"
export NOTCH_RELEASE_API="file://$T/api/latest.json"

# instalar [opções]: roda o instalador com o dash; saída em $OUT e código em $RC
instalar() { OUT=$("$SH" "$INSTALADOR" "$@" 2>&1 </dev/null); RC=$?; }
leitura() { readlink "$1" 2>/dev/null; }
sha_de() { sha256sum "$1" | cut -d' ' -f1; }
n_backups() { ls "$HOME/.claude"/settings.json.bak-* 2>/dev/null | wc -l | tr -d ' '; }
json() { "$NODE_REAL" -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); let v=o; for (const k of process.argv[2].split(".")) v=v?.[k]; console.log(v===null?"null":String(v))' "$1" "$2"; }

echo "Montando os pacotes de teste (montar-pacote.sh de verdade, Electron falso)..."
montar_release 9.9.9
montar_release 9.9.10
montar_release 9.9.11

# ============================================================
caso "1. Instala"
usar_home "$T/h1"
echo '{"model":"opus"}' > "$NOTCH_CLAUDE_SETTINGS"
api v9.9.9
instalar
igual "saiu com 0" 0 "$RC"
confere "a ligação atual existe" test -L "$INSTALL/atual"
igual "atual -> versoes/9.9.9" "versoes/9.9.9" "$(leitura "$INSTALL/atual")"
confere "Electron em electron/$EV_A" test -x "$INSTALL/electron/$EV_A/electron"
igual "a versão liga ao Electron" "../../electron/$EV_A" "$(leitura "$INSTALL/versoes/9.9.9/electron")"
confere "o lançador notch é executável" test -x "$INSTALL/notch"
igual "o lançador chama o notch.sh pela ligação atual" 'exec "$(dirname "$0")/atual/notch2/linux/notch.sh" "$@"' "$(tail -n 1 "$INSTALL/notch")"
confere "sem pasta .novo sobrando" test -z "$(find "$INSTALL" -name '*.novo' 2>/dev/null)"
igual "12 hooks gravados pelo notch-node da ligação atual" 12 "$(grep -cF -- "\\\"$INSTALL/atual/notch/claude/notch-node\\\" \\\"$INSTALL/atual/notch/claude/hook.js\\\"" "$NOTCH_CLAUDE_SETTINGS")"
igual "o resto do settings.json ficou" opus "$(json "$NOTCH_CLAUDE_SETTINGS" model)"
igual "um backup do settings.json" 1 "$(n_backups)"
tem_texto "autostart aponta para o lançador" "$(cat "$AUTOSTART")" "Exec=\"$INSTALL/notch\""
tem_texto "atalho de reabrir" "$(cat "$APPSD")" "Exec=\"$INSTALL/notch\" --reabrir"
igual "instalacao.json: tipo" pacote "$(json "$DATA/instalacao.json" tipo)"
igual "instalacao.json: tag" v9.9.9 "$(json "$DATA/instalacao.json" tag)"
igual "instalacao.json: raiz" "$INSTALL/atual" "$(json "$DATA/instalacao.json" raiz)"
igual "instalacao.json: pasta" "$INSTALL" "$(json "$DATA/instalacao.json" pasta)"
igual "instalacao.json: anterior null" null "$(json "$DATA/instalacao.json" anterior)"
igual "instalacao.json: sha do pacote" "$(sha_de "$REL/v9.9.9/notch-linux.tar.gz")" "$(json "$DATA/instalacao.json" pacoteSha256)"
igual "instalacao.json: hooks" instalados "$(json "$DATA/instalacao.json" claude.hooks)"
tem_texto "diz que o i3 precisa da linha (sem config do i3)" "$OUT" "exec --no-startup-id \"$INSTALL/notch\""
sem_texto "não abriu o notch (sem abrir)" "$(cat "$FAKE_LOG")" "abriu|"
DIAG=$("$INSTALL/notch" --diagnostico 2>&1)
tem_texto "notch --diagnostico diz pacote (a pasta pessoal sai como ~)" "$DIAG" "Instalação: pacote v9.9.9 em ~/.local/share/gustavo-notch"
echo '{"hook_event_name":"SessionStart","session_id":"teste-hook","cwd":"/tmp"}' | "$INSTALL/atual/notch/claude/notch-node" "$INSTALL/atual/notch/claude/hook.js" SessionStart >/dev/null 2>&1
igual "o hook roda pelo notch-node do pacote (sai com 0)" 0 "$?"

# ============================================================
caso "2. De novo: nada a fazer"
SHA_SET=$(sha_de "$NOTCH_CLAUDE_SETTINGS")
INODE=$(stat -c %i "$INSTALL/versoes/9.9.9/pacote.json")
instalar
igual "saiu com 0" 0 "$RC"
tem_texto "diz que não há nada a fazer" "$OUT" "nada a fazer"
igual "atual continua" "versoes/9.9.9" "$(leitura "$INSTALL/atual")"
igual "a versão não foi recriada" "$INODE" "$(stat -c %i "$INSTALL/versoes/9.9.9/pacote.json")"
igual "settings.json igual" "$SHA_SET" "$(sha_de "$NOTCH_CLAUDE_SETTINGS")"
igual "nenhum backup novo" 1 "$(n_backups)"

# ============================================================
caso "7. --so-verificar"
api v9.9.9
instalar --so-verificar
igual "saiu com 0" 0 "$RC"
igual "mesma versão: sem versão nova" '{"atual":"9.9.9","nova":"9.9.9","tag":"v9.9.9","temNova":false,"erro":null}' "$(printf '%s' "$OUT" | tail -n 1)"
api v9.9.10
instalar --so-verificar
igual "versão nova com pacote anexado" '{"atual":"9.9.9","nova":"9.9.10","tag":"v9.9.10","temNova":true,"erro":null}' "$(printf '%s' "$OUT" | tail -n 1)"
api v9.9.50
instalar --so-verificar
igual "versão nova sem pacote ainda: temNova false" '{"atual":"9.9.9","nova":"9.9.50","tag":"v9.9.50","temNova":false,"erro":null}' "$(printf '%s' "$OUT" | tail -n 1)"
api v9.9.8
instalar --so-verificar
tem_texto "versão mais velha que a instalada não é nova" "$(printf '%s' "$OUT" | tail -n 1)" '"temNova":false'
rm -f "$T/api/latest.json"
instalar --so-verificar
igual "sem resposta do GitHub vira erro" '{"atual":"9.9.9","nova":null,"tag":null,"temNova":false,"erro":"Não consegui falar com o GitHub"}' "$(printf '%s' "$OUT" | tail -n 1)"
api v9.9.10
instalar --so-verificar
RES=$("$NODE_REAL" -e 'const {parseCheck}=require(process.argv[1]); const r=parseCheck(require("fs").readFileSync(0,"utf8")); console.log(r&&r.hasNew&&r.latest)' "$RAIZ/notch2/linux/install-info.js" <<< "$OUT")
igual "o parseCheck do host lê a linha do instalador" 9.9.10 "$RES"
igual "o --so-verificar não mexeu em nada" "versoes/9.9.9" "$(leitura "$INSTALL/atual")"

# ============================================================
caso "3. Versão nova troca atual sem baixar o Electron de novo"
rm -f "$ELZIP"   # se tentasse baixar o Electron outra vez, falharia
api v9.9.10
instalar --sem-abrir
igual "saiu com 0" 0 "$RC"
igual "atual -> 9.9.10" "versoes/9.9.10" "$(leitura "$INSTALL/atual")"
confere "a versão anterior fica guardada" test -d "$INSTALL/versoes/9.9.9"
tem_texto "diz que o Electron já está" "$OUT" "Electron $EV_A: já está na pasta"
igual "instalacao.json: anterior 9.9.9" 9.9.9 "$(json "$DATA/instalacao.json" anterior)"
igual "settings.json igual (o caminho dos hooks é o da ligação)" "$SHA_SET" "$(sha_de "$NOTCH_CLAUDE_SETTINGS")"
igual "nenhum backup novo" 1 "$(n_backups)"
fazer_zip_electron
api v9.9.11
instalar
igual "9.9.11 instalada" "versoes/9.9.11" "$(leitura "$INSTALL/atual")"
confere "a 9.9.9 (velha demais) foi apagada" test ! -d "$INSTALL/versoes/9.9.9"
confere "a 9.9.10 (anterior) fica" test -d "$INSTALL/versoes/9.9.10"
# Electron novo: baixa, e o velho só sai quando nenhuma versão guardada o usa
montar_release 9.9.12 "$NM_B"
montar_release 9.9.13 "$NM_B"
api v9.9.12
instalar
tem_texto "baixou o Electron $EV_B" "$OUT" "Baixando o Electron $EV_B"
confere "Electron $EV_A continua (a 9.9.11 anterior ainda usa)" test -x "$INSTALL/electron/$EV_A/electron"
api v9.9.13
instalar
confere "Electron $EV_A foi apagado (nenhuma versão guardada usa)" test ! -d "$INSTALL/electron/$EV_A"
confere "Electron $EV_B ficou" test -x "$INSTALL/electron/$EV_B/electron"

# ============================================================
caso "10. notch.sh --reabrir: SIGTERM e depois à força"
: > "$FAKE_LOG"
"$INSTALL/notch" >/dev/null 2>&1 &
disown
for _ in $(seq 1 30); do [ -s "$DATA/notch-linux.pid" ] && break; sleep 0.1; done
PID1=$(cat "$DATA/notch-linux.pid"); PIDS_FAKE="$PIDS_FAKE $PID1"
confere "o notch (falso) abriu pelo lançador" kill -0 "$PID1"
tem_texto "abriu com o Electron da versão e o X11" "$(cat "$FAKE_LOG")" "abriu|--ozone-platform=x11 $INSTALL/atual/notch2/linux"
"$INSTALL/notch" --reabrir >/dev/null 2>"$T/reabrir.err" &
disown
for _ in $(seq 1 60); do [ "$(cat "$DATA/notch-linux.pid" 2>/dev/null)" != "$PID1" ] && break; sleep 0.1; done
PID2=$(cat "$DATA/notch-linux.pid"); PIDS_FAKE="$PIDS_FAKE $PID2"
confere "o notch antigo morreu (SIGTERM)" morto "$PID1"
confere "um notch novo abriu" kill -0 "$PID2"
igual "são processos diferentes" 1 "$([ "$PID1" != "$PID2" ] && echo 1 || echo 0)"
sem_texto "sem aviso de travado" "$(cat "$T/reabrir.err")" "travado"
if [ -z "${NOTCH_TESTE_RAPIDO:-}" ]; then
  kill -TERM "$PID2"; sleep 0.5
  FAKE_IGNORA_TERM=1 "$INSTALL/notch" >/dev/null 2>&1 &
  disown
  sleep 0.5
  PID3=$(cat "$DATA/notch-linux.pid"); PIDS_FAKE="$PIDS_FAKE $PID3"
  INICIO=$(date +%s)
  "$INSTALL/notch" --reabrir >/dev/null 2>"$T/reabrir2.err" &
  disown
  for _ in $(seq 1 300); do [ "$(cat "$DATA/notch-linux.pid" 2>/dev/null)" != "$PID3" ] && [ -s "$DATA/notch-linux.pid" ] && break; sleep 0.1; done
  PID4=$(cat "$DATA/notch-linux.pid"); PIDS_FAKE="$PIDS_FAKE $PID4"
  FIM=$(date +%s)
  confere "o notch travado foi encerrado à força" morto "$PID3"
  confere "esperou uns 15 s antes (entre 13 e 25)" test $((FIM - INICIO)) -ge 13 -a $((FIM - INICIO)) -le 25
  tem_texto "avisou que estava travado" "$(cat "$T/reabrir2.err")" "notch travado"
  confere "o novo abriu" kill -0 "$PID4"
else
  echo "  (pulado: NOTCH_TESTE_RAPIDO)"
fi

# ============================================================
caso "8. --desinstalar tira tudo e deixa os dados"
# um "notch aberto" de verdade para ele fechar: um processo cujo nome tem electron
PIDFILE_DESIN="$DATA/notch-linux.pid"
bash -c 'exec -a electron-falso sleep 300' &
disown
PIDX=$!; PIDS_FAKE="$PIDS_FAKE $PIDX"
echo "$PIDX" > "$PIDFILE_DESIN"
"$NODE_REAL" -e 'const fs=require("fs");const f=process.argv[1];const c=JSON.parse(fs.readFileSync(f,"utf8"));c.statusLine={type:"command",command:"echo minha-status-line"};fs.writeFileSync(f,JSON.stringify(c,null,2))' "$NOTCH_CLAUDE_SETTINGS"
instalar --desinstalar
igual "saiu com 0" 0 "$RC"
confere "o processo do notch foi encerrado" morto "$PIDX"
confere "a pasta da instalação sumiu" test ! -e "$INSTALL"
confere "os .desktop sumiram" test ! -e "$AUTOSTART" -a ! -e "$APPSD"
sem_texto "settings.json sem hook do notch" "$(cat "$NOTCH_CLAUDE_SETTINGS")" "notch/claude/hook.js"
igual "a status line da pessoa continua" "echo minha-status-line" "$(json "$NOTCH_CLAUDE_SETTINGS" statusLine.command)"
igual "o resto do settings.json continua" opus "$(json "$NOTCH_CLAUDE_SETTINGS" model)"
confere "os dados ficaram" test -f "$DATA/instalacao.json"
tem_texto "diz a linha do i3 a tirar" "$OUT" "exec --no-startup-id \"$INSTALL/notch\""
instalar --desinstalar
tem_texto "desinstalar de novo: nada a fazer" "$OUT" "nada a fazer"

# ============================================================
caso "4. sha errado recusa"
usar_home "$T/h4"
api v9.9.9
# 4a. sha do Electron errado (instalação nova: precisa baixar)
montar_release 9.9.20 "$NM_A" "$(printf '0%.0s' $(seq 1 64))"
api v9.9.20
instalar
confere "sha do Electron errado: saiu com erro" test "$RC" -ne 0
tem_texto "diz que o sha do Electron não confere" "$OUT" "sha256 do Electron não confere"
confere "nada foi ativado" test ! -e "$INSTALL/atual"
confere "sem pasta .novo" test -z "$(find "$INSTALL" -name '*.novo' 2>/dev/null)"
confere "sem atalhos nem settings" test ! -e "$AUTOSTART" -a ! -e "$NOTCH_CLAUDE_SETTINGS"
# 4b. sha do pacote errado
montar_release 9.9.21
printf '%s  notch-linux.tar.gz\n' "$(printf '1%.0s' $(seq 1 64))" > "$REL/v9.9.21/notch-linux.tar.gz.sha256"
api v9.9.21
instalar
confere "sha do pacote errado: saiu com erro" test "$RC" -ne 0
tem_texto "diz que o sha do pacote não confere" "$OUT" "sha256 do pacote não confere"
confere "nada foi ativado" test ! -e "$INSTALL/atual"
confere "nada foi extraído" test -z "$(ls -A "$INSTALL/versoes" 2>/dev/null)"
# 4c. um arquivo trocado dentro do pacote (arquivos.sha256 não bate)
montar_release 9.9.22
mkdir -p "$T/adulterar" && rm -rf "$T/adulterar"/* && tar -xzf "$REL/v9.9.22/notch-linux.tar.gz" -C "$T/adulterar"
echo "// mexido" >> "$T/adulterar/notch2/linux/main.js"
tar --owner=0 --group=0 --numeric-owner -czf "$REL/v9.9.22/notch-linux.tar.gz" -C "$T/adulterar" .
( cd "$REL/v9.9.22" && sha256sum --text notch-linux.tar.gz > notch-linux.tar.gz.sha256 )
api v9.9.22
instalar
confere "arquivo mexido: saiu com erro" test "$RC" -ne 0
tem_texto "diz que um arquivo não bate com o arquivos.sha256" "$OUT" "não bate com o arquivos.sha256"
confere "nada foi ativado" test ! -e "$INSTALL/atual"
confere "sem pasta .novo" test -z "$(find "$INSTALL" -name '*.novo' 2>/dev/null)"

# ============================================================
caso "5. tar com caminho perigoso recusa"
# 5x <nome> <entrada>: pacote com uma entrada perigosa, com o sha256 certo (só o conteúdo é o problema)
tar_ruim() {
  local v=$1 tipo=$2
  mkdir -p "$REL/v$v"
  python3 -I - "$REL/v$v/notch-linux.tar.gz" "$tipo" <<'PY'
import sys, tarfile, io
dest, tipo = sys.argv[1:3]
with tarfile.open(dest, 'w:gz') as t:
    dado = b'x'
    info = tarfile.TarInfo({'pai': '../escapou', 'absoluto': '/tmp/escapou-notch'}.get(tipo, 'ok.txt'))
    info.size = len(dado)
    t.addfile(info, io.BytesIO(dado))
    if tipo == 'link':
        l = tarfile.TarInfo('atalho'); l.type = tarfile.SYMTYPE; l.linkname = '/etc/passwd'; t.addfile(l)
PY
  ( cd "$REL/v$v" && sha256sum --text notch-linux.tar.gz > notch-linux.tar.gz.sha256 )
}
usar_home "$T/h5"
for tipo in pai absoluto link; do
  tar_ruim 9.9.3 "$tipo"
  api v9.9.3
  instalar
  confere "$tipo: saiu com erro" test "$RC" -ne 0
  tem_texto "$tipo: recusado" "$OUT" "recusado"
  confere "$tipo: nada foi instalado" test ! -e "$INSTALL/atual" -a ! -d "$INSTALL/versoes"
done
confere "nada escapou da pasta" test ! -e "$INSTALL/escapou" -a ! -e "$T/escapou" -a ! -e /tmp/escapou-notch

# ============================================================
caso "6. Migração do ~/note-setup: .desktop regravado, i3 intocado, avisos"
usar_home "$T/h6"
mkdir -p "$HOME/note-setup/notch2/linux" "$HOME/.config/autostart" "$HOME/.config/i3"
echo '#!/bin/sh' > "$HOME/note-setup/notch2/linux/notch.sh"
printf '[Desktop Entry]\nType=Application\nName=Notch\nExec="%s/note-setup/notch2/linux/notch.sh"\n' "$HOME" > "$AUTOSTART"
printf '# config do i3\nset $mod Mod4\nexec --no-startup-id "%s/note-setup/notch2/linux/notch.sh"\nbindsym $mod+Return exec xterm\n' "$HOME" > "$HOME/.config/i3/config"
I3_ANTES=$(sha_de "$HOME/.config/i3/config")
# hooks e status line do clone antigo (formato do Avell: node "<repo>/notch/claude/hook.js")
env -u NOTCH_APP_DIR -u NOTCH_NODE_CMD "$NODE_REAL" "$RAIZ/notch/claude/instalar-hooks.js" >/dev/null
env -u NOTCH_APP_DIR -u NOTCH_NODE_CMD "$NODE_REAL" "$RAIZ/notch/claude/instalar-statusline.js" >/dev/null
tem_texto "(preparo) hooks antigos apontam para o clone" "$(cat "$NOTCH_CLAUDE_SETTINGS")" "$RAIZ/notch/claude/hook.js"
api v9.9.9
instalar
igual "saiu com 0" 0 "$RC"
tem_texto "autostart regravado para o lançador novo" "$(cat "$AUTOSTART")" "Exec=\"$INSTALL/notch\""
sem_texto "autostart sem a pasta antiga" "$(cat "$AUTOSTART")" "note-setup"
igual "o config do i3 ficou byte a byte igual" "$I3_ANTES" "$(sha_de "$HOME/.config/i3/config")"
tem_texto "manda trocar a linha 3 do i3" "$OUT" "Troque a linha 3"
tem_texto "mostra a linha nova" "$OUT" "exec --no-startup-id \"$INSTALL/notch\""
tem_texto "avisa da pasta antiga" "$OUT" "Instalação antiga em $HOME/note-setup"
confere "a pasta antiga continua lá" test -f "$HOME/note-setup/notch2/linux/notch.sh"
sem_texto "hooks não apontam mais para o clone" "$(cat "$NOTCH_CLAUDE_SETTINGS")" "$RAIZ/notch/claude/hook.js"
tem_texto "hooks apontam para a ligação atual" "$(cat "$NOTCH_CLAUDE_SETTINGS")" "$INSTALL/atual/notch/claude/hook.js"
tem_texto "status line ficou do pacote" "$(json "$NOTCH_CLAUDE_SETTINGS" statusLine.command)" "$INSTALL/atual/notch/claude/statusline.js"
# i3 já certo: só diz ok, e continua intocado
printf 'exec --no-startup-id "%s/notch"\n' "$INSTALL" > "$HOME/.config/i3/config"
I3_ANTES=$(sha_de "$HOME/.config/i3/config")
rm -rf "$INSTALL/atual" "$INSTALL/notch"   # força uma nova instalação da mesma versão
instalar
tem_texto "i3 com a linha certa: ok" "$OUT" "ok, já abre o notch"
igual "i3 continua intocado" "$I3_ANTES" "$(sha_de "$HOME/.config/i3/config")"
# dex --autostart ativo
printf '# exec --no-startup-id "%s/notch"\nexec --no-startup-id dex --autostart --environment i3\n' "$HOME" > "$HOME/.config/i3/config"
mkdir -p "$T/bin-dex"; printf '#!/bin/sh\n' > "$T/bin-dex/dex"; chmod +x "$T/bin-dex/dex"
I3_ANTES=$(sha_de "$HOME/.config/i3/config")
rm -rf "$INSTALL/atual" "$INSTALL/notch"
OUT=$(PATH="$T/bin-dex:$PATH" "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
tem_texto "i3 com dex --autostart: abre pelo .desktop" "$OUT" "já abre o notch pelo .desktop"
# desinstalar --apagar-dados
instalar --desinstalar --apagar-dados
confere "dados apagados" test ! -e "$DATA"
igual "o i3 nunca foi tocado" "$I3_ANTES" "$(sha_de "$HOME/.config/i3/config")"

# ============================================================
caso "9. Wayland recusa"
usar_home "$T/h9"
api v9.9.9
OUT=$(XDG_SESSION_TYPE=wayland "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
confere "saiu com erro" test "$RC" -ne 0
tem_texto "diz que Wayland não funciona" "$OUT" "Wayland"
confere "nada foi criado" test ! -e "$INSTALL"
# como o comando de verdade: o script vem pelo stdin ("curl | sh -s -- opções"), então nada pode ler dele
OUT=$(cat "$INSTALADOR" | XDG_SESSION_TYPE=x11 "$SH" -s -- --versao v9.9.9 2>&1); RC=$?
igual "com X11 instala pelo pipe (cat | sh -s -- --versao v9.9.9)" 0 "$RC"
igual "o pipe instalou a versão pedida" "versoes/9.9.9" "$(leitura "$INSTALL/atual")"
OUT=$(cat "$INSTALADOR" | "$SH" 2>&1); RC=$?
tem_texto "o pipe de novo: nada a fazer" "$OUT" "nada a fazer"
OUT=$(cat "$INSTALADOR" | "$SH" -s -- --versao v9.9.99 2>&1); RC=$?
confere "versão que não existe na release: saiu com erro" test "$RC" -ne 0
tem_texto "versão que não existe: diz que a release pode estar montando" "$OUT" "ainda está montando o pacote"

# ============================================================
caso "11. Sem node no PATH: os hooks rodam pelo Electron como node"
usar_home "$T/h11"
BIN="$T/bin-sem-node"; mkdir -p "$BIN"
# sem unzip de propósito: o Electron é aberto pelo python3 (que não guarda o bit de executável: o instalador faz o chmod)
for c in env mktemp uname date ln mv cp cat chmod mkdir rm dirname sed grep cut head tail tr readlink tar gzip sha256sum python3 curl kill sleep setsid cmp; do
  p=$(command -v "$c") && ln -sf "$p" "$BIN/$c"
done
confere "(preparo) o PATH de teste não tem node" test -z "$(PATH="$BIN" command -v node)"
: > "$FAKE_LOG"
api v9.9.9
OUT=$(PATH="$BIN" "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
igual "saiu com 0" 0 "$RC"
confere "(sem unzip) o Electron foi aberto pelo python3 e ficou executável" test -x "$INSTALL/electron/$EV_A/electron"
tem_texto "o Electron rodou como node (ELECTRON_RUN_AS_NODE)" "$(cat "$FAKE_LOG")" "como-node|$INSTALL/atual/notch/claude/instalar-hooks.js"
igual "12 hooks gravados" 12 "$(grep -c 'notch-node' "$NOTCH_CLAUDE_SETTINGS")"
igual "instalacao.json: nodeOrigem sem" sem "$(json "$DATA/instalacao.json" nodeOrigem)"
# o hook de verdade, sem node no PATH
: > "$FAKE_LOG"
echo '{"hook_event_name":"SessionStart","session_id":"sem-node","cwd":"/tmp"}' | PATH="$BIN" "$INSTALL/atual/notch/claude/notch-node" "$INSTALL/atual/notch/claude/hook.js" SessionStart >/dev/null 2>&1
igual "o hook sem node sai com 0" 0 "$?"
tem_texto "o hook rodou no Electron como node" "$(cat "$FAKE_LOG")" "como-node|$INSTALL/atual/notch/claude/hook.js"

# ============================================================
caso "13. Por HTTP de verdade (servidor local), com curl e só com wget"
usar_home "$T/h13"
PORTA=$(python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
( cd "$T" && exec python3 -I -m http.server "$PORTA" --bind 127.0.0.1 >/dev/null 2>&1 ) &
SRV=$!; PIDS_FAKE="$PIDS_FAKE $SRV"
disown
for _ in $(seq 1 50); do curl -fs "http://127.0.0.1:$PORTA/api/latest.json" >/dev/null 2>&1 && break; sleep 0.1; done
api v9.9.10
HTTP_BASE="http://127.0.0.1:$PORTA/release"; HTTP_API="http://127.0.0.1:$PORTA/api/latest.json"
OUT=$(NOTCH_RELEASE_BASE="$HTTP_BASE" NOTCH_RELEASE_API="$HTTP_API" "$SH" "$INSTALADOR" --so-verificar 2>&1 </dev/null)
igual "--so-verificar por HTTP (curl): sem instalação, versão nova com pacote" '{"atual":null,"nova":"9.9.10","tag":"v9.9.10","temNova":true,"erro":null}' "$(printf '%s' "$OUT" | tail -n 1)"
OUT=$(NOTCH_RELEASE_BASE="$HTTP_BASE" NOTCH_RELEASE_API="$HTTP_API" "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
igual "instala por HTTP (curl)" 0 "$RC"
igual "atual -> 9.9.10" "versoes/9.9.10" "$(leitura "$INSTALL/atual")"
OUT=$(NOTCH_RELEASE_BASE="$HTTP_BASE" NOTCH_RELEASE_API="http://127.0.0.1:$PORTA/nao-existe.json" "$SH" "$INSTALADOR" --so-verificar 2>&1 </dev/null)
igual "API que dá 404: erro de GitHub" '{"atual":"9.9.10","nova":null,"tag":null,"temNova":false,"erro":"Não consegui falar com o GitHub"}' "$(printf '%s' "$OUT" | tail -n 1)"
instalar --desinstalar
BIN2="$T/bin-wget"; mkdir -p "$BIN2"
for c in env mktemp uname date ln mv cp cat chmod mkdir rm dirname sed grep cut head tail tr readlink tar gzip sha256sum unzip wget kill sleep setsid node; do
  p=$(command -v "$c") && ln -sf "$p" "$BIN2/$c"
done
confere "(preparo) o PATH de teste não tem curl" test -z "$(PATH="$BIN2" command -v curl)"
OUT=$(PATH="$BIN2" NOTCH_RELEASE_BASE="$HTTP_BASE" NOTCH_RELEASE_API="$HTTP_API" "$SH" "$INSTALADOR" --so-verificar 2>&1 </dev/null)
igual "--so-verificar por HTTP (wget)" '{"atual":null,"nova":"9.9.10","tag":"v9.9.10","temNova":true,"erro":null}' "$(printf '%s' "$OUT" | tail -n 1)"
OUT=$(PATH="$BIN2" NOTCH_RELEASE_BASE="$HTTP_BASE" NOTCH_RELEASE_API="$HTTP_API" "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?
igual "instala por HTTP (wget)" 0 "$RC"
igual "atual -> 9.9.10 (wget)" "versoes/9.9.10" "$(leitura "$INSTALL/atual")"

# ============================================================
caso "14. --diagnostico: não baixa, não grava, roda em Wayland e sem instalação"
usar_home "$T/h14"
# lista_home: tudo que existe na pasta pessoal, com tamanho e data
lista_home() { find "$HOME" -printf '%p %s %T@\n' | sort; }
ANTES=$(lista_home)
mkdir -p "$T/tmp14"
OUT=$(TMPDIR="$T/tmp14" NOTCH_RELEASE_BASE="file:///nao-existe" NOTCH_RELEASE_API="file:///nao-existe" XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=X-Cinnamon "$SH" "$INSTALADOR" --diagnostico 2>&1 </dev/null); RC=$?
igual "Wayland, sem instalação: saiu com 0" 0 "$RC"
tem_texto "diz a sessão" "$OUT" "sessão: wayland; XWayland: não sei; desktop: X-Cinnamon"
tem_texto "lista o Wayland como problema, com a sessão a escolher" "$OUT" "escolha a sessão 'Cinnamon'"
tem_texto "sem instalação" "$(printf '%s' "$OUT" | tail -n 1)" "nenhum"
for rotulo in "distro: " "sessões instaladas: X11: " "WM: " "telas: " "outros docks: " "sandbox: restrição do AppArmor "; do tem_texto "rótulo '$rotulo'" "$OUT" "  $rotulo"; done
igual "nada foi criado nem mudado na pasta pessoal" "$ANTES" "$(lista_home)"
confere "nenhuma pasta temporária" test -z "$(ls -A "$T/tmp14")"
sem_texto "sem a pasta pessoal" "$OUT" "$HOME"
sem_texto "sem o nome da máquina" "$OUT" "$(uname -n)"
OUT=$(cat "$INSTALADOR" | XDG_SESSION_TYPE=x11 "$SH" -s -- --diagnostico 2>&1); RC=$?
igual "pelo pipe (cat | sh -s -- --diagnostico)" 0 "$RC"
sem_texto "em X11 o Wayland não é problema" "$OUT" "a sessão é Wayland"
# máquina ARM, sem curl nem unzip
BIN14="$T/bin-arm"; mkdir -p "$BIN14"
for c in id ps sed grep sort tr cut head cat getconf tar sha256sum mktemp readlink; do p=$(command -v "$c") && ln -sf "$p" "$BIN14/$c"; done
printf '#!/bin/sh\nif [ "$1" = -m ]; then echo aarch64; else echo 6.8.0; fi\n' > "$BIN14/uname"; chmod +x "$BIN14/uname"
OUT=$(PATH="$BIN14" "$SH" "$INSTALADOR" --diagnostico 2>&1 </dev/null); RC=$?
igual "ARM: saiu com 0" 0 "$RC"
tem_texto "ARM: diz que não há pacote" "$OUT" "só há pacote para x86_64 (esta máquina é aarch64)"
tem_texto "ARM: diz o que falta" "$OUT" "para instalar, falta: curl unzip"
# com o notch instalado: chama o diagnóstico dele
api v9.9.9
instalar
instalar --diagnostico
igual "com instalação: saiu com 0" 0 "$RC"
tem_texto "chama o diagnóstico do notch instalado" "$OUT" "Janela do notch"
tem_texto "a pasta pessoal vira ~" "$OUT" "Instalação: pacote v9.9.9 em ~/"
sem_texto "o diagnóstico inteiro não tem a pasta pessoal" "$OUT" "$HOME"
rm "$INSTALL/atual/notch2/linux/diag-desktop.js"
instalar --diagnostico
tem_texto "versão antiga: não roda o diagnóstico dela" "$OUT" "versão antiga: atualize"
sem_texto "versão antiga: nada do diagnóstico dela" "$OUT" "Uso do limite"

# ============================================================
caso "15. notch.sh em Wayland: avisa e sai com 3"
usar_home "$T/h15"
api v9.9.9
instalar
BIN15="$T/bin-avisos"; mkdir -p "$BIN15"
printf '#!/bin/sh\nprintf "%%s\\n" "$*" >> "%s/avisos.log"\n' "$T" > "$BIN15/notify-send"
printf '#!/bin/sh\necho "GNOME Shell ${FAKE_GNOME}"\n' > "$BIN15/gnome-shell"
printf '#!/bin/sh\necho "plasmashell ${FAKE_PLASMA}"\n' > "$BIN15/plasmashell"
chmod +x "$BIN15"/*
: > "$FAKE_LOG"
# em_wayland <desktop> [variável=valor...]: tenta abrir o notch numa sessão Wayland
em_wayland() { local desk=$1; shift; OUT=$(env PATH="$BIN15:$PATH" XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP="$desk" "$@" "$INSTALL/notch" 2>&1 </dev/null); RC=$?; }
em_wayland X-Cinnamon
igual "saiu com 3" 3 "$RC"
tem_texto "diz a sessão a escolher" "$OUT" "escolha a sessão 'Cinnamon'"
sem_texto "não abriu o Electron" "$(cat "$FAKE_LOG")" "abriu|"
for _ in $(seq 1 20); do [ -s "$T/avisos.log" ] && break; sleep 0.1; done
tem_texto "mandou a notificação" "$(cat "$T/avisos.log" 2>/dev/null)" "O notch não funciona no Wayland"
em_wayland ubuntu:GNOME FAKE_GNOME=50.1
tem_texto "GNOME 50: não tem mais sessão X11" "$OUT" "O GNOME 50 em diante não tem mais sessão X11"
em_wayland ubuntu:GNOME FAKE_GNOME=46.0
tem_texto "GNOME 46: a sessão a escolher" "$OUT" "Ubuntu on Xorg"
em_wayland KDE FAKE_PLASMA=6.8.0
tem_texto "Plasma 6.8: não tem mais sessão X11" "$OUT" "O KDE Plasma 6.8 em diante não tem mais sessão X11"
em_wayland KDE FAKE_PLASMA=6.7.4
tem_texto "Plasma 6.7: a sessão a escolher" "$OUT" "Plasma (X11)"
OUT=$(XDG_SESSION_TYPE=wayland "$INSTALL/notch" --diagnostico 2>&1 </dev/null); RC=$?
igual "--diagnostico continua passando em Wayland" 0 "$RC"
NOTCH_XWAYLAND=1 XDG_SESSION_TYPE=wayland "$INSTALL/notch" >/dev/null 2>&1 &
disown
for _ in $(seq 1 30); do [ -s "$DATA/notch-linux.pid" ] && break; sleep 0.1; done
PID15=$(cat "$DATA/notch-linux.pid" 2>/dev/null); PIDS_FAKE="$PIDS_FAKE $PID15"
confere "NOTCH_XWAYLAND=1 abre assim mesmo" test -n "$PID15"

# ============================================================
caso "16. O notch não abre e o AppArmor restringe: mostra o perfil"
usar_home "$T/h16"
echo 1 > "$T/apparmor-1"; echo 0 > "$T/apparmor-0"
api v9.9.9
instalar
# abrir_com <arquivo do AppArmor>: reinstala abrindo o notch (DISPLAY falso: o Electron é o do teste)
abrir_com() { rm -f "$INSTALL/notch"; OUT=$(env -u NOTCH_SEM_ABRIR DISPLAY=:987 NOTCH_APPARMOR_ARQ="$1" "$SH" "$INSTALADOR" 2>&1 </dev/null); RC=$?; }
abrir_com "$T/apparmor-1"
PID16=$(cat "$DATA/notch-linux.pid" 2>/dev/null); PIDS_FAKE="$PIDS_FAKE $PID16"
igual "o notch abriu: saiu com 0" 0 "$RC"
sem_texto "o notch abriu: sem dica" "$OUT" "apparmor_parser"
kill -9 "$PID16" 2>/dev/null
# Electron que morre na hora, como o Chromium sem permissão para o sandbox
EL16="$INSTALL/electron/$EV_A/electron"
mv "$EL16" "$EL16.bom"
printf '#!/bin/sh\nif [ "$ELECTRON_RUN_AS_NODE" = 1 ]; then exec "$NODE_REAL" "$@"; fi\nexit 133\n' > "$EL16"; chmod +x "$EL16"
abrir_com "$T/apparmor-1"
igual "o notch não abriu: a instalação sai com 0 mesmo assim" 0 "$RC"
tem_texto "mostra o perfil para o Electron desta instalação" "$OUT" "profile gustavo-notch \"$INSTALL/electron/*/electron\" flags=(unconfined) {"
tem_texto "mostra o comando" "$OUT" "sudo apparmor_parser -r /etc/apparmor.d/gustavo-notch"
sem_texto "nunca sugere --no-sandbox" "$OUT" "no-sandbox"
abrir_com "$T/apparmor-0"
sem_texto "sem a restrição: nenhuma dica" "$OUT" "apparmor_parser"

# ============================================================
caso "12. Pacote com node_modules de verdade (opcional)"
if [ -n "${NOTCH_TESTE_NODE_MODULES:-}" ] && [ -d "$NOTCH_TESTE_NODE_MODULES/x11" ]; then
  usar_home "$T/h12"
  mkdir -p "$REL/v9.9.30"
  if bash "$MONTADOR" --tag v9.9.30 --saida "$REL/v9.9.30" --raiz "$RAIZ" --node-modules "$NOTCH_TESTE_NODE_MODULES" --electron-url "file://$ELZIP" --electron-sha "$ELSHA" > "$T/montar-real.log" 2>&1; then
    api v9.9.30
    instalar
    igual "saiu com 0 (o pacote real passa nas conferências: sem link nem caminho perigoso)" 0 "$RC"
    confere "x11 foi junto" test -d "$INSTALL/atual/notch2/linux/node_modules/x11"
    confere "electron não foi junto" test ! -e "$INSTALL/atual/notch2/linux/node_modules/electron/package.json"
  else
    nok "montar-pacote.sh com node_modules de verdade: $(tail -n 3 "$T/montar-real.log" | tr '\n' '|')"
  fi
else
  echo "  (pulado: sem NOTCH_TESTE_NODE_MODULES)"
fi

echo
if [ "$FALHAS" -eq 0 ]; then echo "TUDO CERTO: $TOTAL conferências"; exit 0; fi
echo "FALHARAM $FALHAS de $TOTAL conferências"
exit 1
