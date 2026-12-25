# Celular › Extras · Janelas › Visão de tarefas e Alt+Tab

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (12/12/2026, só leitura). **[V]** = conferido no código; **[S]** = suposição a confirmar. Decidido pela recomendação, sem perguntas. Slots de preview: **84** (AT), **85** (EV1), **86** (EV2), **87** (AS), **88** (WL2), **89** (JV1), **90** (JV2), **91** (TP). Na junção, conferir se as sessões #29–#31 usaram algum desses slots.
> **Nada aqui começa antes de juntar as sessões #29, #30 e #31**: todas as fases tocam `phone/server.js`, a PWA ou o host (§ "Conflitos").

| Código | Nome para o Gustavo | Tamanho |
| :--- | :--- | :--- |
| AT | Celular › Área de transferência entre o PC e o celular | M |
| EV1 | Celular › Mandar link e arquivo (parte 1 de 2): do celular para o PC | G |
| EV2 | Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular | M |
| AS | Celular › Atalhos | M |
| WL1 | Celular › Acordar o Avell (parte 1 de 2): teste no Avell, sem código — **arquivado (16/12)** | P |
| WL2 | Celular › Acordar o Avell (parte 2 de 2): botão "Acordar" no painel — **arquivado (16/12)** | M |
| JV1 | Janelas › Visão de tarefas do notch (parte 1 de 2): Win+Tab | G |
| JV2 | Janelas › Alt+Tab do notch (parte 2 de 2) | M |
| TP | Celular › Touchpad e teclado | M |
| SM | Celular › Celular como segundo monitor | só avaliação: **não fazer** |

**Ordem recomendada:** AT → EV1 → JV1 → EV2 → AS → TP → JV2, uma por vez (todas mexem no host). ~~WL1 pode rodar a qualquer hora (Avell, em casa, no cabo, com o Gustavo); WL2 só se a WL1 passar.~~ **Wake-on-LAN (WL1 e WL2) foi arquivado em 16/12/2026** (decisão do Gustavo; o note vive na tomada).

## 0. O que já existe [V]
- **Ponte** (`phone/server.js`): `readBody` corta em 4 KB (`BODY_MAX`) em toda rota; `server.requestTimeout = 15000`; ordem Host → Origin → dono → Bearer; `send` sempre JSON; `processRequests` lê `celular\pedidos\*.json` (host → ponte). `createPusher` (`push.js`) já manda a todas as inscrições (`store.list()`, ~linha 294).
- **API local** (`host/api.ps1`): lista branca `$API_ACTIONS` com `values`/`range`/`pattern`/`quiet`/`game`; tipos de plano `self`/`shell`/`ui`/`host`/`screen`; `Get-ApiContext`/`ConvertTo-ApiMessage` sem efeito colateral; limitador de 10 em 10 s; `Test-ApiFolders` confere a ACL. **Texto livre é proibido de propósito (§3.1):** por isso as fases AT e EV usam pastas próprias, não a API.
- **Tecla Win** (`winkey.cs`): um `WH_KEYBOARD_LL` numa thread própria (sem DLL injetada, sem handle em outro processo); `Decider` puro e testável; injeta `0xE8` marcado com `SELF_MAGIC` para cancelar o Iniciar; ignora teclas injetadas; contorna app elevado ou de área remota (`ForegroundBypass`). O gancho é **solto** (não só pausado) no Modo Jogo, em tela cheia, sem interface e com anti-cheat (`pausarAnticheat`, padrão `true`).
- **Miniaturas DWM** (`dock-thumbs.cs`): `Notch2.DockThumbs.Live.Show(dest, ids, ltrb)`, registro estático único, no máximo 6 (`$DOCK_THUMBS_MAX`); o DWM **não** recorta pela região da janela.
- **Foco:** `Notch2.Native.FocusWindow` (Alt injetado + `SetForegroundWindow`, sem piscar). Fechar janela: `Close-DockWindow` (`WM_CLOSE`). Lista de janelas do Alt+Tab: `[Notch2.Apps.Windows]::List($PID)`, da mais recente para a mais antiga, abrindo `PROCESS_QUERY_LIMITED_INFORMATION` em cada processo.
- **Janela do notch:** 900×420 DIPs (`$WINDOW_W`/`$WINDOW_H`). Arquivo solto no notch hoje é recusado (`use-drop-guard.ts`). WebView2 SDK `1.0.4370.26`; o host só lê `WebMessageAsJson` (`notch2.ps1:328`).
- Clipboard no host já é usado no thread da interface (STA): `[System.Windows.Clipboard]::GetText/SetText` (`agenda.ps1`, `chat.ps1`).

## 1. Decisões gerais
1. **Tudo por botão, nunca automático.** Nada sincroniza sozinho: nem área de transferência, nem pasta, nem histórico.
2. **Ponte ↔ host só por arquivos** (regra da §2.11). Cada fase ganha uma subpasta de `celular\` com a mesma ACL conferida por `Test-ApiFolders` (pasta insegura = recurso desligado e uma linha no log). Os arquivos de passagem vivem menos de 1 s e são apagados por quem lê. As duas pontas esvaziam a subpasta ao abrir e ao fechar.
3. **Push nunca leva conteúdo:** só `{ t }` (e no máximo um número). Texto, nome de arquivo e endereço só saem depois de Host + dono + Bearer.
4. **Log:** só eventos e códigos. Nunca texto, endereço, nome de arquivo, caminho, MAC nem título de janela.
5. **Espelho (NI1):** depois que a #30 juntar, todo tipo de mensagem novo entra nas listas do espelho. Os desta fase são `skip` (H→U) e `drop` (U→H): são coisas do PC. O teste das três listas falha se esquecer.
6. **Modo fino (MF), se já juntado:** o cartão "Abrir link do celular?" e a contagem de atalho entram na lista do que **fica**.
7. **Telas no celular:** cada recurso entra como seção da aba que a #30 criou para os controles do note (conferir o nome em `note-tabs.tsx` na junção). Nada de tela solta nova.

---

## AT — Celular › Área de transferência — M

**Objetivo:** dois botões. "Mandar para o celular" no notch manda o texto copiado no PC. "Mandar para o PC" no app põe o texto do celular na área de transferência do PC.
**Fora:** imagem e arquivo na área de transferência (só texto), sincronização automática, "Pegar do PC" pelo celular (a iniciativa fica com quem está no PC), histórico.

### Decisões
1. **Só texto, até 20 000 caracteres** (UTF-16). Na ponte, a rota aceita corpo de até 96 KB; as outras continuam com 4 KB.
2. **PC → celular:**
 - O host lê no thread da interface: `ContainsText`, depois `GetText`.
 - Recusa:
   - `vazio`: não há texto;
   - `grande`: mais que o limite;
   - `sensivel`: a área de transferência tem o formato `ExcludeClipboardContentFromMonitorProcessing`, que os gerenciadores de senha usam [S] (texto: "O app marcou o texto como senha. Não mandei.");
   - `sem-aparelho`: nenhum aparelho pareado;
   - `desligada`: a ponte não está ok.
 - O item fica **só na memória da ponte**: 2 min, **uso único** (o primeiro aparelho que pega leva).
3. **Celular:**
 - O push `{ t: 'clip' }` mostra "Texto do PC: toque para copiar" e abre `#nota=<id>&area`.
 - O app mostra a faixa "Texto do PC (123 caracteres) [Copiar] [Descartar]".
 - **Copiar** usa `navigator.clipboard.write([new ClipboardItem({ 'text/plain': <promessa do POST take> })])`, que é feito para gesto do usuário com busca assíncrona [S: Chrome Android].
 - Sem `ClipboardItem` com promessa, o texto aparece num campo já selecionado com "Toque e segure para copiar".
 - O texto **não** vai ao `localStorage` nem ao IndexedDB.
4. **Celular → PC:**
 - O botão "Mandar para o PC" lê `navigator.clipboard.readText()`, com o gesto e a permissão do Chrome.
 - Se a leitura falhar ou for negada: aparece o campo "Cole aqui" com [Mandar].
 - A ponte grava o pedido; o host aplica com `DataObject` texto + `CanIncludeInClipboardHistory` = 0 e `CanUploadToCloudClipboard` = 0 (DWORD 0 em `MemoryStream`) [S: conferir que o Win+V não guarda].
 - Até 3 tentativas de 50 ms se o Windows disser que a área de transferência está ocupada.
 - Cartão no notch: "Texto do celular copiado · 123 caracteres" por 3 s. O conteúdo nunca aparece.
5. **Modo Jogo:** "Mandar para o PC" passa, sem cartão (pôr texto na área de transferência não atrapalha o jogo). O botão do notch não existe no Modo Jogo (notch escondido).
6. **Onde fica o botão no PC:**
 - Cartão "Celular" novo na aba Note, só com `phone.available` e ao menos um aparelho: [Mandar o texto copiado] e a linha de estado ("Esperando o celular…", "Copiado no <aparelho>", "Venceu (2 min)").
 - A EV2 acrescenta "Mandar arquivo…" e a EV1 a lista "Chegou do celular".
 - O menu do botão direito não muda (já está cheio).

### Arquivos
- **Novos:**
- ponte: `notch2/phone/transfer.js`, `phone/testes/area.test.js`;
- host: `notch2/host/phone-transfer.ps1` (BOM), `host/testes/area.test.ps1`;
- celular: `ui/src/phone/clipboard.tsx`, `ui/src/phone/clipboard-logic.ts`;
- PC: `ui/src/components/phone-send-card.tsx`, `ui/src/hooks/use-phone-transfer.ts`, `ui/src/lib/phone-transfer.ts` (textos e parse, puro);
- testes e cena: `ui/tools/testes/area.test.mjs`, `ui/tools/scenes/celular-area.mjs`.
- **Alterados:**
- ponte: `phone/server.js` (rotas, limite por rota, `transfer` no estado), `phone/paths.js` (`transfer`), `phone/testes/servidor.test.js`;
- host: `host/notch2.ps1` (carrega depois de `phone.ps1`; `phoneClipSend`; `Stop-PhoneTransfer` no `Closed`), `host/phone.ps1` (passa `transfer` do `estado.json` ao `phone-transfer.ps1`);
- celular: `ui/phone-public/sw.js` (`t: 'clip'`), a aba de controles da PWA (#30), `phone-api.ts`;
- PC: `components/note-tab.tsx` (monta o cartão), `contracts/messages.ts`, `contracts/files.ts`, as listas do espelho (NI1);
- docs: `CONTRATOS.md` §2.11, §3, §9.

### Contratos
- **Pasta `celular\area\`** (ACL conferida):
- `para-celular.json` (host → ponte, `.tmp` + renomear): `{ v: 1, id: <16 hex>, text, createdAt, expiresAt }`. A ponte lê, guarda na memória e apaga na hora.
- `para-pc-<id>.json` (ponte → host): `{ v: 1, id, text, device: <nome do aparelho ≤ 40> }`. O host lê (≤ 96 KB, sem link), apaga e responde `resposta-<id>.json` `{ v: 1, id, ok, erro: null | 'falhou' | 'fechado' }`.
- A ponte espera a resposta por até 3 s; depois apaga o pedido e devolve `sem-resposta`.
- **`estado.json`** ganha `transfer: { out: { id, kind: 'clip', state: 'waiting' | 'taken' | 'expired', by: <nome do aparelho> | null } | null }`.
- **HTTP (Bearer):**

| Rota | Resposta |
| :--- | :--- |
| `GET /api/clipboard` | 200 `{ id, length, createdAt }` ou 204 (nada esperando). **Nunca o texto** |
| `POST /api/clipboard/take { id }` | 200 `{ text }` e apaga; 410 `sumiu` (outro levou ou venceu) |
| `POST /api/clipboard { text }` | 200 `{ ok: true }`; 400 `texto` (não é texto, vazio, > 20 000, tem NUL; `\r\n` vira `\n`); 409 `fechado`; 413; 429 (10 em 1 min); 504 `sem-resposta` |
- **Push:** `{ t: 'clip' }`, `tag` `clip-<note>`. Título: `<nome do note> · Texto do PC`.
- **Mensagens:**
- U→H `phoneClipSend {}`.
- H→U `phoneTransfer { out: { kind: 'clip', state: 'reading' | 'waiting' | 'taken' | 'expired' | 'refused', reason?: 'vazio' | 'grande' | 'sensivel' | 'sem-aparelho' | 'desligada', by?: string } | null, inbox: [{ id, kind: 'clip', at, length }] }`. Só quando muda; `inbox` até 10, só na memória.
- **Log:**
- host: `Área: para o celular ok|recusado <motivo>`, `Área: do celular ok`;
- ponte: `área: recebida do celular`, `área: levada pelo celular`.
- Nunca o tamanho nem o texto.

### Passos
1. `transfer.js` puro (validação, item único em memória, vencimento) e testes.
2. Rotas no `server.js`: `readBody` ganha o limite como parâmetro (96 KB só em `/api/clipboard`).
3. `phone-transfer.ps1`, com leitor e escritor trocáveis (`$script:CLIP_READ`, `$script:CLIP_WRITE`), `FolderWatch` e respostas.
4. Mensagens e `notch2.ps1`.
5. PWA: faixa, Copiar, Mandar, campo de colar; `sw.js`.
6. Cartão "Celular" na aba Note.
7. `CONTRATOS.md`.

### Testes da executora
- `node --test notch2/phone/testes`:
- uso único;
- vencimento com relógio falso;
- 410;
- limite de 20 000 e corpo de 96 KB só nessa rota (4 KB nas outras continua);
- sem Bearer 401, dono errado 403;
- **sentinela**: o texto "SEGREDO-AREA" nunca no `ponte.log`, no `estado.json` nem no push.
- `area.test.ps1`:
- leitor e escritor falsos;
- recusas `vazio`, `grande`, `sensivel`;
- arquivo apagado na hora;
- link (reparse point) recusado;
- resposta inteira;
- sentinela no `notch2.log`.
- Área de transferência **real** só num `powershell.exe -Sta` separado, guardando e devolvendo o texto anterior.
- Parser, `host-lint`, BOM.
- Interface: tsc, lint, `area.test.mjs`.
- Cena `celular-area`: faixa no celular, campo de colar, cartão da aba Note nos 4 estados.

### Roteiro real (com o celular)
1. Copiar texto no PC → "Mandar o texto copiado" → push → Copiar → colar no WhatsApp.
2. Repetir e deixar vencer (2 min) → "Venceu".
3. Copiar uma senha no gerenciador do Gustavo → `sensivel`.
4. Celular → "Mandar para o PC" → colar no Bloco de Notas → Win+V não mostra o item [S].
5. Logs limpos; `celular\area` vazia.

### Riscos
- `ClipboardItem` com promessa no Chrome do Xiaomi [S].
- Formatos de exclusão do histórico do Windows [S].
- Token roubado pode pôr texto na área de transferência do PC (o cartão avisa; aceito).

---

## EV1 — Celular › Mandar link e arquivo (parte 1 de 2): do celular para o PC — G

> **Depende da #29** (endereço novo do painel): o Compartilhar mora no manifesto e no service worker da origem onde a PWA fica instalada.

**Objetivo:** o app aparece no **Compartilhar** do Android. Escolhe-se o note:
- **link** vira um cartão "Abrir link do celular?" no notch;
- **texto** vai para a área de transferência (rota da AT);
- **arquivo** cai em `Downloads\Do celular`, com aviso no notch.

**Fora:** iPhone (Safari não tem Share Target), pasta escolhida pelo usuário, mais de 5 arquivos por vez, arquivo acima de 100 MB, abrir programas.

### Decisões
1. **Link sempre com confirmação no PC:** [Abrir] [Copiar] [Ignorar], por 2 min.
 - Todo aparelho pareado é do Gustavo, mas abrir direto daria a um token roubado um jeito de abrir qualquer página ou protocolo no PC.
 - E o Gustavo, se está mandando, está olhando o PC (o clique custa pouco).
 - Só `http:`/`https:`, até 2048 caracteres, sem usuário e senha, sem caractere de controle, conferido de novo com `[Uri]` no host.
 - Abre com o navegador padrão (ShellExecute do endereço).
2. **Texto sem link** (o Android costuma mandar o link dentro de `text`: texto que é **um** endereço vira link) segue a rota `POST /api/clipboard` da AT.
3. **Arquivo:**
 - até **100 MB** cada, até 5 por compartilhamento;
 - recusa se sobrar menos de 1 GB livre na unidade de `Downloads` (`espaco`);
 - **Modo Jogo recusa** (`jogo`): upload pesado no meio da partida.
4. **Tipos perigosos são guardados sem abrir.** O cartão mostra só [Mostrar na pasta] e o texto "Programa ou script: guardado sem abrir". Recusar de vez tiraria o uso legítimo.
 - Todo arquivo recebido ganha a **marca da internet** (`Zone.Identifier`, `ZoneId=3`, `HostUrl=about:internet`): SmartScreen e o Smart App Control tratam como baixado.
 - Lista fixa por extensão final (`foto.jpg.exe` = `exe`): `exe com scr pif msi msix msixbundle appx appxbundle bat cmd ps1 psm1 psd1 vbs vbe js jse wsf wsh hta cpl lnk url reg inf dll sys jar iso img vhd vhdx chm application gadget msc scf settingcontent-ms library-ms appref-ms py pyw`.
 - Sem extensão = perigoso.
5. **Nome final:**
 - tira `<>:"/\|?*`, caracteres de controle, ponto ou espaço no fim e nomes reservados (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`); até 120 caracteres mantendo a extensão;
 - repetido vira `nome (2).ext`;
 - pasta `Downloads` pelo registro `User Shell Folders` `{374DE290-123F-4565-9164-39C4925E467B}` com `ExpandEnvironmentVariables` (o Gustavo pode ter mudado de lugar).
6. **Quem grava:** a ponte grava `celular\recebidos\<id>.part`. O host confere e **move**: mesma unidade = renomear; unidade diferente = cópia numa `Task` de um helper C# 5, conferida pelo timer de 250 ms, sem travar a janela.
7. **Envio em duas etapas:** `start` (JSON pequeno com nome e tamanho) e depois os bytes crus. Assim o JSON continua com 4 KB e os dados vão direto ao disco, sem `multipart` na ponte.
8. **Tempo:** `server.requestTimeout` passa a 16 min.
 - Toda rota ganha um relógio próprio de 15 s (destrói o socket), menos `POST /api/inbox/<id>`: 30 s sem dados e 15 min no total.
 - `headersTimeout` continua 10 s.
9. **Celular, Share Target:**
 - o `sw.js` intercepta **só** `POST ./compartilhar`;
 - lê o `formData`, guarda no IndexedDB `notch-share` (store `pending`, um registro: `{ at, title, text, url, files: File[] }`) e responde 303 para `./#compartilhar`;
 - se o service worker não estiver ativo, a ponte responde `POST /compartilhar` com 303 para `/#compartilhar=erro`, sem ler o corpo (`Connection: close`);
 - o registro some depois de mandar, ao Cancelar ou em 30 min.

### Arquivos
- **Novos:**
- ponte: `notch2/phone/inbox.js`, `phone/testes/recebidos.test.js`;
- host: `host/testes/recebidos.test.ps1`, `notch2/host/phone-inbox.cs` (cópia em segundo plano e marca da internet, C# 5);
- celular: `ui/src/phone/share.tsx` ("Mandar para qual note?"), `ui/src/phone/share-logic.ts`, `ui/src/phone/share-store.ts`;
- PC: `ui/src/components/phone-inbox-card.tsx`;
- testes e cena: `ui/tools/testes/compartilhar.test.mjs`, `ui/tools/scenes/celular-compartilhar.mjs`.
- **Alterados:**
- ponte: `phone/server.js` (rotas, relógios, `POST /compartilhar`), `phone/paths.js` (`inbox`);
- host: `host/phone-transfer.ps1` (recebidos, link, cartão), `host/notch2.ps1` (`phoneInbox`);
- celular: `ui/phone-public/manifest.webmanifest`, `ui/phone-public/sw.js`, `ui/src/phone/main.tsx` (rota `#compartilhar`), `phone-api.ts`;
- PC: `ui/src/lib/phone-transfer.ts`, `lib/surface.ts` (cartão `phoneInbox`), `components/notch.tsx`, `phone-send-card.tsx` (lista "Chegou do celular"), `contracts/messages.ts`, `files.ts`, `tools/testes/surface.test.mjs`;
- docs: `CONTRATOS.md` §2.11, §3, §9 (inclusive a regra "POST nunca passa pelo service worker", que ganha a exceção `./compartilhar`).

### Contratos
- **Manifesto:** `"share_target": { "action": "./compartilhar", "method": "POST", "enctype": "multipart/form-data", "params": { "title": "title", "text": "text", "url": "url", "files": [{ "name": "files", "accept": ["*/*"] }] } }` [S: `*/*` no Chrome Android].
- **HTTP (Bearer, CORS da tailnet):**

| Rota | Resposta |
| :--- | :--- |
| `POST /api/inbox/link { url }` | 202 `{ shown: true }`; 400 `url`; 409 `fechado`, `jogo` (notch escondido: "mande depois"), `ocupado` (já há 3 links esperando); 429 (10 em 1 min) |
| `POST /api/inbox/start { name, size, type? }` | 200 `{ uploadId: <32 hex>, max }`; 400 `nome` (vazio, > 255, controle); 409 `jogo`, `espaco`, `fechado`; 413 `grande`; 429 (até 3 envios ao mesmo tempo, 20 em 10 min). Vence em 2 min se os bytes não chegarem |
| `POST /api/inbox/<uploadId>` | corpo cru `application/octet-stream`; `Content-Length` = `size` (senão 400 `tamanho`). Grava com `wx` em `recebidos\<id>.part`, conta os bytes e corta acima do declarado. No fim grava `recebidos\<id>.json` `{ v: 1, id, name, size, device }` e espera o host até 10 s: 200 `{ saved: true, risky }` ou 202 `{ saved: false }`. Erro no meio apaga o `.part` |
- **Host:**
- `FolderWatch` em `celular\recebidos\*.json`: confere `.part` existente com o tamanho certo e sem link, nome e destino, move, marca, apaga o `.json`.
- Arquivo `.part` órfão de mais de 20 min é apagado.
- **Mensagens:**
- H→U `phoneTransfer.inbox` ganha `{ id, kind: 'link', at, host: <domínio>, state: 'asking' | 'opened' | 'dismissed' }` (o endereço inteiro só vai à interface **no cartão**, campo `url`, ≤ 2048) e `{ id, kind: 'file', at, name, size, risky, state: 'saved' | 'failed' }`.
- U→H `phoneInbox { id, action: 'open' | 'copy' | 'dismiss' | 'reveal' }`: só `id` da última lista. `open` em arquivo `risky` é recusado; `reveal` = `explorer.exe /select,"<caminho>"`.
- **Cartão `phoneInbox`:**
- link: prioridade abaixo dos pedidos do Claude e acima de `done`, nos dois modos;
- arquivo: 5 s ("Chegou do celular: foto.jpg · 2,1 MB [Abrir] [Mostrar na pasta]").
- **Log:** `Recebido: arquivo (celular) ok|falhou <motivo>`, `Recebido: link (celular) aberto|ignorado`. Nunca nome, endereço nem domínio.

### Passos
1. `inbox.js` (validação, envios em andamento, gravação por stream, relógios) e testes.
2. Rotas e relógios no `server.js`.
3. Host: recebidos, nome final, mover/copiar, marca da internet, link, cartão.
4. Manifesto, `sw.js`, `share-store.ts`, `share.tsx`.
5. Cartão e lista no PC.
6. `CONTRATOS.md`.

### Testes da executora
- `node --test`:
- travessia no nome (`..\`, `C:`, `CON.txt`, `a<b>.jpg`);
- tamanho errado, a mais e a menos;
- envio que para (30 s, relógio falso);
- 100 MB + 1 = 413;
- `wx` não sobrescreve;
- link `javascript:`, `file:`, `ms-settings:`, `http://user:pass@` e 2049 caracteres recusados;
- 3 envios simultâneos;
- Modo Jogo;
- sentinela de nome e endereço fora do log;
- `POST /compartilhar` sem service worker = 303.
- `recebidos.test.ps1` (pasta temporária no lugar de Downloads):
- nome final e colisões;
- perigosos (incluindo `foto.jpg.exe` e sem extensão);
- `Zone.Identifier` gravado (`Get-Content -Stream`);
- mover na mesma unidade;
- cópia em outra unidade com `subst` ou pasta de rede falsa [S] ou só a função pura;
- órfãos.
- C# compila num `powershell.exe` 5.1 separado e **depois de carregar os tipos do host**.
- `compartilhar.test.mjs`: link dentro do `text`, escolha de note só `ok`, registro vencido.
- Cena `celular-compartilhar`: escolher note, progresso, erro; cartão do link e do arquivo no notch.

### Roteiro real (Android)
1. Instalar ou atualizar a PWA (o WebAPK pode demorar a pegar o manifesto novo [S]: se o "Notch" não aparecer no Compartilhar, desinstalar e instalar de novo).
2. Compartilhar um link do YouTube → escolher o Avell → cartão → Abrir.
3. Ignorar outro link.
4. Foto de 5 MB e vídeo de ~80 MB pelo 4G → `Downloads\Do celular`, "Abrir".
5. Um `.apk` e um `.bat` falsos → guardados sem Abrir, com a marca da internet.
6. Modo Jogo (`modo-jogo.ativo`) → "O PC está em jogo".
7. Logs limpos.

### Riscos
- Limite de corpo e de tempo do `tailscale serve` em 100 MB [S].
- Atualização do WebAPK [S].
- `File` no IndexedDB do service worker [S].
- Downloads em outra unidade.
- Defender examinando o `.part`.

---

## EV2 — Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular — M

**Objetivo:** dois jeitos de mandar um arquivo ao celular, que baixa por um link de **uso único** servido pela ponte, só com o Bearer de um aparelho pareado:
- arrastar um arquivo e soltar no notch (pílula ou dock);
- "Mandar arquivo…" no cartão "Celular" da aba Note.

**Fora:** pasta, vários arquivos de uma vez (vale o primeiro), mais de 100 MB, mandar link do PC (já existe: copiar o link e usar a AT).

### Decisões
1. **Soltar:**
 - `useDropGuard` passa a aceitar `Files` **só** sobre a pílula ou o dock e só com a ponte ok e aparelho pareado (realce "Soltar para mandar ao celular"); no resto continua recusando.
 - Ao soltar, a interface chama `chrome.webview.postMessageWithAdditionalObjects({ type: 'phoneSendFile' }, files)`.
 - O host lê o `Path` do primeiro `CoreWebView2File` em `$ev.AdditionalObjects` [S: o SDK 1.0.4370 tem; conferir por reflexão no teste].
 - A interface nunca vê nem manda caminho.
2. **"Mandar arquivo…"** abre `Microsoft.Win32.OpenFileDialog` do WPF, sem dono e por cima [S: a janela NOACTIVATE].
3. **O host recusa:**
 - pasta, link ou atalho, > 100 MB, sem leitura;
 - arquivo dentro da pasta de dados do notch (tem `aparelhos.json`, `vapid.json`);
 - arquivo dentro de `%USERPROFILE%\.ssh`.
4. **Uso único:** um link (`id` de 128 bits) por arquivo, 10 min.
 - O primeiro aparelho que começa a baixar fica com ele (os outros: 409 `ocupado`).
 - O link morre no primeiro download **completo**; um download interrompido pode recomeçar dentro do prazo.
 - Arquivo mudado no meio (tamanho ou `mtime`) = 409 `mudou`.
 - [Cancelar] no notch.
5. **Celular:**
 - push `{ t: 'file' }` → "Arquivo do PC: toque para baixar" → `#nota=<id>&arquivo`;
 - o app lista nome e tamanho, [Baixar] com barra de progresso (`fetch` com Bearer → `blob` → `<a download>`);
 - o arquivo some da memória ao terminar.

### Arquivos
- **Novos:**
- ponte: `notch2/phone/outbox.js`, `phone/testes/envios.test.js`;
- celular: `ui/src/phone/download.tsx`;
- PC: `ui/src/hooks/use-file-drop.ts`;
- cena: `ui/tools/scenes/celular-envio.mjs`.
- **Alterados:**
- ponte: `phone/server.js`, `phone/paths.js` (`outbox`);
- host: `host/notch2.ps1` (no `add_WebMessageReceived`: com `AdditionalObjects`, só `phoneSendFile` usa; os outros tipos ignoram os objetos), `host/phone-transfer.ps1`;
- PC: `ui/src/lib/bridge.ts` (`sendFiles`, só no transporte `webview2`), `lib/transport.ts`, `hooks/use-drop-guard.ts`, `components/closed-pill.tsx` e `dock-bar.tsx` (realce), `phone-send-card.tsx`, `contracts/messages.ts`;
- celular: `ui/phone-public/sw.js` (`t: 'file'`);
- docs: `CONTRATOS.md` §1, §2.11, §3, §9.

### Contratos
- **Arquivo `celular\envios\<id>.json`** (host → ponte): `{ v: 1, id, path, name, size, mtimeMs, expiresAt }`. A ponte lê, guarda na memória e apaga. `envios\cancelar-<id>.json` cancela.
- **HTTP (Bearer):**
- `GET /api/outbox` → `{ items: [{ id, name ≤ 120, size, expiresAt }] }` (até 3).
- `GET /api/outbox/<id>` → 200 com `Content-Type: application/octet-stream`, `Content-Disposition: attachment; filename*=UTF-8''<nome>`, `Content-Length`, `no-store`; 409 `ocupado` ou `mudou`; 410 `sumiu`. Lido com `fs.createReadStream` do caminho guardado, conferido de novo (sem link, tamanho e `mtime` iguais).
- **`estado.json`:** `transfer.out` com `kind: 'file'`, `state: 'waiting' | 'downloading' | 'taken' | 'expired' | 'canceled'`, `by`.
- **Mensagens:**
- U→H `phoneSendFile {}` (com o arquivo nos objetos) e `phoneSendPick {}` (abre a caixa de escolher arquivo);
- U→H `phoneSendCancel {}`;
- H→U `phoneTransfer.out` com `kind: 'file'`, `name`, `size` e `reason: 'grande' | 'pasta' | 'protegido' | 'sem-aparelho' | 'desligada'`.
- **Log:** `Envio: arquivo para o celular ok|recusado <motivo>`, `envio: baixado pelo celular`. Nunca nome nem caminho.

### Testes da executora
- `node --test`: uso único, dois aparelhos, interrompido e retomado, `mudou`, vencido, cancelado, link (reparse point) recusado, caminho nunca na resposta nem no log.
- Host:
- validações (pasta de dados, `.ssh`, pasta, link, tamanho);
- `AdditionalObjects` falso (objeto com `Path`);
- mensagem de outro tipo com objetos = ignorada.
- Interface: o realce só com a ponte ok; `sendFiles` não existe no transporte `electron`.
- Cena `celular-envio`.

### Roteiro real
1. Arrastar um PDF para o dock → push → Baixar → abre no celular.
2. "Mandar arquivo…" com 90 MB pelo 4G.
3. Dois celulares: o segundo vê `ocupado`.
4. Cancelar no notch.
5. Arrastar arquivo da pasta de dados → recusado.
6. Logs limpos.

### Riscos
- `AdditionalObjects` [S].
- Caixa de escolher arquivo com janela NOACTIVATE [S].
- 100 MB em `blob` na memória do celular.

---

## AS — Celular › Atalhos — M

**Objetivo:** botões grandes no app que rodam **sequências** de ações já da lista branca. Exemplos:
- "Modo trabalho": Avell Office + abrir o VS Code e o Teams + volume 30;
- "Modo jogo completo": Avell Turbo + Steam + Discord + Modo Jogo.

Configurados em **Ajustes › Atalhos do celular**, no PC.
**Fora:** script livre, comando, caminho, fechar apps, energia (`pc.*`), Tailscale, ver a tela, atalhos rodando pelo notch do PC (fica para depois).

### Decisões
1. **Passos de uma lista fixa** (até 8 por atalho, até 12 atalhos):
 - `avell.office|balance|turbo`, `power.efficiency|balanced|performance`;
 - `sound.volume` (0–100);
 - `media.playPause|next|previous`;
 - `app.open` (valor = `AppID` do `Get-StartApps`, ≤ 300, conferido na hora de rodar contra a lista do Iniciar);
 - `game.on`, `game.off`;
 - `windows.lock` (**só como último**);
 - `wait` (1–10 s).
2. **Regras:**
 - depois de `game.on` só passos que passam no Modo Jogo (`media.*`, `sound.volume`, `wait`);
 - `windows.lock` é sempre o último.
 - Quem confere: o editor e o host. O host recusa ao salvar e ao rodar.
3. **Quem roda é o host** (`host/shortcuts.ps1`), um atalho por vez.
 - Cada passo passa por `Get-ApiContext` + `ConvertTo-ApiMessage` (mesmas recusas: módulo, Avell inexistente…) e `Invoke-UiMessage`, fora do limitador da API: o atalho conta **uma** vez.
 - Passo que recusa por "ocupado" (Avell ou Modo Jogo trocando) tenta de novo a cada 500 ms por até 20 s. Outra recusa para o atalho.
4. **Confirmação:** atalho com `game.on` (fecha apps) ou `windows.lock` pede confirmação no celular. A ponte exige `confirm: true` olhando a lista em cache, o mesmo nível do `game.on` de hoje.
5. **A resposta vem na hora** (atalho começado). O andamento vai no `state.get` e aparece no app ("Modo trabalho · passo 2 de 4") e num cartão pequeno no notch por 3 s ("Atalho do celular: Modo trabalho").
6. `app.open` usa o `AppID` (estável no PC) e não o id opaco da `apps.list`: o atalho é configuração do PC, e o celular só vê `id`, nome e ícone.

### Arquivos
- **Novos:**
- host: `notch2/host/shortcuts.ps1` (BOM), `host/testes/atalhos.test.ps1`;
- PC: `ui/src/lib/shortcuts.ts` (parse, validação, textos), `ui/src/components/settings-shortcuts.tsx`;
- celular: `ui/src/phone/shortcuts.tsx`;
- testes e cenas: `ui/tools/testes/atalhos.test.mjs`, `ui/tools/scenes/atalhos.mjs` (Ajustes e celular).
- **Alterados:**
- host: `host/api.ps1` (`shortcuts.list` `quiet`/`game: true`; `shortcut.run` com `pattern` `^[a-z0-9]{8}\z` e kind `host`; `state.get.atalho`), `host/notch2.ps1`, `host/settings.ps1` e `settings-extra.ps1` (`atalhos` ↔ `shortcuts`);
- ponte: `phone/actions.js` (`shortcut.run`, `GET /api/shortcuts` com cache de 30 s, `pc.shortcut`), `phone/server.js`, `phone/testes/acoes.test.js`;
- PC: `ui/src/lib/settings.ts`, `settings-pages.ts`, `settings-index.ts`, `lib/capabilities.ts` (`shortcuts`), `lib/surface.ts`;
- celular: a aba de controles da PWA;
- Linux: `notch2/linux/capabilities.js` (`shortcuts: false`);
- docs: `CONTRATOS.md` §3.1, §5, §6, §9.

### Contratos
- **Config (pt ↔ en):** `notch.atalhos: [{ id: ^[a-z0-9]{8}$, nome ≤ 24, icone, passos: [{ acao, valor }] }]` ↔ `shortcuts: [{ id, name, icon, steps: [{ action, value }] }]`. Item inválido sai inteiro ao ler (com uma linha no log, sem o nome).
- **Ícones fixos:** `briefcase`, `gamepad`, `moon`, `sun`, `music`, `film`, `coffee`, `code`, `headphones`, `zap`, `home`, `bed`.
- **API:**
- `shortcuts.list` → `{ atalhos: [{ id, nome, icone, confirmar }] }`;
- `shortcut.run` → `ok` (começou), `ocupado` (outro rodando), `falhou` (id desconhecido), `jogo` (no Modo Jogo, se o 1º passo não passa nele);
- `state.get.atalho` = `{ id, passo, total, erro: null | 'falhou' | 'jogo' | 'modulo' } | null` (fica 5 s depois do fim).
- **Ponte:**
- `GET /api/shortcuts` → sempre 200 `{ items: [{ id, name, icon, confirm }], problem }`;
- `POST /api/action { action: 'shortcut.run', value, confirm? }`;
- `/api/pc` ganha `shortcut`.
- **Log:** `Atalho: <id> passo N/M <acao> ok|recusado <erro>`. Nunca o nome nem o `AppID`.

### Testes da executora
- `atalhos.test.ps1` (runners falsos, relógio falso):
- ordem dos passos;
- Avell ocupado tenta de novo e desiste em 20 s;
- `game.on` seguido de passo proibido recusado ao salvar e ao rodar;
- `windows.lock` no meio recusado;
- `app.open` fora do Iniciar = `falhou`;
- um por vez;
- o limitador conta 1.
- Ponte: `confirm` pela lista; `pattern`; lista normalizada; listas da ponte iguais ao `$API_ACTIONS`.
- Interface: `atalhos.test.mjs` (validação do editor = a do host, mesmos casos); cena.

### Roteiro real
1. Criar "Modo trabalho" (Avell Office, VS Code, volume 30) no PC → rodar pelo celular.
2. Criar "Modo jogo completo" → pede confirmação → Modo Jogo liga por último.
3. Atalho com app desinstalado → para no passo e avisa.

### Riscos
- Tempo do Avell (UI Automation) e do Modo Jogo.
- `AppID` que muda numa atualização da Store [S].

---

## WL — Celular › Acordar o Avell (Wake-on-LAN) — **arquivado (16/12/2026)**
> **Arquivado em 16/12/2026** por decisão do Gustavo: o teste (WL1) e o botão (WL2) não serão feitos. O conteúdo abaixo fica como histórico.

**Ideia:** com o Avell suspenso ou desligado, o celular pede a **outro note ligado na mesma rede local** (o ThinkPad em casa) que mande o "pacote mágico" (UDP broadcast, **só saída**: nenhuma porta de entrada, nenhuma regra de firewall, regra 4 mantida).

### WL1 — teste de viabilidade no Avell (P, sem código; em casa, no cabo, na tomada, com o Gustavo)
**Tudo aqui é [S] até o teste.**
1. `powercfg /a`: tem S3 ou só "S0 Baixo consumo ocioso" (Modern Standby)? Alder Lake HX costuma ter S3 [S]. Em Modern Standby o pacote mágico só acorda se o driver suportar ("Wake on Magic Packet" em S0ix) [S].
2. **BIOS (Insyde/Uniwill):** procurar "Wake on LAN", "Power On by PCI-E/LAN" ou "Resume by LAN" [S: pode não existir no Avell].
3. **Placa Realtek 2.5GbE (RTL8125):**
 - Gerenciador de Dispositivos › Gerenciamento de Energia: "Permitir que este dispositivo ative o computador" + "Somente pacote mágico";
 - Avançado: "Wake on Magic Packet" e "Shutdown Wake-On-Lan" = Ativado [S: nomes do driver].
 - **Não tocar em mais nada da placa** (Energy Efficient Ethernet, Green Ethernet, Interrupt Moderation, Flow Control): regra 7, nada de rede de jogo.
 - Antes: `Checkpoint-Computer` e registro no `LOG.md` (regra 2), com o que mudou e como desfazer.
 - Comandos de admin avisados um por vez (regra 5).
 - **Sem `Get-NetAdapter`** (trava nesta máquina): conferir por `powercfg /devicequery wake_armed`.
4. **Inicialização rápida:** só desligar se o teste de "Desligar" falhar e o Gustavo quiser; testar antes Suspender e Hibernar.
5. **Enviar o pacote:** controle com um app Android de Wake-on-LAN na mesma Wi-Fi (sem PC) e depois um script Node de uma linha no ThinkPad (`dgram`, `setBroadcast`, porta 9).
6. **Matriz:** Suspender / Hibernar / Desligar × acordou sim ou não. Vai para o `LOG.md`.
7. **Rede:** só a de casa (roteador próprio, cabo). Na rede compartilhada do prédio o broadcast quase certamente não passa (isolamento de clientes [S]): não insistir.

**Se nada acordar, a fase acaba aqui.** Plano B sem código: app Android de Wake-on-LAN na Wi-Fi de casa.

### WL2 — botão "Acordar" no painel (M, só se a WL1 passou)
**Decisões:**
1. **Ajuste próprio desligado:** Ajustes › Celular › "Deixar outro note acordar este PC" (`celular.acordar` ↔ `phone.wake`). Sem ele, o MAC nem sai do host.
2. **O host acha a placa de cabo** por `System.Net.NetworkInformation.NetworkInterface`:
 - tipo Ethernet;
 - descrição sem `Hyper-V|Virtual|Tailscale|TAP|Wintun|VPN|Loopback|Bluetooth`;
 - MAC de 6 bytes não nulo;
 - mais a sub-rede IPv4 dela, se estiver ligada.
 - Manda à ponte o pedido `{ action: 'wake-self', mac, subnet }` ao abrir a ponte e quando a rede muda.
3. **O celular guarda** `wake: { mac, subnet, at }` no note (`notch.panel.v1`), relido 1×/dia com o card `ok`.
4. **Com o card "Fora de alcance" e `wake` guardado,** aparece [Acordar]:
 - o app escolhe um note `ok` com a mesma sub-rede (senão, qualquer note `ok`, com o aviso "pode não estar na mesma rede");
 - manda `POST /api/wake` para ele;
 - o card mostra "Acordando…" e consulta a cada 5 s; em 90 s: "Não acordou. Confira cabo, tomada e se o PC estava suspenso".
5. **Quem manda o pacote:** `phone/wake.js` com `dgram`:
 - 102 bytes (6×`FF` + 16×MAC), 3 vezes;
 - para `255.255.255.255:9` e para o broadcast de cada interface IPv4 não interna, fora de `100.64.0.0/10` e `169.254.0.0/16`.
 - Só esse formato e essa porta: a rota não vira "mandador de pacotes".

**Arquivos:**
- novos: `notch2/phone/wake.js`, `phone/testes/acordar.test.js`, cena `celular-acordar.mjs`;
- alterados: `phone/server.js`, `host/phone.ps1` (pedido `wake-self`), `host/settings-extra.ps1`, `lib/settings.ts`, `settings-phone.tsx`, PWA (`panel-store.ts`, `panel-app.tsx`, `phone-logic.ts`), `CONTRATOS.md` §2.11, §3, §5, §9.

**Contratos:**
- `GET /api/wake/self` → 200 `{ mac, subnet }`, ou 404 `desligado`.
- `POST /api/wake { mac }` → 200 `{ sent: true }`; 400 `mac` (fora de `^([0-9a-f]{2}:){5}[0-9a-f]{2}$`, multicast, todo `00` ou todo `ff`); 429 (5 por minuto).
- Log `acordar: pacote enviado`, sem MAC.

**Testes:**
- bytes do pacote;
- alvos de broadcast a partir de `os.networkInterfaces()` falso;
- recusas de MAC;
- limite;
- socket falso (nenhum envio real em teste);
- host com interfaces falsas (escolhe a Realtek, ignora Hyper-V e Tailscale);
- ajuste desligado = sem MAC.

**Roteiro real (casa):** Avell suspenso → [Acordar] no celular via ThinkPad → card volta a `ok`.

**Riscos:**
- tudo o que a WL1 não confirmar;
- o Tailscale do Avell leva 10 a 30 s para voltar depois de acordar [S].

---

## JV1 — Janelas › Visão de tarefas do notch (parte 1 de 2): Win+Tab — G

**Objetivo:** **Win+Tab** (e o botão "Visão de tarefas" do dock) abre no notch uma grade com as janelas abertas: miniatura ao vivo do DWM, ícone, título, busca, fechar. Escolher = trazer à frente.
**Fora:** áreas de trabalho virtuais, arrastar janela, Snap, separar por monitor (só uma etiqueta "Tela 2"), aumentar a janela do notch.

### Decisões
1. **Sem gancho novo.** Win+Tab entra no `Decider` do `winkey.cs`, que já existe (`WH_KEYBOARD_LL` próprio, sem DLL injetada, sem handle no jogo):
 - `MapTab` (opção `teclaWin.tarefas`, padrão `true`);
 - ação `5` na **hora** do Tab (como Win+1…9: a Win continua apertada e o Iniciar é cancelado com `0xE8` ao soltar);
 - `shellOpen { part: 'windows' }` + `shellAck`.
 - Valem as pausas de hoje (Modo Jogo, tela cheia, anti-cheat, sem interface): pausado, o Win+Tab é do Windows.
2. **Botão do dock:** com a capacidade `windowsView`, o `taskview` abre a visão do notch. Com anti-cheat rodando, cai no `taskbarKey taskview` do Windows, porque a lista de janelas abre handle limitado em cada processo, e com anti-cheat isso não se faz.
3. **Tamanho:** a janela do notch é 900×420 DIPs → grade de **4×2 = 8 por página**. Setas e Page Up/Down trocam de página; nada de rolar (a miniatura DWM não rola junto).
4. **Teclado:** abre com a busca em foco (o mesmo modo de teclado do Win+S):
 - digitar filtra por título e app, sem acento;
 - setas movem a seleção, Enter traz à frente;
 - Delete ou Ctrl+W fecha a selecionada (`WM_CLOSE`, que pode abrir "Salvar?");
 - Esc fecha a visão.
 - Botão do meio no cartão fecha a janela, como no dock.
5. **Miniaturas:**
 - generalizar o `dock-thumbs.ps1`: fonte `dock` ou `windows`, cada uma com o próprio conjunto de ids válidos;
 - `$WINDOW_THUMBS_MAX = 8`;
 - abrir a visão tira as do dock (o `Live` tem um registro só).
 - Valem as mesmas regras: só dentro da área clicável, tiradas antes de qualquer `bounds`, no `ready`, no `ProcessFailed`, em tela cheia e no Modo Jogo.
6. **Lista:**
 - `[Notch2.Apps.Windows]::List($PID)` + identidade e ícone do `dock.ps1` (`Get-AppIconKey`);
 - título só para a tela (nunca no log);
 - relida a cada aviso do shell enquanto aberta (o `ShellEvents` do dock).

### Arquivos
- **Novos:**
- host: `notch2/host/windows-view.ps1` (BOM), `host/testes/janelas.test.ps1`;
- PC: `ui/src/components/windows-view.tsx`, `ui/src/lib/windows-view.ts` (filtro, páginas, seleção: puro), `ui/src/hooks/use-windows-view.ts`;
- testes e cena: `ui/tools/testes/janelas.test.mjs`, `ui/tools/scenes/janelas.mjs`.
- **Alterados:**
- host: `host/winkey.cs` (`MapTab`, ação 5), `host/winkey.ps1` (`$WINKEY_PARTS[5] = 'windows'`, `MapTab`), `host/dock-thumbs.ps1` (fonte), `host/notch2.ps1` (rotas), `host/settings-extra.ps1` (`tarefas` em `$WINKEY_FLAGS`), `host/capabilities.ps1` (`windowsView`), `host/testes/tecla-win-numeros.test.ps1` (Decider);
- PC: `ui/src/components/notch.tsx` e o painel (vista `windows`), `dock-bar.tsx` (botão), `lib/settings.ts`, a página do Teclado nos Ajustes, `contracts/messages.ts`, `lib/capabilities.ts`;
- Linux: `capabilities.js` (`windowsView: false`);
- docs: `CONTRATOS.md` §2.6, §2.7, §6.

### Contratos
- **U→H:**
- `windowsWatch { on }`;
- `windowThumbs { items: { id, x, y, w, h }[] }` (mesma regra do `dockThumbs`, ids da última `windowsView`, no máximo 8);
- `windowAction { id, action: 'focus' | 'close' | 'minimize' }` (só id da última lista).
- **H→U:**
- `windowsView { items: [{ id, title ≤ 120, app, icon, minimized, screen }], available, reason?: 'anticheat' | 'game' | 'fullscreen' }`;
- `windowThumbsShown { ids }`;
- `shellOpen { part: 'windows' }`.
- **Log:** `Janelas: visão aberta (N)`. Nunca título nem `.exe`.

### Testes da executora
- `Decider` (C#):
- Win+Tab = ação 5 na hora;
- Win+Shift+Tab, Ctrl e Alt passam;
- `MapTab` falso passa;
- Passthrough;
- injetado ignorado.
- Testes de host: fonte das miniaturas (ids de uma fonte não valem na outra); anti-cheat cai no Windows; parser, `host-lint`, BOM; C# depois dos tipos do host.
- Interface: filtro sem acento, páginas, seleção com setas, fechar a última da página. Cena `janelas` (8 cartões, busca, vazia).

### Roteiro real
- Win+Tab com 12 janelas → duas páginas.
- Digitar "code" → Enter traz o VS Code.
- Delete no Bloco de Notas com texto → "Salvar?".
- F11 num vídeo → Win+Tab é do Windows.
- `modo-jogo.ativo` → é do Windows.
- Botão do dock.
- Monitor externo → etiqueta "Tela 2".
- CPU parada igual a antes.

### Riscos
- 8 miniaturas DWM ao mesmo tempo (GPU) [S, medir].
- Janela minimizada sem imagem (fica o ícone).
- Foco do teclado (lição do `CLAUDE.md`: tirar o NOACTIVATE e `FocusWindow`).

---

## JV2 — Janelas › Alt+Tab do notch (parte 2 de 2) — M

**Objetivo:** com a opção ligada, **Alt+Tab** mostra a faixa de janelas do notch, como no Windows:
- Tab ou Shift+Tab, e as setas, andam;
- soltar o Alt traz a janela;
- Esc cancela;
- toque rápido troca direto para a anterior, sem mostrar nada.

**Fora:** Ctrl+Alt+Tab (fica com o Windows), Alt+Tab dentro de área remota e máquina virtual (passa, pela lista `$WINKEY_BYPASS`), agrupar por app.

### Decisões
1. **Mesmo gancho do `winkey.cs`.**
 - O `Decider` passa a acompanhar o Alt (`0xA4`, `0xA5`, `0x12`).
 - Com Alt apertado, sem Ctrl nem Win, o primeiro Tab é engolido e vira ação `21` (para frente) ou `22` (com Shift). Os seguintes viram `23` ou `24`; as setas também.
 - Esc é engolido e vira `25` (cancelar).
 - **Ao soltar o Alt:** injeta `0xE8` (marcado `SELF_MAGIC`) antes, para o app não abrir o menu dele com o "Alt sozinho"; deixa o Alt passar; ação `26` (trocar).
 - Janela da frente elevada ou da lista de contorno = tudo passa ao Windows (o `Inspect` de hoje).
2. **Opção desligada por padrão:** "Alt+Tab do notch" (`teclaWin.altTab`), porque troca um hábito.
 - O gancho passa a ligar com `ligado` **ou** `altTab`; só com `altTab`, `MapWin`/`MapS`/`MapN`/`MapA`/`MapB` ficam falsos.
 - **Com anti-cheat rodando, o Alt+Tab do notch pausa sempre** (independe do `pausarAnticheat`): no CS2 em janela o Alt+Tab tem de ser o do Windows.
3. **O host manda na lista e no índice:**
 - lista ao começar (reaproveita a do dock se tiver menos de 1 s);
 - índice 1 (ou o último, para trás);
 - `altTab { open, items, index }`, e depois só `altTab { index }`;
 - o "trocar" chama `FocusWindow(items[index])` pelo Dispatcher (com o Alt já solto, o `FocusWindow` injeta o próprio Alt, que é o caminho que já funciona).
 - Assim o trocar não depende da interface.
4. **A interface só desenha depois de 120 ms com o Alt apertado** (toque rápido não pisca nada) e responde `altTabAck`.
 - Sem resposta em 1 s, o Alt+Tab volta ao Windows (Passthrough) até a interface voltar.
 - Sem o Alt solto em 15 s, fecha sozinho.
5. **Faixa:** até 7 cartões de 120 px (ícone, título e miniatura), no topo no Modo Notch e acima do dock no Modo Dock.

### Arquivos
- **Alterados:**
- host: `host/winkey.cs`, `host/winkey.ps1` (`Get-WinKeyWant` com `altTab`; ações 21–26), `host/windows-view.ps1` (lista e índice do Alt+Tab), `host/settings-extra.ps1`, `host/testes/tecla-win-numeros.test.ps1`;
- PC: `ui/src/components/notch.tsx`, `contracts/messages.ts`, Ajustes › Teclado;
- docs: `CONTRATOS.md` §2.7.
- **Novos:** `ui/src/components/alt-tab-strip.tsx`, cena `ui/tools/scenes/alt-tab.mjs`, `host/testes/alt-tab.test.ps1`.

### Contratos
- H→U `altTab { open: boolean, items?: [...igual a windowsView], index?: number }`.
- U→H `altTabAck {}`, `altTabPick { index }` (clique com o mouse num cartão).
- Log: `Alt+Tab: captura ligada|solta (<motivo>)`. Nenhuma tecla e nenhum título.

### Testes da executora
- `Decider`:
- Alt+Tab = 21;
- Alt+Shift+Tab = 22;
- Tab seguido = 23;
- Esc = 25;
- soltar o Alt = injeção `0xE8` + 26;
- Ctrl+Alt+Tab e Win+Alt passam;
- injetado ignorado;
- contorno passa;
- o Alt+Tab não mexe nas regras da Win (os testes de hoje continuam passando).
- Host: índice com volta (do último para o primeiro), trocar sem interface, 15 s, `altTabAck` ausente = Passthrough, anti-cheat = gancho solto.
- Cena `alt-tab`.

### Roteiro real
- Alt+Tab rápido entre duas janelas (sem piscar).
- Segurar e andar 3 janelas.
- Esc.
- Alt+Shift+Tab.
- Ctrl+Alt+Tab é do Windows.
- Alt+Tab no Explorer não abre o menu dele.
- CS2 em janela com FACEIT → Alt+Tab do Windows.
- Desktop remoto → do Windows.

### Riscos
- Atraso do Dispatcher se o host estiver ocupado: o host decide o índice, mas a faixa pode atrasar.
- Janela elevada na frente.
- Alt preso se o gancho cair no meio: o gancho de hoje é reinstalado a cada 5 min, e o 15 s fecha.

---

## TP — Celular › Touchpad e teclado — M

> **Depende da #31** (controlar a tela por mouse e teclado: comandos `SendInput` no capturador `tela.cs`). Na junção, a executora lê o contrato que a #31 deixou e segue os nomes dela. Este plano diz o que muda.

**Objetivo:** usar o PC de longe **sem ver a tela** (vídeo no sofá):
- área de touchpad: mover; toque = clique; dois dedos = rolar; toque com dois dedos = clique direito; segurar = arrastar;
- teclado do celular e uma fileira de teclas;
- botões grandes de mídia e volume.

**Fora:** ver a tela (é a parte 6 e a #31), gestos de 3 dedos, Win, Ctrl+Alt+Del, mais de um celular ao mesmo tempo.

### Decisões
1. **Injetor em processo próprio, mais leve:**
 - a parte de `SendInput` da #31 sai do `tela.cs` para `phone/entrada.cs` (C# 5, sem GDI, sem captura);
 - o `tela.ps1` passa a carregar os dois arquivos;
 - o `phone/entrada.ps1` só carrega o `entrada.cs`.
 - **Por quê:**
   - o touchpad não precisa abrir captura (CPU e memória do JPEG);
   - um erro na captura não mexe no mouse, e vice-versa;
   - a sessão do touchpad (10 min) não depende da de ver a tela (5 min).
 - O host não injeta: a fila de arquivos do host deixaria o mouse atrasado. A ponte (Node puro) não injeta.
 - A ponte abre o `entrada.ps1` como abre o capturador (`windowsHide`, stdin/stdout, pai e sessão).
2. **Quem autoriza é o host**, como em "Ver a tela":
 - `input.start`/`input.stop` na API;
 - `celular\entrada.ativa` (só o host grava);
 - o injetor confere a cada 300 ms.
 - Ajuste próprio desligado: Ajustes › Celular › "Usar o celular como touchpad e teclado" (`celular.touchpad` ↔ `phone.touchpad`).
3. **Cortes:**
 - Modo Jogo e anti-cheat **recusam e cortam** (conferido a cada 5 s);
 - PC bloqueado = `LOCK`;
 - 60 s sem comando;
 - 10 min (com "Continuar");
 - [Parar] no notch ou no celular;
 - **mouse físico mexendo** (mais de 20 px ou clique, sem a marca de injetado).
 - A detecção usa o mesmo método da #31. Se ela não tiver um: `WH_MOUSE_LL` no próprio injetor, só durante a sessão (que nunca coexiste com anti-cheat) olhando `LLMHF_INJECTED`.
 - **Tela cheia não corta** (é o caso do vídeo). O chip só aparece ao sair da tela cheia (registrado).
4. **Aviso:** o chip da #31 (ou "Controle pelo celular", mão) ao lado do `PrivacyChip`, mais o cartão de 6 s com [Parar] no começo.
5. **Transporte:** `POST /api/input { seq, events }` a cada ~40 ms, um em andamento por vez; os movimentos se somam no celular enquanto espera. É o mesmo da #31, se ela já fez. WebSocket fica fora (o `serve` e o Bearer não estão testados com ele [S]).
6. **Comandos ao injetor (stdin, uma linha cada):**
 - `m dx dy` (−400 a 400);
 - `c l|r|m`;
 - `d l` / `u l` (arrastar);
 - `w dy` / `h dx` (roda);
 - `t <base64 utf8 ≤ 200>` (texto por `KEYEVENTF_UNICODE`; `\n` vira Enter, `\t` vira Tab, outro controle sai);
 - `k <nome>`, de uma lista fixa: `esc tab enter backspace delete up down left right home end pageup pagedown space f5 f11 alt+tab alt+f4`;
 - `q`.
 - `alt+f4` pede confirmação no celular.
 - Mídia e volume **não** injetam teclas: usam as ações da API que já existem (`media.*`, `sound.volume`, `sound.muteToggle`).
7. **Limites naturais do Windows** (registrados): não injeta em janela elevada (UIPI) nem na tela de UAC ou de bloqueio.

### Arquivos
- **Novos:**
- ponte: `notch2/phone/entrada.cs`, `phone/entrada.ps1` (BOM), `phone/input.js`, `phone/testes/touchpad.test.js`, `phone/testes/fixtures/injetor-falso.js`;
- host: `host/input-share.ps1` (BOM) — ou dentro do arquivo da #31, se ela já criou um equivalente —, `host/testes/touchpad.test.ps1`;
- celular: `ui/src/phone/touchpad.tsx`, `ui/src/phone/touchpad-logic.ts` (gestos, aceleração, juntar movimentos: puro);
- cena: `ui/tools/scenes/celular-touchpad.mjs`.
- **Alterados:**
- ponte: `phone/tela.cs` e `phone/tela.ps1` (tiram a injeção e carregam o `entrada.cs`), `phone/server.js`, `phone/actions.js`;
- host: `host/api.ps1` (`input.start`, `input.stop`), `host/notch2.ps1`, `host/settings-extra.ps1`;
- PC: `lib/settings.ts`, `settings-phone.tsx`, chip e cartão (os da #31), `contracts/messages.ts`, `files.ts`;
- celular: a aba de controles da PWA;
- docs: `CONTRATOS.md` §2.11, §3, §3.1, §5, §9.

### Contratos
- **`celular\entrada.ativa`:** `{ v: 1, sessao, inicio, ate, modo: 'touchpad' }`.
- **API:**
- `input.start` → `{ sessao, ate }`; recusa `modulo` (ajuste), `jogo` (Modo Jogo ou anti-cheat), `falhou` (sem interface), `limite` (6 em 10 min);
- `input.stop` passa no Modo Jogo.
- **Ponte:**
- `POST /api/input/start`, `POST /api/input/stop`;
- `POST /api/input { seq, events: [{ k: 'm', x, y } | { k: 'c', b } | { k: 'd' | 'u', b } | { k: 'w' | 'h', v } | { k: 't', s } | { k: 'key', n }] }` (até 64 por lote, corpo ≤ 4 KB) → 204; 409 `parada`, `bloqueada`, `ocupada`; 429.
- **Mensagens:**
- H→U `inputShare { on, until? }`;
- U→H `inputShareStop {}`.
- Se a #31 já tem esses tipos, ganham só `mode`.
- **Log:** `toque: aberta`, `toque: encerrada (<motivo>)`. Nunca o texto digitado nem as teclas.

### Testes da executora
- `node --test` com injetor falso: autorização pelo arquivo, ociosidade, um aparelho, validação de cada evento (fora da faixa, tecla fora da lista, texto com controle), sentinela de texto fora do log.
- Injetor **real**:
- `m 10 0` move o cursor (conferir com `GetCursorPos` antes e depois);
- apagar `entrada.ativa` → para;
- `modo-jogo.ativo` → para;
- stdin fechado → sai em < 2 s.
- Host: recusas, cortes, relógio falso.
- Interface: `touchpad-logic` (toque vs. arrastar, dois dedos, aceleração).
- Cena `celular-touchpad`.

### Roteiro real
- Vídeo do YouTube em tela cheia no PC, pelo celular:
- pausar com a tecla grande;
- volume;
- mover e clicar;
- rolar;
- digitar a busca.
- Mexer no mouse físico → corta.
- `modo-jogo.ativo` → corta.
- Chip ao sair da tela cheia.
- CPU parada do injetor ~0.

### Riscos
- Latência pelo `serve` no 4G [S].
- A #31 mudar nomes (seguir os dela).
- Mouse físico com sensor que treme (limiar de 20 px).

---

## SM — Celular › Celular como segundo monitor (só avaliação) — recomendação: **não fazer; usar o spacedesk se quiser**

### O que precisaria
1. **Monitor virtual = driver IddCx** (driver de tela indireta, roda em modo usuário no `WUDFHost`). Opções assinadas, todas no winget:

 | Opção | O que é |
 | :--- | :--- |
 | `Parsec.ParsecVDD` (0.45) | assinado; instalação pede admin |
 | `VirtualDrivers.Virtual-Display-Driver` (25.7.23) | instalador e driver assinados; pede admin |
 | `Datronicsoft.SpacedeskDriver.Server` (2.2.36) | driver + servidor; o app Android do spacedesk é o visor |

 O `IddSampleDriver` da Microsoft é exemplo **sem assinatura de produção** (exige test-signing, que anti-cheat recusa): descartado.
2. **Smart App Control:** driver e instalador assinados devem passar [S]. Instalar driver sempre pede **admin** e é mudança de sistema (regras 1 a 3: `Checkpoint-Computer`, winget com `--id -e`, LOG).
3. **Anti-cheat:** FACEIT e Gamers Club recusam driver vulnerável conhecido. Driver IddCx de modo usuário costuma passar, mas é [S]. Um monitor a mais também mexe no CS2 (tela do jogo, tela cheia) e no notch (as telas mudam = o host reinicia, `StateWatch.DisplayKey`).
4. **Transmitir com pouca latência:**
 - precisa de codificação de vídeo em hardware (NVENC ou QuickSync) e WebRTC, ou um protocolo próprio;
 - a captura GDI de 2 quadros/s da parte 6 não serve;
 - Node sem módulo nativo não faz WebRTC (o SAC bloqueia `.node` sem assinatura);
 - um caminho possível seria o WebView2 com `getDisplayMedia` + WebRTC até a PWA pela tailnet [S em tudo], que é G+ e frágil.

### Recomendação
**Não fazer no notch.** O custo é alto (driver, admin, codificador, risco com anti-cheat) para algo que um app pronto já faz bem.
- Se o Gustavo quiser o recurso: **spacedesk** (driver pelo winget `Datronicsoft.SpacedeskDriver.Server` + visor Android da Play Store), só no Avell, com o ok dele (regra 1), admin avisado uma vez. Usa a Wi-Fi local ou USB [S: pelo Tailscale].
- Antes de jogar CS2, desligar o spacedesk se o FACEIT reclamar.
- **Alternativa sem driver:** ver a tela (parte 6) + touchpad (TP) já cobrem "olhar e mexer de longe".

---

## Conflitos com as sessões em andamento
| Sessão | Pega | Bate com |
| :--- | :--- | :--- |
| #29 (painel noutro endereço) | `manifest.webmanifest`, `sw.js`, `panel-store.ts`, `cors.js`, `server.js` (CSP/CORS), `phone-api.ts` | **EV1** (Share Target no manifesto e no service worker da origem nova: só depois), AT/EV2 (push no `sw.js`), WL2 (`panel-store.ts`) |
| #30 (atividade, abas, espelho NI1) | `phone-app.tsx`, `control.tsx`, `note-tabs.tsx`, `phone-logic.ts`, `state.js`, `server.js`; host `window.ps1`, `notch2.ps1`, `phone.ps1`, `settings-extra.ps1`; `bridge.ts`/`transport.ts`, `messages.ts`, `settings-phone.tsx` | **todas as fases do celular** (as telas novas entram nas abas dela; tipos novos classificados no espelho), **EV2** (`bridge.ts`/`transport.ts`), host de todas |
| #31 (mouse e teclado na tela) | `tela.cs`, `tela.ps1`, `screen.js`, `screen-share.ps1`, `api.ps1`, `actions.js`, `screen.tsx`, `server.js`, chip da tela | **TP** (depende: tira a injeção para `entrada.cs`), **AS** (`api.ps1`, `actions.js`) |

- Depois delas, **uma fase por vez**: todas tocam o host (regra "o que toca `notch2\host` é uma por vez").
- Celular: AT, EV1, EV2, AS, WL2 e TP também dividem `phone/server.js`.
- JV1 e JV2 não tocam o celular, mas dividem `notch2.ps1` e `messages.ts`; também uma por vez.

## Docs a atualizar na junção
`CONTRATOS.md` (cada fase), `docs/planos/celular.md` (lista de partes), `docs/planos/notch-no-lugar-do-windows.md` (linhas 15 e 16 apontam para cá), `docs/quadro.md`, `NOTCH2.md`, `LOG.md` (WL1: o que mudou no Avell e como desfazer).

## Depende do Gustavo
- **WL1:** teste no Avell em casa, no cabo, com os comandos de admin avisados um por vez; e olhar a BIOS.
- **SM:** só se ele quiser o spacedesk (instalação com o ok dele, admin).
- **Celular:** reinstalar a PWA se o "Notch" não aparecer no Compartilhar depois da EV1.

---

Fontes consultadas para a avaliação do segundo monitor, mais o `winget search` local (`Parsec.ParsecVDD`, `VirtualDrivers.Virtual-Display-Driver`, `Datronicsoft.SpacedeskDriver.Server`):
- [nomi-san/parsec-vdd](https://github.imc.re/nomi-san/parsec-vdd)
- [Parsec VDD: pré-requisitos e instalação](https://support.parsec.app/hc/en-us/articles/4422939339789-Overview-Prerequisites-and-Installation)
- [VirtualDrivers/Virtual-Display-Driver](https://github.com/VirtualDrivers/Virtual-Display-Driver)
- [Virtual Display Driver: instalação](https://www.mintlify.com/VirtualDrivers/Virtual-Display-Driver/installation)
- [ge9/IddSampleDriver](https://github.com/ge9/IddSampleDriver/blob/master/README.md)
