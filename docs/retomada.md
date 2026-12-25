# Retomada do Notch

> Ponto de retomada para qualquer orquestrador (o do ThinkPad ou o do Avell) continuar sem a conversa dos últimos dias. Decisões, regras de segurança, o porquê das coisas não óbvias e como a orquestradora trabalha. O que falta está em `docs/quadro.md`, o que já existe em `docs/feito.md`. O texto anterior inteiro está em [`historico/retomada-dez-2026.md`](historico/retomada-dez-2026.md).
> Ao assumir: leia `CLAUDE.md`, este arquivo, `docs/quadro.md` e rode `git log --oneline -20` para ver o que já entrou.

## 1. Estado da main
O que já entrou está em [`feito.md`](feito.md) e o que está aberto em [`quadro.md`](quadro.md).

## 2. O que está rodando agora (sessões)
Ver [`quadro.md`](quadro.md) › "Fazendo agora".

## 3. O que vem depois
Ver [`quadro.md`](quadro.md) › "Próximas" e "Travado".

## 4. Decisões do Gustavo (e o motivo)
- **Sem APK: fica a PWA.** Instala pela tela inicial, atualiza com o PC e não exige assinatura (Smart App Control) nem loja.
- **Sem perguntas: assumir a recomendação e seguir.** Ele sai e volta; pergunta parada trava o trabalho. Registrar a premissa no plano. (Só perguntar o que nenhum doc resolve e que seja dele de verdade.)
- **A parada nos 85% de uso foi removida.** Ele quer aproveitar o limite todo.
- **Executoras em paralelo quando ele pede para aproveitar o limite.** Sem esse pedido, o que toca `notch2\host` roda uma por vez.
- **Nada sai da tela por enquanto (15/12):** Modo avião, Projetar, Captura e Gerenciador ficam; a disposição e o app de cada botão ficam para a Central configurável.
- **Pente fino aceito (16/12):** ele aceitou as recomendações da §9 do `docs/planos/pente-fino.md` (rodada de testes e faxina antes de VPNs e Central configurável; Modo Jogo abre apps e brilho do monitor externo entram na fila; FPS fica pausado com o anti-cheat aberto; etc.).
- **KDE Connect e Wake-on-LAN arquivados (16/12):** a PWA cobre o que ele queria e o note vive na tomada.
- **Tailscale no ThinkPad (decidido em 16/12):** só de vez em quando, ligado pelo Gustavo pela chave do notch (ele disse que nem sempre vai estar ligado lá), com `--accept-dns=false`, sem exit node e sem subnet (motivo: não quebrar o DNS e a VPN da empresa). O `celular.md` e o `celular-suspender.md` foram alinhados a isso. Política da empresa e conflito da faixa 100.64.0.0/10 com a VPN ficam por conta dele. Sem Funnel nem túnel.
- **Ver a tela e controlar a tela têm ajustes próprios, desligados por padrão** (Ajustes › Celular). Controlar só vale com ver. É o recurso mais sensível; deve ser uma escolha clara por PC.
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

## 6. Para o Gustavo fazer
Ver [`quadro.md`](quadro.md) › "Esperando você" e "Travado".

## 7. O porquê de coisas não óbvias
- **A PWA é servida pela origem onde foi instalada.** Se o app do celular foi instalado pelo endereço do Avell, ele roda a UI que o **Avell** serve. Avell desatualizado = UI velha em **todos** os cards (inclusive os do ThinkPad). Atualizar o PC de origem é o que atualiza o app. O service worker troca a cópia na abertura seguinte com rede.
- **Os tokens ficam por origem** (`localStorage` e IndexedDB). Abrir o painel por outro endereço = outra origem = sem notes. Desinstalar o app ou limpar dados apaga os pareamentos. Por isso existe "Levar o painel para outro endereço" e o aviso antes de remover o último note.
- **O app não deixa abrir sessão num turno que não começou com mensagem do Gustavo** (`start_session` é recusado em turno disparado por outra sessão ou evento): nesse caso, **propor** (card) e esperar ele; ou ele mesmo pede e aí abre "user_asked". Sessão que a orquestradora abre sem pedido dele não sobe.
- **Executora Sonnet roda em esforço alto (high, desde 21/12; antes xhigh)**, e o esforço novo só vale no turno seguinte: por isso o ritual (§8).
- **O hook de permissão não pode usar o estado da sessão** para saber se foi respondido (o `PreToolUse` async grava "trabalhando" depois); usa o marcador `claude\<sessao>.passo`.
- **Volume "—" no ThinkPad** era `new` de uma classe COM duplicada; o certo é criar pelo CLSID. [S] confirmar no notch real do ThinkPad.
- **Fim de linha:** o repo é LF; o Avell converte (`autocrlf=true`) e o ThinkPad não. Edit tool, nunca troca por script; confira com `git ls-files --eol`.

## 8. Como a orquestradora trabalha
**Abrir uma executora (o app não deixa o esforço mudar no mesmo turno):**
1. `start_session` com o `model` da máquina (`claude-sonnet-5-5` neste repo), nome `Hub - notch #N` e o pedido **"responda só aguardando"**.
2. `set_session_effort` para **high** (desde 21/12).
3. Mandar **"comece"** com o pedido curto: seção do plano (`docs/planos/<x>.md` §N) + `.claude/agents/executor.md`. Sem recontar o plano.
- A orquestradora diz no chat e no `docs/quadro.md` qual fase cada #N pegou. Executora que trava duas vezes na mesma fase ou cai no filtro de segurança: reabrir a fase com Opus, esforço alto.

**Junção (uma sessão por vez):**
1. No worktree da executora: `git add -A && git diff --cached --binary > x.patch`; na main: `git apply -3 x.patch`.
2. **Conflitos: manter os dois lados.** Os mais comuns: `CONTRATOS.md`, `phone/server.js`, `phone/actions.js`, `settings-phone.tsx`, `settings-extra.ps1`, `host/notch2.ps1`, `host/api.ps1`, `messages.ts`, `files.ts` e as cenas de preview que esperam "três chaves" (viram quatro). Cena de preview que depende de ordem de abas pede a lista de apps antes.
3. Ler o `git diff --stat`, os testes e a entrega; abrir só os trechos de risco (host, C#, contratos).
4. **Testes completos:** em `notch2/ui`: `npm run build` (já roda `tsc --noEmit` e gera a PWA), `npm run lint`, os `node --test` de `tools/testes`, `npm run test:hooks`; ponte: `npm run test:phone`; Linux: `node --test` em `notch2/linux`; host: parser dos `.ps1`, `*.test.ps1`, `host-lint.ps1`, `cs-bundle.test.ps1`.
5. **Prévias** com `PREVIEW_SLOT=<n>` (cada fase tem o dela no plano; conferir se outra sessão não usou o mesmo) e `NOTCH_DIST` próprio: tem de dar "sem ERRADO".
6. **Quatro registros junto com a fase** (no commit dela ou num de docs logo em seguida, que já leva o código do primeiro): (1) entrada no `LOG.md` (o que mudou e como desfazer); (2) tirar a linha do `docs/quadro.md` e pôr em `docs/feito.md` (o que só o Gustavo testa vai para "Esperando você"); (3) atualizar a linha **Estado** do plano; (4) se quem usa percebe a mudança, item em `notch2/ui/src/data/novidades.json`. E `CONTRATOS.md`, se a executora não o fez.
7. **Commit local, um por fase** (autor local do repo; ver `CLAUDE.md`), **push** (no ThinkPad: `origin` = `git@github-pessoal:GustavoSatig/win-notch-gs.git`).
8. **Arquivar a sessão executora juntada na hora, sempre, e apagar o worktree dela** (`discard_kept_worktree`: o arquivamento guarda o worktree por 30 dias quando há mudança não commitada, que é o caso de toda executora).
9. **Reabrir o notch** (`-Reabrir`) e pedir o teste ao Gustavo; testes no notch real se juntam em rodadas.
- Executoras trabalham em **modo leve** (sem `npm ci`, build e preview no worktree; `node_modules` por junção, apagada antes da entrega).
- Nunca começar fase que o Gustavo não pediu agora.
