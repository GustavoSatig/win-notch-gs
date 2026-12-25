# Ondas: Celular › Conexão e app + Desempenho (para rodar no Avell)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Roteiro de execução das duas frentes planejadas em 20/12/2026, pronto para a orquestradora do Avell rodar tudo de uma vez quando o Gustavo pedir. Planos: `docs/planos/celular-conexao.md` (7 partes, âncoras CX1 a CX7) e `docs/planos/desempenho.md` (6 partes, DS1 a DS6). As perguntas dos dois planos ficaram sem resposta: **vale a recomendação de cada um** (o Gustavo pode vetar na hora). Estimativa: **10 a 12 h de relógio** para as 13 partes, contando as junções.
> Modelos no Avell: os do `CLAUDE.md` (desde 21/12: executoras Sonnet `claude-sonnet-5-5` esforço **alto**, planejador Opus médio). Numeração das sessões continua em **`Hub - notch #78`**.

## 0. Antes de abrir a 1ª onda (no Avell)
1. `git pull` na main (tem que ter o `1dc64bc` ou depois), `cd notch2\ui; npm ci; npm run build` e reabrir o Notch (Menu Iniciar › Notch).
2. **`claude auth login` do Avell vencia entre 19 e 22/12:** conferir antes (sem isso o uso ao vivo dá erro e atrapalha a leitura dos testes).
3. Conferir que não há sessão executora aberta: `list_sessions { "linked": true }`.
4. Ritual de cada executora: `docs/retomada.md` §8 (abrir com "responda só aguardando" no turno de uma mensagem do Gustavo, `set_session_effort xhigh`, depois o pedido da §5 abaixo). **Sessões só abrem em turno que começou com mensagem do Gustavo**: abrir as da onda toda de uma vez, em espera, e mandar o "Comece" quando a dependência for juntada.

## 1. Ondas e dependências
O host (`notch2\host`) roda **uma parte por vez**: DS2 → DS3 → DS5 → CX6. O resto roda em paralelo.

| Onda | Partes (em paralelo) | Depende de | Host? | Slot |
| :--- | :--- | :--- | :--- | :--- |
| **1** | Celular › Conexão que não cai à toa (parte 1 de 7) (CX1) | — | não | 128 |
| | Celular › Tela do PC fluida (parte 3 de 7) (CX3, G) | — | não | 129 |
| | Desempenho › Medir o notch (parte 1 de 6) (DS1) | — | não (só `scripts/`) | — |
| | Desempenho › Linux dorme junto (parte 6 de 6) (DS6) | — | não (só `notch2/linux`) | — |
| **base** | **Medição de base no Avell** com o `scripts/medir-notch.ps1` (§3) | DS1 juntada | — | — |
| **2** | Celular › Ver como está a conexão (parte 2 de 7) (CX2) | CX1 | não | 130 |
| | Celular › Zoom nítido na tela (parte 4 de 7) (CX4) | CX3 | não | 131 |
| | Desempenho › Sono em jogo e tela cheia (parte 2 de 6) (DS2) | DS1 e a medição de base | **sim (1º)** | — |
| | Desempenho › Relógio e brilho baratos (parte 4 de 6) (DS4) | medição de base | não (só interface) | 140, 141 |
| **3** | Celular › Controle da tela mais rápido (parte 5 de 7) (CX5) | CX4 | não | 132 |
| | Celular › App mais leve e direto (parte 7 de 7) (CX7) | CX2 | não | 134 |
| | Desempenho › Fechado mais leve no dia a dia (parte 3 de 6) (DS3) | DS2 | **sim (2º)** | — |
| **4** | Desempenho › GPU sem nvidia-smi (parte 5 de 6) (DS5) | DS3 | **sim (3º)** | — |
| | Celular › Sessão da tela mais longa (parte 6 de 7) (CX6) | CX5 **e** DS5 juntadas | **sim (4º)** | 133 |

Tempo por onda (estimativa pelo ritmo de 20/12): onda 1 ~3 h (a CX3 é G), onda 2 ~2 h 30, onda 3 ~2 h, onda 4 ~3 h (as duas em fila).

**Ordem de junção dentro da onda:** a que terminar primeiro, uma por vez. **Conflitos esperados (manter os dois lados):** `notch2/phone/server.js` (CX1, CX2, CX3, CX4, CX6, CX7: rotas em blocos diferentes), `notch2/CONTRATOS.md` §9 (linhas novas) e §2.1 (DS2), `ui/src/phone/phone-api.ts` (CX1, CX2, CX7), `ui/src/phone/screen*.ts(x)` (CX3 → CX4 → CX5 → CX6, sempre em fila), `ui/src/lib/remote.ts` (DS2), `host/settings-extra.ps1` (CX6).

## 2. O que só se testa no Avell (ou com o Gustavo)
- **DS2:** YouTube em F11 (`Sono: hidden`), uma partida de CS2 **sem FACEIT** e depois uma com FACEIT (mouse do dock certo, resumo da partida ao sair, `Sono: deep`, nada de `nvidia-smi` a cada 10 s). Pedido de permissão do Claude com o jogo na frente: tem que chegar ao celular.
- **DS5:** só tem NVIDIA no Avell (números da GPU iguais ao `nvidia-smi` na mão; partida de CS2 sem processo filho novo).
- **DS4:** o ganho do brilho parado aparece a 240 Hz (Avell).
- **CX1 a CX7:** Android do Gustavo, no 4G e no Wi-Fi de casa (roteiro de cada parte no `celular-conexao.md`). Antes da CX2, ele liga no Tailscale do Android "VPN sempre ativa" e tira a restrição de bateria do Tailscale e do Chrome (HyperOS).
- **DS6:** máquina Linux (a do amigo ou uma VM com X11).

## 3. Medição de base (depois de juntar a DS1, antes de juntar a DS2 e a DS4)
No Avell, notch aberto há pelo menos 10 min, 60 s por cena, pelo `scripts/medir-notch.ps1 -Cena <cena>` (só leitura):
`fechado` · `aberto` (mouse parado em cima) · `sem-segundos` · `sem-desktop` (Ajustes › Módulos › Claude Desktop desligado por 60 s) · `sem-espelho` · `telacheia-video` (YouTube em F11) · `telacheia-jogo` (CS2 sem partida FACEIT) · `jogo` (Modo Jogo pelo botão; atenção: com `modo-jogo.ativo` os pedidos de permissão de todas as sessões vão para o terminal).
Guardar os JSON fora do repo, pôr a tabela no `LOG.md` e na §0 do `desempenho.md`. Depois de cada parte do desempenho juntada, repetir as cenas que ela mexe e comparar com `-Comparar`.

## 4. Regras que valem para todas as executoras destas ondas
- Começar com `git merge --ff-only main` (a sessão aberta em espera tem worktree velho).
- Nada de verdade nesta máquina: sem injeção de teclado ou mouse real (a CX5 testa o C# só compilando), sem fechar nem reiniciar o notch aberto (a DS1 e a DS2 só leem), sem mexer no `config.json` real, no `~/.claude/settings.json` nem no registro real; servidor de teste só em `127.0.0.1`; nunca criar `modo-jogo.ativo` à mão; nunca rodar o `fakes/tela-cheia.ps1` (abre janela).
- Host: PowerShell 5.1, BOM UTF-8, Edit tool (o Avell é CRLF no working tree), C# 5, nada de `$(if)` sem `else` em tabela, C# novo testado **depois de carregar os tipos do host**.
- Cenas: `node_modules` da main por junção, `npm run build` com `NOTCH_DIST` próprio, `PREVIEW_SLOT=<slot>`, zero ERRADO, apagar a junção no fim.
- O Gustavo aprovou seguir pela recomendação dos planos: não perguntar; anotar na entrega o que decidiu.
- Entrega sem commit, com a lista de arquivos, os testes com resultado e o que não deu para testar.

## 5. Pedidos prontos (o "Comece" de cada executora)
Trocar `#N` pelo número da sessão. Cada pedido é curto de propósito: o plano e o `executor.md` têm o resto.

**CX1** — `Comece. Você é a Hub - notch #N: Celular › Conexão que não cai à toa (parte 1 de 7). Antes: git merge --ff-only main. Plano: docs/planos/celular-conexao.md §5 (e §1 para o diagnóstico). Regras: .claude/agents/executor.md e docs/planos/ondas-celular-desempenho.md §4. Cena slot 128. Não mexa no host.`

**CX3** — `Comece. Você é a Hub - notch #N: Celular › Tela do PC fluida (parte 3 de 7). Antes: git merge --ff-only main. Plano: docs/planos/celular-conexao.md §6. Regras: .claude/agents/executor.md e ondas-celular-desempenho.md §4. Cena slot 129. O capturador (tela.cs) não muda nesta parte. Imprima os ms por quadro do capturador-real.test.ps1 em f 0 1280 55 e f 0 960 45.`

**DS1** — `Comece. Você é a Hub - notch #N: Desempenho › Medir o notch (parte 1 de 6). Antes: git merge --ff-only main. Plano: docs/planos/desempenho.md §3 DS1. Regras: .claude/agents/executor.md e ondas-celular-desempenho.md §4. Só scripts/. O script é só leitura e nunca grava linha de comando; rode uma vez -Segundos 10 contra o notch aberto.`

**DS6** — `Comece. Você é a Hub - notch #N: Desempenho › Linux dorme junto (parte 6 de 6). Antes: git merge --ff-only main. Plano: docs/planos/desempenho.md §3 DS6. Regras: .claude/agents/executor.md e ondas-celular-desempenho.md §4. Só notch2/linux e uma linha no CONTRATOS.md §8.8.`

**CX2** — `Comece. Você é a Hub - notch #N: Celular › Ver como está a conexão (parte 2 de 7). Antes: git merge --ff-only main (a CX1 já está nela). Plano: docs/planos/celular-conexao.md §7. Regras: executor.md e ondas §4. Cena slot 130. Nunca IP, nome nem login na resposta ou no log.`

**CX4** — `Comece. Você é a Hub - notch #N: Celular › Zoom nítido na tela (parte 4 de 7). Antes: git merge --ff-only main (a CX3 já está nela). Plano: docs/planos/celular-conexao.md §8. Regras: executor.md e ondas §4. Cena slot 131. Confira o CAPTUREBLT (ponteiro piscando) e tire se for o caso.`

**DS2** — `Comece. Você é a Hub - notch #N: Desempenho › Sono em jogo e tela cheia (parte 2 de 6). Antes: git merge --ff-only main. Plano: docs/planos/desempenho.md §2 e §3 DS2. Regras: executor.md e ondas §4. Única executora no host agora. O dockReserveTimer nunca é tocado (teste). Tire o MainModule do Start-GameRun. Rode host-snapshot com -Self e explique a diferença. Não toque em closed-pill.tsx nem index.css (são da DS4).`

**DS4** — `Comece. Você é a Hub - notch #N: Desempenho › Relógio e brilho baratos (parte 4 de 6). Antes: git merge --ff-only main. Plano: docs/planos/desempenho.md §3 DS4 (pergunta 2: brilho parado). Regras: executor.md e ondas §4. Só interface: closed-pill.tsx, index.css e a cena desempenho.mjs (slots 140 e 141). Não toque no host nem em lib/remote.ts.`

**CX5** — `Comece. Você é a Hub - notch #N: Celular › Controle da tela mais rápido (parte 5 de 7). Antes: git merge --ff-only main (a CX4 já está nela). Plano: docs/planos/celular-conexao.md §9. Regras: executor.md e ondas §4. Cena slot 132. Nenhuma injeção de verdade nos testes; o C# só compila num powershell.exe separado.`

**CX7** — `Comece. Você é a Hub - notch #N: Celular › App mais leve e direto (parte 7 de 7). Antes: git merge --ff-only main (a CX2 já está nela). Plano: docs/planos/celular-conexao.md §11. Regras: executor.md e ondas §4. Cena slot 134. As cenas antigas do celular têm que continuar sem ERRADO.`

**DS3** — `Comece. Você é a Hub - notch #N: Desempenho › Fechado mais leve no dia a dia (parte 3 de 6). Antes: git merge --ff-only main (a DS2 já está nela). Plano: docs/planos/desempenho.md §3 DS3. Regras: executor.md e ondas §4. Única executora no host agora. Comece pelo passo 1 (confirmar a leitura do Claude Desktop, só leitura). A mídia fica fora.`

**DS5** — `Comece. Você é a Hub - notch #N: Desempenho › GPU sem nvidia-smi (parte 5 de 6). Antes: git merge --ff-only main (a DS3 já está nela). Plano: docs/planos/desempenho.md §3 DS5. Regras: executor.md e ondas §4. Única executora no host agora. Confira a assinatura do nvml.dll com Get-AuthenticodeSignature antes de carregar; sem ela, volta ao nvidia-smi.`

**CX6** — `Comece. Você é a Hub - notch #N: Celular › Sessão da tela mais longa (parte 6 de 7). Antes: git merge --ff-only main (a CX5 e a DS5 já estão nela). Plano: docs/planos/celular-conexao.md §10. Regras: executor.md e ondas §4. Única executora no host agora. Cena slot 133.`

## 6. Na junção de cada parte (além da `docs/retomada.md` §8)
- Ler o diff do host e do C# por inteiro; o resto pelo `--stat`, os testes e a entrega.
- Testes completos da área e as cenas da parte e as vizinhas: `celular-*` em toda parte do celular; `energia-notch-cabecalho` (120) e `ajustes-cabe` (135) quando mexer no cabeçalho ou nos Ajustes.
- `LOG.md` (uma entrada por parte, com como desfazer), `docs/quadro.md`, `NOTCH2.md`.
- Commit, push, reabrir o notch, **arquivar a sessão e apagar o worktree dela na hora** (`archive_session` e depois `discard_kept_worktree`).
- No fim das duas frentes: release **v0.8.0** (`docs/release-notas-modelo.md`; `$VERSION` do host e os dois `package.json`; montar o pacote do Windows e rodar o `pacote-windows.smoke.ps1` antes da tag) e conferir pelo Sobre de uma instalação v0.7.0 que o "Atualizar para 0.8.0" aparece e funciona: é o primeiro teste real do atualizar pelo notch.
