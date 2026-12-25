# Ideias para depois

Ideias soltas e o que foi recusado. Cada item só vira fase quando o Gustavo pedir; o que está em andamento ou travado fica em [`quadro.md`](quadro.md). O texto antigo, com o detalhe de cada ideia, está em [`historico/ideias-dez-2026.md`](historico/ideias-dez-2026.md).

## Guardadas

- **Abas do navegador na prévia do dock** ([próximas melhorias](planos/proximas-melhorias.md)).
- **Notch vertical**, na lateral da tela.
- **E-mail nos avisos.**
- **Módulos novos:** GitHub, FACEIT, Discord e notas rápidas.
- **Bateria do mouse 2.4 GHz genérico** (receptor `3839:6856`, "2.4G Wireless Receiver"): hoje só aparece "conectado". Falta a marca, o modelo e o app do fabricante. Já testado: os relatórios de leitura vêm zerados; o par de relatórios `05` (6 bytes) e `06` (520 bytes) parece Sinowealth, mas o `0x01` (identificação) não respondeu. **Nunca mandar comando sem documentação ao firmware** (pode estragar a configuração do mouse), nem `0x75` (atualização de firmware) nem comando de escrita.
- **Áreas de trabalho virtuais** no notch.
- **Reabrir na última aba** quando o painel for aberto de novo em poucos minutos.
- **Bateria do celular** no notch (o app do celular pode ler enquanto está aberto).
- **Aviso "a VPN caiu"** no ThinkPad.
- **Foto da câmera da impressora** e acesso de fora de casa.
- **Atalho de teclado para o Modo Jogo** e ligá-lo sozinho quando o CS2 abrir.
- **Alerta de contexto** da sessão que orquestra o projeto.
- **O que falta no Linux:** Docker, impressora, celular, Tailscale e comandos de fora.
- **Três decisões do pente fino que nunca viraram fase** ([pente fino](planos/pente-fino.md) §9): ver se o Chat e o Foco são usados; esconder por padrão alguns botões da aba Controle; deixar o notch espelhado como padrão no celular e tirar o "Desconectar este note".

## Decidido não fazer

- **App Android próprio:** virou o app de navegador (PWA), que já está pronto.
- **KDE Connect** e **acordar o PC pela rede (Wake-on-LAN):** arquivados em 16/12.
- **Segundo monitor pelo celular.**
- **Manter o PC acordado enquanto o Claude trabalha.**
- **Alcançar o PC com o Windows suspenso** ([plano](planos/celular-suspender.md)): arquivado; no máximo um ajuste no plano de energia, se ele quiser.
- **Anotações antigas de "ver a tela"** ([plano](planos/celular-ver-tela.md)): a função saiu pelo plano dos controles do celular.
- **Prateleira de arquivos, widgets na área de trabalho e faixa de jogo com mais números:** "não quero nada agora dessas 3" (22/12). Só voltam se ele pedir.
- **Da pesquisa de ferramentas de 22/12** ([texto](historico/pesquisa-ferramentas-22-12.md)): letra da música, histórico de cópias, espelhar o texto das notificações, buscar texto na tela (OCR), GitHub Actions e PRs, alerta de CPU alta, custo em dólar, clima, hidratação e loja de complementos, visualizador com várias faixas e janelas em mosaico (Seelen).

Referências de ferramentas vistas antes: [`historico/referencias-ferramentas.md`](historico/referencias-ferramentas.md) e [`historico/referencia-notchpixel.md`](historico/referencia-notchpixel.md).
