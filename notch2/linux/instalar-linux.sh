#!/bin/sh
# Instala, atualiza e desinstala o Notch 2.0 no Linux a partir do pacote pronto da release. Sem Node, sem git, sem root.
#
#   curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
#   curl -fsSL .../instalar-linux.sh | sh -s -- --versao v0.7.0        (fixa uma versão)
#   sh instalar-linux.sh --so-verificar | --diagnostico | --desinstalar [--apagar-dados] | --sem-abrir | --ajuda
#
# O que faz: baixa notch-linux.tar.gz e confere o sha256; confere o conteúdo (arquivos.sha256); baixa o Electron oficial
# (sha256 do pacote.json) só se a versão dele ainda não estiver na pasta; troca a ligação "atual"; instala os hooks do
# Claude Code (com backup); grava os .desktop; avisa o que falta no i3 (NUNCA edita o config do i3 nem do picom) e abre o notch.
# Pastas: instalação em ${XDG_DATA_HOME:-~/.local/share}/gustavo-notch (atual, versoes/, electron/, notch); dados em
# ${XDG_STATE_HOME:-~/.local/state}/gustavo-notch (config.json, log, instalacao.json): a atualização nunca mexe nos dados.
# Variáveis: NOTCH_INSTALL_DIR (pasta da instalação), NOTCH_DATA_DIR (dados), NOTCH_RELEASE_API (JSON da release),
# NOTCH_RELEASE_BASE (base dos anexos, aceita file://), NOTCH_SEM_ABRIR=1 (igual a --sem-abrir), NOTCH_CLAUDE_SETTINGS (settings.json do Claude),
# NOTCH_XWAYLAND=1 (instala e abre mesmo numa sessão Wayland, sem garantia), NOTCH_APPARMOR_ARQ (só teste: arquivo no lugar do /proc do AppArmor).
# Só POSIX sh (dash). Tudo vai dentro de main, chamada na última linha: um download cortado não roda pela metade.
# Sem perguntas: com "curl | sh" o stdin é o próprio script, então nenhum comando pode ler dele (por isso os </dev/null).

REPO="GustavoSatig/win-notch-gs"
TMP=""
NOVO_DIR=""
ELETRON_NOVO=""
ERRO=""

dizer() { printf '%s\n' "$*"; }
aviso() { printf 'Aviso: %s\n' "$*" >&2; }
falhar() { printf 'Erro: %s\n' "$*" >&2; exit 1; }

# Apaga o que ficou pela metade (pasta temporária e as pastas ".novo") ao sair, com sucesso ou não
limpar() {
  if [ -n "$TMP" ] && [ -d "$TMP" ]; then rm -rf "$TMP"; fi
  if [ -n "$NOVO_DIR" ] && [ -d "$NOVO_DIR" ]; then rm -rf "$NOVO_DIR"; fi
  if [ -n "$ELETRON_NOVO" ] && [ -d "$ELETRON_NOVO" ]; then rm -rf "$ELETRON_NOVO"; fi
}

ajuda() {
  cat <<'AJUDA'
Instalador do Notch 2.0 para Linux.
  sh instalar-linux.sh                      instala ou atualiza para a última versão
  sh instalar-linux.sh --versao v0.7.0      instala (ou volta para) uma versão
  sh instalar-linux.sh --so-verificar       só confere se há versão nova (imprime uma linha JSON)
  sh instalar-linux.sh --desinstalar        tira o notch, os hooks e os atalhos (os dados ficam)
  sh instalar-linux.sh --desinstalar --apagar-dados    também apaga os dados (config, log, conversas)
  sh instalar-linux.sh --diagnostico        só mostra o sistema e o desktop, para mandar a quem ajuda (não baixa nem grava nada)
  --sem-abrir                               não abre o notch no fim
AJUDA
}

# ---------- Utilidades ----------

# baixar <endereço> <arquivo>: https (curl ou wget) ou file:// (testes)
baixar() {
  case "$1" in
    file://*) cp -- "${1#file://}" "$2" 2>/dev/null ;;
    *)
      if command -v curl >/dev/null 2>&1; then
        curl -fsSL --retry 2 --connect-timeout 15 -o "$2" "$1" </dev/null
      else
        wget -q -O "$2" "$1" </dev/null
      fi
      ;;
  esac
}

# existe_anexo <endereço>: o anexo já está na release? (sem baixar)
existe_anexo() {
  case "$1" in
    file://*) [ -f "${1#file://}" ] ;;
    *)
      if command -v curl >/dev/null 2>&1; then
        curl -fsSIL --connect-timeout 15 -o /dev/null "$1" </dev/null
      else
        wget -q --spider "$1" </dev/null
      fi
      ;;
  esac
}

sha_arquivo() { sha256sum -- "$1" | cut -d' ' -f1; }

# campo_json <arquivo> <chave>: texto de uma chave do pacote.json (uma chave por linha; "null" não casa e volta vazio)
campo_json() {
  sed -n 's/^[[:space:]]*"'"$2"'"[[:space:]]*:[[:space:]]*"\([^"]*\)".*$/\1/p' "$1" 2>/dev/null | head -n 1
}

json_esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
json_str() { if [ -n "$1" ]; then printf '"%s"' "$(json_esc "$1")"; else printf 'null'; fi; }

# mais_nova <a> <b>: a versão a (X.Y.Z) é maior que b?
mais_nova() {
  a1=${1%%.*}; ar=${1#*.}; a2=${ar%%.*}; a3=${ar#*.}
  b1=${2%%.*}; br=${2#*.}; b2=${br%%.*}; b3=${br#*.}
  [ "$a1" -gt "$b1" ] && return 0
  [ "$a1" -lt "$b1" ] && return 1
  [ "$a2" -gt "$b2" ] && return 0
  [ "$a2" -lt "$b2" ] && return 1
  [ "$a3" -gt "$b3" ]
}

tag_valida() { printf '%s' "$1" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; }

# versão ativa (lida do pacote.json da ligação "atual"; vazio se não há instalação)
versao_ativa() {
  if [ -f "$INSTALL/atual/pacote.json" ]; then campo_json "$INSTALL/atual/pacote.json" versao; fi
}

# vivo <pid>: o processo existe e não é zumbi
vivo() {
  kill -0 "$1" 2>/dev/null || return 1
  if grep -q '^State:[[:space:]]*Z' "/proc/$1/status" 2>/dev/null; then return 1; fi
  return 0
}

# eh_notch <pid>: o pid é mesmo um Electron (o pid do arquivo pode ter sido reaproveitado)
eh_notch() { tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null | grep -q electron; }

# rodar_node <script.js> [argumentos]: pelo lançador notch-node da ligação "atual" (node do PATH ou, sem ele, o Electron como node)
rodar_node() {
  env NOTCH_APP_DIR="$INSTALL/atual" NOTCH_NODE_CMD="$INSTALL/atual/notch/claude/notch-node" "$INSTALL/atual/notch/claude/notch-node" "$@" </dev/null
}

tem_claude() { [ -n "${NOTCH_CLAUDE_SETTINGS:-}" ] || [ -d "$HOME/.claude" ]; }
arquivo_settings() { if [ -n "${NOTCH_CLAUDE_SETTINGS:-}" ]; then printf '%s' "$NOTCH_CLAUDE_SETTINGS"; else printf '%s' "$HOME/.claude/settings.json"; fi; }

# ---------- Conferências ----------

FERRAMENTAS="tar sha256sum mktemp sed grep cut head tr readlink"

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

# wayland_barra: a sessão é Wayland e a pessoa não pediu para tentar assim mesmo
wayland_barra() { [ "${XDG_SESSION_TYPE:-}" = "wayland" ] && [ "${NOTCH_XWAYLAND:-}" != "1" ]; }

# apparmor_restringe: o sistema bloqueia user namespaces de programa sem perfil do AppArmor (Ubuntu 23.10 em diante); o Electron precisa deles
apparmor_restringe() { [ "$(cat "${NOTCH_APPARMOR_ARQ:-/proc/sys/kernel/apparmor_restrict_unprivileged_userns}" 2>/dev/null)" = "1" ]; }

conferir_sistema() {
  [ "$(uname -m)" = "x86_64" ] || falhar "só há pacote para x86_64 (esta máquina é $(uname -m))"
  if wayland_barra; then falhar "o notch não funciona no Wayland. $(dica_x11) Depois rode este comando de novo."; fi
  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then falhar "preciso do curl (ou do wget). Instale um deles e rode de novo."; fi
  for cmd in $FERRAMENTAS; do
    command -v "$cmd" >/dev/null 2>&1 || falhar "preciso do comando '$cmd'."
  done
  if ! command -v unzip >/dev/null 2>&1 && ! command -v python3 >/dev/null 2>&1; then falhar "preciso do unzip (ou do python3) para abrir o Electron. Instale um deles e rode de novo."; fi
}

# obter_tag: descobre a tag (da opção --versao ou do JSON da release) em TAG; em caso de erro, devolve 1 com a frase em ERRO
obter_tag() {
  ERRO=""
  if [ -n "$VERSAO_PEDIDA" ]; then
    case "$VERSAO_PEDIDA" in v*) TAG=$VERSAO_PEDIDA ;; *) TAG="v$VERSAO_PEDIDA" ;; esac
  else
    if ! baixar "$RELEASE_API" "$TMP/api.json"; then ERRO="Não consegui falar com o GitHub"; return 1; fi
    TAG=$(sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$TMP/api.json" | head -n 1)
  fi
  if ! tag_valida "$TAG"; then ERRO="A release não tem uma tag no formato vX.Y.Z"; return 1; fi
  return 0
}

# ---------- Diagnóstico ----------

# Só leitura: não baixa, não grava, não cria pasta temporária. Roda em Wayland, em ARM e sem o notch instalado.
# Os rótulos são os do diag-desktop.js (CONTRATOS.md §8.10). Nunca imprime usuário, nome da máquina, pasta, monitor, título de janela ou rede.

# curto <texto>: uma linha só, até 80 caracteres; vazio = "não sei"
curto() {
  t=$(printf '%s' "$1" | tr -d '[:cntrl:]' | cut -c1-80)
  printf '%s' "${t:-não sei}"
}

# sessoes_em <pasta>: nomes dos .desktop, separados por vírgula. Sessão feita à mão com o nome do usuário não é mostrada.
sessoes_em() {
  lista=""
  eu=$(id -un 2>/dev/null)
  case "$eu" in ubuntu|mint|debian|fedora|arch|manjaro|live|liveuser|user) eu="" ;; esac
  for f in "$1"/*.desktop; do
    [ -f "$f" ] || continue
    n=${f##*/}; n=${n%.desktop}
    if [ -n "$eu" ]; then case "$n" in *"$eu"*) n="(sessão própria)" ;; esac; fi
    lista="$lista${lista:+, }$n"
  done
  printf '%s' "${lista:-nenhuma}"
}

# rodando <nomes separados por |>: quais destes programas estão abertos na sessão da pessoa (lista fixa: nenhum outro nome é impresso)
rodando() {
  ps -u "$(id -u)" -o comm= 2>/dev/null | sed 's|.*/||' | grep -Ex "$1" | sort -u | tr '\n' ',' | sed 's/,$//; s/,/, /g'
}

diagnosticar() {
  distro=$(sed -n 's/^PRETTY_NAME=//p' /etc/os-release 2>/dev/null | head -n 1 | tr -d "\"'")
  maquina=$(uname -m)
  case "${XDG_SESSION_TYPE:-}" in x11|wayland) sessao=$XDG_SESSION_TYPE ;; *) sessao="não sei" ;; esac
  wm=$(rodando 'i3|cinnamon|muffin|xfwm4|kwin_x11|kwin_wayland|gnome-shell|mutter|marco|openbox|gala|sway|Hyprland|labwc|cosmic-comp|budgie-wm')
  compositor=$(rodando 'picom|compton|xcompmgr|compiz')
  docks=$(rodando 'plank|cairo-dock|docky|latte-dock')
  telas=""
  if [ -n "${DISPLAY:-}" ] && command -v xrandr >/dev/null 2>&1; then
    # só o tamanho e a posição: o nome da saída fica de fora
    telas=$(xrandr --current 2>/dev/null </dev/null | sed -n 's/^[^ ]* connected[^0-9]*\([0-9]*x[0-9]*+[0-9]*+[0-9]*\).*/\1/p' | tr '\n' ',' | sed 's/,$//; s/,/, /g')
  fi
  if apparmor_restringe; then restricao="sim"; else restricao="não"; fi

  dizer "Notch 2.0: diagnóstico do instalador (só leitura: nada foi baixado nem gravado)"
  dizer ""
  dizer "Desktop"
  dizer "  distro: $(curto "$distro"); kernel $(curto "$(uname -r)"); $maquina; $(curto "$(getconf GNU_LIBC_VERSION 2>/dev/null)")"
  dizer "  sessão: $sessao; XWayland: não sei; desktop: $(curto "${XDG_CURRENT_DESKTOP:-}")"
  dizer "  sessões instaladas: X11: $(sessoes_em /usr/share/xsessions); Wayland: $(sessoes_em /usr/share/wayland-sessions)"
  dizer "  WM: $(curto "$wm") (pelo programa aberto); compositor: $(curto "$compositor")"
  dizer "  telas: ${telas:-não sei}"
  if command -v ps >/dev/null 2>&1; then dizer "  outros docks: ${docks:-nenhum}"; else dizer "  outros docks: não sei"; fi
  dizer "  sandbox: restrição do AppArmor $restricao"

  dizer "Problemas achados"
  achou=""
  if [ "$sessao" = "wayland" ]; then achou=1; dizer "  - a sessão é Wayland e o notch só funciona em X11. $(dica_x11)"; fi
  if [ "$maquina" != "x86_64" ]; then achou=1; dizer "  - só há pacote para x86_64 (esta máquina é $maquina)"; fi
  falta=""
  for cmd in $FERRAMENTAS; do command -v "$cmd" >/dev/null 2>&1 || falta="$falta $cmd"; done
  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then falta="$falta curl"; fi
  if ! command -v unzip >/dev/null 2>&1 && ! command -v python3 >/dev/null 2>&1; then falta="$falta unzip"; fi
  if [ -n "$falta" ]; then achou=1; dizer "  - para instalar, falta:$falta"; fi
  if [ -n "$docks" ]; then achou=1; dizer "  - outro dock aberto ($docks): com o Dock do notch ligado ficam dois docks"; fi
  if [ -z "$achou" ]; then dizer "  nenhum"; fi

  dizer "Notch instalado"
  ativa=$(versao_ativa)
  if [ -z "$ativa" ]; then
    dizer "  nenhum"
  elif [ -x "$INSTALL/notch" ] && [ -f "$INSTALL/atual/notch2/linux/diag-desktop.js" ]; then
    dizer "  pacote v$ativa; o diagnóstico dele:"
    dizer ""
    "$INSTALL/notch" --diagnostico </dev/null || aviso "o diagnóstico do notch instalado falhou."
  else
    # o diagnóstico das versões antigas imprime o usuário e nomes de projeto
    dizer "  pacote v$ativa (versão antiga: atualize o notch para ver o resto do diagnóstico)"
  fi
}

# ---------- Só verificar ----------

# Uma linha JSON (a última do stdout): {"atual":"0.7.0","nova":"0.7.1","tag":"v0.7.1","temNova":true,"erro":null}
saida_verificar() { printf '{"atual":%s,"nova":%s,"tag":%s,"temNova":%s,"erro":%s}\n' "$(json_str "$1")" "$(json_str "$2")" "$(json_str "$3")" "$4" "$(json_str "$5")"; }

so_verificar() {
  atual=$(versao_ativa)
  if ! obter_tag; then saida_verificar "$atual" "" "" false "$ERRO"; return 0; fi
  nova=${TAG#v}
  tem=false
  if [ -z "$atual" ] || mais_nova "$nova" "$atual"; then
    # só há versão nova de verdade quando o pacote já está anexado (a release leva uns minutos para montar)
    if existe_anexo "$RELEASE_BASE/$TAG/notch-linux.tar.gz" && existe_anexo "$RELEASE_BASE/$TAG/notch-linux.tar.gz.sha256"; then tem=true; fi
  fi
  saida_verificar "$atual" "$nova" "$TAG" "$tem" ""
}

# ---------- Instalar ----------

baixar_pacote() {
  dizer "== Baixando o pacote $TAG"
  if ! baixar "$RELEASE_BASE/$TAG/notch-linux.tar.gz.sha256" "$TMP/notch-linux.tar.gz.sha256" || ! baixar "$RELEASE_BASE/$TAG/notch-linux.tar.gz" "$TMP/notch-linux.tar.gz"; then
    falhar "não consegui baixar o pacote $TAG. Se a release acabou de sair, ela ainda está montando o pacote: tente de novo em alguns minutos."
  fi
  esperado=$(cut -d' ' -f1 "$TMP/notch-linux.tar.gz.sha256" | head -n 1)
  printf '%s' "$esperado" | grep -Eq '^[0-9a-f]{64}$' || falhar "o arquivo .sha256 do pacote está estranho."
  PACOTE_SHA=$(sha_arquivo "$TMP/notch-linux.tar.gz")
  [ "$PACOTE_SHA" = "$esperado" ] || falhar "o sha256 do pacote não confere (esperado $esperado, veio $PACOTE_SHA). Nada foi instalado."

  # Nada de caminho absoluto, '..', link ou arquivo especial dentro do pacote
  tar -tzf "$TMP/notch-linux.tar.gz" > "$TMP/lista.txt" 2>/dev/null || falhar "o pacote não é um tar.gz válido."
  if grep -Eq '(^|/)\.\.(/|$)|^/' "$TMP/lista.txt"; then falhar "o pacote tem um caminho absoluto ou com '..': recusado, nada foi instalado."; fi
  if tar -tvzf "$TMP/notch-linux.tar.gz" 2>/dev/null | cut -c1 | grep -q '[^-d]'; then falhar "o pacote tem link ou arquivo especial: recusado, nada foi instalado."; fi

  dizer "== Conferindo o conteúdo"
  mkdir -p "$INSTALL/versoes"
  NOVO_DIR="$INSTALL/versoes/$VERSAO.novo"
  rm -rf "$NOVO_DIR"
  mkdir -p "$NOVO_DIR"
  tar -xzf "$TMP/notch-linux.tar.gz" -C "$NOVO_DIR" --no-same-owner || falhar "não consegui extrair o pacote."
  if [ ! -f "$NOVO_DIR/pacote.json" ] || [ ! -f "$NOVO_DIR/arquivos.sha256" ]; then falhar "o pacote não tem pacote.json e arquivos.sha256."; fi
  if ! (cd "$NOVO_DIR" && sha256sum -c --quiet arquivos.sha256 >"$TMP/conferencia.txt" 2>&1 </dev/null); then
    falhar "algum arquivo do pacote não bate com o arquivos.sha256: $(head -n 3 "$TMP/conferencia.txt" | tr '\n' ' ')"
  fi
  [ "$(campo_json "$NOVO_DIR/pacote.json" plataforma)" = "linux" ] || falhar "este pacote não é do Linux."
  [ "$(campo_json "$NOVO_DIR/pacote.json" versao)" = "$VERSAO" ] || falhar "a versão do pacote não bate com a tag $TAG."
}

# Electron oficial: baixa só se a versão ainda não está em electron/<versão>
garantir_electron() {
  EV=$(campo_json "$NOVO_DIR/pacote.json" electronVersao)
  EURL=$(campo_json "$NOVO_DIR/pacote.json" electronUrl)
  ESHA=$(campo_json "$NOVO_DIR/pacote.json" electronSha256)
  printf '%s' "$EV" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$' || falhar "o pacote.json não tem uma versão válida do Electron."
  printf '%s' "$EURL" | grep -Eq '^(https://|file://)' || falhar "o pacote.json não tem o endereço do Electron."
  printf '%s' "$ESHA" | grep -Eq '^[0-9a-f]{64}$' || falhar "o pacote.json não tem o sha256 do Electron."
  if [ -x "$INSTALL/electron/$EV/electron" ]; then
    dizer "== Electron $EV: já está na pasta"
    return 0
  fi
  dizer "== Baixando o Electron $EV (uns 100 MB)"
  mkdir -p "$INSTALL/electron"
  baixar "$EURL" "$TMP/electron.zip" || falhar "não consegui baixar o Electron ($EURL)."
  real=$(sha_arquivo "$TMP/electron.zip")
  [ "$real" = "$ESHA" ] || falhar "o sha256 do Electron não confere (esperado $ESHA, veio $real). Nada foi instalado."
  ELETRON_NOVO="$INSTALL/electron/$EV.novo"
  rm -rf "$ELETRON_NOVO"
  mkdir -p "$ELETRON_NOVO"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q -o "$TMP/electron.zip" -d "$ELETRON_NOVO" </dev/null || falhar "não consegui abrir o zip do Electron."
  else
    python3 -I -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$TMP/electron.zip" "$ELETRON_NOVO" </dev/null || falhar "não consegui abrir o zip do Electron."
  fi
  [ -f "$ELETRON_NOVO/electron" ] || falhar "o zip do Electron não tem o programa 'electron'."
  for f in electron chrome-sandbox chrome_crashpad_handler; do
    if [ -f "$ELETRON_NOVO/$f" ]; then chmod +x "$ELETRON_NOVO/$f"; fi
  done
  rm -rf "$INSTALL/electron/$EV"
  mv "$ELETRON_NOVO" "$INSTALL/electron/$EV"
  ELETRON_NOVO=""
}

# Põe a versão no lugar, liga o Electron a ela e troca a ligação "atual" (troca atômica)
ativar() {
  ANTERIOR=""
  ativa=$(versao_ativa)
  if [ -n "$ativa" ] && [ "$ativa" != "$VERSAO" ]; then ANTERIOR=$ativa; fi
  if [ -e "$INSTALL/atual" ] && [ ! -L "$INSTALL/atual" ]; then falhar "$INSTALL/atual existe e não é uma ligação: não mexo."; fi
  rm -rf "$INSTALL/versoes/$VERSAO"
  mv "$NOVO_DIR" "$INSTALL/versoes/$VERSAO"
  NOVO_DIR=""
  ln -sfn "../../electron/$EV" "$INSTALL/versoes/$VERSAO/electron"
  rm -f "$INSTALL/atual.novo"
  ln -s "versoes/$VERSAO" "$INSTALL/atual.novo"
  mv -T "$INSTALL/atual.novo" "$INSTALL/atual"
  # lançador estável: os .desktop, o i3 e o "notch --reabrir" apontam sempre para ele
  cat > "$INSTALL/notch.novo" <<'LANCADOR'
#!/bin/sh
exec "$(dirname "$0")/atual/notch2/linux/notch.sh" "$@"
LANCADOR
  chmod +x "$INSTALL/notch.novo"
  mv -f "$INSTALL/notch.novo" "$INSTALL/notch"
  dizer "== Versão $VERSAO ativada${ANTERIOR:+ (a anterior, $ANTERIOR, fica guardada)}"
}

# Hooks e status line do Claude Code (só com ~/.claude ou NOTCH_CLAUDE_SETTINGS). O settings.json ganha backup antes de qualquer mudança.
instalar_claude() {
  HOOKS="pulado"; STATUSLINE="pulado"
  if ! tem_claude; then
    dizer "== Claude Code não encontrado (~/.claude): hooks não instalados. Abra o Claude Code uma vez e rode este comando de novo."
    HOOKS="sem-claude"; STATUSLINE="sem-claude"
    return 0
  fi
  dizer "== Hooks do Claude Code"
  hooks_js="$INSTALL/atual/notch/claude/instalar-hooks.js"
  ver=$(rodar_node "$hooks_js" --verificar 2>/dev/null)
  if printf '%s' "$ver" | grep -q '"valido":false'; then
    aviso "o settings.json do Claude Code está inválido: não mexi nos hooks."
    HOOKS="invalido"
  elif printf '%s' "$ver" | grep -q '"valido":true' && ! printf '%s' "$ver" | grep -Eq '"(falta|caminho-errado|opcoes-diferentes)"' && printf '%s' "$ver" | grep -q '"duplicados":\[\]'; then
    dizer "   hooks: ok, nada a fazer"
    HOOKS="ok"
  elif rodar_node "$hooks_js"; then
    HOOKS="instalados"
  else
    aviso "não consegui instalar os hooks do Claude Code."
    HOOKS="erro"
  fi
  # a status line só é regravada se já era a do notch (de qualquer pasta, inclusive a do ~/note-setup)
  sl_js="$INSTALL/atual/notch/claude/instalar-statusline.js"
  sv=$(rodar_node "$sl_js" --verificar 2>/dev/null)
  estado=$(printf '%s' "$sv" | sed -n 's/.*"estado":"\([a-z]*\)".*/\1/p' | head -n 1)
  case "$estado" in
    ours|chained)
      if printf '%s' "$sv" | grep -q '"caminhoCerto":true'; then
        dizer "   status line: ok, nada a fazer"; STATUSLINE="ok"
      elif rodar_node "$sl_js"; then
        STATUSLINE="instalada"
      else
        aviso "não consegui atualizar a status line."; STATUSLINE="erro"
      fi
      ;;
    other) dizer "   status line: é de outro programa, não mexi (opcional: Ajustes › Claude › Uso da IA)"; STATUSLINE="outra" ;;
    *) dizer "   status line: não instalada (opcional: Ajustes › Claude › Uso da IA)"; STATUSLINE="nenhuma" ;;
  esac
}

# Descobre a instalação antiga (clone em ~/note-setup ou outro) ANTES de regravar os .desktop
achar_antigo() {
  ANTIGO=""
  if [ -f "$AUTOSTART" ]; then
    ex=$(sed -n 's/^Exec=//p' "$AUTOSTART" | head -n 1)
    case "$ex" in
      \"*) ex=$(printf '%s' "$ex" | sed 's/^"\([^"]*\)".*/\1/') ;;
      *) ex=$(printf '%s' "$ex" | sed 's/ .*//') ;;
    esac
    case "$ex" in
      "$INSTALL"/*) ;;
      */notch2/linux/notch.sh) ANTIGO=${ex%/notch2/linux/notch.sh} ;;
    esac
  fi
  if [ -z "$ANTIGO" ] && [ -f "$HOME/note-setup/notch2/linux/notch.sh" ]; then ANTIGO="$HOME/note-setup"; fi
}

gravar_desktop() {
  mkdir -p "$CONFIG_HOME/autostart" "$DATA_HOME/applications"
  cat > "$AUTOSTART" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Notch
Comment=Notch 2.0: Claude Code, mídia e sistema
Exec="$INSTALL/notch"
Terminal=false
X-GNOME-Autostart-enabled=true
DESKTOP
  cat > "$APPS_DESKTOP" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Notch (reabrir)
Comment=Fecha o notch aberto e abre de novo
Exec="$INSTALL/notch" --reabrir
Terminal=false
Categories=Utility;
DESKTOP
}

gravar_instalacao() {
  mkdir -p "$DATA"
  commit=$(campo_json "$INSTALL/atual/pacote.json" commit)
  if command -v node >/dev/null 2>&1; then
    node_v=$(node -v 2>/dev/null </dev/null); node_origem="sistema"
  else
    node_v=""; node_origem="sem"
  fi
  {
    printf '{\n'
    printf '  "versao": %s,\n' "$(json_str "$VERSAO")"
    printf '  "commit": %s,\n' "$(json_str "$commit")"
    printf '  "quando": %s,\n' "$(json_str "$(date '+%Y-%m-%dT%H:%M:%S')")"
    printf '  "raiz": %s,\n' "$(json_str "$INSTALL/atual")"
    printf '  "node": %s,\n' "$(json_str "$node_v")"
    printf '  "claude": { "hooks": %s, "statusline": %s },\n' "$(json_str "$HOOKS")" "$(json_str "$STATUSLINE")"
    printf '  "tipo": "pacote",\n'
    printf '  "tag": %s,\n' "$(json_str "$TAG")"
    printf '  "pasta": %s,\n' "$(json_str "$INSTALL")"
    printf '  "versaoPasta": %s,\n' "$(json_str "$INSTALL/versoes/$VERSAO")"
    printf '  "anterior": %s,\n' "$(json_str "$ANTERIOR")"
    printf '  "nodeOrigem": %s,\n' "$(json_str "$node_origem")"
    printf '  "pacoteSha256": %s\n' "$(json_str "$PACOTE_SHA")"
    printf '}\n'
  } > "$DATA/instalacao.json.novo"
  mv -f "$DATA/instalacao.json.novo" "$DATA/instalacao.json"
}

# O config do i3 nunca é editado: só lido, e o que falta é impresso
dica_i3() {
  linha="exec --no-startup-id \"$INSTALL/notch\""
  achou_cfg=""
  for cfg in "$CONFIG_HOME/i3/config" "$HOME/.i3/config"; do
    [ -f "$cfg" ] || continue
    achou_cfg=$cfg
    ativas=$(grep -v '^[[:space:]]*#' "$cfg")
    if printf '%s\n' "$ativas" | grep -Fq "\"$INSTALL/notch\"" || printf '%s\n' "$ativas" | grep -Eq 'gustavo-notch/notch("|[[:space:]]|$)'; then
      dizer "== i3 ($cfg): ok, já abre o notch."
      return 0
    fi
    velha=$(grep -n 'notch2/linux/notch\.sh' "$cfg" | grep -v '^[0-9]*:[[:space:]]*#' | head -n 1)
    if [ -n "$velha" ]; then
      dizer "== i3 ($cfg): ainda abre o notch da pasta antiga. Troque a linha ${velha%%:*}:"
      dizer "     ${velha#*:}"
      dizer "   por:"
      dizer "     $linha"
      dizer "   e recarregue o i3 (mod+Shift+r). Eu não edito o config do i3."
      return 0
    fi
    if printf '%s\n' "$ativas" | grep -Eq 'dex[[:space:]]+(-a|--autostart)' && command -v dex >/dev/null 2>&1; then
      dizer "== i3 ($cfg): o i3 já abre o notch pelo .desktop (dex --autostart)."
      return 0
    fi
  done
  if [ -n "$achou_cfg" ]; then
    dizer "== i3 ($achou_cfg): falta abrir o notch. Acrescente esta linha (eu não edito o config do i3):"
  else
    dizer "== Início automático: o .desktop vale em Cinnamon, GNOME e XFCE. No i3 (que não lê ~/.config/autostart), acrescente ao ~/.config/i3/config:"
  fi
  dizer "     $linha"
  dizer "   e recarregue o i3 (mod+Shift+r)."
}

limpar_versoes() {
  for d in "$INSTALL"/versoes/*; do
    [ -d "$d" ] || continue
    n=${d##*/}
    case "$n" in "$VERSAO"|"$ANTERIOR") continue ;; esac
    rm -rf -- "$d"
  done
  for d in "$INSTALL"/electron/*; do
    [ -d "$d" ] || continue
    n=${d##*/}
    usado=""
    for l in "$INSTALL"/versoes/*/electron; do
      [ -L "$l" ] || continue
      if [ "$(readlink "$l")" = "../../electron/$n" ]; then usado=1; fi
    done
    [ -n "$usado" ] || rm -rf -- "$d"
  done
}

# conferir_abertura <pid de antes>: só onde o AppArmor restringe. Se em 8 s nenhum notch ficou vivo, mostra o perfil que o libera.
# É só uma dica: a pessoa decide (precisa de sudo). Nunca bloqueia a instalação e nunca abre com --no-sandbox.
conferir_abertura() {
  apparmor_restringe || return 0
  i=0
  while [ "$i" -lt 8 ]; do
    sleep 1; i=$((i + 1))
    pid=$(cat "$DATA/notch-linux.pid" 2>/dev/null)
    if [ -n "$pid" ] && [ "$pid" != "$1" ] && vivo "$pid" && eh_notch "$pid"; then return 0; fi
  done
  if [ -n "$pid" ] && vivo "$pid" && eh_notch "$pid"; then return 0; fi
  dizer ""
  dizer "== O notch não abriu, e este sistema (AppArmor) bloqueia programas como ele até haver um perfil que os libere."
  dizer "   Se quiser liberar só o Electron do notch, cole isto no terminal (pede a senha de administrador):"
  dizer ""
  dizer "sudo tee /etc/apparmor.d/gustavo-notch >/dev/null <<'FIM'"
  dizer "abi <abi/4.0>,"
  dizer "include <tunables/global>"
  dizer "profile gustavo-notch \"$(readlink -f "$INSTALL")/electron/*/electron\" flags=(unconfined) {"
  dizer "  userns,"
  dizer "}"
  dizer "FIM"
  dizer "sudo apparmor_parser -r /etc/apparmor.d/gustavo-notch"
  dizer ""
  dizer "   Depois abra com: $INSTALL/notch --reabrir"
  dizer "   A liberação vale para o arquivo nessa pasta, que é sua: um programa que rode com o seu usuário e troque o arquivo também a ganha."
  dizer "   Para desfazer: sudo apparmor_parser -R /etc/apparmor.d/gustavo-notch && sudo rm /etc/apparmor.d/gustavo-notch"
}

instalar() {
  conferir_sistema
  obter_tag || falhar "$ERRO. Confira a internet e tente de novo."
  VERSAO=${TAG#v}
  ativa=$(versao_ativa)
  if [ "$ativa" = "$VERSAO" ] && [ -x "$INSTALL/atual/electron/electron" ] && [ -x "$INSTALL/notch" ]; then
    dizer "O Notch $VERSAO já está instalado em $INSTALL: nada a fazer."
    return 0
  fi
  dizer "== Notch 2.0 $TAG${ativa:+ (instalado: $ativa)}"
  mkdir -p "$INSTALL"
  baixar_pacote
  garantir_electron
  achar_antigo
  ativar
  instalar_claude
  gravar_desktop
  gravar_instalacao
  limpar_versoes
  dica_i3
  if [ -n "$ANTIGO" ] && [ "$ANTIGO" != "$INSTALL" ]; then
    dizer "== Instalação antiga em $ANTIGO: não é mais usada (o notch, os hooks e o início automático agora vêm de $INSTALL)."
    dizer "   Pode apagar essa pasta quando quiser; eu não apaguei nada."
  fi
  dizer ""
  dizer "Pronto: Notch $VERSAO em $INSTALL"
  dizer "  abrir/reabrir:  $INSTALL/notch --reabrir     conferir:  $INSTALL/notch --diagnostico"
  dizer "  atualizar:      rode o mesmo comando de instalar (ou Ajustes › Sobre, dentro do notch)"
  dizer "  desinstalar:    sh $INSTALL/atual/notch2/linux/instalar-linux.sh --desinstalar"
  if [ -z "$SEM_ABRIR" ] && [ -n "${DISPLAY:-}" ]; then
    pid_antes=$(cat "$DATA/notch-linux.pid" 2>/dev/null)
    setsid "$INSTALL/notch" --reabrir </dev/null >/dev/null 2>&1 &
    dizer "Notch abrindo (leva alguns segundos). Log: $DATA/notch-linux.log"
    conferir_abertura "$pid_antes"
  fi
}

# ---------- Desinstalar ----------

desinstalar() {
  if [ ! -d "$INSTALL/atual" ] || [ ! -d "$INSTALL/versoes" ]; then
    dizer "Nada instalado em $INSTALL (sem as pastas atual e versoes): nada a fazer."
    return 0
  fi
  case "$INSTALL" in ""|"/"|"$HOME"|"$HOME/") falhar "pasta de instalação perigosa ($INSTALL): não apago." ;; esac
  dizer "== Fechando o notch"
  pid=$(cat "$DATA/notch-linux.pid" 2>/dev/null)
  if [ -n "$pid" ] && vivo "$pid" && eh_notch "$pid"; then
    kill -TERM "$pid" 2>/dev/null
    i=0
    while vivo "$pid" && [ "$i" -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
    if vivo "$pid"; then kill -9 "$pid" 2>/dev/null; fi
  fi
  rm -f "$DATA/notch-linux.pid"
  if [ -x "$INSTALL/atual/notch/claude/notch-node" ] && [ -f "$(arquivo_settings)" ]; then
    dizer "== Tirando os hooks e a status line do Claude Code"
    rodar_node "$INSTALL/atual/notch/claude/instalar-hooks.js" --remover || aviso "não consegui tirar os hooks."
    sv=$(rodar_node "$INSTALL/atual/notch/claude/instalar-statusline.js" --verificar 2>/dev/null)
    case "$(printf '%s' "$sv" | sed -n 's/.*"estado":"\([a-z]*\)".*/\1/p' | head -n 1)" in
      ours|chained) rodar_node "$INSTALL/atual/notch/claude/instalar-statusline.js" --remover || aviso "não consegui tirar a status line." ;;
    esac
  fi
  dizer "== Apagando os atalhos e a pasta"
  # só os .desktop que apontam para esta instalação (os de um clone não são nossos)
  for f in "$AUTOSTART" "$APPS_DESKTOP"; do
    if [ -f "$f" ] && grep -Fq "\"$INSTALL/notch\"" "$f"; then rm -f "$f"; fi
  done
  rm -rf -- "$INSTALL"
  if [ -n "$APAGAR_DADOS" ]; then
    case "$DATA" in ""|"/"|"$HOME"|"$HOME/") falhar "pasta de dados perigosa ($DATA): não apago." ;; esac
    if [ -f "$DATA/instalacao.json" ] || [ -f "$DATA/config.json" ] || [ -f "$DATA/notch-linux.log" ]; then
      rm -rf -- "$DATA"
      dizer "   dados apagados: $DATA"
    else
      aviso "$DATA não parece uma pasta de dados do notch: não apaguei."
    fi
  else
    dizer "   seus dados ficam em $DATA (para apagar também: --desinstalar --apagar-dados)"
  fi
  dizer "== Se você pôs o notch no config do i3, tire a linha:"
  dizer "     exec --no-startup-id \"$INSTALL/notch\""
  dizer "Notch desinstalado."
}

# ---------- Principal ----------

main() {
  ACAO="instalar"; VERSAO_PEDIDA=""; SEM_ABRIR=""; APAGAR_DADOS=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --versao) [ $# -ge 2 ] || falhar "--versao precisa de um valor (ex.: --versao v0.7.0)"; VERSAO_PEDIDA=$2; shift 2 ;;
      --so-verificar) ACAO="verificar"; shift ;;
      --diagnostico) ACAO="diagnosticar"; shift ;;
      --desinstalar) ACAO="desinstalar"; shift ;;
      --apagar-dados) APAGAR_DADOS=1; shift ;;
      --sem-abrir) SEM_ABRIR=1; shift ;;
      -h|--ajuda) ajuda; return 0 ;;
      *) falhar "opção desconhecida: $1 (veja --ajuda)" ;;
    esac
  done
  if [ -n "${NOTCH_SEM_ABRIR:-}" ]; then SEM_ABRIR=1; fi
  if [ -n "$APAGAR_DADOS" ] && [ "$ACAO" != "desinstalar" ]; then falhar "--apagar-dados só vale com --desinstalar."; fi
  [ -n "${HOME:-}" ] || falhar "a variável HOME não está definida."

  CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
  DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
  INSTALL="${NOTCH_INSTALL_DIR:-$DATA_HOME/gustavo-notch}"
  DATA="${NOTCH_DATA_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/gustavo-notch}"
  case "$INSTALL" in /*) ;; *) falhar "NOTCH_INSTALL_DIR precisa ser um caminho absoluto." ;; esac
  AUTOSTART="$CONFIG_HOME/autostart/gustavo-notch.desktop"
  APPS_DESKTOP="$DATA_HOME/applications/gustavo-notch.desktop"
  RELEASE_BASE="${NOTCH_RELEASE_BASE:-https://github.com/$REPO/releases/download}"
  if [ -n "$VERSAO_PEDIDA" ]; then
    RELEASE_API="${NOTCH_RELEASE_API:-https://api.github.com/repos/$REPO/releases/tags/$VERSAO_PEDIDA}"
  else
    RELEASE_API="${NOTCH_RELEASE_API:-https://api.github.com/repos/$REPO/releases/latest}"
  fi

  if [ "$ACAO" = "diagnosticar" ]; then diagnosticar; return 0; fi
  if [ "$ACAO" = "desinstalar" ]; then desinstalar; return 0; fi

  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then falhar "preciso do curl (ou do wget). Instale um deles e rode de novo."; fi
  TMP=$(mktemp -d "${TMPDIR:-/tmp}/notch-instalar.XXXXXX") || falhar "não consegui criar uma pasta temporária."
  trap limpar EXIT
  trap 'exit 1' INT TERM HUP
  if [ "$ACAO" = "verificar" ]; then so_verificar; return 0; fi
  instalar
}

main "$@"
