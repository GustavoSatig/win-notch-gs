# Quadro do notch (o que está sendo feito agora)

> Lista viva, curta, em português simples: **Frente › Fase (parte X de Y)**. A orquestradora atualiza a cada sessão aberta, juntada ou testada. Atualizado em 15/12/2026. Ponto de retomada completo: `docs/retomada.md`. Histórico detalhado: `LOG.md`; status antigo por fase: `NOTCH2.md`; planos: `docs/planos/`.

## Fazendo agora
**15/12 (noite, depois):** o Gustavo decidiu **não tirar nada da tela por enquanto** (Modo avião, Projetar, Captura e Gerenciador ficam) e deixar a disposição e a ação de cada botão configuráveis numa frente futura (`docs/ideias-para-depois.md` §5). `Hub - notch #47` = **Central › Organização (parte 2 de 3): cartão Sistema com nome em tudo** (energia no topo, números em 2 colunas, ferramentas com nome, **com** Captura e Gerenciador na linha "Windows ↗"): **juntada na main** (tsc, lint, 808 testes, build e prévia de 15 cenas sem ERRADO). **Central › Organização (parte 1b): devolver Modo avião e Projetar** (plano `central-organizacao.md` §6) foi feita pela própria orquestradora (o Gustavo escolheu "Do it here"), sem sessão nova: commitada e subida. **Falta o Gustavo ver tudo no notch real** (Avell e ThinkPad); #45, #46 e #47 ficam abertas até ele testar.

**15/12 (noite):** `Hub - notch #45` = **Central › Organização (parte 1 de 3): uma regra só para os botões** e `Hub - notch #46` = **Central › Organização (parte 3 de 3): abas do topo** (plano `docs/planos/central-organizacao.md`, só interface): **juntadas na main em 15/12** (tsc, lint, 792 testes e build ok; prévia da parte 1 sem nenhum ERRADO). Aba Note virou **Controle**, folhas na direita, Esc volta, Agentes dentro da Agora. **Falta o Gustavo ver no notch real**; as sessões #45 e #46 seguem abertas até ele testar. Depois: parte 2 (cartão Sistema) e a tela de VPNs.

**15/12 (tarde):** `Hub - notch #44` = **Conexões › VPNs (parte 1 de 4): ver o FortiClient e o OpenVPN** (plano `docs/planos/vpns.md`, §11; mexe no host): **juntada na main em 15/12** (build, lint, 767 testes, testes do host e prévia das cenas `vpn-*` ok). Pílula "VPN" com folha na aba Note, só leitura; a tela Rede ficou sem seção de VPN porque o cartão está cheio. **Falta o Gustavo testar no ThinkPad** (puxar a main, `npm run build` em `notch2\ui` e reabrir o notch): FortiClient ligado e desligado e, com o OpenVPN ligado, qual placa sobe. A sessão #44 segue aberta até ele testar.

**15/12:** `Hub - notch #43` = **Neko › Mais gestos (leva 1)** (sem plano próprio, pedido direto sobre a base do N4 em `docs/planos/neko-novo.md`): espreguiçar, cochilar com "Zzz", balançar com a música e pulinho duplo (o piscar já existia), e "de vez em quando" ligado por padrão (interface e host). **Juntada na main em 15/12 e vista no notch real pelo Gustavo: "massa"** (build, lint, testes do host e prévia das cenas `n6-*` ok). A sessão #43 foi arquivada e o worktree e a branch local apagados em 15/12. **Mesmo dia, junto:** botão **"Ver os gestos"** em Ajustes › Neko › Aparência › Gestos (toca os 10 gestos em sequência numa prévia e no Neko da barra, para o Gustavo ver tudo sem esperar os gatilhos): juntado e visto no notch real pelo Gustavo. O acenar (pata nova nos 5 bichos) fica para a leva 2, só quando o Gustavo pedir. Separado disso, a correção do dock para o CS (devolver o espaço já com o Modo Jogo ou o anti-cheat abertos) está só no código local da main, sem commit, esperando o teste dele numa partida pela FACEIT.

**14/12 (tarde):** `Hub - notch #42` = **Janelas › Alt+Tab do notch (parte 2 de 2)** (plano `celular-extras.md` § JV2): **juntada na main em 14/12 e testada no notch real pelo Gustavo: ok** (a opção vem desligada: Ajustes › Teclado). A sessão #42 foi arquivada e o worktree e a branch local apagados em 14/12.

**14/12 (tarde), em paralelo, as duas já juntadas na main; o Gustavo testou a aba Controle no celular e o arrastar arquivo **mais tarde** (celular: ok na primeira olhada; arquivo: ainda por testar):** `Hub - notch #40` = **Celular › O notch inteiro no celular (parte 2 de 4)**: aba Note, som e aparelhos (plano `celular-notch-inteiro.md` § NI2) e `Hub - notch #41` = **Celular › Mandar link e arquivo (parte 2 de 2)**: do PC para o celular (plano `celular-extras.md` § EV2). As sessões #40 e #41 foram arquivadas e os worktrees e as branches locais apagados em 14/12.

**14/12, em paralelo (cada uma no seu worktree, juntadas uma por vez):** `Hub - notch #38` = **Claude › Uso ao vivo** (plano `claude-uso-ao-vivo.md`, mexe no host): **juntada na main em 14/12**, testada pelo Gustavo: **ok a princípio** e `Hub - notch #39` = **Notch › Modo fino** (plano `celular-notch-inteiro.md` § MF): **juntada na main em 14/12**, testada pelo Gustavo: **ok**.

**Regra do dia (14/12):** o Gustavo pediu para não abrir nenhuma parte seguinte antes das 18h (a janela de 5 h do Claude reseta por volta disso).

Antes disso, nada em andamento. As cinco fases que rodaram em paralelo (Atalhos, Touchpad e teclado, Área de transferência, Mandar link e arquivo do celular, Visão de tarefas) foram **juntadas na main em 12/12**, uma por vez e um commit por fase. As branches `wip/*` seguem no GitHub (podem ser apagadas depois do teste real).

## Próximas (uma por vez, só quando o Gustavo pedir)
1. ~~Janelas › Alt+Tab do notch (parte 2 de 2) (JV2)~~ — **juntada em 14/12 (#42)**
2. ~~Celular › O notch inteiro no celular (parte 2 de 4): aba Note, som e aparelhos (NI2)~~ — **juntada em 14/12 (#40)**
3. ~~Notch › Modo fino (MF)~~ — **juntada em 14/12 (#39)**
4. Celular › O notch inteiro no celular (parte 3 de 4): Claude, Fila, Apps e Tela (NI3)
5. Celular › O notch inteiro no celular (parte 4 de 4): Ajustes pelo celular (NI4)
6. Celular › KDE Connect junto do notch (parte 7) — só no Avell
7. Celular › Acordar o Avell: teste em casa, no cabo (WL1); botão "Acordar" só se passar (WL2)
8. Segundo monitor pelo celular — **recomendação: não fazer** (se quiser, spacedesk, só no Avell)
9. Conexões › VPNs ativas e configuradas (plano `docs/planos/vpns.md`, §11): **parte 1 de 4 (ver o FortiClient e o OpenVPN) juntada em 15/12 (#44), esperando o teste no ThinkPad**; parte 2 (liga/desliga o OpenVPN pelo app dele e botão "Abrir FortiClient"), parte 3 (aviso no Modo Jogo, cadeado no dock e celular só leitura) e parte 4 (Linux) só quando o Gustavo pedir
10. ~~Central › Organização (parte 2 de 3): cartão Sistema com nome em tudo~~ ✅ juntada em 15/12 (falta o Gustavo testar; com 2 ou mais acessórios no Avell o cartão rola por dentro)
11. Conexões › VPNs (partes 2 a 6 de 6): tela própria com todas as conexões (OpenVPN pelo `openvpn-gui`, FortiClient: abrir o app e, se a sonda deixar, escolher a conexão) — **plano pronto em `docs/planos/vpns-tela.md` (15/12)**; começa depois da parte 1 da Central (que cria o `onOpenVpn`); antes da VP3, o Gustavo roda `scripts/sonda-vpn2.ps1` no ThinkPad (3 vezes: tudo desligado, OpenVPN ligado, FortiClient ligado)
12. Central configurável: escolher o que aparece na aba Controle, ver prévia, arrastar e redimensionar, e o app que cada botão abre (Windows e Linux) — ideia registrada em `docs/ideias-para-depois.md` §5; **planejar só depois da fila de hoje**

Executoras em modo leve (sem `npm ci`, build e preview no worktree); a orquestradora roda tudo na junção.

## Juntadas na main (12/12)
Celular partes 1 a 6 e "controlar a tela", Painel de todos os notes, Tailscale pelo notch, Avisos do Claude respondíveis, Abrir com o note desligado, Nunca perder os notes do painel, Notch inteiro no celular (parte 1 de 4), Celular › Atalhos, Celular › Touchpad e teclado, Celular › Área de transferência, Celular › Mandar link e arquivo (parte 1 de 2), Janelas › Visão de tarefas (parte 1 de 2). Detalhe no `LOG.md`, entradas de 11 e 12/12. Última: `00135c2`.

## Esperando você (Gustavo)
- **Avell atualizado em 12/12** (main com as cinco fases, `npm run build` feito e o Notch reaberto). Falta parear de novo pelo QR (o app do celular precisa do app novo: remover e adicionar à tela inicial para o Compartilhar do Android aparecer) e ligar os ajustes que vêm desligados (`Usar o celular como touchpad e teclado`, ver e controlar a tela, espelho).
- **Testes reais no Android:** Permitir/Negar na notificação; apps e energia (3 confirmações e contagem de 15 s); ver a tela; controlar a tela (pinça, clique, teclado); abrir o app com o note desligado; levar o painel para outro endereço; espelho do notch; Tailscale pela chave do notch (Avell e ThinkPad); volume do ThinkPad no card.
- **Teste real das cinco fases novas** (celular e notch): **Atalhos** (rodar cada um, confirmação do Modo Jogo e do bloqueio, aviso no notch); **Touchpad e teclado** (mover, clicar, arrastar, rolar, teclado, e o corte ao mexer no mouse do PC); **Área de transferência** (botão do PC, "Copiar" no Android, ler a área do celular, gerenciador de senhas, Win+V); **Mandar link e arquivo** (Compartilhar do Android com um link, uma foto e um PDF; cartão no notch; arquivo em Downloads); **Visão de tarefas** (Win+Tab com várias janelas, busca, fechar uma janela, bloqueio com o FACEIT aberto). Anti-cheat e Modo Jogo só se testam com o jogo/AC ligado, e o `entrada-real.test.ps1` com o FACEIT fechado.
- **Teste no notch real** das fases já juntadas e não testadas: barra no topo, botões e atalhos, reordenar arrastando, Win+1…9, ícones da bandeja, Ajustes partes 1, 2 e 3, Claude › Previsão da cota, Som › Medidor por app, Busca › Launcher, Bandeja › Menu e fechar app, Energia › Menu do ⊞, Som › Aviso das teclas, Central de notificações, Dock › Recentes, Conexões › Comandos de fora, Claude › Uso por conta, Configurações rápidas › Botões que faltam, Parear Bluetooth, Busca › Arquivos, Ícones do sistema, Acabamento (partes 1 a 3), selo com mapa manual, botão do meio, impressora (com a sua chave). Roteiros nos planos.
- **No Avell:** teste do KDE Connect (~5 min, `docs/referencias-ferramentas.md`), WL1 (Wake-on-LAN, em casa, no cabo), Modo Jogo e FPS numa partida de CS2.

## Ideias guardadas
`docs/ideias-para-depois.md` (doc única, KDE Connect + impressora, app Android) e `docs/referencias-ferramentas.md` (Seelen, Windhawk, Flow Launcher, phonebox, EarTrumpet).
