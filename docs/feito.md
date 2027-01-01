# O que já existe no Notch

Uma linha por fase juntada na main. O que ainda falta está em [`quadro.md`](quadro.md); o detalhe de cada fase (testes, como desfazer) está no [`LOG.md`](../LOG.md), e o índice dos docs em [`README.md`](README.md).

**Como ler:**
- **Versão** é a primeira versão lançada com a fase inteira. "próxima" = já está na main, ainda sem versão.
- **Falta testar** = já passou nos testes automáticos (e muitas vezes por um roteiro no notch real), mas falta o Gustavo ver no uso de verdade. O que falta em cada uma está no quadro, em "Esperando você". Sem essa marca não quer dizer testado: o que saiu até a 0.6.0 está numa linha só por aparelho no quadro.

| Versão | Data | O que marcou |
| :--- | :--- | :--- |
| 0.5.0 | 08/12/2026 | Primeira versão com notch, dock, Claude, Linux e chat |
| 0.5.1 | 10/12/2026 | Consertos do uso do Claude e do Linux |
| 0.6.0 | 18/12/2026 | Celular, barra de tarefas completa, abas reorganizadas |
| 0.7.0 | 20/12/2026 | Instalar com um comando, desligar pelo notch, aba Controle editável |
| 0.8.0 | 21/12/2026 | Celular mais firme e desempenho |
| 0.9.0 | 24/12/2026 | Os dois ao mesmo tempo, visual novo, cartão do Claude, lembretes |
| 0.10.0 | 25/12/2026 | Perfis, mão rápida, entradas, avisos e Linux em outros desktops |
| 0.10.1 | 27/12/2026 | A janela de instalação avisa que o notch está abrindo |
| 0.10.2 | 27/12/2026 | Vidro mais forte, Neko sempre no começo e uso do Claude mais em dia |
| 0.11.0 | 29/12/2026 | Lista de hoje, notas, avisos do celular refeitos, temas de cores e menos consumo |

## Notch e painel

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Notch (base) | Um painel no topo da tela com os dados do notebook, a música e o Claude. | 0.5.0 | 3d5557d | — |
| Controles do note | Volume, brilho e os controles do sistema no próprio notch. | 0.5.0 | fd5e1e6 | — |
| Menu do botão direito | O botão direito abre um menu rápido em vez de fechar o notch. | 0.5.0 | 6ec494f | — |
| Notch mais leve | O notch gasta menos porque é avisado das mudanças em vez de perguntar o tempo todo. | 0.5.0 | 370ed9e | — |
| Tela de Ajustes | Ajustes de tamanho, exibição e ícones em abas, com busca e blocos mais fáceis de usar. | 0.5.0 | d14ce4d, 85907a5, e7916e1, 3d04f68, 2a77369 | — |
| Arrastar o notch | O notch anda pelo topo da tela ou flutua como uma ilha. | 0.5.0 | 999abe7 | — |
| Layout revisto e reabrir | Um atalho no Menu Iniciar traz o notch de volta quando ele some, e a bandeja ficou mais enxuta. | 0.5.0 | d3fd6d7, 959e288, 41e2d2b | — |
| Vários monitores e escalas | O notch vai para qualquer monitor e se ajeita sozinho quando as telas mudam. | 0.5.0 | 99f232a, d1be33e, 40620f0 | — |
| Aba Apps | Os apps do computador abertos direto do painel. | 0.5.0 | b3db03c | — |
| Portável e sem terminal | O notch roda em outros notebooks e sem janela de terminal. | 0.5.0 | a2bd971, 9d15196 | — |
| Janela maximizada não esconde | Uma janela maximizada deixa de ser confundida com tela cheia. | 0.5.0 | ba97623, db0ba8b | — |
| Partes que ligam e desligam | Cada parte do notch pode ser desligada nos Ajustes, e o código ficou pronto para o Linux. | 0.5.0 | 41b2e00, 9357822, 6504272 | [host em camadas](planos/fase-aj-host-em-camadas.md), [módulos e contratos](planos/fase-ai-preparo-linux.md) |
| Modo Notch e Modo Dock | Dá para escolher entre um notch no topo e um dock embaixo, com os Ajustes organizados em torno disso. | 0.5.0 | 7ccbba7, e10397b, 8300711, 5fbd594, 9afea5a | [modos](planos/modos-2a-2b.md), [onda em paralelo](planos/onda-b-paralela.md) |
| Ajustes arrumados | Os Ajustes ganharam páginas mais claras e as notificações por app têm tela própria. | 0.6.0 | b80622c, f6c4217, ce8f839 | [arrumar ajustes](planos/arrumar-ajustes.md) |
| Sino de avisos e acabamento | Os avisos ficam guardados num sino, com o pareamento do celular e acabamento nos menus. | 0.6.0 | a9e489c | [central de notificações](planos/central-notificacoes.md), [organizar o notch](planos/organizar-o-notch.md) |
| Arquivo principal desmontado | Manutenção: o código do notch foi dividido em partes menores. | 0.6.0 | f49a6f5 | [organizar o notch](planos/organizar-o-notch.md) |
| Cartões que cabem na tela | O menu dos Ajustes e a aba Controle cabem na altura, com rolagem por dentro. | 0.6.0 | d6be1cd, 540864f | — |
| Modo fino | O notch fechado pode ficar bem fino, quase só uma linha. | 0.6.0 | e6b2247 | [notch inteiro](planos/celular-notch-inteiro.md) |
| Organização das abas | Cada coisa passou a ter um lugar só nas abas e nos Ajustes. | 0.6.0 | d9408a6, a37b2e2, 9358e3c | [organização das abas](planos/organizacao-abas.md) |
| Uso, limite e bateria num relance | O notch fechado mostra uso e limite num só indicador, e a bateria quando sai da tomada; falta testar. | 0.7.0 | 58dcf80, ec75db4 | [acabamento](planos/acabamento-final.md) |
| O que mudou | Depois de atualizar, um cartão mostra as novidades da versão. | 0.10.0 | 5671a08 | [mão rápida](planos/mao-rapida.md) |
| Reabrir na última aba | O painel volta como estava se reabrir em até 5 minutos, inclusive na mesma página dos Ajustes. | 0.10.0 | b25ef37 | [antes da 0.10.0](planos/antes-da-0-10.md) |

## Claude

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Pedidos e perguntas no notch | As permissões e perguntas do Claude, inclusive do Claude Desktop, aparecem e são respondidas no notch. | 0.5.0 | e62d4a6, b18e4d0, e5d7b7a, 215855e | — |
| Fila de pedidos | Dá para escrever o próximo pedido e mandá-lo para a sessão certa quando ela terminar. | 0.5.0 | af6ba85, 660046d | — |
| Sessões do Claude Desktop | O notch reconhece as sessões do Desktop e traz o app para a frente. | 0.5.0 | e3326c2 | — |
| Subagentes | O notch mostra os ajudantes que o Claude abriu. | 0.5.0 | 5682489 | — |
| Uso do limite | O notch mostra quanto do limite já foi usado e avisa quando acaba. | 0.5.0 | 37dde01, 2446a97, 5f8c551, 99ef2f6 | — |
| Uso que não engana | O uso deixa de ficar preso no limite antigo e é marcado quando a leitura está velha. | 0.5.1 | f20a72d, 26a14ba | — |
| Previsão da cota | O notch estima a que horas a cota acaba no ritmo atual. | 0.6.0 | adcc353 | [previsão da cota](planos/previsao-cota-claude.md) |
| Uso por conta | O uso aparece separado para cada conta. | 0.6.0 | 98ee8c7 | [uso por conta](planos/uso-por-conta.md) |
| Uso ao vivo | O número do uso se atualiza sozinho, sem gastar cota. | 0.6.0 | dc0f924 | [uso ao vivo](planos/claude-uso-ao-vivo.md) |
| Uso mais em dia | Com o Claude em uso, na tomada, a consulta sai a cada 10 min. | 0.10.2 | 4c9aab2 | — |
| Cartão que resolve mais (4 partes) | Ler e aprovar o plano, negar com motivo, saber quando o limite volta, permitir sempre, ver comando perigoso e responder por atalho; falta testar. | 0.9.0 | f5a77fd, 44196c4, 6fa684c, fe380ff | [cartão do Claude](planos/claude-cartao.md) |
| Responder pergunta pelo teclado | Ctrl+Alt da esquerda e o número da opção respondem a pergunta sem o mouse; falta testar. | 0.10.0 | bae20d3 | [mão rápida](planos/mao-rapida.md) |

## Música e som

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Tela de som | Escolher saída e microfone e testar os dois. | 0.5.0 | 71ce309, cc9090c, a20fdaf | — |
| Som de cada app | A tela de som mostra quanto cada app está tocando e confere a troca de saída. | 0.6.0 | adcebe3 | [mixer](planos/mixer-audio.md) |
| Aviso das teclas | As teclas de volume mostram o aviso do próprio notch no lugar do aviso do Windows. | 0.6.0 | 8414d11 | [aviso das teclas](planos/aviso-volume-brilho.md) |
| Mudar o microfone | Um atalho corta o microfone, com aviso e indicador no notch; falta testar. | 0.9.0 | a396784 | [notch mais vivo](planos/notch-mais-vivo.md) |
| Música nova e que responde | A música ganhou tela própria com a cor da capa, onda que se arrasta e barras que seguem o som; falta testar. | 0.9.0 | 4f23866, 0c7887a | [notch mais vivo](planos/notch-mais-vivo.md) |
| Onda com ponto e disco | O progresso ganhou ponto e linha fina, e a capa vira um disco que gira; falta testar. | 0.11.0 | c44240f | [onda e disco](planos/musica-onda-disco.md) |
| Roda do mouse no volume | Girar a roda em cima do notch muda o volume; falta testar. | 0.10.0 | 0f375f8 | [mão rápida](planos/mao-rapida.md) |
| Dois dedos trocam a música | Deslizar dois dedos para o lado no cartão da música troca a faixa; falta testar. | 0.10.0 | 1b961a2 | [mão rápida](planos/mao-rapida.md) |

## Controle e conexões

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Rede e Wi-Fi | Ver a rede e ligar ou trocar o Wi-Fi pelo notch. | 0.5.0 | 26cc356, 551266d | — |
| Idioma do teclado | Trocar o idioma do teclado num clique. | 0.5.0 | 0a435e7 | — |
| Bluetooth e Docker | Telas próprias para os aparelhos Bluetooth e para os containers, agrupados por projeto. | 0.5.0 | 7e94ef9 | — |
| Segundo plano | Ver o que roda escondido e o que abre com o Windows. | 0.5.0 | 6dd161d | — |
| Bateria dos acessórios | O notch mostra a bateria do mouse, do fone e de outros acessórios sem fio. | 0.5.0 | 00a76a5 | — |
| Comandos com = e > | A busca da aba Apps faz contas e roda comandos do notch. | 0.6.0 | 39ad28a | [busca](planos/busca-launcher.md) |
| Parear, buscar arquivos e ícones do sistema | Parear Bluetooth, achar arquivos pela busca e ver unidades removíveis, microfone e câmera em uso. | 0.6.0 | 3df12f6 | [parear](planos/parear-bluetooth.md), [arquivos](planos/busca-arquivos.md), [ícones](planos/icones-do-sistema.md) |
| Comandos de fora | Um script pode mandar comandos ao notch por um arquivo, sem abrir porta de rede. | 0.6.0 | 24d46be | [comandos de fora](planos/api-local.md) |
| Botões que faltavam | Modo avião, ponto de acesso e os outros botões rápidos no notch. | 0.6.0 | 98ee8c7 | [botões rápidos](planos/config-rapidas-faltando.md) |
| Tailscale pelo notch | Ligar e desligar o Tailscale sem sair do notch. | 0.6.0 | 6528de4 | [controles](planos/celular-mais-controles.md) |
| Aba Controle organizada (3 partes) | Os botões seguem uma regra só, o cartão do sistema tem nome em tudo e as abas do topo ficaram claras. | 0.6.0 | 68da191, 0fd940a, 093be94, 29c2c8f | [central organizada](planos/central-organizacao.md) |
| Aba Controle compacta | A aba encolhe até o que está à mostra e não deixa buracos; falta testar. | 0.11.0 | ee94534 | [controle compacto](planos/controle-compacto.md) |
| Aba Controle editável | Os botões da aba Controle podem ser escolhidos e arrastados; falta testar. | 0.7.0 | c7e6307, 355c141 | [controle editável](planos/controle-editavel.md) |
| App de cada botão e blocos largos | Cada botão abre o app que você escolher e os blocos podem crescer ou encolher; falta testar. | 0.9.0 | 268eb1f, 083917e, 4754740 | [central configurável](planos/central-configuravel.md) |
| VPNs (partes 1, 2, 3, 5 e 6 de 6) | Ver todas as VPNs, ligar e desligar o OpenVPN e ter o aviso no jogo, no dock e no celular; falta testar. | 0.9.0 | e503be8, 23f6ea8, 84169b4, aebf6b9, 26dcb61 | [VPNs](planos/vpns.md), [tela das VPNs](planos/vpns-tela.md) |
| Brilho do monitor externo (parte 1 de 3) | Uma sonda só de leitura descobre se o monitor aceita mudar o brilho. | 0.9.0 | f7853e8 | [brilho](planos/brilho-externo.md) |
| Aviso "a VPN caiu" | Um cartão e uma linha no sino quando o FortiClient ou o OpenVPN cai sem você pedir; falta testar. | 0.10.0 | 6dd94dd | [antes da 0.10.0](planos/antes-da-0-10.md) |

## Dock e janelas

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Barra de tarefas no notch | Um dock com os apps abertos e fixados no lugar da barra do Windows. | 0.5.0 | 9acb95a, 1a1fedb, bdc1c72 | — |
| Apps da Store e auxiliares | Apps da Loja e programas que abrem janela por outro processo aparecem certos no dock. | 0.5.0 | b7b3328, b06ad1a | — |
| Tecla Windows | A tecla Windows abre o que o notch oferece. | 0.5.0 | 6d5f201 | — |
| App piscando não sobe a barra | Um app pedindo atenção deixa de fazer a barra escondida aparecer. | 0.5.0 | fdfddbb | — |
| Reservar espaço ou ficar por cima | O dock pode ficar sobre os apps ou reservar um espaço para si. | 0.5.0 | 6bea4a2 | [barra sobreposta](planos/barra-sobreposta.md) |
| Prévia, miniaturas e selos | Parar o mouse num app mostra as janelas em miniatura, com número de não lidos e notificações. | 0.6.0 | c090d81, c9197ef, cee0d4d, b4a69e5, a87e4ea | [prévia do dock](planos/dock-previa-miniaturas-selos.md) |
| Botão do meio | Fecha a janela pela prévia e mostra a prévia também na aba Apps. | 0.6.0 | d4c30ab | [botão do meio](planos/botao-do-meio-previa-notch.md) |
| Selo ligado à mão | Dá para dizer a qual app pertence uma notificação que não casou sozinha. | 0.6.0 | 0cd0566 | [selo manual](planos/selo-notificacao-mapa-manual.md) |
| Barra completa no notch | Barra no topo, mais botões e atalhos, reordenar arrastando, Win+1 a 9 e ícones da bandeja. | 0.6.0 | 16fe73d, ff900b3, d3b4f29, 292f38b, 0acab03, 1926e02, a48d9fa, 8e0f688, d127b4c | [barra completa](planos/barra-completa-no-notch.md) |
| Menu e fechar app na bandeja | O menu do próprio app abre no notch e dá para fechá-lo dali. | 0.6.0 | 03c1aef | [bandeja](planos/bandeja-menu-fechar.md) |
| Menu do botão Iniciar | Um menu próprio com energia e atalhos. | 0.6.0 | 8414d11 | [menu do Iniciar](planos/menu-do-iniciar.md) |
| Recentes no menu dos apps | O menu de cada app lista os arquivos recentes dele. | 0.6.0 | 24d46be | [recentes](planos/jumplist-t5.md) |
| Visão de tarefas e Alt+Tab | Win+Tab abre a grade de janelas e Alt+Tab usa o notch. | 0.6.0 | 23d7edf, 9c91da0 | [extras](planos/celular-extras.md) |
| Dock em jogo | O dock não desloca o clique em jogo, devolve o espaço no Modo Jogo e não pisca ao tirar print. | 0.6.0 | ba927ef, 52db249, 9590e2a, 0af6502 | — |
| Dock sem botões extras | O dock perdeu os botões de Iniciar e de visão de tarefas; o de Iniciar voltou depois como item que se escolhe. | 0.6.0 | 35c500c | — |
| Abrir app com retorno | Ao clicar num app o dock mostra que está abrindo, e a busca põe na frente os mais usados; falta testar. | 0.7.0 | 344eb35, 9e70413 | [acabamento](planos/acabamento-final.md) |

## Os dois ao mesmo tempo

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Notch e dock juntos (6 partes) | Notch em cima e dock embaixo ao mesmo tempo, cada coisa em um só lugar, com a tela "O que aparece"; falta testar. | 0.9.0 | ccfe381, b5edf29, 745b10a, edd347a, c9cf3b2, b3fc472, f400d9e, 8b7d6c2 | [notch e dock](planos/notch-e-dock-juntos.md) |

## Aparência e Neko

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Neko | Um gato mascote com acessórios e humores que mostram o estado das coisas. | 0.5.0 | 2b60ab8, 0dda35c, 321d2b9 | — |
| Estilo | Escolher cor, borda e brilho do notch e do dock, com o limite do Claude na borda. | 0.5.0 | 90f8e1a, eab9037 | [estilo](planos/estilo.md) |
| Neko novo | Bichos novos, enfeites, gestos e pacotes que dá para importar. | 0.5.0 | c1cee9d, 48ef27d, 540c2e0, 658c41c | [Neko novo](planos/neko-novo.md) |
| Mais gestos | Novos gestos do Neko, com um teste deles nos Ajustes. | 0.6.0 | 9d19a92, 83a4eb8, 2987542 | [Neko novo](planos/neko-novo.md) |
| Movimento novo e de relance | O notch se move com mais suavidade e as abas e os agentes são entendidos num olhar; falta testar. | 0.9.0 | 7bb596d, 7275e1a | [notch mais vivo](planos/notch-mais-vivo.md) |
| Temas e vidro fosco | Temas, cor de destaque, nível de movimento e vidro fosco com as cores do papel de parede. | 0.9.0 | ad68fcf, 57a2962 | [notch mais vivo](planos/notch-mais-vivo.md) |
| Vidro mais forte | A transparência segue o papel de parede atrás de cada peça, com reflexo nos fundos escuros. | 0.10.2 | 70162ad | — |
| Temas de cores | Rosé, Sakura, Oceano e Uva, com cor que se vê no fundo; falta testar. | 0.11.0 | 769a11e | [temas de cores](planos/temas-de-cores.md) |
| Neko sempre no começo | O Neko é o primeiro item do notch e do dock, qualquer que seja a ordem salva. | 0.10.2 | c21a730 | — |
| Neko acenando | O Neko acena uma vez por dia quando aparece. | 0.10.0 | 8f3abd1 | [mão rápida](planos/mao-rapida.md) |

## Celular

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Primeiro controle pelo celular | Mexer no computador pelo celular pela rede do Tailscale (o KDE Connect foi arquivado depois). | 0.5.0 | 94f96f5 | [celular](planos/celular.md) |
| App no celular com os pedidos do Claude | O celular avisa e responde os pedidos do Claude, com o nome do computador; falta testar. | 0.6.0 | 05c8fc7, e3f74e0 | [celular](planos/celular.md) |
| Painel de todos os computadores | Um cartão por computador, com mídia, som, Modo Jogo, energia e bloquear. | 0.6.0 | e91979c, 5e791fe | [celular](planos/celular.md) |
| Apps, energia e tela | Abrir e fechar apps, desligar e ver a tela do computador pelo celular; falta testar. | 0.6.0 | 10d6e9d, b386d0f | [controles](planos/celular-mais-controles.md) |
| Controlar a tela | Pinça, clique, rolagem e teclado sobre a tela do computador; falta testar. | 0.6.0 | 00135c2 | [controles](planos/celular-mais-controles.md) |
| Sempre à mão | O app abre com o computador desligado e não perde a lista de computadores; falta testar. | 0.6.0 | e908bfa, cfba72c | — |
| O notch inteiro no celular (partes 1 a 3 de 4) | O que o Claude está fazendo, a fila, os agentes, a aba Controle, o som e os aparelhos no celular; falta testar. | 0.6.0 | 6db6dff, 34b2795, 8fc6df7 | [notch inteiro](planos/celular-notch-inteiro.md), [parte 3](planos/celular-notch-inteiro-parte3.md) |
| Atalhos, touchpad e transferências | Atalhos de várias ações, celular como touchpad e teclado, área de transferência e envio de links e arquivos; falta testar. | 0.6.0 | af4b799, 5926987, 1792127, 284fef9, 30211fb | [extras](planos/celular-extras.md) |
| Fechar apps do computador (5 partes) | A lista certa do que está aberto, com ícones, e fechar de verdade até o que está na bandeja. | 0.6.0 | 574236f, 102cea6, 7705006, c70f48b, 1cd60d9 | [fechar apps](planos/celular-fechar-apps.md) |
| Telas do app consertadas | Interruptores, cartões e a tela de Energia não se espremem nem ficam pretos. | 0.6.0 | a297076, b64a268, cc98f44, bc0a455, 9b91139 | — |
| Conexão firme e app melhor (7 partes) | A conexão não cai à toa, a tela do computador fica fluida, com zoom nítido e sessão mais longa; falta testar. | 0.8.0 | 2f8f341, b2a7be1, e7f97a4, 01b0532, 9fbe6ce, 91e74ec, b4843d1 | [conexão](planos/celular-conexao.md) |
| Ajustes pelo celular | Mudar tamanho, tema, Neko e indicadores do computador pelo celular; falta testar. | 0.9.0 | 66aaa9b, 010eba2 | [ajustes pelo celular](planos/celular-ajustes.md) |
| Bateria do celular no notch | O nível da bateria na aba Controle, com a hora da leitura, enquanto o app está aberto no Android; falta testar. | 0.10.0 | 44fd7fe | [antes da 0.10.0](planos/antes-da-0-10.md) |

## Avisos, foco e entradas

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Agendas e reuniões | Várias agendas do Google com aviso antes da reunião. | 0.5.0 | dab83c1, aeb8635 | — |
| Discreto em chamada | Os avisos ficam discretos enquanto você está numa chamada; falta testar. | 0.7.0 | 36cddfe | [acabamento](planos/acabamento-final.md) |
| Lembretes com soneca | Criar lembretes pelo notch e adiar quando avisarem; falta testar no uso. | 0.9.0 | 0f06007 | [notch mais vivo](planos/notch-mais-vivo.md) |
| Notas rápidas | Anotar pela busca e reler, editar e apagar numa tela dentro da Agora; falta testar. | 0.11.0 | 1713812 | [notas rápidas](planos/notas-rapidas.md) |
| Lista "Hoje" | Tarefas com horário, aviso e foco, e hábitos com sequência, na aba Agora e pela busca; falta testar. | 0.11.0 | baac0a0, 6b6a333, 0e4360d | [lista de hoje](planos/lista-hoje.md) |
| Avisos melhores e app mais rápido (7 partes) | O aviso diz o que é, abre no lugar certo, some quando respondido e chega antes com ele longe do PC; o app abre na hora; falta testar no celular. | 0.11.0 | ad01c19, b8b44ba, cb5a6cc, 5c6256f, a176edf, 021eb57, 4940b5a | [avisos](planos/celular-avisos-melhores.md) |
| Áreas de trabalho | Mostra em qual área de trabalho do Windows você está e troca pelas setas; falta testar. | 0.11.0 | f214aa8 | [áreas de trabalho](planos/areas-de-trabalho.md) |
| Abas do Opera na prévia | Mostra as abas do Opera GX na prévia do dock e pula para a que você clicar; falta testar. | 0.11.0 | 586ed1e | [abas do navegador](planos/abas-do-navegador.md) |
| Avisos empilhados | Vários pedidos ao mesmo tempo aparecem em pilha; falta testar. | 0.9.0 | fe72a5a | [notch mais vivo](planos/notch-mais-vivo.md) |
| Silêncio por 1 hora | Um clique cala o som e guarda os avisos no sino. | 0.10.0 | 78badd3 | [avisos e tempo](planos/avisos-e-tempo.md) |
| Foco 25/5 e timer | Ciclos de foco e pausa, timer e o Foco do Windows ligados juntos; falta testar. | 0.10.0 | 5d563de | [avisos e tempo](planos/avisos-e-tempo.md) |
| Aviso vindo de script | Um script seu mostra um cartão no notch quando termina. | 0.10.0 | b434f7c | [entradas](planos/entradas.md) |
| Print vira cartão | Um print novo vira um cartão para copiar o caminho, mandar ao celular ou abrir; falta testar. | 0.10.0 | 3dca5f5, b13f546 | [entradas](planos/entradas.md) |

## Perfis

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Perfis (5 partes) | Guardar os ajustes em perfis, trocar num clique ou pela busca, trocar sozinho e levar para outro computador; falta testar. | 0.10.0 | 199c00d, e00b2f6, 3bd3de2, d258303, 90fe292, 21d776a | [perfis](planos/perfis.md) |

## Jogo, energia e desempenho

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Modo Jogo e iniciar com o Windows | Um modo que prepara o computador para jogar, e o notch abre junto com o Windows. | 0.5.0 | ba457d0, 9336e80 | — |
| FPS e timer de foco | Mostra o FPS do jogo (pausado quando há anti-cheat) e um timer de foco. | 0.5.0 | 41bfe1f | — |
| Abertura mais rápida | O notch abre alguns segundos mais cedo no login. | 0.6.0 | bc85787, 9704ca7, ba8c327 | — |
| Desligar pelo notch (3 partes) | Suspender, hibernar, reiniciar e desligar pelos menus do notch; falta testar. | 0.7.0 | 2792d92, cfb55e1, 038ac82, 14ee3ee | [acabamento](planos/acabamento-final.md) |
| Notch que quase não gasta (6 partes) | O notch gasta bem menos fechado, em jogo, em tela cheia e no Linux; falta testar. | 0.8.0 | b57e1b9, 967568c, 3e07b7c, 46fa2b7, 77f61a8, b3c5f2b | [desempenho](planos/desempenho.md), [ondas](planos/ondas-celular-desempenho.md) |
| Notch e dock gastando quase nada (partes 1, 2 e 4 de 6) | Piscada e gestos do Neko com menos quadros, celular sem tique à toa e segundos do relógio só na tomada; falta testar. | 0.11.0 | c84d5f0, 1f8e8d1, 7f705ba, d28b73f | [consumo mínimo](planos/consumo-minimo.md) |
| Dormir com a tela bloqueada | O notch e o dock param de desenhar com o PC bloqueado ou a tela apagada, e o celular segue normal; falta testar. | próxima | a18a29a | [consumo mínimo](planos/consumo-minimo.md) |
| Modo Jogo abre apps | Ao ligar o Modo Jogo, a Steam e a FACEIT (ou o que você escolher) abrem juntas; falta testar. | 0.9.0 | 0fdff40, b2c9cb9 | [Modo Jogo](planos/modo-jogo-apps.md) |
| Atalho do Modo Jogo | Ctrl+Alt+J duas vezes liga o Modo Jogo; o primeiro aperto só avisa quantos apps fecha; falta testar. | 0.10.0 | bdc7d84, 5797515 | [antes da 0.10.0](planos/antes-da-0-10.md) |
| Cartão "Vai jogar?" | A FACEIT vem para a frente e o notch oferece ligar o Modo Jogo; falta testar. | 0.11.0 | 0c20ad3 | [vai jogar](planos/vai-jogar.md) |
| Painel do Windows não é jogo | Abrir as configurações rápidas ou o calendário do Windows não faz mais o notch sumir nem soltar a tecla Win; falta testar. | próxima | 2900631 | — |
| Calendário e avisos em peças (5 de 6) | Base da tela única de calendário, avisos e foco; nada muda na tela ainda. | próxima | 2bb3dea | [painéis do Windows](planos/paineis-do-windows.md) |
| Iniciar: lista e ações (1 de 6) | O notch já sabe quais apps são novos e as ações do botão direito; a tela vem na parte 2. | próxima | ec0b7b7 | [painéis do Windows](planos/paineis-do-windows.md) |
| Tipo do note (1 e 2 de 4) | Ajustes › Geral › Uso do note: desligar Jogos ou Trabalho some com o que não interessa; falta testar. | próxima | 0c69ece | [tipo do note](planos/tipo-do-note.md) |
| Neko com olhos no mouse (1 de 5) | Os olhos acompanham o mouse na faixa e no dock; falta testar. | próxima | 0835b1d | [Neko mais vivo](planos/neko-vivo.md) |
| Agentes sem cobrir o uso | No cartão Hoje, os agentes viram "3/14" quando o uso da IA está na mesma linha. | próxima | dcc29cb | — |
| App Android: conectar (1 de 8) | O app próprio lê o QR e guarda o acesso; ainda sem versão para instalar. | próxima | 57ad558 | [app Android](planos/app-android.md) |

## Chat, Trabalho e Impressora

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Chat | Uma aba de conversa que usa o contexto do seu dia. | 0.5.0 | 2237de2, a5594e8 | [chat](planos/fase-q-chat.md) |
| Trabalho (primeira parte) | Uma aba com o estado dos tickets e ambientes do trabalho. | 0.5.0 | b75631a | [trabalho](planos/fase-n2-trabalho.md) |
| Impressora 3D | Acompanhar a impressora pelo OctoPrint; falta testar. | 0.6.0 | 0b3cba1 | [impressora](planos/impressora-octoprint.md) |

## Linux

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Notch no Linux | O notch, o dock e o Modo Jogo no Linux, com i3 e Cinnamon em X11. | 0.5.0 | 8adf9a5, 0404508, 2cb1fe7 | [Linux](planos/fase-linux.md) |
| Diagnóstico no Linux | Um comando mostra o que falta no Linux, e o clique no i3 não joga o mouse para outro monitor. | 0.5.1 | 822ec34, 8aeae4f, 24ad688 | — |
| Outros desktops (4 partes) | Diagnóstico claro, teste em sete gerenciadores de janelas e o notch certo em cada desktop; falta testar num desktop completo. | 0.10.0 | 73c09d2, 487da52, b4b37c6, d4d5aa6, b61b2b6, 97e22f9, d207d25, 6cc47c3 | [outros desktops](planos/linux-outros-desktops.md) |

## Instalador e versões

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Instalador de um passo | Instalar com um clique e um vigia que reabre o notch se ele cair. | 0.5.0 | 6425366 | — |
| Versão 0.5.0 | Primeira versão publicada. | 0.5.0 | cae0973 | [versão 0.5.0](planos/release-v0-5-0.md) |
| Versões 0.5.1 a 0.9.0 | As versões publicadas depois da primeira. | 0.9.0 | eafcc6c, 304e805, 1dc64bc, c3afbda, 4f5687e | [versão 0.5.0](planos/release-v0-5-0.md) |
| Instalar e atualizar sem clonar (7 partes) | Instalar e atualizar com um comando no Windows e no Linux, pelo próprio notch, com o Node junto; falta testar. | 0.7.0 | e29fdd6, 291188f, 1e244c0, 4331df8, bcc6caf, 78da8ac, 478bd70 | [instalador](planos/instalador.md) |
| Janela de instalação (3 partes) | Instalar por uma janela, sem perguntas no terminal; falta testar. | 0.9.0 | d70ca8b, f42d1b6, 44f9e72, 8aa48c9 | [janela](planos/instalador-janela.md) |

## Docs e processo

| Fase | O que faz | Versão | Commit | Plano |
| :--- | :--- | :--- | :--- | :--- |
| Levantamento do que caía no Windows | Lista do que ainda abria a tela do Windows, que virou fases já juntadas. | — | — | [notch no lugar do Windows](planos/notch-no-lugar-do-windows.md) |
| Pente fino | Um relatório único de duplicados, pendências e decisões. | 0.6.0 | 2922eb2 | [pente fino](planos/pente-fino.md) |
| Faxina dos docs | O quadro virou a fonte única do roteiro. | 0.6.0 | 55dc3f4 | — |
| Planejador e executoras | As regras de como planejar e implementar o projeto. | 0.6.0 | fcb020e, 01d2eb2, b0c3916 | — |
| Documentação num lugar só | Um índice, um quadro curto do que falta e uma lista do que já existe. | 0.10.0 | 2b16995 | [documentação](planos/documentacao-unica.md) |
| Só Notch, sem o número | O produto se chama Notch em tudo o que alguém lê: janelas, atalhos, instalador, Ajustes e documentos. | 0.10.0 | c6a7de7 | [nome](planos/nome-notch.md) |
| Aviso "Abrindo o Notch" | A janela de instalação espera o notch aparecer e avisa se estiver demorando; falta testar com o clique de verdade. | 0.10.1 | 61d275b | — |
| Testes que falhavam à toa | Os testes de tempo passam com a máquina cheia; de brinde, a tela no celular diz que o tempo acabou, em vez de "parada". | 0.10.0 | 52a1e25 | — |
