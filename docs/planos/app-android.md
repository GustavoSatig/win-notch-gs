# Celular › App Android próprio

> **Estado (01/01/2027): parcial.** Na main: parte 1 (conectar). Vale sobre a §9 de `docs/planos/celular-avisos-melhores.md` e sobre o antigo "decidido não fazer".

**[V]** = conferido no código, na máquina ou na fonte citada. **[S]** = suposição a confirmar. Caminhos relativos à raiz do repositório.

## 1. Objetivo

App Android nativo e pequeno em `notch2/android/`:
1. Pedido do Claude acende a tela bloqueada.
2. Permitir com a digital; Negar sem.
3. Aviso confiável, com botões, que some quando o pedido é respondido.
4. Widget na tela inicial e botão nos ajustes rápidos.
5. Opcional: ilha sobre outros apps.
6. Depois: painel dentro do app e começar sessão do Claude.

**Fica de fora:** iPhone, Play Store, Linux, ThinkPad como máquina de build, conta Firebase, "sempre permitir", aprovar plano, permitir comando perigoso ou cortado, responder pergunta em tela nativa (abre o painel), marca, mascote, sons e desenho do Coucou.

## 2. Decisões

### 2.1 Qual tipo de app

| | (a) Kotlin + painel atual | (b) Tudo nativo | (c) Flutter |
|---|---|---|---|
| Código novo | só avisos, digital, widget, botão e parear | refazer cerca de 60 arquivos de `ui/src/phone` (tela do PC, touchpad, espelho, arquivos) | telas em Dart **e** o mesmo Kotlin de (a) |
| Aviso, widget, ajustes rápidos, ilha, chave com digital | direto | direto | precisa de Kotlin do mesmo jeito |
| Painel igual ao do PC | sim, é o mesmo | duas interfaces para manter | duas interfaces |
| Tamanho | poucos MB [S] | poucos MB [S] | 62,8 MB no app de treinos [V] |
| Smart App Control | passou aqui em 28/12 [V] | igual | já bloqueou `dart.exe` (27/09) e bibliotecas do Dart (01 e 07/10) [V] |

**Recomendação: (a), em Kotlin + Compose.** É o menor código e não duplica o painel.
- **Primeira versão:** o botão "Abrir o painel" abre o app de navegador de hoje, que continua funcionando inteiro. O painel dentro do app fica na parte 7.
- **TWA não serve** [S]: a verificação do domínio precisa alcançar o endereço, que só existe na tailnet. E o aviso continuaria sendo do Chrome, sem digital nem controle da tela bloqueada.

### 2.2 Como o aviso chega

| | Bateria | HyperOS matando o segundo plano | Conta ou chave dele |
|---|---|---|---|
| **Web Push pelo Google Play Services, sem Firebase** | nenhuma conexão nossa | quem escuta é o Google; pode exigir "Início automático" [S] | **nenhuma** |
| Conexão mantida com o PC (como o Coucou) | serviço fixo, mais o Tailscale sempre acordado | o mais frágil | nenhuma |
| ntfy / UnifiedPush | conexão do app ntfy | igual à anterior, mais um app para proteger | nenhuma (servidor público) ou servidor próprio |
| FCM com projeto Firebase | igual à primeira | igual à primeira | conta, projeto e chave de serviço |

**Recomendação: a primeira.** A ponte já faz tudo:
- Manda Web Push com VAPID e cifra de ponta a ponta, e aceita `fcm.googleapis.com` (`notch2/phone/push.js`) [V].
- A biblioteca `org.unifiedpush.android:embedded-fcm-distributor` (Apache 2.0) registra o app no Play Services com a chave VAPID da ponte. Ela devolve `https://fcm.googleapis.com/fcm/send/<token>`, sem `google-services.json` nem bibliotecas do Google [V, fonte da 3.1.0].
- O `connector` gera a chave do aparelho, decifra e entrega `pubKey` e `auth`, os mesmos campos de `POST /api/push/subscribe` [V, fonte da 3.3.6].
- **A ponte não muda nada no push.** O Google vê horário, tamanho e endereço de entrega, nunca o conteúdo: é o mesmo caminho do aviso de hoje.

**Porteira:** nada depois da parte 2 começa sem o teste da §8.2 passar no POCO. Se falhar:
1. conferir a lista do HyperOS (§5, parte 2);
2. ntfy: a mesma biblioteca aceita, e a ponte só ganha um endereço em `PUSH_HOSTS`;
3. conexão mantida: serviço em primeiro plano, só se ele ligar. Escrever o plano quando for preciso.

### 2.3 Permitir com a digital, conferido no PC

Só pedir a digital na tela do celular deixaria um token roubado permitir. Então o app **assina** a permissão:
- Ao parear, cria uma chave P-256 no Keystore que só funciona com digital ou senha da tela, a cada uso, e manda a parte pública.
- Aparelho com chave registrada só consegue `allow` com a assinatura. Sem ela, a ponte recusa. Negar não pede nada.
- Perigoso continua recusado pela ponte (`so-no-pc`) mesmo com digital.
- O painel do navegador (sem chave) continua permitindo como hoje. Por isso o app orienta a desligar os avisos de lá, mas o acesso do navegador ao painel não muda.

### 2.4 Token
AES-256-GCM com chave do Android Keystore e o bloco cifrado em `SharedPreferences`. `allowBackup=false`. Essa chave não pede digital, porque o aviso precisa buscar o texto com a tela bloqueada.

### 2.5 O que veio do Coucou
O código Android dele é MIT (© Rhytam Biswas); nome, mascote, ícone e sons **não** são [V].
- **Ideias aproveitadas:** acender a tela sem destravar, Negar por receptor interno, atividade não exportada para Permitir, widget atualizado só quando muda, botão nos ajustes rápidos.
- **Não aproveitado:** rede local, descoberta mDNS, certificado fixado, relé na Cloudflare e conexão sempre aberta. O Tailscale resolve.
- Se algum trecho for copiado, guardar o aviso MIT em `notch2/android/LICENCAS.txt`.

## 3. A máquina: o que foi conferido

| Item | Resultado |
|---|---|
| Smart App Control | ligado [V] |
| `aapt2`, `aapt`, `zipalign`, `adb` e emulador do SDK | assinados pelo Google, válidos [V] |
| **`aapt2` que o Gradle baixa (8.13.0)** | **sem assinatura** [V] |
| DLLs do Gradle (`native-platform`, `jansi`, `fileevents`) | sem assinatura [V] |
| Gera APK mesmo assim? | **Sim.** APK de debug em 28/12/2026 no `trivium-cooking-calculator` (AGP 8.13.0, Gradle 9.3.1) e nenhum bloqueio de Gradle ou `aapt2` no registro desde 09/09 [V] |
| SDK | plataformas 34 a 37, build-tools 35 e 36 [V] |
| Emulador | 109 binários assinados, aceleração disponível [V]. **Falta a imagem do Android** (cerca de 2 GB [S]) |
| Disco | 71 GB livres [V] |

**Risco:** o que não é assinado passa por reputação. Versão nova do AGP traz um `aapt2` novo, que pode ser bloqueado.
- **Fixar:** AGP 8.13.0, Gradle 9.3.1, compileSdk e targetSdk 36. Kotlin 2.4.0, porque as bibliotecas de push pedem compilador 2.2 ou mais [S: combinação com o AGP 8.13 a confirmar na parte 1].
- **Se bloquear:** `android.aapt2FromMavenOverride` apontando para o `aapt2.exe` assinado do SDK, no `gradle.properties` do usuário, nunca no repositório [S].
- **Proibido:** Robolectric, Room/KSP, testes de captura do Compose e qualquer coisa que traga DLL nova.
- O CI no Linux é a rede de segurança.

## 4. Arquitetura

```
hook do Claude -> pedidos/<id>.json -> ponte (127.0.0.1) --Web Push cifrado--> Google --> app (acorda)
                                          ^                                                 |
                                          +---- tailscale serve (HTTPS, só a tailnet) <-----+
                                             GET /api/notice?r=   POST /api/claude/answer
```

`notch2/android/`, um módulo `app`, pacote `dev.gustavosatig.notch`, nome "Notch", minSdk 31.
- `core/`: regras puras, sem Android, testáveis na JVM.
- `link/`: cliente HTTP da ponte (`HttpURLConnection`, sem OkHttp).
- `app/`: Keystore, push, avisos, widget, botão.
- `ui/`: poucas telas em Compose, tema claro e escuro, textos em português.

**Bibliotecas:** Compose, `androidx.core`, `connector` 3.3.6, `embedded-fcm-distributor` 3.1.0, `play-services-code-scanner` 16.1.0 (lê o QR sem pedir câmera). Nos testes: JUnit 4 e `org.json`. Mais nada sem combinar.

**Regras do cliente HTTP:**
- Só `https`, host `*.ts.net`, porta 443 ou 8443; sem seguir redirecionamento; resposta até 64 KB; 4 s para conectar e 6 s para ler.
- O token de um PC só vai ao endereço dele.
- Texto claro proibido no manifesto. Exceção só no build de debug, para `10.0.2.2` (ponte de teste).
- **Log:** só evento e código. Nunca IP, host, nome, login, token, id de pedido ou texto. No release o R8 remove `android.util.Log`, inclusive o das bibliotecas.

## 5. Partes

| Parte | Nome | Tam. | Mexe em | Depende de |
|---|---|---|---|---|
| 1 | Celular › App Android: parear e guardar o acesso (parte 1 de 8) | M | `notch2/android` | — |
| 2 | Celular › App Android: aviso que acende a tela (parte 2 de 8) | M | `notch2/android` | 1 |
| 3 | Celular › App Android: permitir com a digital (parte 3 de 8) | M | ponte, depois `notch2/android` | ponte: nada; app: 2 |
| 4 | Celular › App Android: assinar e distribuir (parte 4 de 8) | P | `scripts`, CI, docs | 1 |
| 5 | Celular › App Android: widget e ajustes rápidos (parte 5 de 8) | M | ponte + `notch2/android` | 3 |
| 6 | Celular › App Android: ilha (parte 6 de 8) | M | `notch2/android` | 3 |
| 7 | Celular › App Android: painel dentro do app (parte 7 de 8) | G | `notch2/android` + `ui/src/phone` | 3 |
| 8 | Celular › App Android: começar sessão (parte 8 de 8) | P ou G | ver a pergunta 1 | 7 |

**Primeira versão (0.1.0) = partes 1 a 4.** Já entrega o principal: pedido na tela bloqueada, Permitir com digital, Negar na hora.

**Paralelo:** a metade "ponte" da parte 3 roda junto com a 1, porque os arquivos não se cruzam. A 4 roda junto com a 2. De resto, o que toca `notch2/android` vai uma por vez. Nenhuma parte de 1 a 7 mexe no host.

### Parte 1 — Parear e guardar o acesso

**Cria (exclusivos):** em `notch2/android/`: `settings.gradle.kts`, `build.gradle.kts`, `gradle.properties`, wrapper, `.gitignore`, `app/build.gradle.kts`, `proguard-rules.pro`, manifesto, recursos, `core/NoteAddress.kt`, `core/Note.kt`, `core/BridgeError.kt`, `link/BridgeClient.kt`, `app/SecureStore.kt`, `MainActivity.kt`, `ui/HomeScreen.kt`, `ui/PairScreen.kt` e testes em `src/test`.

1. Projeto com as versões da §3. `.gitignore`: `build/`, `.gradle/`, `local.properties`, `*.jks`, `*.keystore`, `*.apk`.
2. `NoteAddress`: mesmo formato do QR de hoje, `https://<máquina>.<tailnet>.ts.net[:8443]/#parear=<código>`. Casos iguais aos de `phone-logic.ts`.
3. Parear: ler o QR ou colar o link, **confirmar o nome do endereço**, `POST /api/pair`, guardar cifrado. Até 8 PCs, como o painel.
4. Início: cartão por PC com nome, "conectado", "notch fechado", "sem alcance" ou "em Modo Jogo" (`GET /api/state`, ao abrir e ao puxar para atualizar, sem consulta em laço). Botões "Abrir o painel" e "Remover".
5. "Remover": `DELETE /api/device`, apaga a chave e o registro local mesmo sem alcance.
6. Erros em palavras: 401 "Conecte de novo pelo QR"; 403 `dono` "Conta do Tailscale diferente"; 503 tenta de novo em 2 s, até 3 vezes; sem rede "Sem alcance. O Tailscale está ligado?".
7. Ícone próprio, feito a partir do `icon-512.png` do painel.

O app conta como mais um aparelho no limite de 5 por PC.

### Parte 2 — Aviso que acende a tela

**Cria:** `core/PushPayload.kt`, `core/NoticePlan.kt`, `app/NotchPushService.kt`, `app/PushRegistration.kt`, `app/Notices.kt`, `app/DenyReceiver.kt`, `ui/RequestScreen.kt`, `ui/HealthScreen.kt`. **Altera:** manifesto, `MainActivity.kt`, `HomeScreen.kt`.

1. Registro: `GET /api/push/key` → `register` com `instance` = id do PC e a chave VAPID → `onNewEndpoint` → `POST /api/push/subscribe` com `v: 3`. Distribuidor: o embutido no próprio app. `onNewEndpoint` pode voltar a qualquer hora: reinscreve sempre.
2. Ao abrir o app: `GET /api/push/status`; `lost` ou `off` registra de novo, se ele não desligou.
3. Chegou `claude`: busca `GET /api/notice?r=` por até 2,5 s e mostra. Resposta tardia (até 8 s) troca o texto sem som, só se o aviso ainda estiver na bandeja.
4. Um aviso por pedido (tag = `r`).

| Caso | Aviso |
|---|---|
| Permissão normal | título e linha da ponte, **Negar** e **Permitir** |
| Perigoso ou cortado | texto com "Só no PC" e só **Negar** |
| Pergunta, fila, plano, vários | texto; o toque abre o painel |
| Sem resposta da ponte | "Claude precisa de você", sem botões; o toque tenta de novo |
| Já saiu | não mostra nada |

5. **Acender a tela:** canal "Pedidos do Claude" em importância alta e `WakeLock` de tela por 6 s. Não destrava e não pede a permissão de tela cheia. Ajuste "Acender a tela", ligado.
6. **Tela bloqueada:** visibilidade privada; quem decide se o texto aparece é o Android (decisão dele de 29/12). A versão pública diz só "Claude precisa de você".
7. **Negar** age com a tela bloqueada, pelo receptor interno: `POST /api/claude/answer` com prazo de 8 s. Falhou: o aviso volta com "Não consegui responder. Toque para tentar".
8. `clear` cancela o aviso em silêncio. Todo aviso de pedido some sozinho no fim do prazo de 9,5 min.
9. `done` (só no Modo fino), `clip` e `file`: canal sem som, abrem o painel. `test`: "Aviso de teste". Tipo desconhecido: ignora.
10. Tela "Avisos": permissão, última entrega, "Mandar um aviso de teste" e a lista do HyperOS com atalho para cada ajuste: bateria "Sem restrições" e "Início automático" para o Notch **e** o Tailscale, VPN sempre ativa. Se o atalho da Xiaomi não abrir, cai nos detalhes do app.
11. Pareou: lembrar de desligar os avisos no painel do navegador, senão chegam em dobro.

Nesta parte ainda não existe o botão Permitir; ele entra na 3.

### Parte 3 — Permitir com a digital

**Ponte. Altera (exclusivos):** `notch2/phone/auth.js`, `notch2/phone/server.js`, `notch2/CONTRATOS.md` (seção 9). **Cria:** `notch2/phone/testes/app-digital.test.js`.
**App. Cria:** `core/AllowProof.kt`, `app/AllowKey.kt`, `app/AllowActivity.kt`. **Altera:** `SecureStore.kt`, `BridgeClient.kt`, `Notices.kt`, `RequestScreen.kt`.

1. Ponte: contratos da §6.1 e §6.2.
2. App: chave por PC, criada **antes** de parear, `setUserAuthenticationRequired(true)` com digital forte ou senha da tela e validade zero (uma digital por assinatura).
3. Tocar em Permitir abre `AllowActivity` (não exportada, fora dos recentes), que busca o pedido de novo, mostra o que vai rodar, pede a digital com `CryptoObject`, assina e envia.
4. Aparece por cima da tela bloqueada, sem destravar o aparelho. Com o ajuste "Mostrar o pedido com a tela bloqueada" desligado, pede para desbloquear antes.
5. Aparelho sem bloqueio de tela: sem Permitir, com a explicação. Chave perdida: "Pareie de novo".
6. Quem pareou na parte 1 sem chave precisa parear de novo. Como a 0.1.0 só sai depois da 4, isso atinge só teste.

### Parte 4 — Assinar e distribuir

**Cria:** `scripts/montar-app-android.ps1` (BOM), `.github/workflows/android.yml`, `notch2/android/assinatura.json` (só a impressão digital **pública** do certificado). **Altera:** `app/build.gradle.kts`, `docs/release-notas-modelo.md`, `notch2/INSTALAR.md`.

1. **Chave fora do git** (o repositório é público [V]): `%USERPROFILE%\.notch-android\notch.jks`. O Gustavo cria com `keytool`, que pede a senha na tela. A senha fica no gerenciador dele e no `gradle.properties` do **usuário**. Nunca no chat, nunca lida por sessão.
2. `assembleRelease` usa a chave se existir; sem ela sai **sem assinatura**, nunca com a de debug.
3. O script compila, confere a assinatura contra `assinatura.json`, recusa APK de debug e gera `notch-android.apk` + `.sha256` fora do repositório.
4. **Na release do próprio Notch** (`gh release upload`), **nunca em release separada**: ela viraria a `/releases/latest` e quebraria os comandos de instalar do PC, e o `release-ui.yml` falharia por versão diferente [V]. Toda release nova reanexa o APK atual, mesmo sem mudança.
5. CI: teste, lint e APK de debug quando muda `notch2/android/**`. Sem segredo nenhum.
6. Versão própria do app (`versionCode` sempre sobe).

**Instalar no POCO:** a primeira vez por cabo (`adb install`). Depois, baixando da release.

**Regra nova do Google para instalar fora da loja:** o Brasil está na primeira leva desde 30/09/2026.
- As páginas do Google se contradizem. O FAQ diz que APK baixado direto ainda não é afetado; a página da conta limitada diz que app não registrado deixa de instalar [V].
- Por cabo sempre funciona [V].
- Se bloquear: conta gratuita de "distribuição limitada" (até 50 aparelhos, sem documento, mas pede conta Google com verificação em duas etapas e perfil de pagamentos) ou o "fluxo avançado" do Android (espera de 24 h, uma vez).

### Parte 5 — Widget e ajustes rápidos

**Ponte. Cria:** `notch2/phone/glance.js`, `notch2/phone/testes/resumo-app.test.js`. **Altera:** `server.js`, `actions.js` (exportar `readUsage`), `notch2/CONTRATOS.md`.
**App. Cria:** `core/Glance.kt`, `app/NotchWidget.kt`, `app/NotchTile.kt`, layouts do widget.

1. Um widget redimensionável (`RemoteViews`, sem biblioteca nova): PC, quantos pedidos esperam, sessões trabalhando, uso de 5 h e da semana, hora da leitura. Só nomes e números, **nunca comando**.
2. Atualiza com push, ao abrir o app, no botão de atualizar e a cada 30 min pelo Android. Nenhum serviço fixo.
3. Sem alcance: mantém a última leitura esmaecida com a hora.
4. Ajustes rápidos: consulta só quando a gaveta abre (prazo de 3 s): "2 esperando", "Trabalhando", "Livre" ou "Sem alcance". O toque abre o pedido, se houver um, ou o app.
5. Nenhum dos dois permite nem nega.

### Parte 6 — Ilha

**Cria:** `core/IslandPolicy.kt`, `app/Island.kt`, e um item em Ajustes do app.

1. **Primeiro a sonda:** marcar o aviso do pedido como "Live Update" do Android 16, com contagem até o prazo. O fabricante pode impor critérios próprios [V], e não sei se o HyperOS mostra isso na ilha dele [S]. Se mostrar bem, **a parte termina aqui**, sem permissão nova.
2. Senão: pílula própria por cima dos apps, **desligada por padrão**, com a permissão "Sobrepor a outros apps". Só com a tela acesa e desbloqueada, 10 s por pedido, com título, **Negar** e **Abrir**. Sem comando, sem animação em laço, sem serviço fixo.

### Parte 7 — Painel dentro do app

**App. Cria:** `app/PanelActivity.kt`, `app/PanelBridge.kt`. **Altera:** `HomeScreen.kt`.
**Painel. Cria:** `notch2/ui/src/phone/native-app.ts`, `notch2/ui/tools/testes/app-android.test.mjs`. **Altera:** `panel-store.ts`, `panel-app.tsx`, `phone-app.tsx`, `phone-api.ts`, `scan.tsx`, `push-card.tsx`, `notch2/CONTRATOS.md`.

1. WebView só no endereço exato do PC escolhido como origem; link de fora abre no navegador.
2. Contrato da §6.4: o app entrega os acessos **na memória da página**. Dentro do app, o painel não grava token em `localStorage` nem no IndexedDB.
3. Permitir no painel pede a assinatura ao app.
4. Lacunas do WebView a cobrir: escolher arquivo, salvar arquivo baixado, tela acesa na sessão de tela, tela cheia, botão voltar, `intent://`. Bateria e área de transferência: testar e cair no texto de "não disponível".
5. O painel tem de responder "pronto" em 3 s. PC com notch antigo não responde: abre no navegador, como na 0.1.0.

Plano detalhado antes de abrir a executora, com o que o uso da 0.1.0 mostrar.

### Parte 8 — Começar sessão pelo celular

**Já existe pronto:** o Remote Control do Claude. `claude remote-control` no PC, ou a opção de começar sessões novas no Claude Desktop, deixa o app oficial do Claude abrir sessão no PC, sem porta aberta [V, documentação].
- **Recomendado (P):** um botão "Nova sessão no app do Claude" e o passo a passo de ligar no PC. Nenhum texto passa pelo notch.
- **Alternativa (G, mexe no host):** contrato da §6.5. Muda a regra de hoje de que o celular nunca manda texto livre ao Claude fora da fila.

## 6. Contratos novos na ponte

Toda rota segue a ordem de hoje: Host → Origin → dono do Tailscale → Bearer. O app não manda `Origin`, e a ponte já aceita isso [V]. **Nenhuma porta nova, nada no firewall, nada no Funnel.**

### 6.1 Parear com chave (parte 3)
`POST /api/pair { code, name, app?: { v: 1, allowKey } }`
- `allowKey` = chave pública P-256 em SPKI DER, base64url sem preenchimento. Inválida = **400** `pedido`, **sem gastar o código**.
- Resposta ganha `app: 1` quando a chave foi guardada. Ponte antiga ignora e responde como hoje; o app funciona igual, só sem a conferência no PC.
- `aparelhos.json`: campo opcional `allowKey` por aparelho. `load()` precisa preservá-lo, porque hoje descarta campo desconhecido [V]. Não vai ao `estado.json` nem ao log. Não há rota para trocar a chave: só pareando de novo.

### 6.2 Responder com prova (parte 3)
`POST /api/claude/answer { id, decision, answers?, proof? }`
- Texto assinado (UTF-8, quebras `\n`): `notch-allow-1`, `<deviceId>`, `<id>`, `<decision>`.
- `proof` = ECDSA P-256 com SHA-256, assinatura DER em base64url, até 100 caracteres.
- Aparelho com `allowKey` e `decision: 'allow'`: sem prova ou prova errada = **403** `{ error: 'digital' }`, antes de gravar qualquer resposta.
- `deny`, `terminal` e `answer` não pedem prova. Aparelho sem `allowKey`: igual a hoje.
- Perigoso + `allow` continua **400** `so-no-pc`, com prova ou sem.
- Repetir a mesma prova não adianta: o id é único e a primeira resposta vale.
- Log: só "permitir sem a prova do aparelho: recusado".

### 6.3 Resumo curto (parte 5)
`GET /api/glance` → `{ v: 1, pc: { name }, notch: { alive }, gameMode, claude: { waiting, working, done, next: { id, kind, title } | null }, usage: [{ plan, windows }] }`
- Até 2 contas em `usage`, no formato que `/api/pc` já usa. `title` é o da ferramenta ("Rodar comando"), nunca a linha com o comando.
- Não pergunta nada ao host e responde na hora.
- **Não conta como "o aparelho consultou a ponte".** Senão o widget impediria o aviso de sumir quando ele responde no PC. 404 = ponte antiga, e o app usa `/api/state`.

### 6.4 App ↔ painel (parte 7)
Canal `NotchApp` por `WebViewCompat.addWebMessageListener`, liberado só para a origem exata.

| Página → app | App → página |
|---|---|
| `{ t: 'ready', v: 1 }` | `{ t: 'notes', items: [...] }` (campos de `TailnetNote`) |
| `{ t: 'sign', note, id }` | `{ t: 'signed', id, proof }` ou `{ t: 'signed', id, error }` |
| `{ t: 'scan' }` / `{ t: 'remove', note }` | `{ t: 'notes', items }` de novo |
| `{ t: 'keepAwake', on }` | — |

O app mostra na própria janela da digital o que será permitido, buscado por ele. Nunca confia no texto vindo da página.

### 6.5 Começar sessão pelo notch (só se for a escolha)
- `GET /api/claude/projects` → `{ items: [{ id, name }] }`, ids opacos, sem caminho.
- `POST /api/claude/launch { id, project, prompt, proof }`, até 4.000 caracteres; a prova assina também o SHA-256 do texto.
- Ajuste no PC **desligado por padrão**, modo de permissão normal sempre, recusa em Modo Jogo, tela bloqueada ou notch fechado, 1 a cada 30 s. O texto nunca vai a log.

### 6.6 Push
Sem mudança: `{ t, n, p, id?, r? }`, `{ t: 'done', p, s }`, `{ t: 'test' }`, `{ t: 'clear', r }`, `{ t: 'clip' }`, `{ t: 'file' }`. O app se declara nível 3. **Nenhum texto de pedido ou sessão entra no push.**

## 7. Testes da executora (sem aparelho)

Modo leve do `.claude/agents/executor.md`. Em `notch2/android`: `gradlew.bat testDebugUnitTest lintDebug assembleDebug`, e `gradlew.bat --stop` no fim. Não liga o emulador, não instala nada no SDK, não cria chave de assinatura.

- **Parte 1:** link do QR (certo, `http`, outro domínio, porta, código curto, `ts.net` falso); token só no host dele; redirecionamento recusado; resposta grande cortada; cada erro vira o texto certo. Ponte de verdade: subir `server.js` com `NOTCH_DATA_DIR` temporário em porta aleatória, como no `ajuda.js`.
- **Parte 2:** cada linha da tabela de avisos; payload quebrado ou desconhecido; resposta tardia não ressuscita aviso dispensado; `clear`; expiração; dois PCs com o mesmo id não se misturam.
- **Parte 3, ponte (`node --test`):** prova certa, de outro aparelho, de outro pedido, de outra decisão, ausente, malformada; `deny` sem prova passa; perigoso com prova certa = `so-no-pc`; aparelho antigo igual a hoje; `allowKey` sobrevive a reiniciar; chave inválida não gasta o código. **Sentinela:** chave, prova, token, id, host e login zero vezes no `ponte.log`.
- **Parte 3, app:** um vetor fixo de texto e assinatura conferido pelos dois lados (JVM assina, Node valida).
- **Parte 4:** parser do `.ps1`; script recusa APK de debug; nenhum `*.jks` nem senha no `git status`.
- **Parte 5:** formato, tamanho, 404 e **que `/api/glance` não impede o `clear`**; texto do widget nos cinco estados.
- **Parte 7:** origem errada não recebe nada; dentro do app nenhum token em `localStorage` ou IndexedDB; sem `NotchApp` o painel fica igual.
- Suítes `notch2/phone/testes` e `notch2/ui/tools/testes` inteiras verdes.

**Orquestradora, no emulador:** baixar antes a imagem do Android 16 com Google Play, **com o ok do Gustavo**. Aceleração pelo Hyper-V, sem instalar driver. Ponte de teste com pasta temporária em `10.0.2.2` (o build de debug simula o cabeçalho do Tailscale). Dá para ver telas nos dois temas, avisos, Negar, digital simulada, widget, botão e pílula. Nada de emulador com a FACEIT ou o Modo Jogo ligados.

## 8. O que só o Gustavo testa no POCO

### 8.1 Preparo, uma vez
Depuração USB (o HyperOS pode pedir "Instalar via USB" à parte [S]), `adb install`, QR em Ajustes › Celular, a lista da tela "Avisos", e desligar os avisos no painel do navegador.

### 8.2 Porteira da parte 2
1. App fechado e **tirado dos recentes**, tela apagada, 10 avisos de teste em horas diferentes do dia. Passa com 9 chegando em até 10 s.
2. Repetir depois de 30 min parado, no Wi-Fi e no 4G.
3. Repetir depois de reiniciar o celular, sem abrir o app.
4. Anotar quantos vieram com o texto do pedido e quantos só com "Claude precisa de você" (Tailscale dormindo).
5. Uma noite inteira: gasto do app na tela de bateria.

### 8.3 Uso
1. Pedido comum com a tela bloqueada: acende; Negar funciona sem desbloquear.
2. Permitir: pede a digital, o Claude segue. Dedo errado e cancelar: nada acontece.
3. Comando perigoso inofensivo: sem Permitir; **negar no PC**.
4. Responder no PC: o aviso some do celular.
5. Modo Jogo: nenhum aviso. Tailscale do celular desligado: aviso genérico e erro claro ao responder.
6. Dois PCs pareados: cada aviso diz de qual é.
7. Partes 5 e 6: widget e botão no lançador da Xiaomi; ilha sobre outro app.
8. Conferir `ponte.log`: nenhum nome, IP, login ou id.

## 9. Riscos

| Risco | Cuidado |
|---|---|
| HyperOS segura o app até ligar "Início automático"; o aviso nativo pode sair **pior** que o do Chrome até lá | porteira da §8.2; manter os avisos do navegador até ela passar |
| Registro no Play Services sem Firebase falhar no aparelho | provar no começo da parte 2; caminhos 2 e 3 da §2.2 |
| Tailscale dormindo: aviso sem texto e resposta que não sai | texto genérico, nova tentativa no toque, nunca fingir que respondeu |
| Smart App Control barrar versão nova do Gradle ou do `aapt2` | versões fixas, `aapt2` assinado do SDK, CI no Linux |
| Regra do Google mudar em 2027 e travar a instalação | cabo sempre vale; conta limitada gratuita |
| Perder a chave de assinatura: o app não atualiza mais, só reinstalando e pareando de novo | cópia da chave e da senha no gerenciador dele |
| Painel do navegador ainda permite sem digital no mesmo celular | avisado na §2.3; some se ele remover o pareamento do navegador depois da parte 7 |
| Notch antigo regravar `aparelhos.json` sem a chave | o app sempre manda a prova; parear de novo restaura |
| O texto assinado não inclui o comando, só o id | o pedido não muda depois de criado; o app busca de novo antes da digital |
| Google vê horário e tamanho dos avisos | já é assim hoje; conteúdo cifrado |

**Desfazer:** desinstalar o app e "Desconectar" o aparelho em Ajustes › Celular. As mudanças da ponte são aditivas, e o painel do navegador continua igual em todas as partes.

## 10. Perguntas para o Gustavo

1. **Começar sessão do Claude pelo celular: usar o app oficial do Claude ou fazer pelo notch?** Recomendo o **app oficial**: já funciona, não abre porta e não cria um caminho de texto livre para o PC. O nosso app só leva até lá.
2. **Permitir com a tela ainda bloqueada, vendo o comando nela e só com a digital?** Recomendo **sim**, com um ajuste para exigir desbloquear antes. Negar sempre funciona bloqueado.
3. **A chave que assina o app fica só no Avell ou também no GitHub?** Recomendo **só no Avell**, com cópia no seu gerenciador de senhas. Cada versão sai do Avell, e a chave não fica num repositório público. Você cria a senha; ela não passa pelo chat.

**Exige algo dele:** criar a chave (parte 4), autorizar o download da imagem do emulador, o cabo USB na primeira instalação e, só se o Google travar, a conta gratuita de distribuição limitada. **Não exige:** conta Firebase, chave de API, servidor nem conta paga.

Fontes: [Coucou](https://github.com/Louis-CFM/coucou), [distribuidor FCM do UnifiedPush](https://unifiedpush.org/kdoc/embedded_fcm_distributor/), [FAQ da verificação do Google](https://developer.android.com/developer-verification/guides/faq), [conta limitada](https://developer.android.com/developer-verification/guides/limited-distribution), [Live Updates](https://developer.android.com/develop/ui/views/notifications/live-update), [Remote Control](https://code.claude.com/docs/en/remote-control), [avisos em Xiaomi](https://help.pushwoosh.com/hc/en-us/articles/26443659354653-Why-are-push-notifications-not-being-delivered-to-my-Xiaomi-device).
