# Acabamento final: energia pelo notch e retoques do dia a dia

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (20/12/2026, só leitura). Base: `main` em `304e805` (v0.6.0). Dois blocos: **Energia › Desligar pelo notch** (3 partes, prioridade) e **Acabamento › Retoques** (6 fases pequenas). **[V]** = conferido no código ou medido. **[S]** = suposição, a executora confere. Slots de prévia livres usados aqui: **120 a 128**. Perguntas no fim; sem resposta, vale a recomendação (regra da `retomada.md` §4).

Achados do planejador antes de começar:
1. **O "Suspender" de hoje provavelmente não faz nada no ThinkPad.** `powercfg /a` (só leitura) mostra só "S0 Ocioso com Baixo Consumo" (Modern Standby), Hibernar e Inicialização Rápida, sem S3. O `SetSuspendState` falha nesse tipo de máquina e o host descarta o retorno (`[void]` em `device.ps1` l. 84), então a falha passa calada [S: não testado]. Vale para o menu do ⊞ e para o celular.
2. **O `PowerMenu` está sem entrada** desde que o ⊞ saiu do dock (#54). Bloquear, Suspender, Reiniciar, Desligar e Sair existem no host e na interface, mas não abrem de lugar nenhum.
3. **A contagem de 15 s do celular já faz quase tudo** o que o desligar local precisa (`remote.ps1` l. 180-245 e `remote-power-card.tsx`). O plano estende essa contagem em vez de criar outra.

## 0. Pesquisa: como os melhores fazem
- **macOS (menu Apple):** Repouso, Reiniciar…, Desligar…, Bloquear Tela, Encerrar Sessão. As reticências avisam que vem um diálogo, e o diálogo é a confirmação: Cancelar e Desligar, desliga sozinho em 60 s. Option+clique pula o diálogo. Repouso e Bloquear não confirmam.
- **GNOME (Configurações rápidas):** ⏻ na linha de cima, ao lado de Configurações e Bloquear; abre Suspender, Reiniciar…, Desligar…, Sair. Reiniciar e Desligar com contagem de 60 s fixa. Suspender é na hora.
- **KDE Plasma:** tela de saída com Suspender, Hibernar, Reiniciar, Desligar e Sair, contagem de 30 s (a confirmação pode ser desligada).
- **Windows 11:** ⏻ no Iniciar com Suspender, Desligar e Reiniciar (Hibernar só se ligado). Nada confirma. Win+X tem "Desligar ou sair".
- **Launchers (PowerToys Run, Flow Launcher):** comandos de sistema com hibernar. No PowerToys a confirmação é opcional e vem desligada (`ConfirmSystemCommands`).
- **Notch do Mac (NotchNook, Alcove, boring.notch):** sem energia [S]. Não são referência para isto.
- **Segurar para confirmar** fica ruim no touchpad sem clique físico, no teclado e no celular. **Desfazer com contagem** (Mac, GNOME, KDE) protege do clique acidental sem clique extra. **Recomendação: um clique + contagem de 10 s no notch com "Cancelar" e "Agora".** Bloquear, Suspender e Hibernar são na hora.

## 1. Objetivo e o que fica de fora
**Objetivo:** desligar, reiniciar, sair, suspender, hibernar e bloquear a um ou dois cliques, de qualquer modo (Notch, Dock, Modo fino), sem desligar por acidente. O ⏻ que hoje fecha o notch deixa de parecer botão de desligar.

**Onde fica:**
1. **Menu rápido (botão direito):** o ⏻ vermelho "Fechar notch" (`quick-menu.tsx` l. 43 [V]) vira "Desligar e mais", neutro, e abre o cartão `PowerMenu` completo (energia, atalhos e notch).
2. **Painel aberto:** botão ⏻ no cabeçalho, depois da engrenagem (`panel-view.tsx` l. 160-186 [V]), como no GNOME. Abre um menu suspenso só com a energia.
3. **Busca `>`:** comandos novos, só com o prefixo (não aparecem nas sugestões sem `>`).
4. **"Fechar o notch"** vai para a última seção do menu de energia ("Notch", com "Reiniciar o notch") e pede dois cliques. Continua em Ajustes › Sobre.

**Fica de fora:** atalho de teclado (Win+X para o menu do notch), mudanças no celular e na API local (continuam 3 confirmações + 15 s, sem hibernar), agendar desligamento, desligar híbrido (fica o completo, `menu-do-iniciar.md` §8), mexer na aba Controle (decisão de 15/12: nada sai; o Bloquear de lá fica).

## 2. Ações e confirmação
| Ação | Rótulo | Como roda | Windows | Linux |
|---|---|---|---|---|
| `lock` | Bloquear | na hora | já existe [V] | já existe (`launch.js`) [V] |
| `sleep` | Suspender | na hora | S3: `SetSuspendState(Suspend)`; **Modern Standby: apagar a tela** (§3.1) | `systemctl suspend` [V] |
| `hibernate` | Hibernar | na hora, só com a capacidade `hibernate` | `SetSuspendState(Hibernate)` | `systemctl hibernate` |
| `restart` | Reiniciar… | contagem de 10 s | `shutdown /r /t 0` [V] | `systemctl reboot` [V] |
| `shutdown` | Desligar… | contagem de 10 s | `shutdown /s /t 0` [V] | `systemctl poweroff` [V] |
| `signout` | Sair da conta… (Linux: Sair da sessão…) | contagem de 10 s | `shutdown /l` [V] | `i3-msg exit` / `cinnamon-session-quit` [V] |
| `notchRestart` | Reiniciar o notch | na hora | `maintenance restart` [V] | idem |
| `notchQuit` | Fechar o notch | dois cliques (`useConfirm`, 4 s) | `quit` [V] | idem |

- **Cartão da contagem** (o `RemotePowerCard`, modo `remotePower`, que já vence tudo em `surface.ts` l. 90 [V]): "Desligando em 9 s". Linha de baixo: "Salve o que estiver aberto" (em Sair: "Os apps abertos vão fechar"). Botões **Agora** (secundário) e **Cancelar** (branco, principal). Pedido do celular não muda: "pedido pelo celular", 15 s e sem "Agora".
- **Sem a capacidade `powerCountdown`** (host antigo): Reiniciar, Desligar e Sair voltam aos dois cliques de hoje e mandam `launch` direto.
- **Bloqueios:** contagem local recusada sem interface ou em tela cheia, e cancelada se entrar em tela cheia. **No Modo Jogo é permitida.** O limite de 3 em 10 min continua só para o celular.

## 3. Contratos novos e mudados
### 3.1 Host do Windows
- **U→H `powerAsk { action: 'restart' | 'shutdown' | 'signout' }`:** começa a contagem com origem `notch` e `$LOCAL_POWER_S = 10`. Se já houver uma contagem, ignora e loga.
- **U→H `powerNow {}`:** executa já a contagem em andamento, só se a origem for `notch` (a do celular é ignorada).
- **U→H `remotePowerCancel`:** igual a hoje, cancela qualquer origem [V].
- **H→U `remotePower { action, until, origin: 'celular' | 'notch' }`:** `origin` passa a vir sempre que `action` não é nulo.
- **`launch.target`** ganha `hibernate` (recusado e logado sem a capacidade). `sleep` muda por dentro:
- **Suspender:** o host lê uma vez `GetPwrCapabilities` (powrprof, buffer `byte[76]`; offsets de `SYSTEM_POWER_CAPABILITIES`: `SystemS3` = 5, `SystemS4` = 6, `HiberFilePresent` = 8, `AoAc` = 20 **[S]: conferir no winnt.h antes de usar**).
  - Com `AoAc` e sem S3: `SendMessage(<hwnd do notch>, WM_SYSCOMMAND 0x0112, SC_MONITORPOWER 0xF170, 2)`, que apaga a tela e entra no Modern Standby [S]. Nunca `HWND_BROADCAST`, que pode travar.
  - Com S3: `SetSuspendState`. Se devolver falso, loga e cai no apagar a tela.
- **Log:** `Energia: S3=n S0=s S4=s` uma vez; `Energia: <ação> em 10 s (notch)`; `Energia: <ação> (notch)`; `… agora (notch)`; `… cancelada (<motivo>)`; `Energia: sleep pela tela apagada (Modern Standby)`.
- **Capacidades (§6 do CONTRATOS):** `powerCountdown` = `true` quando o `remote.ps1` carregou; `hibernate` = `SystemS4 && HiberFilePresent`. Linux: `powerCountdown` `true` (depois da parte 3); `hibernate` = logind `CanHibernate` == `'yes'` (`challenge` ou erro = `false`).

### 3.2 Interface e espelho
- `lib/remote.ts`: `powerAsk` e `powerNow` como **`drop`** (nunca saem do celular). O `ConvertTo-PhoneUiMessage` do host já descarta tipos fora da lista [S: conferir].
- Busca: ids `system.sleep`, `system.hibernate` (precisa de `hibernate`), `system.restart`, `system.shutdown`, `system.signout`, `notch.quit`, todos com `prefixOnly: true`. Muda a regra do CONTRATOS l. 99 ("a busca não tem os alvos de energia"). A API local continua sem eles.

## 4. Fases do Bloco 1
### Energia › Desligar pelo notch (parte 1 de 3): host do Windows (M, sem prévia)
- **Só desta fase:**
  - `notch2/host/device.ps1`: `hibernate` em `$POWER_ACTIONS` e `Get-PowerCommand`; `Get-PowerCaps` em `Notch2.Power` (acrescentar `GetPwrCapabilities` ao `Add-Type` existente, l. 21); `SLEEP_RUNNER` com o retorno conferido e o apagar a tela; `$script:SCREEN_OFF_RUNNER` e `HIBERNATE_RUNNER`, trocáveis nos testes.
  - `notch2/host/remote.ps1`: **estender no lugar.** `Start-RemotePower($action, $origin = 'celular')`: limite só para o celular, 10 s ou 15 s pela origem, Modo Jogo não bloqueia a origem notch, `origin` guardado e mandado. Mais `Invoke-PowerNow`.
  - `notch2/host/notch2.ps1`: rotear `powerAsk` e `powerNow` junto do `remotePowerCancel` (l. 337 [V]). Na l. 174 o Modo Jogo só cancela a contagem do celular; a tela cheia cancela as duas.
  - `notch2/host/capabilities.ps1`.
  - Testes: `testes/energia.test.ps1` (a l. 36 hoje exige "hibernate é desconhecida": inverter) e `testes/remoto.test.ps1`.
  - `CONTRATOS.md` §2.5 e §6.
- **Passos:** (1) `powercfg /a` (só leitura) na máquina da executora, anotado na entrega; (2) `Get-PowerCaps` comparado com essa saída (ThinkPad: AoAc=1, S3=0, S4=1, HiberFile=1 [V medido 20/12]); (3) runners e retorno do `SetSuspendState`; (4) origem na contagem, 10 s, Agora, Modo Jogo e tela cheia; (5) rotas; (6) capacidades; (7) testes; (8) CONTRATOS.
- **Testes:**
  - Nada de suspender, desligar ou apagar a tela de verdade: só gravadores no lugar dos runners.
  - `hibernate` sem a capacidade = falso e nenhum runner chamado.
  - Origem notch: 10 s, sem limite, `powerNow` executa uma vez, a contagem do celular não aceita `powerNow`, Modo Jogo não cancela, tela cheia cancela.
  - `pc.hibernate` pela API = `acao`.
  - Nenhum `shutdown.exe` no `Get-Process`.
  - A checagem de texto do `remoto.test.ps1` l. 312 continua passando.
  - Parser, todos os `*.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1`.
  - `Notch2.Power` compilado num `powershell.exe` separado **depois dos tipos do host**.

### Energia › Desligar pelo notch (parte 2 de 3): menus, cabeçalho, busca e cartão (M, interface, `PREVIEW_SLOT=120`)
- **Só desta fase:**
  - `ui/src/lib/power-menu.ts`: ids novos `hibernate`, `notchRestart`, `notchQuit`; `section: 'power' | 'tools' | 'notch'`; `run: 'now' | 'countdown' | 'twice'`; `needs?: 'hibernate'`; `powerItems(platform, { hibernate, countdown, sections })` (sem `countdown`, os itens de contagem viram `twice`); função pura `powerItemAction(item)` → `{ launch } | { ask } | { quit } | { reopen }`; `powerMenuHeight` com as seções.
  - `components/power-menu.tsx`: props `sections` e `caps`, cabeçalho "Desligar e mais", seção "Notch".
  - `quick-menu.tsx` e `quick-menu-card.tsx`: o ⏻ fica neutro e chama `onPower`.
  - `lib/menus.ts`: `{ kind: 'power'; x: number | null }` (`null` = centrado).
  - `lib/remote-power.ts`: `origin`; `remainingSeconds(until, now, max)`; subtítulo por origem e ação.
  - `hooks/use-remote-power.ts`: `origin` e `now()`.
  - `remote-power-card.tsx`: botão Agora só com origem notch.
  - `panel-view.tsx`: ⏻ no cabeçalho e menu suspenso com `sections: ['power']`, largura ~232, alinhado à direita; escondido com `useRemote()`.
  - `lib/launcher.ts` e `hooks/use-launcher-commands.ts`: comandos do §3.2 e o filtro `prefixOnly` nas sugestões sem `>`.
  - `lib/device.ts`: `hibernate` em `LaunchTarget`.
  - `lib/capabilities.ts`, `contracts/messages.ts`, `lib/remote.ts`.
  - Testes `tools/testes/power-menu.test.mjs`, `remote-power.test.mjs`, `menus.test.mjs`, `launcher.test.mjs`, `menu-rapido.test.mjs`.
  - Cena nova `tools/scenes/energia-notch.mjs`.
  - `CONTRATOS.md` §2.1 (`quit`) e a linha do relay (§2.11).
- **Compartilhado:** `components/notch.tsx` (cartão `powerMenu` aberto pelo menu rápido, l. 724-732 [V]; Agora no cartão da l. 786 [V]).
- **Passos:** (1) lib pura e testes; (2) `PowerMenu` com seções; (3) menu rápido → `menus.open({ kind: 'power', x: null })`; (4) cabeçalho; (5) cartão com origem e Agora; (6) busca; (7) remote e capacidades; (8) CONTRATOS.
- **Testes:** `tsc`, `lint`, `node --test` dos arquivos acima; sem `powerCountdown` os itens de contagem voltam a `twice` e mandam `launch`; Hibernar some sem a capacidade; sem `>`, "desl" não sugere Desligar; `powerAsk` e `powerNow` como `drop`; cena (slot 120): menu rápido, menu de energia em Notch, Dock M e G e Modo fino, menu suspenso do cabeçalho, contagem notch (Agora + Cancelar) e celular (só Cancelar), "Fechar o notch?" armado, temas Padrão e Floresta.

### Energia › Desligar pelo notch (parte 3 de 3): Linux (P)
- **Só desta fase:**
  - `notch2/linux/power.js` (novo): `createPowerCountdown({ send, launch, log, now, setTimer })` com `ask`, `now`, `cancel` e o cancelamento na tela cheia e ao fechar.
  - `launch.js`: `hibernate`.
  - `capabilities.js`: parâmetro `canHibernate`.
  - `main.js`: rotas, e `CanHibernate` no logind (`dbus.js`, barramento do sistema, 2 s de tempo máximo) antes de mandar `capabilities`.
  - `testes/energia.test.js` (novo).
  - `CONTRATOS.md` §8.
- **Testes:** `node --test` em `notch2/linux` com relógio, launcher e barramento falsos: `CanHibernate` com `yes`, `challenge` e erro.

## 5. Bloco 2: Acabamento › Retoques (no máximo 6)
| # | Fase | Tam. | Por quê | Referência |
|---|---|---|---|---|
| A1 | Dock › Retorno ao abrir um app | P, interface | Clicar num fixado fechado não mostra nada até a janela abrir; Steam e Discord levam segundos. Não há estado "abrindo" no dock [V: `dockIndicator`] | ícone que pula no Dock do Mac; ícone "carregando" da barra do Windows 11 |
| A2 | Notch fechado › Uso e limite num chip só | P, interface | Dois chips para o mesmo assunto (pente-fino §2 #7) | Dynamic Island: um assunto, uma atividade |
| A3 | Avisos › Discreto em chamada | P, interface | Em chamada ou compartilhando a tela, o notch mostra prompt, diff e comando do Claude e toca som | macOS esconde notificações ao compartilhar a tela; Não incomodar automático do Windows 11 ao duplicar a tela |
| A4 | Busca › Os apps que você mais abre primeiro | P, interface | A busca só olha o texto (`score`), sem histórico [V] | Raycast e Flow Launcher (contagem de escolhas) |
| A5 | Notch fechado › Bateria fora da tomada | P, host + interface | No Modo Notch não há bateria à vista (o dock tem [V]); no ThinkPad, com a barra do Windows escondida, ela some | aviso de bateria da Dynamic Island; barra de menus do Mac |
| A6 | Ajustes › Sobre › Atualizar num botão só | P, interface | "Recompilar e reabrir" e "Puxar do GitHub" fazem quase o mesmo (pente-fino §2 #15) | "Reiniciar para atualizar" do VS Code |

- **A1:** `lib/dock.ts` (puras `startLaunch` e `settleLaunch`, `LAUNCH_TIMEOUT_MS = 12000`; só arma com o app sem janelas), `hooks/use-dock.ts`, `components/dock-bar.tsx` (`DockSlot` com `launching`), `index.css` (2 pulinhos de ~700 ms, `animation-iteration-count: 2`, nada em loop, `prefers-reduced-motion` sem animação; depois, ponto apagado até a janela aparecer ou o prazo acabar), teste `dock-abrindo.test.mjs`, cena slot 121. Contrato: nenhum.
- **A2:** `usage-chip.tsx` (prop `limit`: ampulheta + "volta 17h" em rosa), `closed-pill.tsx` (o chip "Limite" separado só aparece se o de uso estiver escondido), `settings-closed.tsx` (texto da linha), `settings-index.ts`, função pura numa lib e teste, cena slot 122. Config: nada muda (a chave `limit` fica; sem migração).
- **A3:** "Em chamada" = algum app que não é o notch usando o microfone ou a câmera (`usePrivacy`; fora o teste de microfone do notch). Sempre ligado, sem ajuste novo. Arquivos: `lib/surface.ts` (`inCall` aplica o `quiet()`, l. 78 [V]), `notch.tsx` (não manda `sound` `done` nem `attention`, l. 176 e 437 [V]), `peeks.tsx` (`PermissionPeek` e pergunta com `discreet`: ferramenta e projeto, sem o comando nem o diff), testes `surface.test.mjs`, cena slot 123. [S] conferir se o `privacy` chega no Modo Notch (`$script:sysIconsOn`, `system-icons.ps1` l. 226); se não, a interface assina, sem mexer no host.
- **A4:** `lib/launch-history.ts` (novo; `localStorage` `notch.launchHistory.v1`, até 200 `{ id, n, last }`, só AppID; não roda com `useRemote()`), `lib/apps.ts` e `lib/launcher.ts` (o uso **só desempata dentro da mesma nota de texto**, nunca põe na frente um app que casa pior), registro ao abrir em `apps-tab.tsx` e `launcher-results.tsx`, teste `busca-frequentes.test.mjs`, cena slot 124.
- **A5:** contrato novo H→U `miniPower { pct, plugged, charging }`, só com bateria (pct ≤ 100), a cada 30 s enquanto `fechado.bateria` estiver ligado. Host: `device.ps1` (junto do `Send-MiniSystem`, l. 342 [V]), `settings.ps1` (`$CLOSED_UI`, l. 12 [V]: `bateria = 'battery'`; liga e desliga o timer), `notch2.ps1` (para o timer ao fechar, l. 396). Interface: `lib/settings.ts` (`closed.battery: true`), `closed-pill.tsx` (chip só fora da tomada, vermelho ≤ 20%, nunca no Dock com o status ligado), `settings-closed.tsx`, `settings-index.ts`, `messages.ts`, `lib/remote.ts` (`skip`). CONTRATOS §2.5 e §5. Testes do host com leitor falso, cena slot 125. Linux: não manda, então o chip não aparece.
- **A6: entra na parte 7 do instalador** (`docs/planos/instalador.md`, IN7 "Atualizar pelo notch"), que é dona dos mesmos arquivos (`settings-about.tsx`, `lib/about.ts`, `maintenance.ps1`). Decidido pela orquestradora em 20/12; a IN7 cobre o botão único com o caminho do clone. Texto original: `settings-about.tsx` e `lib/about.ts` (pura `updatePlan`: repositório limpo e com upstream → `pullUpdate`; com mudanças locais → `update` com o aviso "só recompila: há mudanças locais"; sem git → texto de como atualizar pelo pacote), `settings-index.ts` (os ids `about.update` e `about.pull` viram um só), teste, cena slot 126. O host não muda (`maintenance.ps1` já tem os dois caminhos [V]).

## 6. Paralelo e ordem de junção
- **Onda 1 (paralelo):** Energia parte 1 (única que toca `notch2/host`), parte 3 (Linux), parte 2, A1, A2, A3 e A6.
- **Ordem de junção da onda 1:** (1) parte 1; (2) **parte 3 antes da parte 2** (chave ausente vale "sim", e sem a parte 3 o Linux mostraria a contagem sem saber fazê-la); (3) parte 2; (4) A1, A2, A6 e A3.
- **Conflitos esperados (manter os dois lados):** `notch.tsx` (parte 2 e A3), `CONTRATOS.md` (cada fase tem a sua seção), `messages.ts`, `lib/remote.ts`.
- **Onda 2:** A4 (depois da parte 2, por causa do `launcher.ts`) ∥ A5 (host, depois da parte 1 e da A2, por causa do `device.ps1` e do `closed-pill.tsx`).

## 7. Roteiro no notch real (orquestradora, numa rodada só)
1. **Botão direito:** o ⏻ abre "Desligar e mais", no Notch, no Dock e no Modo fino. Bloquear funciona. "Fechar o notch" pede dois cliques.
2. **Reiniciar…:** a contagem aparece, o mouse sai e o cartão fica, Cancelar. Repetir com Desligar… e Sair da conta…: Cancelar.
3. **Tela cheia** (vídeo) durante a contagem: cancela sozinha. Modo Jogo ligado: a contagem anda.
4. **Cabeçalho do painel:** o ⏻ abre o menu suspenso, com o painel aberto.
5. **Busca:** `> desl` + Enter mostra a contagem, Cancelar. Sem `>`, "desl" não oferece Desligar.
6. **Celular:** Desligar pelo celular continua com 15 s, "pedido pelo celular" e sem Agora.
7. **ThinkPad:** Suspender apaga a tela. No Visualizador de Eventos, Kernel-Power 506 (entrou no Modern Standby). O `notch2.log` tem `S3=n`.
8. **Gustavo, no fim:** Hibernar (Kernel-Power 42 com S4) e um Reiniciar com **Agora**.
9. **Linux (amigo):** menu, contagem, Hibernar só se o logind deixar.
10. **A1 a A6:** fixado fechado pula duas vezes e fica com o ponto apagado até abrir; limite acabado mostra a ampulheta dentro do chip de uso; numa chamada do Meet, sem "terminou", sem som e pedido sem o comando; um app aberto várias vezes sobe na busca; no ThinkPad fora da tomada aparece o chip de bateria; Sobre com um botão "Atualizar".

## 8. Riscos
- **Suspender no Modern Standby pelo apagar a tela** [S]: pode acordar com o mouse ou só apagar o monitor. O passo 7 do roteiro decide. Se falhar, "Suspender" só onde há S3 e Hibernar no lugar.
- **Offsets da estrutura** [S]: valor errado mostra ou esconde Hibernar errado. O teste compara com o `powercfg /a`.
- **Fechar o notch fica mais fundo** (antes 2 cliques, agora 4). É raro e continua em Sobre.
- **Contagem que roda sozinha:** se ninguém olhar, desliga em 10 s (como Mac, GNOME e KDE). Cancelar é o botão principal. Apps com documento aberto ainda podem segurar o desligar (sem `/f`).
- **Espelho do celular:** o ⏻ do cabeçalho some com `useRemote()`, e `powerAsk` e `powerNow` são `drop` (os testes cobrem).
- **Sonnet:** a parte 1 mexe no host, em contrato e em P/Invoke. Se travar duas vezes, reabrir com Opus alto (regra do `CLAUDE.md`).

## 9. Perguntas ao Gustavo
1. **Contagem de 10 s com "Agora" e "Cancelar"** em Reiniciar, Desligar e Sair, e Bloquear, Suspender e Hibernar na hora? *Recomendo sim.*
2. **O ⏻ do menu rápido vira o menu de energia** e "Fechar o notch" vai para dentro dele, com dois cliques? *Recomendo sim.*
3. **Hibernar no menu** quando o PC tiver? *Recomendo sim, logo depois de Suspender.*
4. **Discreto em chamada sempre ligado, sem opção?** *Recomendo sim; a opção entra só se fizer falta.*
5. **Bloco 2:** fazer as 6, na ordem do §6? *Recomendo sim.* Brilho do monitor externo e limite de carga da Avell continuam no quadro, fora deste plano.

## Fontes
- [SetSuspendState (Microsoft Learn)](https://learn.microsoft.com/en-us/windows/win32/api/powrprof/nf-powrprof-setsuspendstate)
- [System power states (Microsoft Learn)](https://learn.microsoft.com/en-us/windows/win32/Power/system-power-states)
- [Modern standby e desligar a tela (OSR)](https://community.osr.com/discussion/comment/304430)
- [GNOME: contagem de 60 s do desligar](https://discourse.gnome.org/t/how-to-reduce-system-shutdown-count-down-time/28589)
- [KDE: contagem de 30 s da saída](https://discuss.kde.org/t/change-the-30-second-timeout-for-shutdown-reboot-and-log-off/1502)
- [PowerToys Run, comandos de sistema](https://microsoft.github.io/PowerToys/modules/launcher/plugins/system/)
