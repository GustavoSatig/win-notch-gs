# Celular › Conexão mais firme e app melhor (inclui ver a tela do PC fluida)

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (20/12/2026). Ele só leu o código e os logs e rodou testes sem mexer em nada: `tailscale status`, `tailscale ping`, `tailscale netcheck`, a negociação TLS do `serve` e o tempo de compilação do capturador.
> **[V]** = conferido no código, no log ou medido. **[S]** = suspeita ou estimativa, a confirmar.
> Slots de prévia: **128 a 134**, um por parte. Âncoras internas: CX1 a CX7.
> Fica de fora: Linux (`phone: false` em `notch2/linux/capabilities.js`), ThinkPad sem Tailscale e o desempenho durante jogos (`docs/planos/desempenho.md`).
> Status: aguardando o ok do Gustavo para começar (pedido de planejar em 20/12). Vai rodar no Avell junto com o `desempenho.md`: ordem, dependências e pedidos prontos em `docs/planos/ondas-celular-desempenho.md`.

## 0. Resumo
- **A conexão é lenta hoje principalmente pelo caminho da rede.** No teste de 20/12 o celular falou com o PC só pelo relé DERP de São Paulo, com 276 a 1277 ms de ida e volta, nunca direto. O app piora isso: uma consulta lenta já põe o card em "Fora de alcance" por 15 s; dois erros de 403 aparecem como "Conta do Tailscale diferente" sem ser verdade; vendo a tela, o celular apaga sozinho e a sessão cai.
- **Ver a tela hoje é uma sequência de fotos:** um JPEG por consulta, com 500 ms de espera depois de cada quadro. No máximo ~1,6 quadros/s numa rede boa e 0,5 a 1 pelo relé [S, cálculo]. Um clique leva 1 a 3 s para aparecer.
- **Recomendação: melhorar o nosso; nem integrar o TailRemote, nem só abrir ele pelo notch.**
  - O TailRemote tem 12 dias de vida, um mantenedor só e não está no winget.
  - Instala um serviço SYSTEM e um driver de tela virtual, abre porta própria e mexe no firewall "em todos os perfis": esbarra nas regras 3 e 4 do `CLAUDE.md`, no anti-cheat e na memória "o notch substitui o Windows".
  - No nosso: imagem contínua num fluxo só, ritmo que se adapta, zoom nítido, controle em lote e sessão mais longa. Vai de "fotos" para "usável" (3 a 5 quadros/s numa rede boa [S]). Não chega a vídeo de 60 q/s: isso exigiria H.264, fora deste plano (§12).

## 1. Diagnóstico da conexão de hoje
**O caminho [V]:** celular → Tailscale (WireGuard) → `tailscale serve` em HTTPS 443, só na tailnet → ponte Node em `127.0.0.1:47630` → arquivos em `%LOCALAPPDATA%\gustavo-notch\celular\` e `api\` → host. Sem porta aberta, sem LAN direta, sem Funnel. O `serve` negocia **HTTP/2** [V, ALPN `h2`]: todas as consultas passam por uma conexão TLS só.

| # | O que acontece | Onde | Status |
| :--- | :--- | :--- | :--- |
| 1 | O celular (POCO X8 Pro) só alcança o PC pelo **relé DERP "sao"**: 276, 912, 329 e 1277 ms, "direct connection not established". O Avell visto do ThinkPad começou pelo relé (~30 ms) e virou direto na 4ª tentativa. O PC tem UDP ok, NAT fácil e não tem UPnP | `tailscale ping` e `netcheck`, 20/12 | [V], uma amostra |
| 1b | O lado "difícil" é o celular: 4G com CGNAT, ou o Tailscale do Android em economia de bateria | — | [S] |
| 2 | **Consulta acima de 4 s põe o card em "Fora de alcance" por 15 s.** Pelo relé, com RTT até 1,3 s e TLS novo (3 idas e voltas), acontece | `phone-api.ts` (`TIMEOUT_MS = 4000`), `panel-seen.ts` (`RETRY_MS = 15000`) | [V] o mecanismo; [S] a frequência |
| 3 | **Dono desconhecido = 403 `dono` = "Conta do Tailscale diferente" (texto errado).** (a) Tailscale ligado pela bandeja ou app: até 60 s; (b) `status --json` estoura os 5 s logo depois do boot (log de 17/12 07:25 e 18/12 10:43): até 60 s; (c) com `dnsName` nulo, o card dos outros notes leva 403 `origem`, lido como "conta diferente" | `server.js`, `tailscale.js`, `phone-logic.ts` | [V] |
| 4 | **A ponte morre junto com o notch:** 37 "ponte encerrada" em 9 dias no ThinkPad. Nesse intervalo o app diz "O notch respondeu com erro" ou "Fora de alcance" em vez de "notch reiniciando" | `phone.ps1`, `ponte.log` | [V]; [S] que o `serve` responda 502 sem JSON |
| 5 | **Muitas consultas soltas:** dentro de um note, `/api/state`, `/api/pc`, `/api/clipboard` e `/api/outbox` a cada 3 s cada, mais o espelho; no painel, 5 s por note | `phone-app.tsx`, `control.tsx`, `clipboard.tsx`, `download.tsx` | [V] |
| 6 | **Tela: um quadro por consulta,** 500 ms depois do anterior, 1280 px, qualidade 55. Clique = POST, espera o `OKAY`, aparece só no quadro seguinte | `screen.tsx`, `screen-logic.ts`, `screen.js` | [V] o código; [S] os q/s |
| 7 | **Sem Wake Lock:** vendo a tela parada o celular apaga, a aba some, os quadros param e a sessão cai por "ocioso" 15 s depois (3 no log) | — | [V] falta; [S] a causa das 3 quedas |
| 8 | **Capturador novo a cada sessão:** `powershell.exe` 5.1 + `Add-Type` do `tela.cs` = ~0,9 s antes do 1º quadro | medido no ThinkPad | [V] |
| 9 | Push ok: 18 enviados, 1 `ETIMEDOUT` recuperado, 1 inscrição 410 apagada | `ponte.log` | [V] |
| 10 | "Controlar o PC" depende da API local ligada (409 `desligada`); o app já mostra o caminho | `actions.js`, `control-logic.ts` | [V] |
| 11 | MIUI/HyperOS mata o Tailscale em segundo plano: os notes somem até abrir o app do Tailscale | — | [S] |
| 12 | ThinkPad com Tailscale desligado quase sempre (30 `stopped`): "Fora de alcance" é o esperado | `ponte.log` | [V] |

## 2. Compartilhar a tela: o que existe e a comparação
**O que o notch já faz [V]:** ajustes "ver a tela" e "controlar a tela" (desligados por padrão); sessão de 5 min, aviso `screenShare` no notch (chip e cartão com [Parar]); cortes por Esc físico, mouse ou teclado do PC, Modo Jogo, tela cheia e anti-cheat (FACEIT, GCAC); captura GDI em processo à parte, nada em disco, CPU abaixo de 5% de um núcleo a 1280 px.

| | **Nosso hoje** | **Nosso depois das partes 3 a 6** | **TailRemote** | **RustDesk sobre Tailscale** | **Chrome Remote Desktop** | **Sunshine + Moonlight** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Fluidez | ~1,6 q/s rede boa; 0,5 a 1 pelo relé [S] | 3 a 5 q/s; 1 a 3 pelo relé [S] | H.264/HEVC por hardware, "até 120 fps" (dado do autor) | vídeo, bom | vídeo, bom | o melhor para jogo |
| Clique até a resposta | 1 a 3 s pelo relé [S] | ~1 RTT + 1 quadro [S] | baixo | baixo | baixo | muito baixo |
| Passa no SAC | sim [V] | sim | instalador assinado; exe do host não confirmado [S] | assinado [S] | assinado [S] | assinado [S] |
| No winget | n/a | n/a | **não** [V] | **não** [V] | sim, `Google.ChromeRemoteDesktopHost` [V] | sim, `LizardByte.Sunshine` [V] |
| Porta e firewall | nenhuma [V] | nenhuma | TCP 7443 + UDP; firewall "em todos os perfis" → conflita com a regra 4 [S] | TCP 21118 de entrada [S] | só saída [S] | 47984 a 48010 de entrada [S] |
| Serviço e driver | nenhum | nenhum | serviço SYSTEM e driver de tela virtual [V, notas] | serviço SYSTEM [S] | serviço SYSTEM [S] | serviço; drivers opcionais [S] |
| Anti-cheat | corta tudo com FACEIT/GCAC [V] | igual | [S] driver IDD de modo usuário, mas a tela virtual muda a topologia (o notch reinicia ao mudar as telas [V]; CS2 e dock podem ir para a tela virtual [S]) | [S] | [S] | [S] |
| Dentro do notch | sim | sim | não | não | não | não |
| Segurança | Bearer + dono + ajuste no PC + aviso + cortes [V] | igual | só "estar na tailnet" [S] | senha ou ID | conta Google | PIN |
| Tela de bloqueio | recusa (de propósito) | recusa | destrava (SYSTEM) | sim | sim | não |
| Maturidade | nosso | nosso | 1ª release em 08/12/2026, 10 releases em 12 dias, um mantenedor [V] | madura | madura | madura |

**Recomendação: melhorar o nosso (partes 3 a 6).** Motivos: regra 3 (não está no winget); regra 4 (firewall em todos os perfis); serviço SYSTEM e driver de tela virtual na máquina de jogo com FACEIT e Gamers Club; projeto novo demais para receber controle total do PC; a memória "o notch substitui o Windows".

Se um dia ele quiser vídeo de verdade (filme ou jogo pelo celular): app maduro do winget, Sunshine + Moonlight para jogo ou Chrome Remote Desktop para acesso geral, escolha à parte, firewall só na interface do Tailscale. **Nunca no ThinkPad.**

## 3. App do celular: o que dói e o que entra
**Dói hoje:** card que pisca "Fora de alcance"; "Conta do Tailscale diferente" sem motivo; não dá para saber se a conexão é direta ou pelo relé; tela em fotos e clique lento; celular apagando no meio; 5 min por sessão com modal para continuar; quatro consultas soltas a cada 3 s; sempre abre na lista, mesmo com um note só.

**Os melhores fazem** (Chrome Remote Desktop, RustDesk, Parsec, Moonlight): selo de qualidade e latência; "reconectando…" sem apagar a tela; touchpad dentro da tela; fileira de teclas com Ctrl e Alt; zoom nítido; tela acesa na sessão; abrir no último aparelho; contador de dados. Tudo isso está nas fases. Push, pareamento e espelho já funcionam e não mudam.

## 4. Fases
| Âncora | Nome para o Gustavo | Tam. | Host? | Onda |
| :--- | :--- | :--- | :--- | :--- |
| CX1 | Celular › Conexão que não cai à toa (parte 1 de 7) | M | não | A |
| CX3 | Celular › Tela do PC fluida (parte 3 de 7) | G | não | A (paralela à CX1) |
| CX2 | Celular › Ver como está a conexão (parte 2 de 7) | M | não | B (depois da CX1) |
| CX4 | Celular › Zoom nítido na tela (parte 4 de 7) | M | não | B (depois da CX3; paralela à CX2) |
| CX5 | Celular › Controle da tela mais rápido (parte 5 de 7) | M | não | C (depois da CX4) |
| CX7 | Celular › App mais leve e direto (parte 7 de 7) | M | não | C (depois da CX2; paralela à CX5) |
| CX6 | Celular › Sessão da tela mais longa (parte 6 de 7) | P/M | **sim, a única** | D (depois da CX5 e de qualquer executora no host) |

**O essencial é CX1, CX3 e CX2.** As outras podem esperar o pedido dele. Conflitos esperados na junção (manter os dois lados): `phone/server.js`, `notch2/CONTRATOS.md` §9 e `ui/src/phone/phone-api.ts` (CX1, CX2 e CX7).

## 5. CX1 — Conexão que não cai à toa (M; ponte + PWA)
**Objetivo:** a ponte não fecha a API quando o Tailscale acabou de voltar ou o CLI deu um soluço; o app só diz "Fora de alcance" depois de errar de verdade; separa "PC desligado" de "notch reiniciando"; avisa quando o problema parece ser o Tailscale do celular.
**Fora:** a ponte sobreviver ao reinício do notch (§12), direto/relé (CX2), host.

**Arquivos (exclusivos):**
- Novos: `notch2/phone/owner-gate.js`, `notch2/phone/testes/dono.test.js`, `notch2/ui/src/phone/link-health.ts`, `notch2/ui/src/phone/tailscale-banner.tsx`, `notch2/ui/tools/testes/conexao.test.mjs`, `notch2/ui/tools/scenes/celular-conexao-estados.mjs`.
- Alterados: `phone/server.js` (linha do dono e ritmo de releitura no `startBridge`), `ui/src/phone/phone-api.ts`, `phone-logic.ts`, `panel-seen.ts`, `panel-app.tsx`, `phone-app.tsx`, `CONTRATOS.md` §9.

**Contratos:**
- **`owner-gate.js` (puro):** `createOwnerGate({ now, refresh, graceMs = 600000, debounceMs = 3000 })`. `update(tail)` guarda a última leitura `ok`. `effective()` → `{ owner, dnsName }`: leitura `ok` = o que veio; `error` com um `ok` nos últimos 10 min = os da leitura boa anterior; `stopped`/`missing` = `null`. `check(login)` → `'ok'`; `'owner'` (login vazio ou diferente); `'starting'` (dono desconhecido e login presente; chama `refresh()` no máximo 1 vez a cada 3 s). O `info()` do `createServer` passa a devolver o `effective()`; o CORS usa o `dnsName` efetivo.
- **Resposta nova:** `'starting'` = **503** `{ error: 'iniciando' }` com `Retry-After: 2` e os cabeçalhos de CORS de sempre. O 403 `dono` continua para login vazio ou diferente.
- **Releitura do Tailscale:** depois de `error`, em 5, 10 e 20 s, depois volta aos 60 s; com `ok` ou `stopped`, 60 s; sob demanda pelo `check` e pelo `tailscale-refresh`. Nenhum relógio novo no host. Log só nas mudanças de estado; o login nunca vai a log.
- **PWA (`link-health.ts`, puro):** estado por note `ok | slow | retrying | starting | network`. 1ª falha → `retrying`, nova tentativa em 2 s; 2ª → 5 s; 3ª ou 12 s sem sucesso → `network`, depois a cada 15 s. `starting` = 502/503/504 **sem JSON da ponte**, ou 503 `iniciando`. JSON da ponte com `error` continua `error`. `slow` = mediana dos últimos 5 RTT acima de 1500 ms. Tempo limite = `clamp(4000, 3 × mediana + 1000, 10000)` ms. Tenta na hora com `online`, `visibilitychange` (visível) e `pageshow`.
- **Textos:** `retrying` "Reconectando…" (dados de antes esmaecidos); `starting` "O PC está ligado, mas o notch está fechado ou reiniciando"; `slow` "Conexão lenta"; `network` como hoje. O detalhe do note não apaga na 1ª falha: faixa "Reconectando…".
- **Faixa do Tailscale do celular:** quando todos os notes com Tailscale estão `network` e `navigator.onLine` é verdadeiro: "Nenhum PC responde. O Tailscale deste celular pode estar desligado." [Abrir o Tailscale] (`intent://#Intent;package=com.tailscale.ipn;end`), só no Android. Com `navigator.onLine` falso: "Sem internet no celular".

**Passos:** 1. `owner-gate.js` com testes. 2. `server.js`. 3. `link-health.ts` com testes. 4. `phone-api.ts` (tempo limite e 502/503/504). 5. Cards, detalhe e faixa. 6. `CONTRATOS.md` §9.

**Testes da executora:** `node --test "notch2/phone/testes/*.test.js"` com `exec` falso (`error` depois de `ok` mantém dono e CORS; `error` desde a partida → 503 e uma releitura a cada 3 s; login diferente → 403; sem login → 403; releitura em 5, 10 e 20 s; sentinela: login e `dnsName` nunca no `ponte.log`). Em `notch2/ui`: `tsc`, lint, `conexao.test.mjs` e `phone.test.mjs`. Cena **slot 128** `celular-conexao-estados` (ok, reconectando, reiniciando, lenta, fora de alcance, faixa).

**Roteiro real (Android no 4G):** desligar e religar o Tailscale do PC pela bandeja (passa por "Reconectando…" e volta em < 10 s, sem "Conta diferente"); `-Reabrir` (mostra "notch reiniciando" e volta); desligar o Tailscale do celular (faixa e botão); 5 min parado no relé sem "Fora de alcance" falso; `ponte.log` sem login.

**Riscos:** prazo de 10 min mantendo o dono (aceito: só chega quem está na tailnet); [S] 502 do `serve` trazer JSON (cai em `error`); [S] `intent://` numa PWA em tela cheia.

## 6. CX3 — Tela do PC fluida (G; ponte + capturador sem mudar o protocolo + PWA)
**Objetivo:** imagem em fluxo contínuo; ritmo que se ajusta à mudança da tela, à rede e à CPU; um quadro na hora depois do clique; celular aceso na visão e no touchpad; contador de dados e "Economia de dados".
**Fora:** zoom nítido (CX4), lote e teclas (CX5), sessão longa (CX6), H.264.

**Arquivos (exclusivos):**
- Novos: `notch2/phone/screen-pace.js`, `notch2/phone/testes/tela-fluxo.test.js`, `notch2/ui/src/phone/screen-stream.ts`, `notch2/ui/src/phone/use-wake-lock.ts`, `notch2/ui/tools/testes/tela-fluxo.test.mjs`, `notch2/ui/tools/scenes/celular-tela-fluxo.mjs`.
- Alterados: `phone/screen.js`, `phone/server.js`, `phone/testes/fixtures/capturador-falso.js`, `ui/src/phone/screen.tsx`, `screen-api.ts`, `screen-logic.ts`, `touchpad.tsx` (só o Wake Lock), `CONTRATOS.md` §9.

**Contratos:**
- **`GET /api/screen/stream[?save=1]`** (Bearer, só o aparelho da sessão). Erros antes de começar: os do `/frame`. **200** com `Content-Type: application/vnd.notch.frames`, `Cache-Control: no-store`, sem `Content-Length`. Corpo = registros `etiqueta (4 ASCII) | tamanho (uint32 BE) | dados`: `JPEG` (quadro), `LOCK` (PC bloqueado), `PING` (5 s sem registro), `STOP` (`parada`, `tempo`, `jogo`, `captura` ou `outra`; a resposta termina). Uma corrente por sessão (nova fecha a anterior com `STOP outra`). Corrente aberta conta como atividade; fechada por 15 s encerra a sessão. O `/api/screen/frame` continua como plano B.
- **Ritmo (`screen-pace.js`, puro, relógio injetável):** base 200 ms (máx. 5 q/s); `SAME` dobra até 1000 ms; quadro que mudou volta ao base; entrada com `OKAY` → próxima captura em `max(agora + 60, última + 100)`; intervalo ≥ média do tempo de captura ÷ 0,2 (~20% de um núcleo, só com alguém vendo); só captura com o `res.write` livre; envio acima de 2 s desce a escada `1280×55` → `960×45` → `720×35` e sobe depois de 10 envios rápidos; `save=1`: teto `960×45` e mínimo de 333 ms. Usa a linha `f <tela> <lado> <qualidade>` que já existe: **o capturador não muda.**
- **PWA:** `screen-stream.ts` (leitor puro, quebra entre pedaços, máx. 8 MB por registro); sempre mostra o quadro mais novo; cai para o `/frame` se não houver `response.body`, se nada chegar em 3 s ou depois de 2 falhas em 10 s. Rodapé "N q/s · X MB nesta sessão". "Economia de dados" (`localStorage` `notch.screen.save.v1`), ligada sozinha com `navigator.connection.saveData` ou `type === 'cellular'` [S].
- **`use-wake-lock.ts`:** `navigator.wakeLock.request('screen')` com o visualizador ou o touchpad abertos e visíveis; pede de novo ao voltar e solta ao sair; sem a API, nada.
- **Log da ponte:** `tela: fluxo aberto`, `tela: fluxo fechado (<motivo>)`, `tela: plano B (quadro a quadro)`. Nunca bytes, sessão nem tela.

**Passos:** 1. `screen-pace.js` com testes. 2. `screen.js` (laço, aviso depois da entrada, escada). 3. Rota. 4. `screen-stream.ts` e visualizador com plano B. 5. Wake Lock. 6. Contador e economia. 7. `CONTRATOS.md` §9.

**Testes da executora:** ponte com o capturador falso (ordem, `SAME` espaça, entrada antecipa, contrapressão desce a escada, `save=1`, corrente nova fecha a velha, 15 s sem corrente encerram, `STOP` no fim, sem Bearer 401/403, bytes nunca no log); `capturador-real.test.ps1` passando, com ms por quadro em `f 0 1280 55` e `f 0 960 45`; interface `tsc`, lint, `tela-fluxo.test.mjs`. Cena **slot 129** `celular-tela-fluxo`.

**Roteiro real:** "Ver a tela" no 4G e no Wi-Fi; q/s e MB/min parado e com vídeo; CPU do capturador em 30 s (meta ≤ 20% de um núcleo mudando, ≤ 5% parada); clique aparece em ~1 RTT; 2 min parado sem apagar; o `serve` repassa a corrente na hora (se não, o log diz `plano B`); ponteiro piscando com 5 capturas/s (`CAPTUREBLT`) [S].

**Riscos:** [S] o `serve` segurar a resposta em buffer (o plano B cobre); dados no 4G (economia e contador); [S] ponteiro piscando (tratar na CX4); CPU no Avell a 2560×1600 (escada e intervalo seguram).

## 7. CX2 — Ver como está a conexão (M; ponte + PWA)
**Objetivo:** selo no detalhe do note ("Direta · 38 ms" verde, "Pelo relé (São Paulo) · 640 ms" âmbar, ou "—") e folha "Conexão" com uma lista de conferência e o que fazer em cada item.
**Fora:** mudar o Tailscale, ping do PC para o celular.

**Arquivos (exclusivos):**
- Novos: `notch2/phone/link.js`, `notch2/phone/testes/link.test.js`, `notch2/phone/testes/fixtures/status-peers-*.json` (IPs e nomes falsos), `notch2/ui/src/phone/connection.tsx`, `connection-logic.ts`, `notch2/ui/tools/testes/conexao-diagnostico.test.mjs`, `notch2/ui/tools/scenes/celular-conexao-diagnostico.mjs`.
- Alterados: `phone/tailscale.js` (`parsePeers`), `phone/server.js`, `ui/src/phone/phone-api.ts`, `phone-app.tsx`, `link-health.ts` (expõe a mediana), `CONTRATOS.md` §9.

**Contratos:**
- **`parsePeers(text)`:** lê `Peer.*.{TailscaleIPs, CurAddr, Relay, Active, OS, UserID}` [V, `status --json` 1.106]. `path`: `direct` se `CurAddr` não vazio; `relay` se `Relay` casa com `^[a-z0-9-]{2,12}$`; senão `idle`. `region` = código do relé.
- **Quem chama:** `X-Forwarded-For` do `serve` [S], só em `100.64.0.0/10` ou `fd7a:115c:a1e0::/48`; sem ele, o único peer `Active` do mesmo `UserID` do dono com `OS` `android` ou `ios`; senão `unknown`. Uma linha por partida: `link: caminho por xff|heuristica|nenhum`.
- **`GET /api/link`** (Bearer): 200 `{ path: 'direct'|'relay'|'unknown', region: string|null, checks: { notch, api, mirror } }`. `status --json` relido só com cache acima de 10 s, um de cada vez. `api` = a pasta `api\pedidos` existe. **Nunca IP, nome nem login,** nem na resposta nem no log.
- **PWA:** RTT = mediana dos últimos 5 (CX1), selo atualizado a cada 30 s com o detalhe aberto. `sao` → "São Paulo"; desconhecido em maiúsculas. Lista: celular online · Tailscale do celular · caminho e RTT · notch aberto · API local · ver/controlar a tela. Dicas: relé "Normal no 4G. No mesmo Wi-Fi costuma ficar direta."; MIUI/HyperOS "Tailscale: VPN sempre ativa e bateria sem restrição"; API desligada: o caminho no PC.

**Testes da executora:** `link.test.js` (direta, relé, ociosa, sem peers, quebrada; XFF válido, inválido e ausente; sentinela de IPs e nomes); rota com e sem Bearer; interface; cena **slot 130** `celular-conexao-diagnostico`.

**Roteiro real:** 4G "Pelo relé", Wi-Fi de casa "Direta" (se a rede deixar); comparar com `tailscale ping`; API desligada fica vermelha; linha `link: caminho por …` no log.

**Riscos:** [S] o `serve` mandar `X-Forwarded-For` (a heurística cobre); dois celulares ativos (`unknown`).

## 8. CX4 — Zoom nítido na tela (M; capturador + ponte + PWA)
**Objetivo:** com zoom de 1,5× ou mais, o PC manda só o pedaço visível em resolução alta: texto legível.

**Arquivos:** alterados `phone/tela.cs`, `phone/screen.js`, `phone/screen-pace.js`, `phone/server.js`, `phone/testes/capturador-real.test.ps1`, `phone/testes/tela-fluxo.test.js`, `ui/src/phone/screen.tsx`, `screen-logic.ts`, `use-view-gestures.ts`, `screen-api.ts`, `screen-stream.ts`, `CONTRATOS.md` §9; novo `ui/tools/scenes/celular-tela-zoom.mjs`.

**Contratos:**
- **Capturador:** `f <tela> <lado> <q> [<x> <y> <w> <h>]`, inteiros 0 a 10000, `x+w ≤ 10000`, `y+h ≤ 10000`, `w, h ≥ 500`. Corta a região e reduz para caber em `lado`. Resposta `JPGR` = 8 bytes (x, y, w, h em uint16 BE) + JPEG. `SAME` por região. Conferir o `CAPTUREBLT` (risco da CX3) e tirar se for o caso.
- **`POST /api/screen/view`** `{ x, y, w, h }` (frações 0 a 1) ou `{ full: true }` → **204**; **400** `valor`; **409** `parada`/`ocupada`. Vale o último, até 10 por segundo.
- Com região: `JPGR` no ritmo normal + um `JPEG` inteiro a 640 px a cada 3 s.
- **PWA:** quadro inteiro de base e a região por cima, na mesma transformação; região (vista + 10%) pedida 250 ms depois de o zoom ou arrasto parar; abaixo de 1,5× `{ full: true }`; as coordenadas do controle não mudam.

**Testes da executora:** capturador real em pasta temporária (`f 0 1280 55 2500 2500 5000 5000` → `JPGR` com cabeçalho certo e `FFD8`; região inválida → `ERRO`); ponte com capturador falso; interface (vista → região → posição); cena **slot 131** `celular-tela-zoom`.

**Roteiro real:** zoom de 3× num texto pequeno do VS Code fica legível; arrastar mostra o contexto; voltar a 1×; CPU no orçamento.

**Riscos:** custo do recorte com `HALFTONE` (medir); descompasso base e região no arrasto.

## 9. CX5 — Controle da tela mais rápido (M; capturador + ponte + PWA)
**Objetivo:** comandos em lote; modo touchpad dentro da tela com o ponteiro desenhado na hora; fileira de teclas com combinações.

**Arquivos:** alterados `phone/tela.cs` (teclas), `phone/screen.js` (`parseInput` em lote), `phone/testes/tela.test.js`, `ui/src/phone/use-screen-input.ts`, `screen-logic.ts`, `screen.tsx`, `screen-control.tsx`, `CONTRATOS.md` §9; novo `ui/tools/scenes/celular-tela-controle.mjs`.

**Contratos:**
- **`POST /api/screen/input`** aceita também `{ events: [comando, …] }` (1 a 32). Em ordem, para no primeiro que não for `OKAY`. **200** `{ ok: true, done }` ou o erro de hoje com `done`. Peso conta para os 30/s; corpo até 4 KB.
- **Teclas novas** (mesma lista em `SPECIAL_KEYS`, `KEYS` e `tela.cs`; um teste compara): `delete home end pageup pagedown space f5 f11 shift+tab alt+tab alt+f4` e `ctrl+a ctrl+c ctrl+v ctrl+x ctrl+z ctrl+y ctrl+f ctrl+s ctrl+w ctrl+t ctrl+l`. Combinação = um `SendInput` com o modificador sempre solto no fim; `repeat` só nas simples. Sem Win+qualquer coisa; sem Ctrl+Alt+Del.
- **PWA:** fila junta os comandos a cada 40 ms (entre dois cliques vale o último movimento). Modo "Touchpad" (`localStorage` `notch.screen.mode.v1`): 1 dedo move o ponteiro (delta ÷ zoom), toque = clique, 2 dedos toque = direito, 2 dedos arrastar = rolar, ponteiro desenhado no celular. "Toque direto" continua. Fileira: `Esc Tab ←↑↓→ Del` / `Ctrl+C Ctrl+V Ctrl+Z Ctrl+A Alt+Tab`.

**Testes da executora:** `parseInput` em lote (ordem, parada no erro, `done`, peso, corpo grande); as três listas iguais; C# compila num `powershell.exe` separado; interface; cena **slot 132** `celular-tela-controle`. **Nenhuma injeção de verdade nos testes.**

**Roteiro real (FACEIT fechado):** copiar e colar com Ctrl+C/Ctrl+V; Alt+Tab; touchpad e rolar com 2 dedos; Esc físico corta; mouse do PC pausa; com `GCAC.exe` falso aberto, tudo recusado.

**Riscos:** Alt+F4 e Ctrl+W fecham coisas (aceito); modificador preso se o capturador morrer (soltar no `finally` e ao sair).

## 10. CX6 — Sessão da tela mais longa (P/M; **host**, a única no host)
**Objetivo:** Ajustes › Celular › "Cada sessão dura" **5, 15 ou 30 min** (padrão 5). 30 s antes do fim aparece no celular "[Continuar +N min]", que renova sem fechar a imagem nem abrir outro capturador; o PC mostra o cartão de novo.

**Arquivos:** `host/screen-share.ps1`, `host/settings-extra.ps1`, `host/api.ps1` (`screen.renew` em `$API_ACTIONS`), `host/testes/tela.test.ps1`, `phone/tela.cs` (`LIFE_MAX_S` 35 min), `phone/screen.js` (`renew`), `phone/server.js`, `phone/testes/tela.test.js`, `ui/src/components/settings-phone-screen.tsx`, `ui/src/lib/settings.ts`, `ui/src/contracts/messages.ts`, `ui/src/contracts/files.ts`, `ui/src/phone/screen.tsx`, `screen-api.ts`, `CONTRATOS.md` §2.11, §3.1, §5 e §9; novo `ui/tools/scenes/celular-tela-renovar.mjs`.

**Contratos:**
- `celular.minutosTela` ↔ `phone.screenMinutes`, `5 | 15 | 30`; ausente ou inválido = 5.
- Ação `screen.renew` (`jogo` no Modo Jogo; só com sessão aberta): regrava o `tela.ativa` com a mesma `sessao`, `tela` e `controle` e `ate` = agora + minutos; conta no limite de 6 sessões em 10 min; manda `screenShare` de novo (cartão por 6 s). O capturador já relê o `ate` [V, `tela.cs` ~l.248].
- **`POST /api/screen/renew`** → **200** igual ao `start` (`until` novo, mesma sessão); **409** `parada`/`ocupada`/`jogo`/`tela-desligada`; **429** `limite`.

**Passos:** 1. Host (constante da config, `Invoke-ScreenApi` com `renew`, BOM). 2. `api.ps1`. 3. Ponte. 4. Ajuste no PC. 5. Faixa no celular.

**Testes da executora:** parser dos `.ps1`; `tela.test.ps1` com relógio falso (renovar mantém a sessão; sem sessão recusa; limite conta; `ate` certo para 5, 15 e 30); `host-lint`; `cs-bundle`; `api.test.ps1`; o teste que compara as ações da ponte com `$API_ACTIONS`; ponte; interface; cena **slot 133**.

**Roteiro real:** ajuste em 15 → sessão de 15 min → "Continuar" aos 14:30 sem piscar → cartão de novo → Modo Jogo corta.

**Ordem:** depois da CX5, sozinha no host. **Riscos:** mais tempo de tela exposta (padrão 5, aviso a cada renovação, cortes de hoje).

## 11. CX7 — App mais leve e direto (M; ponte + PWA)
**Objetivo:** uma consulta só, que segura até haver novidade, no lugar de quatro relógios de 3 s; o app abre direto no note de sempre; vibração curta nas ações.

**Arquivos (exclusivos):** novos `notch2/phone/summary.js`, `notch2/phone/testes/resumo.test.js`, `notch2/ui/src/phone/note-live.ts`, `notch2/ui/tools/testes/resumo.test.mjs`, `notch2/ui/tools/scenes/celular-resumo.mjs`; alterados `phone/server.js`, `ui/src/phone/phone-api.ts`, `phone-app.tsx`, `control.tsx`, `clipboard.tsx`, `download.tsx`, `panel-app.tsx`, `panel-store.ts`, `CONTRATOS.md` §9.

**Contratos:**
- **`GET /api/summary?since=<etag>`** (Bearer) → 200 `{ etag, state, pc, clipboard, outbox }` (mesmos formatos das rotas de hoje; `clipboard` pode ser `null`).
- Segura até 20 s com o `etag` igual; pedido do Claude, área de transferência, arquivo e mudança do notch ou do Modo Jogo voltam na hora; números do PC no máximo a cada 5 s.
- Uma por aparelho (**429**); a ponte lê o `state.get` só enquanto há alguém esperando, com o cache de 2 s. As rotas antigas continuam.
- **PWA:** `note-live.ts` é a fonte única do detalhe; tela escondida = nenhuma consulta; volta a 3 s com ponte antiga (404); `notch.panel.last.v1` = `{ id, at }` (com um note só, ou usado nos últimos 10 min, abre direto nele; "‹ Notes" volta à lista); `navigator.vibrate(10)` em Permitir/Negar e nos botões de energia e ação.

**Testes da executora:** `resumo.test.js` (segura, volta na hora com cada evento, teto de 5 s, cancelada ao desconectar, 429, sem Bearer); interface (loja, plano B 404, abrir direto); cena **slot 134**.

**Roteiro real:** abrir o app → cai direto no Avell; pedido do Claude aparece em < 1 s; contar pedidos com a tela parada por 1 min; bateria em 30 min (comparação grosseira).

**Riscos:** um long-poll a mais pelo `serve` (o do espelho já funciona [V]); fonte nova em três telas (cenas antigas do celular sem ERRADO na junção).

## 12. Fora (e por quê)
- **TailRemote, RustDesk, Sunshine e Chrome Remote Desktop:** §2.
- **Vídeo H.264 nosso** (Media Foundation no capturador + WebCodecs ou MSE): salto para 30–60 q/s, mas G+ e cheio de interop COM em C# 5. Só como pesquisa, se depois da CX3 ainda for lento para o uso dele.
- **Ponte que sobrevive ao reinício do notch:** M no host, ganho pequeno depois da CX1. Só se incomodar.
- **Destravar a tela de bloqueio pelo celular:** exige serviço SYSTEM e admin. Fora, de propósito.
- **Linux e ThinkPad sem Tailscale:** sem mudança.

## 13. Docs a atualizar na junção (orquestradora)
`notch2/CONTRATOS.md` em cada fase; `docs/quadro.md` (as 7 partes, a ordem e o `Hub - notch #N` de cada uma); `NOTCH2.md`; `LOG.md` (desfazer com `git revert` e `npm run build`; o app do celular atualiza sozinho); `docs/planos/celular.md` com uma linha apontando para este plano.

## 14. Perguntas ao Gustavo (com recomendação)
1. **TailRemote:** instalar mesmo assim no Avell? **Recomendação: não.** Se sim: exceção escrita à regra do winget; `Get-AuthenticodeSignature` em cada exe; firewall só na interface do Tailscale (apagando a do instalador nos outros perfis); teste com FACEIT e Gamers Club antes de jogar; nunca no ThinkPad.
2. **Ação dele no celular:** no Tailscale do Android, "VPN sempre ativa"; Tailscale e Chrome sem restrição de bateria no HyperOS; testar uma vez no Wi-Fi de casa se o selo da CX2 fica "Direta".
3. **Depois da CX3:** a tela ficou boa para ver, clicar e ler? Se quiser vídeo ou jogo pelo celular, aí vale planejar o H.264 ou um app à parte (**recomendação:** Sunshine + Moonlight, só no Avell).

Premissas assumidas (ele pode vetar): sessão padrão de 5 min com 15 e 30 de opção; "Economia de dados" ligada sozinha no 4G; abrir direto no último note; fileira de teclas da CX5 com Alt+F4 e Ctrl+W.

## Fontes
- [Repositório do TailRemote](https://github.com/LewisOrton/tailremote)
- [Releases do TailRemote](https://github.com/LewisOrton/tailremote/releases)
- [README do TailRemote](https://raw.githubusercontent.com/LewisOrton/tailremote/main/README.md)
- [FOSS Post sobre o lançamento](https://fosspost.org/tailremote-launches-as-an-open-source-zero-relay-browser-based-remote-desktop/)
- [Dica RustDesk + Tailscale (Thurrott)](https://www.thurrott.com/windows/windows-11/344923/tip-rustdesk-tailscale-for-remote-desktop)
