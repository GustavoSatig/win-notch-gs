# Retomada do Notch (12/12/2026)

> Ponto de retomada para **qualquer orquestrador** (o do ThinkPad ou o do Avell) continuar sem a conversa de 11 e 12/12. Escrito na sessão `Hub - notch #37`. Quadro vivo: `docs/quadro.md`. Histórico: `LOG.md`. Roteiro: `NOTCH2.md`. Regras: `CLAUDE.md`.
> Ao assumir: leia `CLAUDE.md`, este arquivo, `docs/quadro.md` e rode `git log --oneline -20` para ver o que já entrou.

## 1. Estado da main (até `00135c2`)
Tudo abaixo está **juntado e commitado** na `main`, mas **nenhuma parte do celular foi testada num Android de verdade além das que dizem "teste real"**. Testes automáticos (interface 601, celular 129, Linux 161, host) passam.

**Celular** (PWA do notch pelo Tailscale; plano `docs/planos/celular.md`)
- Celular › Ponte e pareamento por QR (parte 1 de 7) ✅ teste real no Avell.
- Celular › Claude no celular com aviso (parte 2 de 7) ✅ teste real no Avell. Depois: avisos com o nome do PC, Permitir/Negar na notificação e nomes em português (`e3f74e0`).
- Celular › Painel de todos os notes (parte 3 de 7).
- Celular › Controlar o PC (parte 4 de 7): mídia, som, Modo Jogo, energia, Avell, bloquear.
- Celular › Apps e energia (parte 5 de 7): abrir, fechar e forçar apps; suspender, reiniciar, desligar e sair com 3 confirmações e contagem de 15 s no notch.
- Celular › Ver a tela do PC (parte 6 de 7): só ver, aviso no notch com Parar, sessão de 5 min, nada gravado.
- Celular › Controlar a tela do PC (parte 7 de 7, junto com o KDE Connect, que continua pendente): pinça, clique, rolagem e teclado; Esc e mouse do PC cortam.
- Celular › Abrir com o note desligado: app guardado no celular e último estado visto de cada note.
- Celular › Nunca perder os notes do painel: "Levar o painel para outro endereço", aviso antes de perder e volume do ThinkPad.
- Celular › O notch inteiro no celular (parte 1 de 4): o que o Claude está fazendo (atividade), app em abas e espelho do notch (ajuste desligado por padrão).

**Outras frentes**
- Conexões › Ligar e desligar o Tailscale pelo notch (chave na aba Note e nos Ajustes; no celular só "Desconectar este note").
- Conexões › Comandos de fora (API local por arquivo), Dock › Recentes no menu dos apps, Claude › Uso por conta, Configurações rápidas › Botões que faltam, Parear Bluetooth, Busca › Arquivos, Ícones do sistema.
- Acabamento › Desmontar o notch.tsx (parte 3 de 4).
- Planos escritos e ainda sem código: área de transferência, mandar link e arquivo, atalhos, Wake-on-LAN, visão de tarefas, Alt+Tab, touchpad e segundo monitor (`celular-extras.md`); notch inteiro e Modo fino (`celular-notch-inteiro.md`).

## 2. O que está rodando agora (sessões executoras)
Cinco sessões abertas em **paralelo** (o Gustavo pediu para aproveitar o limite). Plano: `docs/planos/celular-extras.md`. Cada uma foi aberta no worktree próprio, **sem commit**; a orquestradora junta **uma por vez**. Quem retomar confere no `git log` quais já entraram e usa `mcp__ccd_session_mgmt__list_sessions` para ver as que ainda trabalham.

| Sessão | Frente › Fase | Código no plano |
| :--- | :--- | :--- |
| #32 | Celular › Área de transferência entre o PC e o celular | AT |
| #33 | Celular › Mandar link e arquivo (parte 1 de 2): do celular para o PC | EV1 |
| #34 | Janelas › Visão de tarefas do notch (parte 1 de 2) | JV1 |
| #35 | Celular › Atalhos | AS |
| #36 | Celular › Touchpad e teclado | TP |

- Todas mexem em `phone/server.js` e/ou no host: **esperar conflito** na junção e resolver mantendo os dois lados (§6).
- Slots de preview do plano: AT 84, EV1 85, AS 87, JV1 89, TP 91 (EV2 86, WL2 88, JV2 90 ainda livres).
- Sessão `#37` = esta documentação.

## 3. O que vem depois, em ordem
Uma por vez; **só abrir a que o Gustavo pedir na hora** (regra do `CLAUDE.md`).
1. **Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular** (EV2).
2. **Janelas › Alt+Tab do notch (parte 2 de 2)** (JV2).
3. **Celular › O notch inteiro no celular (parte 2 de 4): aba Note, som e aparelhos** (NI2).
4. **Notch › Modo fino** (MF): repouso vira uma linha; push "Claude terminou" só nesse modo.
5. **Celular › O notch inteiro no celular (parte 3 de 4): Claude, Fila, Apps e Tela** (NI3).
6. **Celular › O notch inteiro no celular (parte 4 de 4): Ajustes pelo celular** (NI4).
7. **Celular › KDE Connect junto do notch** (parte 7): **só no Avell**, começa por um teste de ~5 min (`docs/referencias-ferramentas.md`).
8. **Celular › Acordar o Avell** (Wake-on-LAN): **WL1** é teste sem código, **em casa, no cabo, com o Gustavo** (admin avisado um comando por vez, `Checkpoint-Computer` antes, tudo no `LOG.md`); **WL2** (botão "Acordar") só se a WL1 acordar o PC.
9. **Segundo monitor (celular como tela extra): recomendação = não fazer.** Se o Gustavo quiser, **spacedesk** (`Datronicsoft.SpacedeskDriver.Server`) só no Avell, com o ok dele; ver a tela + touchpad já cobrem "olhar e mexer de longe" (`celular-extras.md`, seção SM).

Ordem de plano: NI1 → NI2 → MF → NI3 → NI4 (todas tocam `host/phone-mirror.ps1` ou `phone/server.js`, uma por vez). Ordem recomendada das extras: AT → EV1 → JV1 → EV2 → AS → TP → JV2.

## 4. Decisões do Gustavo (e o motivo)
- **Sem APK: fica a PWA.** Instala pela tela inicial, atualiza com o PC e não exige assinatura (Smart App Control) nem loja.
- **Sem perguntas: assumir a recomendação e seguir.** Ele sai e volta; pergunta parada trava o trabalho. Registrar a premissa no plano. (Só perguntar o que nenhum doc resolve e que seja dele de verdade.)
- **A parada nos 85% de uso foi removida.** Antes a orquestradora parava de abrir sessões com a cota em 85%; ele quer aproveitar o limite todo.
- **Executoras em paralelo quando ele pede para aproveitar o limite** (como as #32 a #36). Sem esse pedido, vale a regra antiga: o que toca `notch2\host` roda uma por vez.
- **Tailscale no ThinkPad só de vez em quando**, ligado pela chave do notch com `--accept-dns=false`, **sem exit node e sem subnet**. Motivo: não quebrar o DNS e a VPN da empresa. Política da empresa e conflito da faixa 100.64.0.0/10 com a VPN ficam por conta dele. Sem Funnel nem túnel.
- **Ver a tela e controlar a tela têm ajustes próprios, desligados por padrão** (Ajustes › Celular › "Deixar o celular ver a tela" / "controlar a tela"). Controlar só vale com ver. Motivo: é o recurso mais sensível; deve ser uma escolha clara por PC.
- **O espelho do notch ("Notch inteiro no celular") nasce desligado.** Ele leva prompts, resumos e diffs do Claude ao celular; no ThinkPad isso manda sessões da empresa ao celular pessoal (o dado `work` nunca vai).
- **O notch substitui o Windows:** nunca resolver mandando para a UI do Windows; trazer a função para o notch.
- **Fases com nome em português simples** (Frente › Fase (parte X de Y)); códigos só dentro dos planos.

## 5. Regras de segurança em vigor
**Do `CLAUDE.md`:** Smart App Control continua ligado (só código assinado ou compilado em memória); não desinstalar nada sem perguntar; tudo reversível (`Checkpoint-Computer`, registro no `LOG.md`); instalar só via `winget install --id <id> -e`; **nunca liberar porta de entrada no perfil Public**; admin avisado, um bloco por vez; performance de jogo e rede de jogo só em casa, no cabo.

**Do celular:**
- **Token e código de pareamento nunca em chat, log ou arquivo versionado.** O código vai no fragmento da URL (`#parear=`), o token só no celular e a ponte guarda o SHA-256. Testes têm "sentinela" que falha se aparecer no log.
- **Nada de Funnel, túnel (cloudflared/ngrok) nem porta local aberta.** O celular chega só pelo `tailscale serve` (HTTPS, só a tailnet) e a ponte escuta só em `127.0.0.1:47630`.
- **Toda rota `/api`:** Host → Origin → dono do Tailscale → Bearer. Sem dono identificado, API fechada.
- **Anti-cheat:** com FACEIT AC, Gamers Club AC (`GCAC`, `EMAC`) ou outro rodando, Modo Jogo ou tela cheia, o notch **não abre handle em outro processo** e recusa listar/fechar apps, ver e controlar a tela, desligar e mandar teclas. Cs2 e launchers de jogo nunca aparecem nem fecham.
- **Texto digitado nunca em log** (nem teclado remoto, nem área de transferência, nem endereço, nome de arquivo, MAC ou título de janela). Log só tem eventos e códigos.
- **Push nunca leva conteúdo:** só `{ t, n, p }` (tipo, número, projeto ≤ 40 caracteres).
- Ponte ↔ host **só por arquivos**, em pastas com ACL conferida (`Test-ApiFolders`).
- Energia (desligar etc.): 3 confirmações no celular + contagem de 15 s com Cancelar no notch + limite de 3 em 10 min.
- Aprovar pedido do Claude pelo celular continua por `POST /api/claude/answer`; o espelho recusa `permission`.

## 6. Para o Gustavo fazer no Avell
O Avell ficou para trás: roda a UI velha de todos os cards até atualizar (veja §7).
1. Atualizar e compilar:
   ```powershell
   git pull
   cd notch2\ui; npm ci; npm run build
   ```
   e **reabrir o Notch** (Menu Iniciar › "Notch", que roda com `-Reabrir`).
2. **Religar a API local**, se preciso (Ajustes › Sobre › "API local (scripts e atalhos)", desligada por padrão; as ações novas do celular, como `apps.*` e `pc.*`, passam por ela).
3. **Parear de novo pelo QR** (Ajustes › Celular › Conectar celular), ou usar **Painel › Levar o painel para outro endereço** no app antigo do celular (vale 10 min).
4. **Ligar os ajustes da tela**, se quiser: "Deixar o celular ver a tela" e "controlar a tela". E "Notch inteiro no celular", se quiser o espelho.
5. **Testes reais no Android:** notificação com Permitir/Negar, apps e energia (sem desligar de verdade na primeira vez), ver e controlar a tela (pinça, clique, teclado), abrir o app com o note desligado, levar o painel para outro endereço, espelho do notch. Roteiros: no fim de cada fase em `celular*.md`.
6. No Avell ainda: teste do KDE Connect (~5 min), WL1 (em casa, no cabo) e Modo Jogo/FPS numa partida de CS2.

## 7. O porquê de coisas não óbvias
- **A PWA é servida pela origem onde foi instalada.** Se o app do celular foi instalado pelo endereço do Avell, ele roda a UI que o **Avell** serve. Avell desatualizado = UI velha em **todos** os cards (inclusive os do ThinkPad). Atualizar o PC de origem é o que atualiza o app. O service worker troca a cópia na abertura seguinte com rede.
- **Os tokens ficam por origem** (`localStorage` e IndexedDB). Abrir o painel por outro endereço = outra origem = sem notes. Desinstalar o app ou limpar dados apaga os pareamentos. Por isso existe "Levar o painel para outro endereço" e o aviso antes de remover o último note.
- **O app não deixa abrir sessão num turno que não começou com mensagem do Gustavo** (`start_session` é recusado em turno disparado por outra sessão ou evento): nesse caso, **propor** (card) e esperar ele; ou ele mesmo pede e aí abre "user_asked". Sessão que a orquestradora abre sem pedido dele não sobe.
- **Executora Sonnet precisa de esforço xhigh**, e o esforço novo só vale no turno seguinte: por isso o ritual (§8).
- **O hook de permissão não pode usar o estado da sessão** para saber se foi respondido (o `PreToolUse` async grava "trabalhando" depois); usa o marcador `claude\<sessao>.passo`.
- **Volume "—" no ThinkPad** era `new` de uma classe COM duplicada; o certo é criar pelo CLSID. [S] confirmar no notch real do ThinkPad.
- **Fim de linha:** o repo é LF; o Avell converte (`autocrlf=true`) e o ThinkPad não. Edit tool, nunca troca por script; confira com `git ls-files --eol`.

## 8. Como a orquestradora trabalha
**Abrir uma executora (o app não deixa o esforço mudar no mesmo turno):**
1. `start_session` com o `model` da máquina (`claude-sonnet-5-5` neste repo), nome `Hub - notch #N` e o pedido **"responda só aguardando"**.
2. `set_session_effort` para **xhigh**.
3. Mandar **"comece"** com o pedido curto: seção do plano (`docs/planos/<x>.md` §N) + `.claude/agents/executor.md`. Sem recontar o plano.
- A orquestradora diz no chat e no `NOTCH2.md` qual fase cada #N pegou. Executora que trava duas vezes na mesma fase ou cai no filtro de segurança: reabrir a fase com Opus, esforço alto.

**Junção (uma sessão por vez):**
1. No worktree da executora: `git add -A && git diff --cached --binary > x.patch`; na main: `git apply -3 x.patch`.
2. **Conflitos: manter os dois lados.** Os mais comuns: `CONTRATOS.md`, `phone/server.js`, `phone/actions.js`, `settings-phone.tsx`, `settings-extra.ps1`, `host/notch2.ps1`, `host/api.ps1`, `messages.ts`, `files.ts` e as cenas de preview que esperam "três chaves" (viram quatro). Cena de preview que depende de ordem de abas pede a lista de apps antes.
3. Ler o `git diff --stat`, os testes e a entrega; abrir só os trechos de risco (host, C#, contratos).
4. **Testes completos:** em `notch2/ui`: `npm run build` (já roda `tsc --noEmit` e gera a PWA), `npm run lint`, os `node --test` de `tools/testes`, `npm run test:hooks`; ponte: `npm run test:phone`; Linux: `node --test` em `notch2/linux`; host: parser dos `.ps1`, `*.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1`.
5. **Prévias** com `PREVIEW_SLOT=<n>` (cada fase tem o dela no plano; conferir se outra sessão não usou o mesmo) e `NOTCH_DIST` próprio: tem de dar "sem ERRADO".
6. Atualizar `LOG.md` (o que mudou e como desfazer), `NOTCH2.md`, `docs/quadro.md`, `CONTRATOS.md` se a executora não o fez.
7. **Commit local, um por fase** (autor local do repo; ver `CLAUDE.md`), **push** (no ThinkPad: `origin` = `git@github-pessoal:GustavoSatig/win-notch-gs.git`).
8. **Arquivar a sessão executora juntada na hora, sempre.**
9. **Reabrir o notch** (`-Reabrir`) e pedir o teste ao Gustavo; testes no notch real se juntam em rodadas.
- Executoras trabalham em **modo leve** (sem `npm ci`, build e preview no worktree; `node_modules` por junção, apagada antes da entrega).
- Nunca começar fase que o Gustavo não pediu agora.
