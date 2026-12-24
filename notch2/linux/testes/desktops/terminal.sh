#!/bin/sh
# Roda dentro do xterm de teste: grava em $1 cada tecla e cada clique que a janela recebe.
# ?1000h = o xterm manda os cliques como texto; ?1006h = no formato SGR (ESC [ < botão ; coluna ; linha M), sem limite de coluna.
stty raw -echo
printf '\033[?1000h\033[?1006h'
exec cat > "$1"
