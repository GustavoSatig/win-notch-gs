# Quadro do Notch

Só o que está aberto. O que já existe está em [`feito.md`](feito.md), o detalhe no [`LOG.md`](../LOG.md), o índice em [`README.md`](README.md).

## Fazendo agora

- **Ajustes e Aparência › Refatorada geral**: 7 páginas no lugar de 15, módulos junto do uso do note, prévia ao vivo e cursores. Ele escolheu a coluna com prévia em 01/01/2027 ([plano](planos/ajustes-refatorada.md), 8 partes). Começa depois dos painéis do Windows.
- **Neko mais vivo** (5 partes, [plano](planos/neko-vivo.md)): olhos que seguem o mouse, reação ao clique, roupa da época e solto na tela. Na main: olhos (1).
- **Celular › App Android** (8 partes, [plano](planos/app-android.md)): pedido que acende a tela bloqueada, permitir com a digital, widget e botão nos ajustes rápidos. Plano escrito; a primeira versão são as partes 1 a 4. Na main: conectar (1). Em andamento: aviso que acende a tela (2).
- **Tipo do note** (4 partes, [plano](planos/tipo-do-note.md)): pacotes Jogos e Trabalho, que dá para desligar. Na main: partes 1 e 2. Em andamento: Linux (3) e instalador (4).
- **Painéis do Windows no notch** (6 partes, [plano](planos/paineis-do-windows.md)): Iniciar completo (1 a 3), Mais do Windows na aba Controle (4) e calendário com avisos e foco numa tela só (5 e 6). Na main: partes 1 e 5. Em andamento: partes 2 e 4.
- **Desempenho › Notch e dock gastando quase nada** (6 partes, [plano](planos/consumo-minimo.md)). Já na main: "Piscada sem transição", "Gestos do Neko a 30 passos por segundo" e "Celular sem tique à toa" (sem ganho visível na medição). Também na main: segundos do relógio só na tomada. Também na main, ainda sem versão: dormir com a tela bloqueada ou apagada; falta o teste do Gustavo (Win+L por 2 minutos).

A `v0.11.0` saiu em 29/12/2026.

## Próximas

Só quando o Gustavo pedir, uma de cada vez.

## Travado

Depende de um passo seu antes de poder continuar.

| O que | O que destrava | Plano |
| :--- | :--- | :--- |
| **Tela › Brilho do monitor externo** (partes 2 e 3 de 3) | No Avell, rodar `scripts/ddc-sonda.ps1 -TestarEscrita` olhando para o monitor. | [brilho](planos/brilho-externo.md) |
| **Conexões › VPNs** (parte 4 de 6) | No ThinkPad, rodar `scripts/sonda-vpn2.ps1` 3 vezes: tudo desligado, OpenVPN ligado, FortiClient ligado. | [VPNs](planos/vpns-tela.md) |
| **Energia › Limite de carga da Avell** | Sonda de 5 minutos trocando os 3 modos no app da Avell. | [limite](planos/limite-carga.md) |
| **Avisos e tempo › Bateria do fone ao conectar** (parte 3 de 4) | Sonda de 2 minutos ligando o fone. | [avisos e tempo](planos/avisos-e-tempo.md) |
| **Trabalho › Lista de tickets** | Depende de um comando que mora fora deste repositório. | [trabalho](planos/fase-n2-trabalho.md) |
| **Linux do amigo** | Mandar a ele o comando e as três perguntas da §7 e trazer a resposta. | [outros desktops](planos/linux-outros-desktops.md) |

## Esperando você

Testes que só você faz. A data é a do registro no `LOG.md`. Tudo aqui já está na 0.10.0, instalada no ThinkPad em 25/12.

### ThinkPad

- Uso geral das fases até a 0.6.0 (barra no topo, bandeja, busca, sino, recentes, ícones; lista em [`historico/quadro-dez-2026.md`](historico/quadro-dez-2026.md)) (12/12 a 18/12).
- Energia: suspender, hibernar, reiniciar e desligar de verdade pelo notch (20/12).
- Retorno ao abrir um app, uso e limite num chip, bateria fora da tomada, avisos discretos em chamada e apps mais usados (20/12).
- Aba Controle: arrastar os botões com o mouse e o touchpad, escolher o app de um botão e blocos largos (20/12 a 22/12).
- Instalador: instalar pelo comando, página de Aplicativos instalados e Node portátil em máquina sem Node (20/12).
- VPNs: ver, ligar e desligar o OpenVPN de verdade, aviso no Modo Jogo, cadeado no dock e chip no celular (21/12).
- Os dois ao mesmo tempo: escala 125% e 150%, duas telas, tela cheia, clique ao lado do dock e a tela "O que aparece" (22/12, 23/12).
- Microfone: registrar o atalho e usar (22/12).
- Aviso "a VPN caiu": desligar pela janela do FortiClient e pelo OpenVPN GUI (nada aparece), pela bandeja do FortiClient (pode aparecer) e ver se avisa numa queda de verdade (25/12).
- Modo Jogo pelo teclado: Ctrl+Alt+J duas vezes, e se algum programa seu já usa essa combinação (25/12).
- Reabrir na última aba: dizer se 5 minutos é o tempo certo (25/12).
- Bateria do celular: abrir o app no Android e ver o nível na aba Controle (25/12).
- Música com algo tocando de verdade, no Spotify e no navegador, em "Os dois" e depois do sono (24/12).
- Claude: aviso com um limite de verdade, plano de verdade, sempre permitir, comando perigoso e Ctrl+Alt+Enter num pedido de permissão (23/12).
- Aparência: movimento a olho, ponto das abas a 240 Hz, destaque Humor e Capa, níveis de movimento e vidro com papel claro, dois monitores e slides (22/12 a 24/12).
- Lembretes pela busca, em chamada, em jogo e dois juntos; vários avisos empilhados (24/12).
- Roda do mouse e dois dedos no touchpad de verdade (24/12).
- Print de verdade com Win+Shift+S, o botão Abrir e mandar ao celular (24/12).
- Perfis: clicar na aba, medir a troca com a máquina livre, trocar de rede e de monitor e jogo em tela cheia (24/12).
- Foco: suspender o PC no meio de um e ligar o Foco pelo Windows (24/12).
- Rodar `notch2/phone/testes/capturador-real.test.ps1` olhando para a tela, porque mexe no mouse de verdade (21/12).

### Avell

- Ensaiar o `Instalar-Notch.exe` e a linha do Win+R, com o SmartScreen e o Smart App Control (23/12).
- Modo Jogo numa partida de CS2 pela FACEIT com o dock, e a Steam e a FACEIT abrindo juntas ao ligar o modo (15/12, 22/12).
- Cartão "Vai jogar?" com a FACEIT de verdade: pergunta uma vez por abertura, volta a perguntar ao fechar e abrir de novo, liga o Modo Jogo pelo botão e não aparece quando ela inicia na bandeja (27/12, já na 0.11.0).
- Notas rápidas ([plano](planos/notas-rapidas.md)): anotar pela busca (`> nota texto`), achar na tela Notas pelo ícone do "Hoje", editar, apagar; fechar e abrir o notch e ver se ficou; digitar também com o painel no dock, em "Os dois" (28/12, já na 0.11.0).
- Áreas de trabalho ([plano](planos/areas-de-trabalho.md)): criar a segunda com Win+Ctrl+D e trocar pelas setas do dock e do painel; ver se o notch e o dock continuam nas duas e se o Windows não volta sozinho para a anterior (28/12, já na 0.11.0).
- Abas do Opera na prévia do dock ([plano](planos/abas-do-navegador.md)): parar o mouse no Opera e clicar numa aba, também com a janela minimizada; janela privada não aparece; com a FACEIT ou o Modo Jogo ligado, a prévia volta a ser a de antes (29/12, já na 0.11.0).
- Aba Controle compacta ([plano](planos/controle-compacto.md)): abrir pelo notch e pelo dock, esconder e mostrar itens, entrar em Som e voltar; o painel não pode fechar sozinho (29/12, já na 0.11.0).
- Música com onda e disco ([plano](planos/musica-onda-disco.md)): Spotify e YouTube; clicar e arrastar na onda; ver se a capa do Spotify fica centrada no disco (29/12, já na 0.11.0).
- Temas de cores ([plano](planos/temas-de-cores.md)): passar por Rosé, Sakura, Oceano e Uva em Ajustes › Aparência › Estilo e dizer qual fica e qual sai (29/12, já na 0.11.0).
- Lista "Hoje" ([plano](planos/lista-hoje.md)): criar três tarefas (uma pela busca, `> tarefa texto`), riscar uma, mudar a ordem, fechar e abrir o notch, e ver no dia seguinte a que ficou "de ontem"; criar uma com hora daqui a 2 minutos e ver o aviso; começar um foco pela tarefa; criar um hábito, marcar e ver a sequência crescer amanhã (29/12, já na 0.11.0).
- Avisos do celular ([plano](planos/celular-avisos-melhores.md), §7): abrir o app, esperar 10 s, fechar e abrir de novo; ver o aviso dizer o que é, tocar e cair no pedido; responder no PC e ver o aviso sumir; ficar 2 minutos sem mexer no PC e ver o aviso chegar em 3 s; sentir a abertura no Wi-Fi e no 4G (29/12, já na 0.11.0).
- Aba Controle com a GPU lida pelo NVML, YouTube em F11, CS2 sem FACEIT (com o FPS) e o relógio do dock sem segundos em jogo (21/12).
- Uma pergunta do Claude no uso real e a resposta pelo teclado durante o CS2 (24/12).
- Levar os ajustes do Avell para o ThinkPad (24/12).
- Conferir se o `claude auth login` foi renovado (vencia entre 19 e 22/12; nenhum registro diz que foi).
- Rodar `notch2/phone/testes/entrada-real.test.ps1` com a FACEIT fechada (12/12).

### Celular

- Parear de novo pelo QR e readicionar o app à tela inicial; ligar o que vem desligado (touchpad e teclado, ver e controlar a tela, espelho) (12/12).
- Permitir e Negar na notificação; apps e energia; ver e controlar a tela; abrir com o PC desligado; levar o painel para outro endereço (12/12).
- Atalhos, touchpad e teclado, área de transferência, mandar link e arquivo nos dois sentidos, visão de tarefas, Tailscale pela chave do notch e o volume do ThinkPad no cartão (12/12, 14/12).
- Fechar apps do PC e o notch espelhado com fila e agentes (16/12, 17/12).
- No 4G e no Wi-Fi: selo da conexão, Reconectando, zoom, Touchpad, atalhos sem tecla presa e sessão de 15 minutos (21/12).
- Ajustes pelo celular, inclusive salvar um ajuste de aparência (21/12, 24/12).

### Impressora

- Informar a chave do OctoPrint e ver a impressora de verdade; o módulo nunca rodou com ela (10/12).

### Linux

- Um desktop completo, com o painel do Cinnamon ou a barra do GNOME (25/12). O aviso de outro dock já foi visto com o Plank de verdade, em container.
- Com dois monitores de alturas diferentes, levar o dock de um para o outro: o espaço reservado no primeiro tem de voltar (25/12).
- A segunda janela no i3 (23/12), o desempenho com Electron de verdade (21/12) e VPNs com NetworkManager (21/12).

## Ideias guardadas

Lista completa em [`ideias-para-depois.md`](ideias-para-depois.md). As abas do navegador saíram das [próximas melhorias](planos/proximas-melhorias.md) e têm plano próprio, acima.
