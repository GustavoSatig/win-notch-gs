# Ajustes e Aparência › Refatorada geral

> **Estado (01/01/2027): parcial.** Plano escrito, nada feito.

> Planejador, só leitura. Base: main `0f47215` (v0.11.0), mais o que já está no worktree `C:\Projetos\Pessoal\note-setup\.claude\worktrees\agent-ac35a8b56ecbbf881` (tipo do note, parte 2, fora da main).
> Frente em **8 partes** (âncoras RG1 a RG8). Slots de prévia: **360 a 367** (368 e 369 de reserva).
> **[V]** conferido no código, no print ou em documentação. **[S]** suposição. Se outra fase entrar antes, vale o nome da função, não a linha.
> Caminhos de interface: `C:\Projetos\Pessoal\note-setup\notch2\ui\src`. Host: `C:\Projetos\Pessoal\note-setup\notch2\host`.
> Obedece a `consumo-minimo.md`, `arrumar-ajustes.md`, `organizacao-abas.md` e `notch-e-dock-juntos.md`. Onde o desenho escolhido muda uma decisão antiga, está dito no §3.4.

---

## 1. Objetivo e o que fica de fora

**Objetivo:**
1. Coluna com busca no alto e **7 páginas**, cada ajuste num lugar só.
2. **Prévia ao vivo** do notch e do dock no alto de "Aparência" e de "Notch e dock", com os componentes de verdade e o tema de verdade.
3. Arrastar os itens direto na prévia.
4. Retoques pequenos no visual do notch e do dock.
5. Cinco **cursores nossos**, grandes e fáceis de ver, na cor do tema.

**Fora:** papel de parede, widgets, painel que esconde ícones, animação de tela, roleta, loja de visuais (ele recusou). Também ficam fora: tema novo, tema claro, painel maior, cursor animado, cursor pelo celular ou no Linux, e remover ajuste.

**Regra dura:** nenhuma chave de `config.json` muda de nome, formato ou valor. Nenhuma mensagem do host muda. A única novidade é o cursor (§7). Trocar um ajuste de página não grava nada.

**Entrada:** só começa depois de **tipo do note** e **painéis do Windows** juntados na main. As duas mexem em `settings-general.tsx`, `settings-index.ts` e `settings-pages.ts`.

---

## 2. O que existe hoje [V]

- 15 páginas em 8 botões na coluna: Geral, Aparência, Neko, Dock, Teclado, Claude, Celular e Sobre. Na main são 122 ajustes; com `general.packs`, **123**.
- Cada ajuste tem um id (`SETTING_IDS`), uma linha com `data-setting="<id>"` e uma entrada em `SETTINGS_INDEX` com a página. Busca, `revealSetting` e `fallback` andam pelo **id**, não pela página. É isso que permite mudar tudo de lugar sem quebrar nada.
- **Duas prévias diferentes:**
  - `style-preview.tsx` (96 px): miniatura falsa que respeita o tema, com papel de parede inventado.
  - `surface-preview.tsx` (84 px em "Os dois", 52 px com um só): usa `ClosedPill` e `DockBar` **de verdade**, mas com fundo fixo `#0d0d12`. Ignora tema, vidro e destaque.
- Nos prints: os 16 temas ocupam **3 linhas de pílulas** e empurram Destaque, Movimento e Abas para baixo. Em "O que aparece", a prévia real já cabe em P, M e G.
- Seleções usam verde fixo (`ring-emerald-400/70`) em Modo e Celular, e cinza nas abas. Nenhuma segue o destaque.
- **Altura real do painel** (px de CSS):

| Caso | Painel | Conteúdo da página |
| :-- | :-- | :-- |
| P e M | 350 | ~282 |
| G no topo | 335 | ~267 |
| **G no dock (pior caso)** | 310 | **~242** |

- Largura útil da página: ~590 px. Coluna: 120 px. Botões: 18 px. Busca: 24 px. Com 7 páginas sobra altura.
- ~52 cenas de prévia navegam pelo nome do botão ou da aba. Cerca de 90 arquivos da interface citam "Ajustes › …" em texto ou comentário.

---

## 3. As 7 páginas

### 3.1 Coluna, abas e ids
Os ids de página continuam quase todos iguais. Só **`general` deixa de existir** e entram `moods`, `notices`, `transfer` e, na RG8, `cursor`.

| Coluna | id da mãe | Abas (id) |
| :-- | :-- | :-- |
| 1. **Este note** | `modules` | sem abas |
| 2. **Aparência** | `style` | Estilo (`style`) · Neko (`neko`) · Humores (`moods`) · Cursor (`cursor`, só com a capacidade) · Perfis (`profiles`) |
| 3. **Notch e dock** | `items` | O que aparece (`items`) · Posição (`mode`) · Apps do dock (`dock`) |
| 4. **Teclado e avisos** | `keys` | Teclado (`keys`) · Avisos (`notices`) |
| 5. **Claude** | `claude` | Integração (`claude`) · Uso da IA (`usage`) |
| 6. **Celular** | `phone` | Conexão (`phone`) · Tela (`phoneRemote`) · Atalhos (`shortcuts`) |
| 7. **Avançado** | `about` | Versão (`about`) · Levar ajustes (`transfer`) |

- O Neko vira duas abas irmãs (Neko e Humores). Assim não existe aba dentro de aba, que foi o motivo de ele ter virado página própria.
- Coluna passa de 120 para **128 px**, para "Teclado e avisos" caber sem reticências [S: medir na cena; se não couber, 132].

**Mapa dos antigos**, em `lib/settings-pages.ts`:
```ts
export const PAGE_ALIASES: Record<string, SettingsPage> = { general: 'modules' }
/** Página de hoje para um id de qualquer época; desconhecido abre Este note */
export function resolvePage(id: string | undefined): SettingsPage
/** "Ajustes › Notch e dock › Posição" */
export function settingsPath(page: SettingsPage): string
```
Passam por `resolvePage`: `openSettings`, `initialPage` do `SettingsView`, `PanelTarget.settings` e a última página lembrada. `openSettings()` sem nada abre Este note.

### 3.2 Inventário: cada ajuste de hoje e a casa nova
**Nenhum id muda.** Muda só o campo `page` no índice.

| Casa nova | Ajustes (ids) | De onde vem | Qtd. |
| :-- | :-- | :-- | --: |
| **Este note** | `general.packs` | Geral | 1 |
| | `modules.claude`, `.claudeDesktop`, `.media`, `.agenda`, `.apps`, `.accessories`, `.docker`, `.agents`, `.usage`, `.queue`, `.chat`, `.work`, `.printer` | Geral › Módulos | 13 |
| **Aparência › Estilo** | `general.size` | Geral | 1 |
| | `style.theme`, `.same`, `.background`, `.border`, `.glow`, `.accent`, `.motion`, `.tabs`, `.glass`, `.limit` | Aparência › Estilo | 10 |
| **Aparência › Neko** | `neko.species`, `.gestures`, `.accessories` | Neko › Aparência | 3 |
| **Aparência › Humores** | `neko.moods`, `.color`, `.reset` | Neko › Humores | 3 |
| **Aparência › Perfis** | `profiles.list`, `.new`, `.auto` | Aparência › Perfis | 3 |
| **Notch e dock › O que aparece** | `items.profile`, `.windows`, `.apps`, `.trayMenu`, `.bell`, `.desktop` | Aparência › O que aparece | 6 |
| | `closed.mascot`, `.time`, `.seconds`, `.media`, `.limit`, `.system`, `.battery`, `.queue`, `.fps`, `.usage`, `.agents` | idem | 11 |
| | `dock.status`, `dock.tray`, `dock.date` | idem | 3 |
| **Notch e dock › Posição** | `mode.layout`, `.dockEdge`, `.hideTaskbar`, `.reserve`, `closed.thin` | Aparência › Modo | 5 |
| | `general.openPanel` | Geral | 1 |
| **Notch e dock › Apps do dock** | `dock.openApps`, `.openFirst`, `.thumbnails`, `.browserTabs`, `.notifications`, `.notifApps`, `.trayMenu`, `.autoHide`, `.magnify` | Dock | 9 |
| **Teclado e avisos › Teclado** | `keys.enabled`, `.search`, `.notices`, `.quick`, `.tray`, `.volume`, `.mic`, `.askKeys`, `.tasks`, `.altTab`, `.digits`, `.anticheat`, `.state` | Teclado | 13 |
| **Teclado e avisos › Avisos** | `general.focus` (com a linha Pausa, que não tem id próprio), `.windowsFocus`, `.meetings`, `.screenshots`, `.wheelVolume` | Geral | 5 |
| | `claude.sound` | Claude | 1 |
| **Claude › Integração** | `claude.integration`, `.hooks`, `.statusLine`, `.terminal`, `.desktopClick`, `.autoQueue` | Claude | 6 |
| **Claude › Uso da IA** | `usage.statusLine`, `.autoRefresh`, `.alerts`, `.levels`, `.readings`, `.accounts` | Claude › Uso | 6 |
| **Celular › Conexão** | `phone.enabled`, `.status`, `.pair`, `.devices`, `.tailscale` | Celular | 5 |
| **Celular › Tela** | `phone.screen`, `.mirror`, `.control`, `.screenMinutes`, `.touchpad` | Celular › Tela | 5 |
| **Celular › Atalhos** | `shortcuts.list` | Celular › Atalhos | 1 |
| **Avançado › Versão** | `about.api`, `.version`, `.news`, `.update`, `.checkUpdate`, `.restart`, `.reload`, `.quit`, `.log`, `.data`, `.watchdog` | Sobre | 11 |
| **Avançado › Levar ajustes** | `profiles.transfer` | Aparência › Perfis | 1 |
| **Total** | | | **123** |

O teste da RG2 guarda esta tabela como lista fechada (id → página). Id que as fases anteriores somarem (ex.: `neko.season` do Neko mais vivo) entra na casa do grupo dele.

### 3.3 Repetidos e avançados (nada é removido)

| O que confunde hoje | O que fazer |
| :-- | :-- |
| `claude.statusLine` e `usage.statusLine`: a mesma status line em duas abas | Instalar só em Integração. Em Uso da IA fica o estado, com "Abrir em Integração" |
| `mode.layout` (4 quadros) e `items.profile` (Só notch, Só dock, Os dois) mandam na mesma chave | "Mostrar" fica em O que aparece. Posição escolhe só a forma em repouso e tem um link para "Mostrar" (RG3) |
| Três "limites": `closed.limit`, `style.limit`, `usage.alerts` | Rótulos: "Limite do Claude (ampulheta)", "Limite na borda", "Avisar perto do limite" |
| Três "bandejas": `items.trayMenu`, `dock.tray`, `dock.trayMenu` | Rótulos: "Botão da bandeja (^ e USB)", "Ícones da bandeja no dock", "Menu dos ícones da bandeja" |
| `neko.reset` aparece em duas abas | Fica nas duas, cada uma restaura só a sua parte (como hoje). O id da busca leva a Humores |
| Bateria em `closed.battery` e dentro de `dock.status` | A ficha já diz "(fora da tomada)". Só completar a dica |
| Botão "Padrão" ao lado do tema "Padrão" | O botão vira "Voltar ao padrão" |

**Vão para uma dobra "Mais opções"**, no fim da própria página, com o estado resumido no título:
- Claude › Integração: `claude.hooks`, `claude.statusLine`, `claude.terminal`. Se algo não estiver instalado, a dobra já nasce aberta.
- Claude › Uso da IA: `usage.statusLine`, `usage.readings`.
- Teclado: `keys.anticheat`, `keys.state`. Com anti-cheat pausando a tecla Win, a dobra nasce aberta.
- Avançado: `about.log`, `about.data`, `about.reload`.

A busca **abre a dobra** sozinha: `Fold` escuta o `REVEAL_EVENT` que já existe.

### 3.4 Decisões antigas que mudam, e por quê
- Neko sai da coluna e vira aba de Aparência: está no desenho que ele escolheu.
- O som do Claude sai de Claude e vai para Avisos: idem ("sons"). Em Integração fica a linha "Som: em Teclado e avisos" com link.
- Continua valendo: uma chave só por coisa; folha com trilha e Voltar; clicar na coluna volta ao começo da página; Embaixo/No topo e Reservar espaço juntos; explicação à vista; fichas do que aparece com "Fora" e teclado.

### 3.5 Este note por dentro
- Em cima, "Uso do note" (Jogos, Trabalho) em uma linha.
- Embaixo, os 13 módulos em 2 colunas, linhas de 28 px. Cada um com a chave e, se tiver ajuste próprio, um **"Ajustar ›"**:

| Módulo | Leva a |
| :-- | :-- |
| Claude Code | `claude.integration` |
| Claude Desktop | `claude.desktopClick` |
| Mídia | `closed.media` |
| Agenda | `general.meetings` |
| Apps | `dock.openApps` |
| Agentes | `closed.agents` |
| Uso da IA | `usage.autoRefresh` |
| Fila | `claude.autoQueue` |
| Acessórios, Docker, Chat, Trabalho, Impressora 3D | sem link |

Módulo desligado esconde o link. O motivo de bloqueio (`missingReason`, com os pacotes) continua como a parte 2 do tipo do note deixou.

### 3.6 Textos "Ajustes › …"

| Texto antigo | Texto novo |
| :-- | :-- |
| Ajustes › Sobre (e › API local) | Ajustes › Avançado (e › API local) |
| Ajustes › Módulos, Geral › Módulos, Ajustes › Geral (uso do note) | Ajustes › Este note |
| Ajustes › Neko | Ajustes › Aparência › Neko (ou › Humores, para cor) |
| Ajustes › Dock | Ajustes › Notch e dock › Apps do dock |
| Ajustes › Aparência › Modo / O que aparece | Ajustes › Notch e dock › Posição / O que aparece |
| Ajustes › Teclado | Ajustes › Teclado e avisos |
| Ajustes › Claude › Uso da IA, Ajustes › Celular | iguais |

- Na interface do PC, usar `settingsPath()`. No celular e no Linux, texto fixo (RG6).
- `data/novidades.json` já publicada **não** se reescreve: é histórico.
- O host não tem texto visível com "Ajustes ›", só comentários [V]. O único fora da interface é `notch2/linux/diagnostico.js:275`, que continua certo.

---

## 4. A prévia ao vivo

**Uma só:** `SurfacePreview` evolui e `StylePreview` some.

- Desenha `ClosedPill` e `DockBar` de verdade, como hoje, dentro de `SurfaceLayers` com `styleVars(surfaceFor(style, lado))` e `accentVars`. Muda de cor junto com o tema, a borda, o brilho e o destaque.
- **Vidro:** usa a imagem que já está no `GlassContext` (o papel de parede real, já na memória). Não pede nada ao host. Com o vidro desligado, fundo neutro discreto no lugar do azul inventado.
- Dados de exemplo inventados, como hoje.
- **O que se guarda do `StylePreview`:** escolher o humor (7 pontos, canto de cima à esquerda) e ver "Aberto" (botão pequeno, canto de cima à direita). Só na página Aparência. Os cantos de cima ficam livres: o notch cheio ocupa ~350 px dos ~550.
- **Onde aparece:** Estilo, Cursor, O que aparece, Posição e Apps do dock. Não aparece em Neko, Humores e Perfis, que têm desenho próprio.
- **Presa no alto:** rola só o que está embaixo dela.

**Conta no pior caso (G no dock, 242 px):**

| Parte | px |
| :-- | --: |
| Margem do cartão | 20 |
| Abas + espaço | 34 |
| Prévia em "Os dois" + espaço | 92 |
| **Sobra para os controles** | **~96** |

Em P e M sobram ~136. Com uma superfície só a prévia tem 52 px e sobram ~128. As duas linhas da grade de temas (74 px) cabem sem rolar.

**Consumo (obrigatório):**
- Só existe com a página aberta. Trocou de aba ou fechou, desmonta.
- `memo` pelas chaves que usa (`style`, `look`, `closed`, `dock`, `surfaceItems`, `layout`, `variant`, `neko`).
- Zero `setInterval`, `requestAnimationFrame`, transição em loop, mensagem ao host ou assinatura nova. A regra `.surface-preview *` sem animação continua.
- Hora fixa de exemplo na prévia (`20:06`), sem relógio correndo.
- Arrastar um controle de cor atualiza a prévia pelo estado local, no máximo uma vez por quadro. O salvamento segue o caminho de hoje.

**Posição sem os 4 quadros:** em "Os dois" a forma em repouso não vale: o notch é a faixa e o dock é o completo [V, `settings-mode.tsx`]. Com a prévia mostrando o resultado, os quadros viram uma linha:
- "Em repouso": Neko ou Faixa (Só notch); Neko ou Completo (Só dock); travada com a explicação de hoje em "Os dois".
- "Mostrar: Os dois ›", que leva a `items.profile`.
- Depois, como hoje: Dock embaixo ou no topo, Reservar espaço, Esconder a barra do Windows, Modo fino, Abrir o painel e as notas do Linux. `data-setting="mode.layout"` fica na linha "Em repouso". Mesmas funções `pick`/`isSelected`, mesmas chaves.

---

## 5. Retoques no notch e no dock
Cada um é pequeno, no que já existe, sem loop e sem ajuste novo.

| # | Antes | Depois |
| :-- | :-- | :-- |
| 1 | Dock: o topo some em papel de parede escuro | Fio claro de 1 px no topo (branco 16%) no dock e na ilha. Notch colado no topo fica igual |
| 2 | Dock: app em foco com traço branco, aberto com traço cinza | Em foco: traço na cor do destaque, 16 px. Aberto: ponto de 4 px, branco 50%. Lido de relance |
| 3 | `23%`, `45%`, `80%` com número e símbolo do mesmo peso | Número igual, `%` a 55% de opacidade. Vale na faixa, no dock e na prévia |
| 4 | Cartões do painel com contorno igual em volta | Contorno branco 9% em cima e 4% embaixo, mesmo fundo. Dá profundidade sem sombra |
| 5 | Seleção em verde fixo ou cinza | Abas, pílulas e quadros seguem o destaque (fundo a 22%, anel a 60%). Com destaque branco fica como hoje. Verde continua só para "ligado" e "deu certo" |
| 6 | 16 temas em 3 linhas de pílulas | Grade 8 x 2, cada um com miniatura de notch e dock nas cores dele e o nome embaixo (~66 x 34 px). Cabe em 74 px |

Limites: nada muda no Neko pendurado ou sentado, no Modo fino nem na variante sólida do Linux, além das cores acima. Minimal continua sem borda: o item 1 respeita `border.on`. O contraste do texto não muda.

O 6 entra na RG3 (é da página Estilo). Os de 1 a 5 são a RG5.

---

## 6. Celular e Linux

**Celular** (`phone/remote-settings*.tsx`, `lib/remote-settings.ts`): o host e a ponte recusam chave desconhecida, então **`PHONE_SETTINGS_KEYS` e as mensagens não mudam**. Mudam só os nomes e a ordem das telas:

| Tela (id igual) | Nome novo |
| :-- | :-- |
| `modules` | Este note |
| `look`, `style` | Aparência › Estilo |
| `neko` | Aparência › Neko |
| `closed` | Notch e dock |
| `general` | Teclado e avisos (foco, reuniões, print) |
| `claude` | Claude |

- Item que hoje está em `general` e pertence a outro grupo (tamanho, abrir painel) muda de tela, com a mesma chave.
- Sem prévia ao vivo, sem cursor e sem Avançado no celular.
- Dois defeitos vistos, para corrigir só se ele pedir: foco no celular só oferece 25 e 50; trocar o tema pelo celular não leva o destaque junto.

**Linux:** mesma interface, então ganha a coluna e a prévia de graça. Cursor fica escondido: `linux/capabilities.js` ganha `cursor: false`. Textos de `INSTALAR.md` (linhas 121 e 147) passam de Sobre para Avançado.

---

## 7. Cursores

### 7.1 O que há hoje neste note [V, só leitura]
Ele **já usa o cursor colorido da Acessibilidade do Windows**: tipo "cor personalizada" (6), cor rosa-magenta (`CursorColor` 0xBF00FF), tamanho 1 (`CursorBaseSize` 32). Os 16 papéis apontam para arquivos `*_eoa.cur` do Windows. Só a **seta** aponta para `C:\WINDOWS\Cursors\cross_r.cur`, uma cruz. Não dá para saber se ele escolheu a cruz ou se sobrou de uma troca (pergunta 1).

### 7.2 Decisão: não tocar no registro
O pedido era guardar o que havia antes e restaurar. O caminho mais seguro é **não mudar o que havia**:

- `SetSystemCursor` troca a imagem de um cursor do sistema **na memória do Windows**. Não grava no registro.
- Para devolver, `SystemParametersInfo(SPI_SETCURSORS)` recarrega os cursores, que voltam do que está no registro: a cruz, a cor rosa e o tamanho dele, exatos.
- Imagens criadas na memória com `CreateIconIndirect` (bitmap de 32 bits com transparência e ponto de clique). **Nenhum `.cur`, exe ou DLL no disco.** C# 5 compilado pelo `Add-Type`, como os outros `.cs`. Passa pelo Smart App Control.

| Situação | O que acontece |
| :-- | :-- |
| Desligar nos Ajustes | Recarrega os cursores dele na hora |
| Fechar ou atualizar o notch | `Add_Closed` recarrega |
| Notch cai | O cursor nosso fica, funcionando. Na próxima abertura o notch acha `cursor.ativo`: reaplica (ligado) ou devolve (desligado) |
| O vigia desiste depois de 3 quedas | `DevolverBarra` devolve também o cursor |
| Sair da conta ou reiniciar o PC | O Windows carrega os dele sozinho |
| Desinstalar | O passo "Fechar o notch" devolve; se `cursor.ativo` sobrou, recarrega de novo |
| Ele muda o cursor nas Configurações do Windows | O Windows recarrega e vale a escolha dele. O nosso só volta na próxima aplicação |

`cursor.ativo`, na pasta de dados, é só um aviso de "está trocado" (`{ "desde", "pid" }`). Não guarda valores porque nenhum foi mudado.

**Tamanho e acessibilidade:** `CursorBaseSize` e a cor da Acessibilidade **nunca são escritos**. O tamanho base é `GetSystemMetrics(SM_CXCURSOR)`: 48 px em 150% de escala, segundo a Microsoft. Se ele aumentar o ponteiro no Windows, o nosso cresce junto. O desenho ocupa quase toda a caixa, enquanto a seta comum ocupa pouco mais da metade [S]. Já fica maior sem mexer em nada.

**Teste que decide (porteiro da RG7):** a documentação não garante que `SetSystemCursor` aceite uma imagem maior que `SM_CXCURSOR`. Num fórum da Microsoft, alguém da equipe diz que o tamanho pedido é ignorado. E falta ver como fica em duas telas com escalas diferentes. Por isso `cursor.tamanho` existe no contrato desde o início, mas a RG8 só mostra a escolha se o teste real confirmar.
- **Passa:** tamanhos Médio, Grande e Enorme.
- **Ignora o tamanho:** sem escolha de tamanho, e um botão "Tamanho do ponteiro no Windows" que abre `ms-settings:easeofaccess-cursor`.
- **Fica ruim na tela externa:** parar e falar com o Gustavo. A alternativa (arquivos `.cur` com vários tamanhos e escrita em `HKCU\Control Panel\Cursors`) exige cópia fiel dos 17 valores, com tipo e ausentes, e só se faz com novo plano.

### 7.3 Os desenhos
Cinco setas. Os outros papéis usam uma família comum, no mesmo traço:

| Forma (`forma`) | Desenho | Ponto de clique |
| :-- | :-- | :-- |
| `seta` | Seta clássica gorda, com cabo | ponta |
| `cunha` | Triângulo arredondado, sem cabo | ponta |
| `bloco` | Seta em pixels grandes, no estilo do Neko retrô | ponta |
| `mira` | Cruz grossa com vão no meio e ponto | centro |
| `anel` | Anel grosso com ponto | centro |

- **Papéis trocados (14):** seta, texto, ocupado, trabalhando, cruz, para cima, 5 de redimensionar e mover, proibido, mão e ajuda. Caneta, pino e pessoa ficam os do Windows. "Ajuda" (32651) não está na tabela do `SetSystemCursor`: se falhar, fica a do Windows.
- **Contorno forte:** miolo na cor, contorno escuro de 2 unidades e halo branco de 1, numa grade de 32. Aparece em fundo claro, escuro e colorido.
- **Ocupado e trabalhando:** parados (ampulheta; seta com anel). Nada em loop.
- **Cor:** `tema` segue o destaque quando ele é cor fixa. Com destaque branco, humor ou capa, usa branco, para o cursor não trocar de cor sozinho a cada humor ou música. Ou uma das 8 cores prontas do Destaque.
- **Fonte única:** `notch2/host/cursor-shapes.json`, com caminhos no formato comum ao SVG e ao `Geometry.Parse` do WPF. O host desenha com ele e a interface importa o mesmo arquivo para mostrar. Usar só `M L H V C Q A Z`, com coordenadas absolutas.

### 7.4 Jogos e anti-cheat
- **O que a documentação diz:** a Microsoft trata trocar os cursores do sistema como uso normal ("the user can replace the default image of any standard cursor system-wide"). Nas páginas oficiais da FACEIT, só os trechos das buscas ficaram acessíveis: proíbem trapaças e programas de terceiros "com o objetivo de ganhar vantagem injusta". **Não achei regra que cite cursor, a favor ou contra**, na FACEIT, na Valve ou na Gamers Club. As páginas completas da FACEIT e da Steam não abriram para mim.
- **Ponto de atenção:** em vários jogos a mira é do próprio jogo e o cursor some durante a partida [S]. Mesmo assim, um cursor em forma de mira é parecido demais com "mira externa" para arriscar.
- **Por isso (recomendado):** com **Modo Jogo ligado, jogo em tela cheia ou anti-cheat aberto**, o notch devolve o cursor do Windows e não mexe mais nele até os três acabarem. Uma chamada ao entrar e uma ao sair.
- Sem gancho, sem injetar nada e sem ler a tela ou a posição do mouse.

### 7.5 Contratos novos
**`config.json` › `notch.cursor`** (só existe depois da primeira escolha; ausente = desligado):
```json
"cursor": { "ligado": false, "forma": "seta", "cor": "tema", "tamanho": "grande" }
```
- `forma`: `seta | cunha | bloco | mira | anel`. `cor`: `tema` ou `#RRGGBB`. `tamanho`: `medio | grande | enorme` (1 x, 1,5 x e 2 x do `SM_CXCURSOR`). Valor inválido volta ao padrão, campo a campo.
- Interface: `settings.cursor = { on, shape, color, size }`, dentro de `notchConfig` e `notchConfigSave`, com `shape: arrow | wedge | block | crosshair | ring`, `color: theme | #RRGGBB` e `size: medium | large | huge`.
- **Interface antiga que salvar sem `cursor` não apaga a chave:** ausente no pedido mantém o que está gravado. Teste obrigatório.

**Mensagens:** `cursorGet` (interface para host, ao abrir a aba) e a resposta:
```json
{ "type": "cursorState", "applied": true, "paused": null, "error": null }
```
`paused`: `null | "game" | "fullscreen" | "anticheat"`. Lembrar da lição do `{}`: calcular em variável `$null` antes de pôr na tabela.

**Capacidade** `cursor`, em `ONLY_IF_SAID` (ausente = não). Windows: verdadeira se `cursors.cs` compilou. Linux: falsa.

**Perfis:** não entra em `$PROFILE_KEYS` (o cursor é do note, não do perfil). Com `cor: tema`, trocar de perfil muda a cor junto. **Levar ajustes:** `$SETTINGS_FILE_NEVER` (não aparece cursor trocado em outro PC). **Celular:** fora.

### 7.6 Testes e o app do Claude
Apps empacotados gravam o HKCU num lugar só deles [V, Microsoft]. Como este caminho não usa registro, o problema some. Ainda assim, teste real **só pelo notch ou por um terminal aberto pelo Gustavo**. Testes automáticos nunca chamam `SetSystemCursor` nem `SPI_SETCURSORS`.

---

## 8. Partes

| Parte | Nome | Tam. | Depende de | Slot |
| :-- | :-- | :-- | :-- | :-- |
| RG1 | Preparar a mudança (nada muda na tela) | P/M | tipo do note e painéis na main | 360 |
| RG2 | Coluna com sete páginas | M | RG1 | 361 |
| RG3 | Prévia ao vivo | M | RG2 | 362 |
| RG4 | Arrastar na prévia | M | RG3 | 363 |
| RG5 | Retoques no notch e no dock | P | RG4 | 364 |
| RG6 | Celular e Linux com os mesmos nomes | P | RG2 | 365 |
| RG7 | Cursor: o host troca e devolve | M | nenhuma | 366 |
| RG8 | Cursor: escolher nos Ajustes | P/M | RG3 e RG7 testada | 367 |

**Em paralelo:** RG7 junto com RG1 e RG2 (host de um lado, interface do outro). RG6 junto com RG3, RG4 ou RG5. RG3, RG4 e RG5 rodam uma de cada vez.
**Neko mais vivo:** NV3 e NV5 mexem em `settings-neko-look.tsx`, `settings-index.ts`, `settings-pages.ts` e `settings.ps1`. Nunca ao mesmo tempo que RG1, RG2, RG7 ou RG8. Quem entrar depois se ajusta à estrutura nova.

### RG1. Preparar a mudança
**Arquivos:** `lib/settings-pages.ts` (`PAGE_ALIASES` vazio, `resolvePage`, `settingsPath`), `components/settings-view.tsx` (`data-settings-page="<id>"` em cada botão da coluna), `components/notch.tsx` e `components/panel-view.tsx` (destino passa por `resolvePage`), `tools/preview.mjs`, as ~52 cenas que entram nos Ajustes, `tools/testes/ajustes.test.mjs`.
1. Criar as funções e passar todos os destinos por elas. Mesmo resultado na tela.
2. Em `preview.mjs`, criar `openSetting(alvo)`: aceita id de página (novo ou antigo) ou de ajuste. Usa `resolvePage`, `navOwner` e `SETTINGS_INDEX` importados do código, clica por `data-settings-page` e `data-settings-tab`, e falha com mensagem clara se não achar.
3. Migrar as cenas de nome de botão para `openSetting`. Cenas de texto continuam conferindo texto.

**Aceite:** prints iguais aos da main; nenhuma cena clica na coluna pelo nome.

### RG2. Coluna com sete páginas
**Cria:** `components/settings-notices.tsx` (Avisos), `components/settings-fold.tsx` (`Fold`), `tools/scenes/sete-paginas.mjs`, `tools/testes/sete-paginas.test.mjs`.
**Altera:** `lib/settings-pages.ts`, `lib/settings-index.ts` (campo `page` e rótulos do §3.3), `components/settings-view.tsx`, `settings-modules.tsx` (vira Este note, com `PackPills` e "Ajustar ›"), `settings-neko.tsx` (separa `neko` e `moods`), `settings-style.tsx` (linha Tamanho), `settings-mode.tsx` (linha Abrir o painel), `settings-dock.tsx` (trilha), `settings-claude.tsx`, `settings-usage.tsx`, `settings-keys.tsx`, `settings-profiles.tsx`, `settings-about.tsx`, `settings-items.tsx` (links), `notch.tsx`, `panel-view.tsx`, `closed-pill.tsx` (só se o destino mudar), `lib/shell.ts`, `hooks/use-launcher-commands.ts`, `lib/launcher.ts`, `lib/modules.ts`, `lib/notif-feed.ts` e os componentes com "Ajustes ›" no texto; testes que fixam páginas.
**Apaga:** `settings-general.tsx`, depois de mover tudo.
1. Trocar a lista de páginas e ligar `general → modules`.
2. Mover as linhas **sem reescrever a lógica**: mesmo componente, mesma função de salvar, mesmo `data-setting`.
3. Dobra "Mais opções" e a busca abrindo a dobra.
4. Textos do §3.6 no PC.
5. Busca mostra "Rótulo · Página › Aba".

**Testes:** tabela fechada id → página (os 123 e mais o que existir); todo id do índice tem linha na página dele; `resolvePage` com os 15 ids antigos, lixo e vazio; nenhum texto antigo em `src` fora de `novidades.json` e de `src/phone`; abrir cada página não manda `notchConfigSave`; com capacidades antigas nada some além do que já sumia.
**Cenas:** `sete-paginas` (as 7 e cada aba, em P, M e G, topo e dock), `sete-paginas-busca` (8 ajustes que mudaram de casa), `sete-paginas-links` (todos os "abrir Ajustes em X"), `sete-paginas-dobra`, `sete-paginas-linux`. Temas Padrão, Minimal e Neon. Rodar `ajustes-cabe` como portão.

### RG3. Prévia ao vivo
**Altera:** `surface-preview.tsx`, `settings-style.tsx` (prévia presa, grade 8 x 2), `settings-items.tsx`, `settings-mode.tsx` (§4), `settings-dock.tsx`, `settings-parts.tsx` (`PreviewPage`: abas, prévia e área que rola), `index.css` (bloco `.surface-preview`).
**Cria:** `components/theme-grid.tsx`, `tools/scenes/previa-ao-vivo.mjs`, `tools/testes/previa-ao-vivo.test.mjs`. **Apaga:** `style-preview.tsx`.
**Testes:** para os 16 temas, as variáveis da prévia são iguais às do notch real; "Mesmo estilo" ligado e desligado; prévia sem `setInterval`, rAF ou `send`; trocar "Em repouso" gera a mesma configuração que o quadro antigo gerava (os 4 casos e a saída de "Os dois").
**Cenas:** `previa-ao-vivo` (16 temas; vidro com e sem imagem; humor; aberto), `previa-cabe` (P, M e G, os três modos), `previa-parada` (5 s com a página aberta: nenhuma animação rodando e nenhuma mensagem nova; página fechada: a prévia não está no DOM), `posicao`.

### RG4. Arrastar na prévia
**Altera:** `surface-preview.tsx`, `settings-items.tsx`, `closed-pill.tsx` e `dock-bar.tsx` (só `data-preview-item="<id>"` em cada vaga, e só com `preview`), `lib/item-drag.ts` se faltar regra pura.
**Cria:** `components/preview-drag-layer.tsx`, `tools/scenes/previa-arrastar.mjs`, `tools/testes/previa-arrastar.test.mjs`.
1. Os componentes reais continuam `inert`. Uma camada transparente por cima mede os `data-preview-item` uma vez por desenho e recebe o mouse.
2. Arrastar usa `farEnough`, `dropAt` e `applyDrop`, os mesmos das fichas: reordena, passa do notch para o dock, e soltar fora tira o item.
3. Clique simples acende a ficha correspondente. Ligar e desligar continua na ficha.
4. Medidas divididas pela escala 0,68 **e** pelo zoom do notch.
5. As fichas ficam: têm teclado, "Fora" e menu.

**Testes:** arrastar na prévia e na ficha dão a mesma configuração, nos 18 itens; item preso a uma superfície não entra na outra; `Esc` cancela; o dock e o notch reais não ganham atributo novo.

### RG5. Retoques no notch e no dock
**Altera:** `index.css`, `dock-bar.tsx`, `closed-pill.tsx`, `mini-meter.tsx` se o `%` estiver lá, `settings-parts.tsx`, `settings-mode.tsx`, `settings-phone-screen.tsx`, `lib/look.ts` (variáveis `--sel-bg` e `--sel-ring`).
**Cria:** `tools/scenes/retoques.mjs`.
Itens 1 a 5 do §5. Variáveis na raiz, sem componente novo.
**Testes:** com destaque branco, `--sel-bg` e `--sel-ring` iguais aos de hoje; Minimal sem fio no topo; `visual`, `estilo` e `look` existentes passam.
**Cenas:** `retoques` com antes e depois lado a lado: notch, ilha, dock e painel em Padrão, Minimal, Neon, Sakura e Vidro. `ajustes-cabe` e `superficie-dupla` sem diferença de tamanho. O orquestrador manda as imagens ao Gustavo antes de juntar.

### RG6. Celular e Linux com os mesmos nomes
**Altera:** `lib/remote-settings.ts` (`PAGE_TITLE`, `PAGE_DETAIL`, ordem), `phone/remote-settings*.tsx`, os textos "Ajustes ›" em `src/phone`, `notch2/INSTALAR.md`, cenas `celular-notch-ajustes*`, teste `phone`.
**Testes:** `PHONE_SETTINGS_KEYS` idêntica à da main; `test:phone` passa; nenhum nome antigo em `src/phone`. `cursor: false` do Linux entra na RG7.

### RG7. Cursor: o host troca e devolve
**Cria:** `host/cursors.cs`, `host/cursors.ps1`, `host/cursor-shapes.json`, `host/testes/cursores.test.ps1`.
**Altera:** `cs-bundle.ps1` (nome na lista), `notch2.ps1` (carregar; `Add_Closed`; aviso de mudança de estado do jogo), `settings-extra.ps1` (`ConvertTo-CursorSettings`), `settings.ps1` (ler, mandar, receber, `Use-NotchSettings`), `settings-transfer.ps1` (`$SETTINGS_FILE_NEVER`), `capabilities.ps1`, `sleep.ps1` (reaplica ao desbloquear), `linux/capabilities.js`, `scripts/notch.ps1` (`Invoke-DevolverBarra` e `Invoke-Desinstalar`), `CONTRATOS.md`, `ui/src/lib/capabilities.ts` e `ui/src/contracts/*`. Conferir se `montar-pacote.ps1` leva o `.json` novo.

**`cursors.cs`** (`Notch2.Cursors`, autossuficiente, C# 5):
```csharp
public static int BaseSize();                                   // SM_CXCURSOR
public static IntPtr Create(byte[] bgra, int size, int hotX, int hotY);   // CreateIconIndirect, fIcon = false
public static bool Apply(IntPtr cursor, uint id);               // SetSystemCursor; se falhar, DestroyCursor
public static bool Reload();                                    // SPI_SETCURSORS, 0, NULL, 0 (sem gravar nem avisar)
```
**`cursors.ps1`:** `Sync-Cursor`, `Update-CursorPause`, `Restore-Cursor([string]$why)`, `Resolve-CursorColor`, `New-CursorImage`. As chamadas ao Windows ficam em duas funções que o teste troca: `Set-SystemCursorImage` e `Reset-SystemCursors`.
1. Desenhar com WPF (`Geometry.Parse` e `RenderTargetBitmap`), um papel por vez na fila de baixa prioridade. Guardar as imagens na memória por forma, cor e tamanho. `SetSystemCursor` destrói o que recebe, então criar um cursor novo a cada aplicação.
2. Mudança de ajuste ou de tema: espera 1,5 s e aplica uma vez só. No início do notch: depois de a janela aparecer.
3. Gravar `cursor.ativo` **antes** de trocar; apagar **depois** de devolver.
4. Pausa (§7.4) com `$script:gameOn`, `$script:fullscreen` com `$script:fsGame`, e `$script:stateWatch.AnticheatOn`. Conferir se a vigia avisa quando só o anti-cheat muda; se não, usar o passo que ela já dá, sem timer novo.
5. `Initialize-Cursor` no início: `cursor.ativo` com o ajuste desligado devolve.
6. Qualquer erro: registrar, devolver e mandar `cursorState.error`. Nunca deixar metade trocada.
7. Nada de timer parado: desligado, custo zero.

**Testes** (`cursores.test.ps1`, com as duas funções simuladas e `NOTCH_DATA_DIR` temporário): conversão de ida e volta, inválidos e ausente; salvar sem `cursor` mantém o gravado; cor nos 5 tipos de destaque; imagem de cada papel com cantos transparentes, ponto de clique dentro do desenho e contorno presente; ordem marcador, troca, devolução, limpeza; queda simulada (ligado e desligado); pausa por cada motivo e por dois juntos; erro no 7º papel devolve tudo; nenhum arquivo `.cur` criado. E uma busca no código: **nenhuma escrita em `Control Panel\Cursors` ou `Accessibility`**. Mais `host-lint`, `cs-bundle.test.ps1`, `levar-ajustes.test.ps1`, `perfis.test.ps1` e C# compilado depois dos tipos do host.

**Porteiro, com o orquestrador:** ver o roteiro do §9, bloco do cursor. Sem esse resultado a RG8 não abre.

### RG8. Cursor: escolher nos Ajustes
**Cria:** `components/settings-cursor.tsx`, `components/cursor-shape.tsx` (SVG do mesmo JSON), `lib/cursor.ts`, `tools/scenes/cursor.mjs`, `tools/testes/cursor.test.mjs`.
**Altera:** `lib/settings-pages.ts` e `lib/settings-index.ts` (`cursor.on`, `cursor.shape`, `cursor.color`, `cursor.size`), `lib/settings.ts`, `settings-view.tsx`, `use-launcher-commands.ts`, `data/novidades.json`. Conferir o `import` do JSON fora de `src` em `tsconfig` e no build das duas páginas.
- Linha "Usar o cursor do notch", cinco cartões (seta, mão e texto de cada forma, sobre metade clara e metade escura), cores e tamanho, se o porteiro liberou.
- Passar o mouse num cartão mostra a forma **dentro da prévia** (`cursor: none` e desenho por cima), sem trocar o do Windows.
- Avisos: "Seu cursor do Windows volta quando você desligar." Pausado: "Modo Jogo ligado: o cursor do Windows voltou até você sair."
- Link para o tamanho do ponteiro no Windows.

**Testes e cenas:** aba some sem a capacidade; busca por "mouse", "ponteiro" e "seta"; formas do JSON iguais nos dois lados; cenas `cursor`, `cursor-pausado`, `cursor-cabe` (P, M, G) e `cursor-sem`.

---

## 9. Testes

**A executora roda sozinha** (regras do `executor.md`): `npx tsc --noEmit`, `npm run lint`, `node --test` dos testes tocados e, no host, parser, `*.test.ps1` da área, `host-lint` e `cs-bundle`. Escreve as cenas e **não** roda build nem prévia.

**A orquestradora, na junção:** `npm run build`, as cenas da fase no slot dela e sempre `ajustes-cabe`, `o-que-aparece-modos`, `temas-cores-pagina`, `perfis-lista` e `levar-salvar`.

**Notch real, com o Gustavo** (avisar antes o que aparece na tela):
1. **Coluna (RG2):** copiar `config.json` antes. Abrir as 7 páginas e fechar. O arquivo tem de continuar **igual**.
2. Procurar "print", "tamanho", "levar", "bandeja" e "foco": cada um abre no lugar certo e acende.
3. Clicar em três links de fora: uso da IA na faixa, módulo desligado e "O que mudou".
4. **Prévia (RG3):** trocar 4 temas e ligar o vidro. A prévia e o notch ficam iguais. Repetir em P, M, G e em "Os dois".
5. Painel fechado por 2 minutos: uso de CPU igual ao de antes da fase.
6. **Arrastar (RG4):** mudar a ordem, passar um item para o dock, tirar um, desfazer.
7. **Retoques (RG5):** olhar notch, ilha e dock com janela clara e escura atrás.
8. **Celular (RG6):** abrir os Ajustes no celular e mudar um de cada tela.
9. **Cursor (RG7), de dia e fora de partida:**
   - Ligar cada forma. Conferir seta, texto, mão e redimensionar. Ver se o clique cai no ponto certo.
   - Comparar os três tamanhos, na tela do note e na externa.
   - Desligar: a cruz e o rosa de hoje voltam iguais.
   - Fechar pelo menu; reiniciar o notch; encerrar o processo à força e abrir de novo.
   - Modo Jogo ligado: volta o do Windows. Desligado: volta o nosso. Abrir a FACEIT **sem** entrar em partida e repetir.
   - Bloquear e desbloquear a tela. Sair da conta e entrar.

Saída de emergência, sem notch: nas Configurações do Windows › Acessibilidade › Ponteiro do mouse, tocar em qualquer opção recarrega o cursor. Sair da conta também.

---

## 10. Riscos

| Risco | Cuidado |
| :-- | :-- |
| ~52 cenas quebram de uma vez | RG1 migra antes, sem mudar a tela |
| Alguém perde um ajuste de vista | Tabela fechada no teste, busca por id, "Rótulo · Página › Aba" e um item em "O que mudou" |
| Conflito com tipo do note, painéis ou Neko mais vivo | Ordem do §8; conferir de novo os nomes antes de abrir cada parte |
| G no dock fica apertado | Prévia presa de 84 px e 96 px para os controles, que rolam; `ajustes-cabe` é portão |
| Prévia mais pesada que a de hoje | Uma só no lugar de duas, só com a página aberta; cena `previa-parada` |
| Retoques mudam a cara de quem usa o Padrão | Só desenho, nenhum valor; prints antes da junção |
| Tamanho do cursor ignorado ou ruim na tela externa | Porteiro da RG7 antes da RG8 |
| Anti-cheat estranhar o cursor | Devolve o do Windows antes do jogo; nada de gancho ou injeção |
| O Windows recarrega os cursores sozinho (tela, tema) | O dele aparece, nunca um quebrado; o nosso volta ao desbloquear, reiniciar ou mudar ajuste |

---

## 11. Perguntas para o Gustavo
1. **Sua seta de hoje é uma cruz, com o resto em rosa. Foi você que escolheu assim?** Recomendo começar com a **Seta** grande na cor do tema e deixar a **Mira** ao lado. Se você gosta da cruz, a Mira vira a primeira.
2. **No jogo, o cursor volta para o do Windows?** Recomendo que sim: com Modo Jogo, jogo em tela cheia ou anti-cheat aberto. Não achei regra da FACEIT nem da Gamers Club sobre cursor, e assim não sobra dúvida.
3. **Os retoques do dock e do notch valem para todos os temas, até o Padrão?** Recomendo que sim: são pequenos e deixam tudo igual entre si. Você vê o antes e depois antes de eu juntar.

---

## 12. Fontes do cursor
- [SetSystemCursor (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setsystemcursor): troca o conteúdo do cursor do sistema, destrói o que recebe, lista os papéis.
- [SystemParametersInfo (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-systemparametersinfow): `SPI_SETCURSORS` recarrega os cursores do sistema.
- [About Cursors (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/menurc/about-cursors): tamanhos por escala, transparência, cursor criado na memória, troca pelo usuário.
- [CreateIconIndirect (Microsoft)](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-createiconindirect).
- [Tamanho com SetSystemCursor (Microsoft Q&A)](https://learn.microsoft.com/en-us/answers/questions/2150917/setsystemcursor-not-honoring-cursor-size): o relato que motiva o porteiro.
- [Como apps empacotados gravam o HKCU (Microsoft)](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes).
- [O que é considerado trapaça (FACEIT)](https://support.faceit.com/hc/en-us/articles/360015788779-What-is-deemed-to-be-a-cheat) e [Trusted Mode do CS2 (Steam)](https://help.steampowered.com/en/faqs/view/09A0-4879-4353-EF95): só os trechos da busca; as páginas não abriram por completo.

**Conferido nesta investigação:** leitura do código, leitura do registro e prints da interface atual (build da main) no slot 360, só na pasta temporária da sessão. Nenhum build, lint ou teste foi rodado. Nada foi alterado no repositório, no registro, no cursor ou na configuração. O `SetSystemCursor` **não foi testado** nesta máquina: é o porteiro da RG7.
