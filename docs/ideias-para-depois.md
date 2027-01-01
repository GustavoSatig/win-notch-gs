# Ideias para depois

Ideias soltas e o que foi recusado. Cada item só vira fase quando o Gustavo pedir; o que está em andamento ou travado fica em [`quadro.md`](quadro.md). O texto antigo, com o detalhe de cada ideia, está em [`historico/ideias-dez-2026.md`](historico/ideias-dez-2026.md).

## Guardadas

- **Notch vertical**, na lateral da tela.
- **E-mail nos avisos.**
- **Módulos novos:** GitHub, FACEIT e Discord.
- **Bateria do mouse 2.4 GHz genérico** (receptor `3839:6856`, "2.4G Wireless Receiver"): hoje só aparece "conectado". Falta a marca, o modelo e o app do fabricante. Já testado: os relatórios de leitura vêm zerados; o par de relatórios `05` (6 bytes) e `06` (520 bytes) parece Sinowealth, mas o `0x01` (identificação) não respondeu. **Nunca mandar comando sem documentação ao firmware** (pode estragar a configuração do mouse), nem `0x75` (atualização de firmware) nem comando de escrita.
- **Foto da câmera da impressora** e acesso de fora de casa.
- **Ligar o Modo Jogo sozinho** quando o CS2 abrir (o modo fecha apps; o atalho de teclado está em andamento, ver o quadro).
- **Alerta de contexto** da sessão que orquestra o projeto.
- **O que falta no Linux:** Docker, impressora, celular, Tailscale e comandos de fora.
- **Três decisões do pente fino que nunca viraram fase** ([pente fino](planos/pente-fino.md) §9): ver se o Chat e o Foco são usados; esconder por padrão alguns botões da aba Controle; deixar o notch espelhado como padrão no celular e tirar o "Desconectar este note".

## Decidido não fazer

- **KDE Connect** e **acordar o PC pela rede (Wake-on-LAN):** arquivados em 16/12.
- **Segundo monitor pelo celular.**
- **Manter o PC acordado enquanto o Claude trabalha.**
- **Alcançar o PC com o Windows suspenso** ([plano](planos/celular-suspender.md)): arquivado; no máximo um ajuste no plano de energia, se ele quiser.
- **Anotações antigas de "ver a tela"** ([plano](planos/celular-ver-tela.md)): a função saiu pelo plano dos controles do celular.
- **Prateleira de arquivos, widgets na área de trabalho e faixa de jogo com mais números:** "não quero nada agora dessas 3" (22/12). Só voltam se ele pedir.
- **Da pesquisa de ferramentas de 22/12** ([texto](historico/pesquisa-ferramentas-22-12.md)): letra da música, histórico de cópias, espelhar o texto das notificações, buscar texto na tela (OCR), GitHub Actions e PRs, alerta de CPU alta, custo em dólar, clima, hidratação e loja de complementos, visualizador com várias faixas e janelas em mosaico (Seelen).

- **Do Setupy** (`setupy.web.app`, visto em 29/12 só pelo site): papel de parede em vídeo e cartões (widgets) na área de trabalho, recusados em 29/12. O que ele quis (música em onda e disco, temas só de cores e lista "Hoje") está em [`quadro.md`](quadro.md). Não instalar no Avell: o app não tem assinatura digital.

- **Do Vealo, do Orbe e do Coucou** (vistos em 01/01/2027): recusados pelo Gustavo: papel de parede, widgets, painel que esconde ícones, animação na tela, roleta e loja de visuais, e tudo o que ficou de fora do Orbe (emuladores, cinema, vozes, equalizador, DLSS). Sons de chuva no foco: "até dá, mas não sei". Sem decisão: luzes do teclado na cor do tema e botão de transmitir o jogo para a TV.
- **Cursores do PC** (01/01/2027): ele topa, no estilo chamativo e simples de ver. Ideia: 4 ou 5 grandes, na cor do tema, com botão para voltar ao do Windows. Entra junto com a refatorada dos Ajustes.

Referências de ferramentas vistas antes: [`historico/referencias-ferramentas.md`](historico/referencias-ferramentas.md) e [`historico/referencia-notchpixel.md`](historico/referencia-notchpixel.md).
