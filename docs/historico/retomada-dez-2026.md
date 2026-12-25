> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

# Retomada do Notch (16/12/2026, com os resumos de 22/12 e 20/12 logo abaixo)

> **22/12/2026 (ThinkPad): leia isto primeiro.** Depois da `v0.8.0` (Celular › Conexão e app, 7 partes, e Desempenho, 6 partes), entraram na main na noite de 21/12: Conexões › VPNs partes 2, 3, 5 e 6 de 6 (#92 a #95), Tela › Brilho do monitor externo parte 1 de 3 (#96), Celular › Ajustes pelo celular partes 1 e 2 de 2 (#97, #98), Jogo › Modo Jogo abre apps ao ligar parte 2 de 2 (#99) e Central › App de cada botão parte 2 de 3 (#100). **Juntadas em 22/12:** Jogo › Modo Jogo abre apps ao ligar parte 1 de 2 (#102), Central › App de cada botão parte 1 de 3 (#103), Central › Blocos largos parte 3 de 3 (#104) e Instalador › Janela de instalação partes 1 e 2 de 3 (#105, #106). **Falta nessa frente:** Instalador › Janela de instalação parte 3 de 3 (`#107`, exe na release e textos; `docs/planos/instalador-janela.md`). O ThinkPad roda a `v0.8.0` instalada, não o clone: testar a main com o `Notch.cmd` do clone, e **não apagar a pasta do clone**. **Travado, depende do Gustavo:** `scripts/ddc-sonda.ps1 -TestarEscrita` no Avell (Brilho, parte 2 de 3), `scripts/sonda-vpn2.ps1` 3 vezes no ThinkPad (VPNs, parte 4 de 6), a sonda de 5 min do limite de carga da Avell (`docs/planos/limite-carga.md` §4), o `claude auth login` do Avell (vence entre 19 e 22/12) e a rodada de testes no notch real e no celular. **Limite de sessões:** 4 executoras e 4 planejadores ao mesmo tempo; planejador em esforço alto. Detalhe: `docs/quadro.md` › "Fazendo agora".

> **20/12/2026 (ThinkPad, noite): resumo anterior.** Entraram na main e subiram: Energia › Desligar pelo notch (3 partes), Acabamento › Retoques 1 a 6, **Instalador completo (7 partes)**, Central › Aba Controle editável e o ajuste do host para a aba não abrir vazia. **`v0.7.0` publicada** (a primeira com o comando de instalar; anexos e o teste de fumaça do workflow ok; `instalar.ps1 -SoVerificar` contra o GitHub real ok). Nenhuma executora aberta (só a `#66`, que o app não deixa arquivar). **Próximo:** as duas frentes planejadas, **Celular › Conexão mais firme e app melhor** e **Desempenho › O notch quase não gastar nada**, para rodar no Avell quando o Gustavo pedir: roteiro completo, ondas, dependências e os pedidos prontos de cada executora em **`docs/planos/ondas-celular-desempenho.md`**. Sessões continuam em `Hub - notch #78`. Regra nova: **sessão juntada é arquivada e tem o worktree apagado na hora** (`archive_session` e `discard_kept_worktree`). O que ainda espera teste no notch real está no `docs/quadro.md` › "Fazendo agora".

> Ponto de retomada para **qualquer orquestrador** (o do ThinkPad ou o do Avell) continuar sem a conversa dos últimos dias. Reescrito em 16/12 pela sessão `Hub - notch #48` (faxina dos docs); a versão anterior era de 12/12. Quadro vivo: `docs/quadro.md` (**única fonte do "o que vem"**). Histórico: `LOG.md`. Roteiro antigo: `NOTCH2.md`. Regras: `CLAUDE.md`. Relatório do pente fino: `docs/planos/pente-fino.md`.
> Ao assumir: leia `CLAUDE.md`, este arquivo, `docs/quadro.md` e rode `git log --oneline -20` para ver o que já entrou.

## 1. Estado da main (até `2922eb2`, 15/12)
Tudo abaixo está **juntado e commitado** na `main`, mas **boa parte nunca foi testada no aparelho real** (umas 45 fases estão na main sem teste real; lista em `docs/planos/pente-fino.md` §6). Testes automáticos: **interface 808** (eram 601 em 12/12), ponte do celular 206 de 207 (a falha é o `recebidos.test.js` com `ECONNRESET`, que já existia), hooks 79, testes do host `.ps1` e `host-lint` ok. Os testes do Linux pulam ou falham no Windows quando falta o módulo `x11` (conserto de carona no quadro).

**O que entrou desde 12/12** (detalhe em `LOG.md`, entradas de 12 a 15/12)
- **Celular** (PWA do notch pelo Tailscale; plano `docs/planos/celular.md`): partes 1 a 7 (ponte e QR, Claude com aviso, painel de todos os notes, controlar o PC, apps e energia, ver a tela, controlar a tela), abrir com o note desligado, nunca perder os notes, Atalhos, Touchpad e teclado, Área de transferência, Mandar link e arquivo (partes 1 e 2: do celular para o PC e do PC para o celular), **O notch inteiro no celular partes 1 e 2** (aba Controle, som e aparelhos). Falta o teste no Android da maior parte.
- **Janelas:** Visão de tarefas (Win+Tab) e **Alt+Tab do notch** (opção desligada por padrão; testado no notch real).
- **Notch:** **Modo fino** (testado, ok), **Claude › Uso ao vivo** (lê o limite pelo `claude -p /usage`, sem gastar cota), **Neko › Mais gestos** e "Ver os gestos" (vistos no notch real: "massa").
- **Conexões:** Tailscale pelo notch, Comandos de fora (API local), e **VPNs parte 1 de 6** (ver o FortiClient e o OpenVPN; #44).
- **Central › Organização** (plano `docs/planos/central-organizacao.md`): a aba Note virou **Controle**; uma regra só para os botões; folhas na coluna da direita; Esc volta; barra de abas fixa; Modo avião e Projetar de volta; cartão Sistema com nome em tudo. Nada sai da tela por enquanto.
- **Dock:** devolve o espaço já no Modo Jogo e com anti-cheat aberto (`0af6502`, mouse deslocado no CS2). **Falta uma partida inteira pela FACEIT.**
- **Docs:** pente fino (`docs/planos/pente-fino.md`) e esta faxina.

**Antes de 12/12** (ver as notas antigas do `NOTCH2.md`): notch como barra e dock, Ajustes, Neko novo, chat, aba Trabalho, Linux L1 a L3, `v0.5.0` e `v0.5.1`, e as fases "Notch no lugar do Windows" (bandeja, menu do ⊞, central de notificações, busca, ícones do sistema, Bluetooth, launcher).

## 2. O que está rodando agora (sessões)
Nenhuma executora trabalhando. Estão **abertas esperando o teste do Gustavo no notch real** (Avell e ThinkPad): `Hub - notch #44` (VPNs parte 1, testar no ThinkPad), `#45` (Central › Organização parte 1), `#46` (parte 3, abas do topo) e `#47` (parte 2, cartão Sistema). Só arquivar depois do teste (regra do quadro: ficam abertas até ele testar).
- `Hub - notch #48` = esta faxina dos docs (só documentação, sem commit: a orquestradora junta).
- Quem retomar confere `git log` e usa `mcp__ccd_session_mgmt__list_sessions` ({ "linked": true }) para ver o estado.
- Executoras em paralelo só quando o Gustavo pede para aproveitar o limite; o que toca `notch2\host` roda uma de cada vez.

## 3. O que vem depois
**A ordem e a lista completa estão só em `docs/quadro.md` › "Próximas"** (e a ordem sugerida das ondas em `docs/planos/pente-fino.md` §7). Uma por vez; **só abrir a que o Gustavo pedir na hora** (regra do `CLAUDE.md`). Em resumo do que existe lá: Celular › O notch inteiro (partes 3 e 4), Conexões › VPNs (partes 2 a 6, plano `vpns-tela.md`, com a sonda de 3 rodadas no ThinkPad antes), Central configurável, Modo Jogo abre Steam e FACEIT, brilho do monitor externo (DDC/CI), release nova da interface, limite de carga da Avell e os consertos de carona.
**Arquivados em 16/12:** KDE Connect junto do notch e Wake-on-LAN (e do "alcançar o note suspenso" só a parte 1, sem código, se ele sentir falta). **Segundo monitor pelo celular: recomendação = não fazer** (spacedesk só se ele quiser).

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
1. **Atualizar o Avell e o ThinkPad** (a main andou muito desde 12/12):
   ```powershell
   git pull
   cd notch2\ui; npm ci; npm run build
   ```
   e **reabrir o Notch** (Menu Iniciar › "Notch", que roda com `-Reabrir`).
2. **Testar no notch real** o que está esperando (as sessões #44 a #47 e as fases de 12 a 14/12): lista em `docs/quadro.md` › "Esperando você" e no pente fino §6. No ThinkPad: FortiClient e OpenVPN ligados e desligados (qual placa sobe).
3. **Renovar o `claude auth login` do Avell: vence entre 19 e 22/12.** O notch já avisa; sem isso o "Uso ao vivo" dá erro de login.
4. Se ainda não fez: religar a API local (Ajustes › Sobre, desligada por padrão), **parear de novo pelo QR** (Ajustes › Celular › Conectar celular) e ligar os ajustes que vêm desligados (ver e controlar a tela, espelho, touchpad e teclado).
5. **Testes reais no Android** (notificação com Permitir/Negar, apps e energia, ver e controlar a tela, abrir o app com o note desligado, levar o painel para outro endereço, espelho, Atalhos, Área de transferência, Mandar link e arquivo nos dois sentidos). Roteiros no fim de cada fase em `celular*.md`.
6. **Uma partida de CS2 pela FACEIT** com o notch aberto (mouse deslocado: dock) e conferir o Modo Jogo. O FPS não mede o CS2 com o anti-cheat aberto (pausa de propósito).
7. **Impressora:** só testa de verdade com a chave do OctoPrint (o módulo nunca rodou).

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
6. Atualizar `LOG.md` (o que mudou e como desfazer), `docs/quadro.md` (a única fonte do roteiro), `NOTCH2.md` (só o status da fase), `CONTRATOS.md` se a executora não o fez.
7. **Commit local, um por fase** (autor local do repo; ver `CLAUDE.md`), **push** (no ThinkPad: `origin` = `git@github-pessoal:GustavoSatig/win-notch-gs.git`).
8. **Arquivar a sessão executora juntada na hora, sempre, e apagar o worktree dela** (`discard_kept_worktree`: o arquivamento guarda o worktree por 30 dias quando há mudança não commitada, que é o caso de toda executora).
9. **Reabrir o notch** (`-Reabrir`) e pedir o teste ao Gustavo; testes no notch real se juntam em rodadas.
- Executoras trabalham em **modo leve** (sem `npm ci`, build e preview no worktree; `node_modules` por junção, apagada antes da entrega).
- Nunca começar fase que o Gustavo não pediu agora.
