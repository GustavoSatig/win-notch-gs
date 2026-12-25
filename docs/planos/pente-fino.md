# Pente fino do notch (15/12/2026)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Junção de dois levantamentos só de leitura: o **inventário** do que existe na tela (duplicados, candidatos a sair, organização por aba) e o das **pendências** (o que foi planejado ou anotado e não foi feito, e o que falta). Nenhum código foi mudado. Nada daqui começa sem o Gustavo pedir.
>
> **A decisão de 15/12 continua valendo: nada sai da aba Controle por enquanto.** Onde este documento diz "sai da Controle", leia "vem escondido por padrão quando existir a Central configurável" (`docs/ideias-para-depois.md` §5). O que não é da Controle pode mudar antes.
>
> "Palpite" = sem dado de uso nem base no código; o Gustavo confirma.

## 1. Em resumo

- A sensação de bagunça vem de **blocos repetidos na tela**, não de atalhos. Launcher, teclas e menu do botão direito repetindo uma função quase não pesam e podem ficar. O que pesa é o mesmo bloco aparecer em dois lugares da tela.
- Os repetidos mais claros: "Windows ↗" (repete o menu do ⊞), botão "Avell" (repete o seletor de energia), cartão do Neko na Agora (o Neko já está na faixa e no dock), Docker na Controle (é coisa de Trabalho), Apps no Modo Dock (repete o dock), Tailscale (4 lugares), Limite e Uso (dois chips para o mesmo assunto).
- A maior dívida **não é código**: umas 45 fases estão na main sem teste real (notch no Avell e no ThinkPad, Android, impressora com a chave, CS pela FACEIT). Empilhar mais coisa antes disso aumenta o risco.
- Vários docs estão velhos e se contradizem (retomada de 12/12, planos com "nada implementado" que já foram feitos, VPNs com duas numerações). Antes de abrir fase nova vale uma faxina só de docs.
- Faltas sem anotação com base no código: **brilho do monitor externo** (o slider só mexe na tela interna e o Avell vive no AOC), **Modo Jogo abrir Steam e FACEIT** (só existe na memória), **release nova** (a v0.5.1 está 130 commits atrás da main) e a paridade do Linux.
- O **FPS nunca mediu o CS2**: com o anti-cheat aberto ele pausa de propósito (o log tem 27 linhas "anti-cheat aberto, sem medir cs2"). O resumo da partida só existe sem anti-cheat.

## 2. Duplicados: o que fica e o que muda

| # | Função | Onde aparece hoje | Fica | Muda ou sai |
|---|---|---|---|---|
| 1 | Janelas abertas | Dock, Apps (coluna da direita), Win+Tab, Alt+Tab do notch | Dock e Win+Tab | Apps no Modo Dock não lista janelas |
| 2 | Fixados | Dock, Apps | Dock (Modo Dock); Apps (Modo Notch) | Fixados da Apps só no Modo Notch |
| 3 | Bandeja | "^" do dock, Apps › Bandeja, Win+B, "Bandeja do Windows" no botão Windows | "^" (Dock) e Apps › Bandeja (Notch) | "Bandeja do Windows" do botão Windows |
| 4 | Abrir coisas do Windows | "Windows ↗" da Controle, menu do ⊞, menu rápido, launcher, botão Windows | Menu do ⊞ e launcher | Gerenciador sai do menu rápido; "Windows ↗" escondido por padrão no Dock (Central configurável) |
| 5 | Energia | Seletor, launcher, celular, botão "Avell" | Seletor e launcher | Botão "Avell" |
| 6 | Tailscale | Pílula, linha só leitura na tela Rede, Ajustes › Celular, "Desconectar" no celular | Pílula (ação) e Ajustes › Celular (diagnóstico) | Linha da Rede; "Desconectar este note" do celular |
| 7 | Uso e limite do Claude | Chip na faixa, chip no cabeçalho, chip "Limite" (ampulheta), linha na borda, faixa do cartão Claude, humor do Neko, avisos, celular | Chip de uso (mostra a ampulheta quando acaba), avisos, faixa do cartão | Chip "Limite" separado; chip do cabeçalho deixa de depender da faixa |
| 8 | Status line | Claude › Integração e Claude › Uso da IA | Integração | A linha do Uso vira um link |
| 9 | Hora e Agenda | Faixa e dock, cartão Relógio, launcher | Hora da faixa e do dock | O cartão vira "Próximo evento" |
| 10 | Neko e cor do humor | Faixa e dock, cartão da Agora, Ajustes › Neko, Ajustes › Estilo | Faixa e dock; cor do humor só em Neko | Cartão Neko da Agora |
| 11 | Atalhos para o painel | Menu rápido "Controle" e "Ajustes", Win+A, engrenagem | Win+A, engrenagem, clique | "Controle" e "Ajustes" do menu rápido |
| 12 | Layout do teclado | Indicador do dock, botão da Central | Dock | Botão da Central só no Modo Notch |
| 13 | Mandar coisas pro celular | Central "Celular" (só texto), arrastar arquivo na pílula | Uma tela "Mandar pro celular" com texto e arquivo | O nome "Celular" (engana) |
| 14 | Containers | Docker na Controle, container nos tickets de Trabalho | Os dois dentro da aba Trabalho | Docker sai da Controle |
| 15 | Atualizar o notch | Sobre › "Recompilar e reabrir" e "Puxar do GitHub" | Um botão "Atualizar" | Juntar os dois |
| 16 | Agora e Controle no celular | Versão própria e espelho | O espelho, quando ligado | Versão própria (decisão pendente) |

## 3. Candidatos a sair (custo de manter e risco de tirar)

| Item | Custo de manter | Risco de tirar |
|---|---|---|
| Cartão Neko da Agora | ~15 linhas na interface, nada no host | Nenhum; libera espaço |
| Linha Tailscale da tela Rede | ~10 linhas | Nenhum |
| Gerenciador no menu rápido | Item e cálculo de largura | Nenhum (está no menu do ⊞) |
| Status line repetida do Uso | 1 linha e 1 id na busca | Nenhum |
| Botão "Avell" do Sistema | 1 caso em `central.ts`, `device-panel`, comando `launch avell` | Baixo (o app abre pela bandeja) |
| "Bandeja do Windows" do botão Windows | 1 item | Baixo (Win+B continua) |
| Chip "Limite" separado | Ajuste `closed.limit`, chip, busca | Baixo, se o chip de uso mostrar a ampulheta; mexe na migração do config |
| "Desconectar este note" no celular | Ação `tailscale.down` na ponte, confirmação, textos | Baixo. **Hoje o celular consegue se trancar fora** (para religar precisa do PC) |
| Alt+Tab do notch | ~104 linhas de tira, hook, parte do `winkey.cs`, cenas | Baixo (já vem desligado); só se ele não usar |
| Foco (pomodoro) | Menu rápido, ajuste, chip, cartão, som | Baixo; palpite: pouco usado |
| Chat do notch | `chat.ps1` (588 linhas), aba, cartão "Hoje", contrato `chat*` | **Médio.** Palpite: ele vive no Claude Code, e o Chat gasta cota. Testar desligando o módulo por uma semana |
| Avião, Hotspot, Projetar, Captura, Gerenciador | Pouco | **Ficam** (decisão de 15/12); só escondíveis na Central configurável |

## 4. Problemas de organização, por aba

- **Agora:** metade da coluna da direita é enfeite (Neko) ou redundante (relógio, com a hora já no dock). Os Agentes só se acham pela linha "N agentes", que some sem subagente.
- **Chat:** está em 2º na barra, à frente da Fila, que ele usa mais (palpite).
- **Trabalho:** só existe no ThinkPad, e o Docker, que é coisa de trabalho, mora na Controle.
- **Controle:**
  - O grupo "Telas" mistura telas (2º plano, Docker, Impressora) com uma ação (Teclado) e um envio ("Celular").
  - Rede, Som, Bluetooth e Modo Jogo só abrem pela setinha de 28 px na lateral: pouco para achar.
  - "Windows ↗" repete o menu do ⊞ inteiro.
  - A energia fica no topo do Sistema, longe do Modo Jogo, que também mexe na energia.
  - A tela Rede mostra o Tailscale sem poder agir; a ação está em outro lugar.
  - O slider de Brilho só age na tela interna (palpite: inútil no Avell com o AOC).
- **Apps:** no Modo Dock (o uso do Avell), metade da aba repete o dock. O botão "Windows" fica escondido.
- **Ajustes (11 páginas, ~95 opções):** "Faixa" vale também para o dock; "Atalhos" são do celular mas parecem do teclado (e o Teclado tem uma seção "Atalhos"); "Som do Claude" está em Geral e não em Claude; "Módulos" é uma aba escondida em Geral; a cor do humor está espalhada entre Neko e Estilo; "API local" está em Sobre.
- **Notch fechado:** 13 chips possíveis, dois para o mesmo assunto (Limite e Uso).
- **Menu rápido:** 10 itens, 3 só repetem o painel.
- **Celular:** duas versões de Agora e Controle; a Controle mistura Atalhos, Som, Área de transferência e Tailscale; Energia é aba própria mas Bloquear também aparece nos Atalhos.

## 5. Proposta de reorganização

Ordem da barra: **Agora, Fila, Trabalho, Controle, Apps, Chat** (o Chat vai para o fim, ou sai se ele não usar).

| Aba | Passa a ter | Sai |
|---|---|---|
| **Agora** | Claude grande à esquerda. À direita: Mídia em cima e um cartão "Hoje" embaixo (próximo evento, que abre a Agenda, e uso da IA compacto). Tela Agentes continua | Cartão Neko e relógio grande |
| **Fila** | Igual, em 2º lugar | |
| **Trabalho** | Tickets e a tela Docker (botão no topo). Passa a aparecer também no Avell quando houver Docker | |
| **Controle** | Esquerda, "Ligar e desligar": Brilho (só se agir na tela em uso), Volume, Wi-Fi, Bluetooth, Modo Jogo, Conexões. Direita, "Sistema": Energia, números, depois "Telas" só com telas: Rede, Som, Bluetooth, 2º plano, Impressora, Mandar pro celular. "Windows ↗" fica, mas escondível, com padrão "escondido" no Modo Dock (a confirmar) | Docker (vai para Trabalho), botão Avell, botão Teclado no Modo Dock, linha Tailscale da Rede (tudo só por padrão, na Central configurável) |
| **Apps** | Modo Notch: igual. Modo Dock: launcher em cima e Bandeja à direita, sem fixados nem janelas | "Bandeja do Windows" do botão Windows |
| **Chat** | Se ficar, igual, no fim da barra | |
| **Ajustes** | 8 páginas: Geral (Tamanho, Painel, Foco + aba Módulos), Aparência (abas Modo, Indicadores, Estilo, Neko; "Faixa" vira "Indicadores"), Dock, Teclado ("Atalhos" vira "Teclas do notch"), Claude (Integração com "Som do Claude" e "Oferecer a fila", aba Uso da IA), Celular (Conexão, Tela, Atalhos), Sobre (um botão "Atualizar") | Status line repetida; página "Atalhos" solta |
| **Notch fechado** | Chips padrão: Neko, hora, música, uso da IA (com a ampulheta quando acaba), fila, agentes, FPS no jogo | Chip "Limite" separado |
| **Menu rápido** | Modo Jogo, Foco, Modo fino, Virar dock/notch, Outra tela, Voltar pro centro, Fechar | Controle, Ajustes, Gerenciador |
| **Celular** | Com o espelho ligado, Agora e Controle são o espelho. Controle própria só com Atalhos e Área de transferência | "Desconectar este note"; versão própria de Agora e Controle, se o espelho virar padrão |

**Só interface (barato):** Agora sem Neko e com "Hoje", ordem da barra, menu rápido, nomes dos Ajustes, agrupar Aparência e Celular com o mecanismo de abas que já existe, linha Tailscale da Rede, status line repetida, botão Avell.
**Mexe em contrato ou host:** Docker para Trabalho (muda a regra de quando a aba aparece), juntar Limite e Uso (migração do config), juntar os dois botões de atualizar, tirar `tailscale.down` da ponte do celular.

## 6. Pendências e o que falta

### Testes que só o Gustavo faz (a maior dívida)
- Notch real, Avell e ThinkPad: umas 30 fases (barra no topo, botões e atalhos, reordenar, Win+1…9, bandeja, Ajustes 1 a 3, previsão da cota, medidor de som, launcher, menu do ⊞, central de notificações, recentes, uso por conta, botões rápidos, parear Bluetooth, busca de arquivos, selo com mapa, botão do meio) **mais a Central › Organização (1, 1b, 2 e 3)**.
- Android: umas 15 fases do celular, depois de atualizar o Avell e parear de novo pelo QR.
- ThinkPad: VPNs (parte 1), Tailscale pela chave, notch que sumia no monitor LG, volume "—", abertura fluida.
- CS2 pela FACEIT: partida inteira com o dock (mouse deslocado). O FPS não vai medir (ver decisão 5).
- Impressora com a chave do OctoPrint (o `octoprint.json` não existe no Avell: o módulo nunca rodou de verdade).
- **Renovar o `claude auth login` do Avell: vence entre 19 e 22/12.** O notch já avisa.

### O que foi planejado e não foi feito
| Item | Estado | Tam. | Vale? |
|---|---|---|---|
| Conexões › VPNs (partes 2 a 6) | plano pronto (`vpns-tela.md`), sem código; precisa da sonda no ThinkPad (3 rodadas) | G | **Sim**: uso diário no trabalho |
| Central configurável | sem plano | G | **Sim**: pedido dele e do amigo |
| Modo Jogo abre Steam e FACEIT | só na memória, sem código | M | **Sim** |
| Celular › Notch inteiro (partes 3 e 4) | não feito | M+M | Talvez: testar antes o que já existe |
| Celular › KDE Connect | não feito, nem o teste de 5 min | P/M | **Não** do jeito planejado: a PWA já cobre touchpad, área de transferência e arquivos |
| Celular › Acordar o Avell (Wake-on-LAN) | não feito; outro doc diz "fora do escopo" | P/M | Provavelmente não: o note vive na tomada |
| Celular › Alcançar o note suspenso | não feito | P/M/P | Talvez só a parte 1 (ajuste de plano, sem código) |
| Neko › Mais gestos (acenar) | não feito | P | Talvez |
| Log do uso com data quando a leitura é de outro dia | não feito | P | Sim, de carona |
| Testes do Linux pulam sem o módulo `x11` | parcial | P | Talvez, de carona |
| **Release nova da interface** | v0.5.1 (10/12) está 130 commits atrás | P | Sim, se alguém instala sem Node |
| Limite de carga da Avell (bateria com 66%, sempre na tomada) | não feito | P | **Sim** |
| `.wslconfig` e o resto da Fase 4 de performance | existe em `configs/`, nunca copiado | P | Talvez |
| Doc única e `docs/` organizada | não feito | M | Sim, no fim |
| Trabalho › Lista de tickets | depende de comando fora do repo | M | Talvez |
| Alerta de contexto da orquestradora | não feito | P/M | Talvez |
| Abas do navegador na prévia do dock | não feito | G | Não por ora |
| Notch vertical, e-mail nos avisos, módulos GitHub/FACEIT/Discord/notas, mouse 2.4 GHz, Fase 5 do PLAN (Windhawk/Seelen) | não feito ou obsoleto | | **Ficam guardados** |

### O que falta e ninguém anotou
Com base no código ou no log:
1. **Brilho do monitor externo**: só passa pelo WMI (`device.ps1`), que é o painel interno. Não há DDC/CI. O Avell vive no AOC. (M; a DLL do Windows é assinada, dá por P/Invoke.)
2. **FPS inútil no jogo principal** (ver o resumo).
3. **Modo Jogo abre apps** só na memória, fora do quadro.
4. **Bateria do celular** não aparece em lugar nenhum (a PWA pode ler com o app aberto; palpite de que vale pouco).
5. **Linux sem Docker, impressora, celular, Tailscale, VPN e API** (`false` em `capabilities.js`); a lista de paridade não está em nenhum doc.
6. **Release parada** (acima).
7. **Tampa fechada = hibernar** (medido). Se no Modo Dock ele usa o note de tampa fechada, isso pesa no celular. Como ele usa é palpite.
8. **99 linhas de "telas mudaram/reinício"** no `notch2.log` desde 02/12; ninguém mediu quanto isso aparece com o AOC.

Palpites: exportar e importar a config entre Avell, ThinkPad e amigo; aviso "VPN caiu" no ThinkPad; foto da câmera da impressora e acesso de fora de casa; atalho de teclado para o Modo Jogo; MIUI matando o push e a PWA no Xiaomi (só o teste real diz).

## 7. Ondas sugeridas (em ordem)

1. **Rodada de testes** (sem código): notch real, Android, impressora, uma partida. Entrega a lista do que quebra antes de empilhar mais.
2. **Faxina dos docs** (P, só docs): corrige a §8, põe o Modo Jogo nas ideias, aposenta o `retomada-wip.md` e o roteiro duplicado. Entrega um quadro só confiável.
3. **Consertos de carona** (P): log do uso com data, testes do Linux sem `x11`, release nova, limite de carga.
4. **Trabalho › VPNs (partes 2 a 6)** (G).
5. **Jogo › Pronto para jogar** (M): Modo Jogo abre Steam e FACEIT e checklist de performance.
6. **Tela › Brilho do monitor externo** (M): começa por um teste de DDC/CI.
7. **Central configurável** (G), já com os "escondidos por padrão" da §5.
8. **Organização das abas** (P a M): as mudanças só de interface da §5 que não dependem da Central configurável.
9. **Celular › Fecho** (M): notch inteiro partes 3 e 4; KDE, Wake-on-LAN e suspenso decididos ou arquivados.
10. **Linux do amigo** (M): só a paridade que ele pedir.
11. **Doc única** (M, no fim).

## 8. Docs desatualizados e contradições (para a faxina)

**Constam como pendentes mas já foram feitos**
- `PLAN.md`: ThreeFingerDrag instalado; Turbo da Avell e gatilhos da Fase 6 feitos; Fase 2 (YASB) superada; Fase 5 (Windhawk/Seelen) obsoleta.
- `NOTCH2.md`: tela de módulos, tecla Win abrindo Apps, `v0.5.0` e `v0.5.1`, desmontar o `notch.tsx` (parte 4 de 4), prévia no Modo Notch, botão do meio, segundo monitor, Alt+Tab, Modo fino, Mandar do PC para o celular. Ainda cita `notch-config.json`; hoje é `config.json`.
- `docs/quadro.md` item 12 diz que a correção do dock para o CS está "sem commit": é o `0af6502`.
- `docs/retomada.md` inteiro é de 12/12 (fases "rodando" já juntadas, testes 601 contra 808). `docs/retomada-wip.md` é só histórico.
- `proximas-melhorias.md` diz "nada começado", mas vários itens estão feitos.
- Cabeçalhos "só planejado / nada implementado" em planos já feitos: `refatoracao-modos-notch-dock.md`, `estilo.md`, `neko-novo.md`, `fase-aj-host-em-camadas.md`, `fase-ai-preparo-linux.md`, `fase-linux.md`, `release-v0-5-0.md`, `claude-uso-ao-vivo.md`; `notch-no-lugar-do-windows.md` (as 10 linhas já viraram fase).
- `referencias-ferramentas.md` › Ordem e `ideias-para-depois.md` §2 e §3: mixer, previsão, API local e launcher feitos; a impressora já vai ao celular pelo espelho; o "app Android" virou a PWA.

**Feito no doc mas não de verdade:** impressora (✅ só no código, nunca rodou); Resumo da partida do FPS (nunca existiu para o CS2).

**Contradições**
| Assunto | Lado A | Lado B |
|---|---|---|
| Numeração das VPNs | `quadro.md` item 9 e `NOTCH2.md`: "parte 1 de 4", partes 2 a 4 com Linux | `quadro.md` item 11 e `vpns-tela.md`: "partes 2 a 6 de 6" |
| Tailscale no ThinkPad | `retomada.md`: só de vez em quando, pela chave do notch | `celular.md`: "não instalar Tailscale em máquina da empresa"; `celular-suspender.md`: "fora por decisão" |
| Wake-on-LAN | `quadro.md`, `retomada.md`, `NOTCH2.md`: teste pendente | `celular-suspender.md`: "fora do escopo (12/12)" |
| KDE Connect | `celular.md`: "parte 4" e depois "5" | `NOTCH2.md` e `quadro.md`: "parte 7" |
| C# no host | `PLAN.md`: "não usar `Add-Type` com C#" | `CLAUDE.md`: `Add-Type` em memória passa no SAC; o host depende disso |
| Meta de RAM | `PLAN.md`: menos de 150 MB | `NOTCH2.md`: 200 MB "não é realista" |
| O mesmo roteiro | `NOTCH2.md`, `quadro.md` e `retomada.md` com estados diferentes | |

Fora do repo: duas memórias velhas (`orquestracao-worktrees` e `orquestracao-papeis-modelos`) contradizem o `CLAUDE.md` atual (worktree criado pelo app, executora xhigh).

## 9. Decisões do Gustavo (com a recomendação)

1. **Ordem:** rodada de testes e faxina dos docs antes de VPNs e Central configurável? *Recomendo sim.*
2. **Chat, Foco e Alt+Tab do notch:** usa? O que não usar sai. *Recomendo desligar o módulo Chat por uma semana e ver se sente falta.*
3. **Agora:** tirar o cartão Neko e o relógio grande e pôr "Hoje" (próximo evento + uso)? *Recomendo sim.*
4. **Controle:** o que o relatório sugere tirar ("Windows ↗", botão Avell, Docker, botão Teclado no Dock, linha Tailscale da Rede) só some **por padrão** quando vier a Central configurável? *Recomendo sim.*
5. **FPS com FACEIT aberto:** manter pausado? *Recomendo manter (risco com o anti-cheat é desproporcional) e tirar o FPS da lista de testes.*
6. **Arquivar** KDE Connect e Wake-on-LAN (e do suspenso só a parte 1)? *Recomendo arquivar.*
7. **Entram na fila:** brilho do monitor externo (começando por um teste de DDC/CI) e Modo Jogo abrir Steam e FACEIT? *Recomendo sim aos dois, depois dos testes.*
8. **Celular:** o espelho vira o padrão (some a versão própria de Agora e Controle) e o "Desconectar este note" sai? *Recomendo sim aos dois.*
9. **Tailscale no ThinkPad:** vale "só de vez em quando, pela chave" ou "nunca"? *Decidido em 16/12: de vez em quando (o Gustavo nem sempre deixa ligado).*
10. **Linux:** perguntar ao amigo o que ele usa de verdade (Docker, impressora, celular, VPN: NetworkManager ou app próprio?) e se o outro amigo (Plank) vai usar, antes de qualquer paridade.

## 10. Resolvido na faxina (16/12/2026, sessão `Hub - notch #48`)
Só documentação, sem commit (a orquestradora junta). Cada marca foi conferida no `LOG.md`, no `git log` ou nos planos antes de entrar.

**Feito**
- `docs/retomada.md` reescrito para 16/12 (estado, sessões abertas #44 a #47 mais a #48, decisões, ritual); `retomada-wip.md` marcado como histórico.
- `docs/quadro.md`: o item do dock para o CS agora diz `0af6502`; VPNs com numeração única ("parte 1 de 6" aqui, partes 2 a 6 em `vpns-tela.md`; a §11.3 a §11.6 do `vpns.md` marcada como substituída); **Próximas** ganhou Modo Jogo abre Steam e FACEIT, brilho do monitor externo, release nova, limite de carga e os consertos de carona; é a única fonte do "o que vem".
- Roteiro único: `NOTCH2.md` (passo 9, passo 14, "Depois") e `retomada.md` §3 viraram ponteiro para o quadro, sem perder nada que só existia lá.
- `NOTCH2.md`: marcados como feitos tela de módulos, tecla Win abrindo Apps, `v0.5.0`/`v0.5.1`, acabamento (o `notch.tsx` e o host mais leve), prévia no Modo Notch, botão do meio, segundo monitor, Alt+Tab, Modo fino e Mandar do PC para o celular; `notch-config.json` virou `config.json`; a meta de RAM diz que 200 MB é a atual e que os 150 MB do `PLAN.md` foram superados.
- `PLAN.md`: ThreeFingerDrag, Turbo da Avell e Fase 6 (gatilhos, em parte) marcados; Fase 2 (YASB) superada; Fase 5 obsoleta; a regra do `Add-Type` corrigida para o que vale hoje.
- Cabeçalhos "só planejado" trocados por "implementado" com data e sessão: modos, estilo, neko novo, fase AJ, fase AI, fase Linux, release v0.5.0, uso ao vivo, notch no lugar do Windows e próximas melhorias.
- `referencias-ferramentas.md` (Ordem) e `ideias-para-depois.md` §2 e §3 atualizados; a ideia **Modo Jogo abre apps** entrou como §6.
- **KDE Connect arquivado** e **Wake-on-LAN arquivado** (e do suspenso só a parte 1) em `celular.md`, `celular-extras.md`, `celular-suspender.md`, `quadro.md` e `NOTCH2.md`; KDE Connect numerado como "parte 7" em todos.

**Ficou pendente ou incerto**
- **Decisão 9 (Tailscale no ThinkPad): decidida em 16/12** pelo Gustavo ("eu nem sempre vou estar com o tailscale ligado no thinkpad"): vale "só de vez em quando, pela chave do notch". As notas de "decisão pendente" foram trocadas por "decidido" na `retomada.md`, no `NOTCH2.md`, no `celular.md` e no `celular-suspender.md`.
- A §8 dizia "desmontar o `notch.tsx` (parte 4 de 4)" como feito; no `LOG.md` só existe a **parte 3 de 4**. Pelo plano `organizar-o-notch.md`, a parte 4 de 4 é o "Host parado mais leve", que também está feita (#12). Marquei os dois como feitos e anotei isso.
- Fase 6 do `PLAN.md`: só o botão do notch e o do celular existem. O atalho de teclado pelo PowerToys e a detecção automática do `cs2.exe` **não** estão no `LOG.md` nem no quadro; marquei "feito em parte" e não risquei nada.
- Não mexi em `LOG.md` e `CLAUDE.md` (regra do executor e pedido). A seção "Esperando você" do quadro e os "Pendentes do Linux/ThinkPad" do `NOTCH2.md` ainda têm texto antigo fora do que a faxina pediu.
- As decisões 2, 3, 4, 5, 8 e 10 da §9 (Chat/Foco/Alt+Tab, cartão Neko da Agora, Controle só por padrão, FPS pausado, espelho como padrão, Linux) **não viraram mudança de doc** nesta faxina: ficam para as fases que as aplicarem. As memórias fora do repo (`orquestracao-worktrees`, `orquestracao-papeis-modelos`) também não foram tocadas.
- "Doc única e `docs/` organizada" continua no fim da fila.
