# Plano: arrumar o painel Ajustes do Notch 2.0

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). Base: `main` em `22479b7`. **Respostas da §8 (11/12/2026):** o Gustavo aprovou as 4 recomendações. **Estado (11/12/2026):** AR1 ✅ (`note-setup #38`, `b80622c`) e AR2 ✅ (`note-setup #39`); AR3 só com o ok dele.

**Pedido do Gustavo:** ele abriu o Ajustes, caiu na folha "Notificações por app" sem saber como e disse que "o terminal de conf" está bagunçado.

## Resumo
- O diagnóstico da orquestradora está certo, com três correções e mais quatro problemas (§2). O maior: a folha "Notificações por app" só abre no Modo Dock, por um chip que nem sempre aparece. Além disso:
  - não tem caminho visível até ela;
  - clicar em "Modo" na coluna com a folha aberta **não fecha a folha**;
  - no Modo Notch não dá para ver nem desfazer os ajustes de cada app.
- **Proposta:**
  - **Nova página "Dock"** com tudo o que é conteúdo da barra (apps, ícones, selo).
  - **Modo fica só com o "onde"**: os 4 quadros, Embaixo/No topo, barra do Windows e Reservar espaço.
  - **"Notificações por app ›" vira uma linha fixa** com seta, no lugar do chip. A folha ganha caminho ("Ajustes › Dock"), Voltar e Esc.
  - **A coluna da esquerda não cabe mais uma página** (sobram 22 px). Para abrir a vaga, **Uso da IA vira aba dentro de Claude** ("Integração | Uso da IA"), no mesmo padrão das abas do Neko.
  - **A busca para de levar a linha que não existe na tela.**
- **Nada muda no host nem no `config.json`.** Só tela, textos, busca e testes.
- **3 fases, todas só de interface:** AR1 (M): abas de Claude, linha-atalho, busca; AR2 (M): página Dock; AR3 (P): folha com caminho e volta. Rodam em sequência, **todas depois de juntar a #37**.

---

## 1. Inventário (o que existe hoje)
Painel aberto: 760×310 px de CSS. A área da página fica em ~600×250, com a coluna de 120 px à esquerda. O tamanho P/M/G é zoom, então o layout em CSS é o mesmo nos três: M e G só mudam o print.

Coluna: o campo Buscar (26 px) e 10 páginas de 21 px. Sobram **22 px** embaixo (cena `estilo-paginas`). Uma 11ª página deixaria 1 px.

Legenda de "Uso": **D** = dia a dia, **A** = avançado. A chave de config aparece como UI (inglês) ↔ `config.json` (português, seção `notch`).

| Página | Linha (rótulo na tela) | id da busca | Chave UI ↔ config | Uso | Depende de | Observação |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Geral | Tamanho | `general.size` | `size` ↔ `tamanho` | D | — | |
| Geral | Painel (Passar/Clicar) | `general.openPanel` | `openPanel` ↔ `abrirPainel` | D | — | |
| Geral | Foco 25/50 | `general.focus` | `focusMinutes` ↔ `foco` | D | — | |
| Geral | Som do Claude | `general.sound` | `sound` ↔ `som` | D | — | |
| Geral | Avisar reuniões | `general.meetings` | `meetingAlerts` ↔ `reunioes` | D | módulo Agenda (não trava) | |
| Modo | 4 quadros (Notch·Neko, Notch·Faixa, Dock·Neko, Dock·Completo) | `mode.layout` | `layout`/`variant` ↔ `modo`/`variante` | D | `dock` (quadros Dock desativados) | |
| Modo | Dock: Embaixo · No topo | `mode.dockEdge` | `dock.edge` ↔ `dock.borda` | D | `dock` + `dockTop` (Linux: falso) | só aparece com o layout Dock |
| Modo | Esconder a barra do Windows | `mode.hideTaskbar` | `hideTaskbar.notch/dock` ↔ `esconderBarra` / `dock.esconderBarra` | D | `taskbar` (Linux: some) | única linha com explicação à vista |
| Modo (Dock) | Reservar espaço | `mode.reserve` | `dock.reserve/reserveNeko` ↔ `dock.reservar/reservarNeko` | D | `appBar` | compacta, explicação só no tooltip |
| Modo (Dock) | Apps abertos | `mode.openApps` | `dock.openApps` ↔ `dock.abertos` | D | — | compacta |
| Modo (Dock) | Abertos primeiro | `mode.openFirst` | `dock.openFirst` ↔ `dock.abertosPrimeiro` | D | — | compacta |
| Modo (Dock) | Miniaturas das janelas | `mode.thumbnails` | `dock.thumbnails` ↔ `dock.miniaturas` | D | `dockThumbs` (Linux: falso) | compacta |
| Modo (Dock) | Notificações no selo | `mode.notifications` | `dock.notifications` ↔ `dock.notificacoes` | D | `dockBadges` (Linux: falso) | compacta + chip |
| Modo (Dock) | chip "N sem ícone" (âmbar) ou "Apps" (neutro) → folha **Notificações por app** | — (as palavras ficam em `mode.notifications`) | mapa `dock.notificacoesMapa`, só do host | **A** | `dockBadges` + selo ligado | o chip só aparece com a lista não vazia |
| Modo (Dock) | Ícones de status | `mode.status` | `dock.status` ↔ `dock.status` | D | — | compacta |
| Modo (Dock) | Ícones da bandeja (**#37, em andamento**) | `mode.tray` | `dock.tray` ↔ `dock.bandeja` | D | `tray` (Linux: falso) | 9ª linha da coluna |
| Modo (Dock) | Data | `mode.date` | `dock.date` ↔ `dock.data` | D | — | compacta |
| Modo (Notch) | dicas: arrastar; "No Modo Dock aparecem aqui…"; "Quer apps… No topo" | — | — | — | — | a 2ª dica está desatualizada |
| Faixa | Neko, Hora, Segundos, Música, Limite, CPU e RAM, Fila, FPS, Uso da IA, Agentes | `closed.*` | `closed.*` ↔ `fechado.{mascote,hora,segundos,musica,limite,sistema,fila,fps,uso,agentes}` | D | `fps`; módulos media/queue/usage/agents (travam a linha) | 10 linhas compactas em 2 colunas |
| Estilo | prévia, temas, "Mesmo estilo no dock", Fundo, Borda, Brilho, "Limite do Claude na borda" | `style.*` | `style` ↔ `estilo` (`dockIgual`, `limiteNaBorda`…) | D | `transparency` | arrumada em 07/12 |
| Teclado | Tecla Win (liga e mostra o estado), Win+1…9 → dock, Win+S, Win+N, Win+A, Win+B, Pausar com anti-cheat | `keys.*` | `winKey.*` ↔ `teclaWin.{ligado,numeros,pesquisar,avisos,controles,bandeja,pausarAnticheat}` | D | página só com `winKey`; Win+1…9 com `dock`; Win+S e Win+B com o módulo Apps; Win+B com `tray` | |
| Claude | Integração (Node, Hooks, Status line, Atividade, Leitura de uso, sessões, Corrigir) | `claude.integration/hooks/statusLine` | ações (`claudeHealth`/`claudeFix`) | A | — | |
| Claude | Status line no painel do VS Code | `claude.terminal` | ação `vscodeTerminal` | A | — | |
| Claude | Responder no Claude Desktop | `claude.desktopClick` | `desktopClick` ↔ `desktopClique` | D | módulo claudeDesktop | |
| Claude | Oferecer a fila ao terminar | `claude.autoQueue` | `autoQueue` ↔ `filaAuto` | D | módulo queue | |
| Neko | abas Humores (faixa, cor, brilho por humor, Restaurar humores) e Aparência (bicho, enfeites, gestos, Padrão) | `neko.*` | `neko` ↔ `neko` | D | — | arrumada hoje; fora do escopo |
| Uso da IA | Status line do Claude Code (Instalar/Remover) | `usage.statusLine` | ação (altera a configuração do Claude Code, com backup) | A | — | |
| Uso da IA | Mostrar no notch fechado | `usage.showClosed` | **`closed.usage` ↔ `fechado.uso`** | D | — | **duplicada** com Faixa › Uso da IA |
| Uso da IA | Avisar quando o uso subir + Níveis | `usage.alerts`, `usage.levels` | `usageAlerts` ↔ `avisosUso.{ligado,niveis}` | D | — | |
| Uso da IA | Leituras | `usage.readings` | só leitura | A | — | lista que rola |
| Módulos | 13 módulos | `modules.*` | `modules.*` ↔ `modulos.{claude,desktop,midia,agenda,apps,acessorios,docker,agentes,uso,fila,ia,trabalho,impressora}` | A | `claudeDesktop`, `docker`, `aiChat`, `work`, `printer` | linhas de 17 px, explicação no tooltip |
| Sobre | versão, Vigia (chave), Recompilar, Puxar do GitHub, Reiniciar, Log, Pasta de dados, Recarregar, Fechar notch | `about.*` | ações do host (o Vigia não fica no `notch`) | A | — | |

Quem abre os Ajustes direto numa página:
- `openSettings('usage')`: o chip de uso do cabeçalho (`notch.tsx:1076`) e o da faixa (`closed-pill.tsx:126`, `{ settings: 'usage' }`);
- `'claude'`: card do Claude e `usage-diagnosis`;
- `'modules'`: cards de módulo desligado e relógio sem Agenda (`shell.ts:50`).

## 2. Diagnóstico (o que confunde)
O que a orquestradora disse, conferido:
- **Confirmado:** a coluna do Dock em Modo tem 8 linhas (9 com a #37). Delas, **7 são compactas**, com a explicação só no tooltip. Só "Esconder a barra" mostra o texto.
- **Correção 1:** o chip não aparece só com app sem ícone. Ele mostra **"Apps"** (neutro) sempre que a lista tem qualquer app, inclusive os ajustados com 0 pendente (`notifChipLabel`, `dock-notif-map.ts:92`). "Apps" é também o nome de uma aba do painel: ambíguo.
- **Correção 2:** a folha **só existe com o layout Dock** (`settings-mode.tsx:239`). No Modo Notch não dá para ver nem desfazer um "Esquecer" ou um "Associar".
- **Correção 3:** as páginas são as 10 listadas, mas o Teclado some sem a capacidade `winKey` (Linux) e o Uso da IA é usado como destino por dois chips.

O que a orquestradora não pegou:
1. **Folha sem volta clara.**
   - Na raiz da folha só há o X. Não há "Voltar" nem caminho ("Modo ›").
   - Clicar em **Modo** na coluna com a folha aberta não fecha nada: a página não remonta e o `sheetOpen` continua `true`.
   - O título "Notificações por app" não diz de onde veio.
2. **A busca leva a linha que não existe.**
   - No Modo Notch, buscar "miniaturas", "abertos primeiro", "data", "no topo" ou "reservar" abre Modo, mas a linha não está renderizada. O `revealSetting` desiste calado depois de 12 quadros.
   - No Linux acontece o mesmo com as linhas que dependem de capacidade (miniaturas, selo, bandeja, no topo).
3. **Duplicadas e espalhadas:**
   - o chip de uso (`closed.usage`) liga e desliga em Faixa **e** em Uso da IA, e a busca devolve as duas;
   - a status line aparece em Claude (saúde) e em Uso da IA (instalar);
   - o relógio está dividido: Hora e Segundos em Faixa, Data em Modo;
   - "Limite" aparece em três lugares: Faixa (ampulheta), Estilo (borda) e Uso (avisos).
4. **Textos velhos:**
   - Faixa diz "Data e ícones de status ficam em Modo";
   - Modo (Notch) diz "No Modo Dock aparecem aqui: apps abertos, reservar espaço, ícones de status e data", mas faltam Abertos primeiro, Miniaturas, Selo e Bandeja.
5. **Não cabe mais nada:**
   - a coluna de páginas sobra 22 px;
   - a coluna do Dock em Modo já foi comprimida duas vezes (#35 e #37);
   - rolagens que existem hoje: Neko › Aparência (Gestos abaixo da dobra), Uso › Leituras, sessões do card Integração e a coluna direita de Sobre (hoje cabe).
6. **Observação fora do escopo:** `data-setting="neko.reset"` aparece nas duas abas do Neko. Não mexer.

## 3. Proposta de arquitetura da informação

### 3.1 Antes × depois
```
ANTES                                              DEPOIS
Ajustes                                            Ajustes
├─ Buscar                                          ├─ Buscar (sem resultado morto; ver 3.4)
├─ Geral                                           ├─ Geral (igual)
├─ Modo: 4 quadros · [Embaixo|No topo]             ├─ Modo: 4 quadros · [Embaixo|No topo]
│   Notch: Esconder barra + 3 dicas                │   Notch: Esconder barra · dica de arrastar · "Quer… No topo" · Opções do dock ›
│   Dock: Esconder barra + 8 linhas compactas      │   Dock: Esconder barra · Reservar espaço (com explicação) · Apps, ícones e selo do dock ›
│     … Notificações no selo [chip → folha]        ├─ Dock (NOVA)
├─ Faixa                                           │   ├─ Apps na barra: Apps abertos · Abertos primeiro · Miniaturas das janelas
├─ Estilo                                          │   └─ Ícones e selo: Ícones de status · Ícones da bandeja · Data · Notificações no selo
├─ Teclado                                         │        └─ Notificações por app ›  (folha "Ajustes › Dock")
├─ Claude                                          ├─ Faixa (igual; a nota aponta para Dock)
├─ Neko                                            ├─ Estilo (igual)
├─ Uso da IA                                       ├─ Teclado (igual; Win+1…9 continua aqui)
├─ Módulos                                         ├─ Claude: abas [Integração | Uso da IA]
└─ Sobre                                           │   ├─ Integração (igual)
                                                   │   └─ Uso da IA: Status line · "Chip de uso na faixa ›" | Avisos · Níveis · Leituras
                                                   ├─ Neko (igual)
                                                   ├─ Módulos (igual)
                                                   └─ Sobre (igual)
```
A coluna fica com 10 páginas, nesta ordem: Geral, Modo, **Dock**, Faixa, Estilo, Teclado, Claude, Neko, Módulos, Sobre. Sobram os mesmos 22 px de hoje. Sem a capacidade `dock`, a página Dock some, como o Teclado sem `winKey`.

### 3.2 Página Dock (`components/settings-dock.tsx`)
Dois cartões lado a lado, como as outras páginas. As linhas usam `OptionRow` **não compacta** (rótulo e explicação curta à vista), sem tooltip obrigatório.

- **Cartão "Apps na barra":**
  - Apps abertos: "Também os que não estão fixados";
  - Abertos primeiro: "Desligado: os fixados ficam onde você arrastou";
  - Miniaturas das janelas (`dockThumbs`): "Janela ao vivo ao parar o mouse";
  - rodapé: "Arraste um fixado para mudar a ordem." e, só com `winKey`, " Win+1…9: em Teclado.".
- **Cartão "Ícones e selo":**
  - Ícones de status: "Rede, som e bateria";
  - Ícones da bandeja (`tray`): "Os da bandeja, antes do ^";
  - Data: "Dia e data embaixo da hora";
  - Notificações no selo (`dockBadges`): "Número no ícone; o texto nunca é lido";
  - logo abaixo, só com o selo ligado, a linha-atalho **Notificações por app ›** (AR3): "Em qual ícone cada app mostra o selo", com a pílula âmbar "N sem ícone" quando houver.
- **Com o layout Notch:** a página aparece igual, com uma linha no topo: "Valem quando o modo for Dock (agora: Notch). Trocar em Modo." As chaves salvam do mesmo jeito.
- **Textos:** cabem sem reticências (o executor confere `scrollWidth`). Se algum não couber, encurte o texto. Não volte a usar linha compacta.

### 3.3 Folhas e linhas-atalho (padrão novo, reutilizável)
- **`SettingsLink`** (em `settings-parts.tsx`):
  - linha inteira clicável, com ícone, rótulo, detalhe de uma linha, pílula opcional e `ChevronRight`;
  - `data-setting`, foco visível, `aria-label`;
  - é o mesmo padrão dos blocos "›" da aba Note (AH).
  - Usada em: Modo › "Apps, ícones e selo do dock ›" / "Opções do dock ›" (vai para Dock); Uso da IA › "Chip de uso na faixa ›" (vai para Faixa e acende `closed.usage`); Dock › "Notificações por app ›" (abre a folha).
- **`PanelSheet`** ganha `trail` (texto pequeno acima do título, ex. "Ajustes › Dock"):
  - na raiz, um botão **Voltar** (‹, "Voltar para Dock (Esc)") que fecha a folha, e o X sai (fazia a mesma coisa);
  - no passo interno ("Associar a…"), ‹ volta e X fecha tudo;
  - o Esc continua como hoje: volta, ou fecha na raiz, sem fechar o notch.
- **Coluna:** clicar numa página, **inclusive a que já está aberta**, remonta a página. Isso fecha qualquer folha e volta a primeira aba. É o "sair" óbvio.
- **Avançado:** só a folha "Notificações por app" vira avançado. Não crio outras folhas nem um "Mais opções" genérico: o resto cabe na página.

### 3.4 Busca
- **Páginas com pai:** `SETTINGS_PAGES` ganha `parent?` e `tabLabel?`. `usage` tem `parent: 'claude'`; `claude` tem `tabLabel: 'Integração'`.
  - A coluna mostra só as páginas sem pai e acende o pai.
  - O id de rota `'usage'` continua valendo: chips, `shell.ts` e `shell.test.mjs` não mudam.
  - Os resultados continuam mostrando "· Uso da IA".
- **`SettingEntry` ganha `caps?: Capability[]`:** entrada cuja capacidade falta não aparece. Valores:
  - `mode.hideTaskbar` [`taskbar`];
  - `mode.reserve` [`appBar`];
  - `mode.dockEdge` [`dock`, `dockTop`];
  - `dock.*` [`dock`];
  - `dock.thumbnails` [`dockThumbs`];
  - `dock.notifications` e `dock.notifApps` [`dockBadges`];
  - `dock.tray` e `keys.tray` [`tray`].
  - Linhas que aparecem travadas (FPS, módulos indisponíveis) continuam na busca.
- **`SettingEntry` ganha `fallback?: SettingId`:** se a linha não estiver na tela, o reveal acende o fallback. Assim `mode.dockEdge` e `mode.reserve` no Modo Notch acendem os quadros (`mode.layout`), e a dica da coluna diz para escolher um Dock.
- **Ids que mudam** (o prefixo passa a ser a página):

| Hoje | Depois |
| :--- | :--- |
| `mode.openApps` | `dock.openApps` |
| `mode.openFirst` | `dock.openFirst` |
| `mode.thumbnails` | `dock.thumbnails` |
| `mode.notifications` | `dock.notifications` |
| `mode.status` | `dock.status` |
| `mode.tray` (#37) | `dock.tray` |
| `mode.date` | `dock.date` |
| — | `dock.notifApps` (novo, AR3; ganha as palavras "associar sem icone casou mapa esquecer trocar desfazer fixar whatsapp discord spotify opera") |
| `usage.showClosed` | sai; as palavras "barrinhas chip porcentagem" vão para `closed.usage` |

  Ficam: `mode.layout`, `mode.dockEdge`, `mode.hideTaskbar`, `mode.reserve`, os `usage.*` restantes e todo o resto.

### 3.5 O que não muda
- `config.json`: chaves e valores, `settings-extra.ps1`, `settings.ps1` e todo o host. **Zero mudança no host.**
- Mensagens host ↔ interface: `notchConfig`, `notchConfigSave`, `dockNotifWatch`, `dockNotifMap`, `dockNotifList`. O `dockNotifWatch` segue valendo "enquanto a linha ou a folha está na tela".
- Privacidade: só o nome do app e o número; o rodapé da folha continua.
- Geral, Faixa (fora a nota), Estilo, Teclado (Win+1…9 fica), Neko (as duas abas), Módulos e Sobre.
- Os 4 quadros, "Embaixo · No topo" embaixo deles (só com o layout Dock), "Esconder a barra" por modo, Reservar espaço por variante.
- O comportamento de "Abertos primeiro", "No topo", Win+1…9, do selo e do mapa manual.
- O reveal acende a linha uma vez (600 ms), sem animação em loop. Esc continua como hoje.

## 4. Contratos e compatibilidade
**Host ↔ interface:** nenhum contrato novo. O `CONTRATOS.md` só troca "Ajustes › Modo" por "Ajustes › Dock" onde fala das linhas do dock (AR2 e AR3):
- §2: linha do `dockNotifWatch`, 111;
- §5: `dock` e `dock.notificacoesMapa`, 281-282;
- §6: `appBar` fica em Modo; `dockThumbs`, `dockBadges` e a linha `tray` da #37 apontam para Dock;
- e uma linha sobre a página Dock some sem a capacidade `dock`.

**Contratos internos da interface (tipos):**
```ts
// lib/settings-pages.ts
export type SettingsPage = 'general' | 'mode' | 'dock' | 'closed' | 'style' | 'keys' | 'claude' | 'neko' | 'usage' | 'modules' | 'about'
export interface SettingsPageInfo { id: SettingsPage; label: string; icon: LucideIcon; parent?: SettingsPage; tabLabel?: string }
export function navPages(hidden: SettingsPage[]): SettingsPageInfo[]   // sem as páginas com pai e sem as escondidas
export function navOwner(page: SettingsPage): SettingsPage             // 'usage' -> 'claude'
export function pageTabs(page: SettingsPage): SettingsPageInfo[]       // [claude, usage] para as duas; [] para as outras
// lib/settings-index.ts
interface SettingEntry { id; page; label; keywords; soon?; caps?: Capability[]; fallback?: SettingId }
export function searchSettings(query: string, hidden?: SettingsPage[], can?: (c: Capability) => boolean): SearchResult // padrão: tudo pode
// lib/reveal-setting.ts
export function revealSetting(id: SettingId, fallback?: SettingId): void
// components/settings-parts.tsx
export function SettingsLink(props: { icon: ReactNode; label: string; detail?: string; badge?: ReactNode; onOpen: () => void; settingId?: SettingId }): JSX.Element
export function SettingsTabs(props: { page: SettingsPage; onNavigate: (p: SettingsPage) => void }): JSX.Element | null
// components/panel-sheet.tsx: + trail?: string
```

**Linux (`notch2/linux`):** usa a mesma interface.
- A página Dock aparece (`dock: true`) com Apps abertos, Abertos primeiro, Ícones de status e Data. Miniaturas, selo, bandeja e Embaixo/No topo somem pela capacidade.
- O Teclado continua escondido.
- O texto do `linux/diagnostico.js:175` "Ajustes › Uso da IA" vira "Ajustes › Claude › Uso da IA" (AR1).
- O `linux/LEIAME.md` não muda: Reservar espaço continua em Modo.

**Cenas e testes que quebram e como migrar:**

| Arquivo | Depende de | Fase | Migração |
| :--- | :--- | :--- | :--- |
| `tools/scenes/estilo.mjs` (`PAGES`, linha 254; nav ≥ 8 px) | 'Uso da IA' na coluna | AR1, AR2 | tirar 'Uso da IA' (AR1); pôr 'Dock' depois de 'Modo' (AR2); a sobra continua em 22 / 43 px |
| `tools/scenes/base.mjs` (`ajustesAA`) | lista de páginas com 'Uso da IA' | AR1 | abrir Claude e clicar na aba "Uso da IA" |
| `tools/scenes/ajustes-modo.mjs` (`ajustes-9-paginas`; `options` com `data-setting^="mode."`) | páginas e ids `mode.*` | AR1, AR2 | lista nova de páginas; esperado do `options` sem os `dock.*` |
| `tools/scenes/botoes.mjs` (esperado `ajustes=Uso da IA`) | `aria-current` da coluna | AR1 | esperado `ajustes=Claude`, e conferir a aba "Uso da IA" com `aria-pressed` |
| `tools/scenes/linux.mjs` (`linuxAjustes`) | lista de páginas | AR2 | incluir 'Dock' (passa pelo `windowsLeaks`) |
| `tools/scenes/ai.mjs` (`ai3c`, sem dock) | Modo sem dock | AR2 | conferir também que 'Dock' não está na coluna |
| `tools/scenes/dock-arrastar.mjs` | `clickText('Modo')`, `mode.openFirst` | AR2 | 'Dock' e `dock.openFirst` |
| `tools/scenes/dock-miniaturas.mjs` | Modo, `mode.thumbnails` | AR2 | 'Dock' e `dock.thumbnails` |
| `tools/scenes/dock-notificacoes.mjs` | Modo, `mode.notifications`, "última `section.card`" | AR2 | 'Dock' e `dock.notifications`; o seletor do cartão passa a ser "Ícones e selo" |
| `tools/scenes/dock-bandeja.mjs` (#37) | Modo, `mode.tray` | AR2 | 'Dock' e `dock.tray` |
| `tools/scenes/dock-notif-mapa.mjs` | Modo, `[data-notif-chip]`, chip "Apps" | AR2, AR3 | AR2: só a página; AR3: clicar na linha `[data-setting="dock.notifApps"]`; `data-notif-chip` fica na pílula âmbar; o caso "Apps" vira "linha sem pílula" |
| `tools/scenes/ajustes-modo-topo.mjs` | `mode.dockEdge`, texto "Quer apps, bandeja e hora sempre no topo?" | — | não quebra (os dois ficam); rodar como regressão |
| `tools/testes/dock-notificacoes.test.mjs:48-53` | `mode.notifications`, página `mode` | AR2 | `dock.notifications`, página `dock` |
| `tools/testes/dock-reordenar.test.mjs:106-112` | `mode.openFirst` | AR2 | `dock.openFirst` |
| `tools/testes/dock-notif-mapa.test.mjs:118-121` | palavras de `mode.notifications` | AR2, AR3 | AR2: id `dock.notifications`; AR3: as palavras vão para `dock.notifApps` |
| `tools/testes/shell.test.mjs` | `{ settings: 'usage' }` | — | não quebra (a rota fica) |
| `tools/testes/dock-numeros.test.mjs` | `keys.digits` | — | não quebra |

## 5. Fases
Regras de todas as fases (iguais às do `barra-completa-no-notch.md` §3):
- Caminhos relativos a `notch2/`. Use o Edit tool e siga o fim de linha de cada arquivo (CRLF no working tree do Avell); confira com `git ls-files --eol`.
- O executor não edita `LOG.md`, `NOTCH2.md`, `CLAUDE.md` nem `docs/**`. **Pode** editar `notch2/CONTRATOS.md`.
- Nada de host, de `config.json` real nem de notch real.
- Interface: `cd notch2/ui && npm ci && npm run build && npm run lint && node --test tools/testes/*.test.mjs`.
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=<n> node tools/preview.mjs <scratchpad>/<pasta> <cenas>`.
  - PNG só no scratchpad.
  - No fim, fechar pelo PID só os `msedge.exe` com o `edge-prof-<n>` da própria pasta e apagar o perfil.
  - Abrir os PNGs.
- Conferência de página em toda cena nova (reaproveitar o `pageCheck` de `scenes/estilo.mjs`):
  - nada passa do fundo nem das laterais;
  - nenhum `section.card` rola, fora das listas que já rolam (Leituras, sessões, Neko › Aparência, Sobre);
  - nenhum texto com `truncate` cortado (`scrollWidth > clientWidth + 1`) nas linhas novas;
  - a coluna sobra ≥ 8 px.
- **Sem animação em loop:** depois de 1 s com a página aberta, `document.getAnimations()` sem `iterations === Infinity`.

### 5.1 AR1: abas de Claude, linha-atalho e busca sem resultado morto (`note-setup #38`, `PREVIEW_SLOT=52`, M, ~250 linhas + testes)
**Objetivo:**
- Uso da IA passa a ser a aba "Uso da IA" dentro de Claude, e a coluna fica com 9 páginas (a AR2 põe Dock);
- o chip de uso não fica mais duplicado;
- clicar na coluna sempre "sai" da página;
- a busca não leva mais a linha ausente.

**Fora:** página Dock, mudanças em Modo e na folha.

**Arquivos:**
- `ui/src/lib/settings-pages.ts`
- `ui/src/lib/settings-index.ts`
- `ui/src/lib/reveal-setting.ts`
- `ui/src/components/settings-view.tsx`
- `ui/src/components/settings-search.tsx`
- `ui/src/components/settings-parts.tsx`
- `ui/src/components/settings-claude.tsx`
- `ui/src/components/settings-usage.tsx`
- `ui/src/components/usage-chip.tsx` (só o comentário)
- `linux/diagnostico.js` (uma string)
- `ui/tools/testes/ajustes.test.mjs` (novo)
- `ui/tools/scenes/ajustes-arrumar.mjs` (novo)
- migração em `scenes/estilo.mjs`, `base.mjs`, `ajustes-modo.mjs` e `botoes.mjs`

**Passos:**
1. `settings-pages.ts`:
   - `SettingsPageInfo` com `parent`/`tabLabel`;
   - `usage` com `parent: 'claude'`; `claude` com `tabLabel: 'Integração'`;
   - funções puras `navPages`, `navOwner` e `pageTabs`.
2. `settings-index.ts`:
   - campos `caps`/`fallback` e o filtro em `searchSettings` e `firstResult` (3º parâmetro `can`, padrão "tudo pode");
   - `caps` nas entradas da §3.4 (por enquanto com os ids `mode.*`);
   - `fallback: 'mode.layout'` em `mode.dockEdge` e `mode.reserve`;
   - tirar `usage.showClosed` (de `SETTING_IDS` também) e passar as palavras para `closed.usage`.
3. `reveal-setting.ts`: `revealSetting(id, fallback?)`. Esgotados os 12 quadros sem a linha, tenta o fallback uma vez.
4. `settings-view.tsx`:
   - coluna com `navPages(hidden)`;
   - `aria-current` em `navOwner(page)`;
   - contador `nonce` que soma a cada clique na coluna, e a página renderizada com `key={page + nonce}` (fecha folhas);
   - capacidades por `useContext(CapabilitiesContext)` para a busca (`can`);
   - `pick` chama `revealSetting(entry.id, entry.fallback)`;
   - Claude e Uso recebem `onNavigate={setPage}`.
5. `settings-parts.tsx`: `SettingsLink` e `SettingsTabs` (segmentado como as abas do Neko, `aria-pressed`, 26 px).
6. `settings-claude.tsx` e `settings-usage.tsx`:
   - `SettingsTabs` na **primeira linha do cartão da esquerda**, no lugar do título "Integração" / "Status line do Claude Code", para não roubar altura;
   - no Uso, a chave "Mostrar no notch fechado" vira `SettingsLink` "Chip de uso na faixa ›", com o detalhe "Ligado"/"Desligado", que faz `onNavigate('closed')` e `revealSetting('closed.usage')`;
   - se o cartão esquerdo do Uso não couber, encurtar o parágrafo do cache para "O uso também vem do cache do Claude Code e do histórico do Claude Desktop. Sem leitura nova há 1 h, o chip fica esmaecido." (o texto longo vai para o `title`).
7. `linux/diagnostico.js:175`: "(opcional: Ajustes › Claude › Uso da IA)".

**Testes:**
- `ajustes.test.mjs`:
  - `navPages([])` sem `usage` e na ordem;
  - `navOwner('usage') === 'claude'`;
  - `pageTabs('usage')` = [claude, usage];
  - todo `SETTING_IDS` tem entrada e vice-versa;
  - `searchSettings('miniaturas', [], (c) => c !== 'dockThumbs')` vazio, e sem o `can` acha;
  - `searchSettings('chip uso')` devolve `closed.usage` e não `usage.showClosed`;
  - `firstResult` respeita o `can`.
- Cenas novas em `ajustes-arrumar.mjs`:
  - `ajustes-claude-uso`: coluna com 9 páginas, sem "Uso da IA"; Claude com as abas; clicar em "Uso da IA" (Claude continua aceso); "Chip de uso na faixa ›" leva à Faixa e acende `closed.usage`; clicar em "Claude" na coluna volta à aba Integração. M e G, temas Padrão e Floresta;
  - `ajustes-chip-uso`: `host` com leitura; clicar no chip do cabeçalho abre Claude com a aba Uso da IA;
  - `ajustes-busca-caps`: `capabilities { dockThumbs: false, dockBadges: false, tray: false }` → buscar "miniaturas", "selo" e "bandeja" não lista as linhas do dock; buscar "no topo" no Modo Notch abre Modo e acende os quadros (`mode.layout`).
- Regressão: `estilo-paginas`, `ajustesAA`, `ajustes-9-paginas`, `botoes` (todas migradas), `ajustes-modo-topo`, `linuxAjustes`.
- Linux: `node --test` em `notch2/linux/testes`, comparando com a main (os que dependem de x11 já falham no Windows).

**Roteiro no notch real (orquestrador):**
1. Backup do `config.json`, build, reabrir com `-Reabrir`.
2. A coluna não tem "Uso da IA"; Claude mostra "Integração | Uso da IA".
3. O chip "Uso" do cabeçalho abre a aba Uso da IA.
4. "Chip de uso na faixa ›" leva à Faixa; desligar e ver o chip sumir.
5. Buscar "níveis" e "statusline".
6. Comparar as chaves da seção `notch` com o backup: mesmas chaves.
7. Restaurar o backup.

**Riscos:**
- Altura dos cartões de Claude e Uso com as abas (medir; plano B no passo 6).
- O remount ao clicar na coluna também zera estados de propósito: o "Ligar para mim" armado do VS Code e a aba do Neko. Aceitável, mas anotar.

**Depende de:** a #37 juntada (`settings-index.ts`, `settings-pages.ts`). Pode rodar junto do S0 e de uma T5 que não mexa nesses arquivos.

### 5.2 AR2: página Dock e Modo enxuto (`note-setup #39`, `PREVIEW_SLOT=53`, M, ~300 linhas + migração de cenas)
**Objetivo:**
- as linhas de conteúdo do dock vão para a página nova "Dock", com explicação à vista;
- Modo fica com quadros, Embaixo/No topo, barra do Windows, Reservar espaço (agora com explicação) e o atalho para Dock;
- os ids viram `dock.*`.
- A folha continua abrindo pelo chip, que se muda junto. A troca pela linha fixa é a AR3.

**Fora:** `PanelSheet`, o chip virar linha, host.

**Arquivos:**
- `ui/src/components/settings-dock.tsx` (novo)
- `ui/src/components/settings-mode.tsx`
- `ui/src/components/settings-view.tsx`
- `ui/src/lib/settings-pages.ts` (página `dock`, rótulo "Dock", ícone `Dock` do lucide, que existe no 1.86, depois de Modo)
- `ui/src/lib/settings-index.ts`
- `ui/src/components/settings-closed.tsx` (só a nota)
- `ui/src/contracts/messages.ts` e `ui/src/lib/dock-notif-map.ts` (só comentários)
- `CONTRATOS.md`
- testes: `dock-notificacoes.test.mjs`, `dock-reordenar.test.mjs`, `dock-notif-mapa.test.mjs`, `ajustes.test.mjs`
- cenas: `dock-arrastar`, `dock-miniaturas`, `dock-notificacoes`, `dock-bandeja`, `dock-notif-mapa` (só a navegação), `ajustes-modo`, `linux`, `ai`, `estilo`, `ajustes-arrumar` (cenas novas)

**Passos:**
1. `settings-dock.tsx` com o layout da §3.2:
   - mesmas capacidades de hoje (`dockThumbs`, `dockBadges`, `tray`);
   - mesma gravação: `setDock` igual ao de `settings-mode.tsx`;
   - o `NotifAppsChip` e o `DockNotifSheet` mudam-se para cá **sem mudar** (o chip à esquerda da chave "Notificações no selo", como hoje; folha por cima da página com `relative` no contêiner);
   - linha de aviso quando `settings.layout === 'notch'`.
2. `settings-mode.tsx`:
   - sai tudo o que foi para Dock e o `useState` da folha;
   - Dock: `hideOption` + "Reservar espaço" como `DescribedOption` (mesmos textos de hoje, com `canAppBar`) + `SettingsLink` "Apps, ícones e selo do dock ›" ("Ajustes › Dock") que leva à página Dock (prop `onNavigate`);
   - Notch: `hideOption`, dica de arrastar, dica "Quer apps… No topo" (texto igual: a cena `ajustes-modo-topo` confere) e `SettingsLink` "Opções do dock ›" (com `canDock`), no lugar da dica "No Modo Dock aparecem aqui…";
   - os quadros, a linha Embaixo/No topo e o `ModeSketch` não mudam.
3. `settings-view.tsx`: `hidden` inclui `'dock'` sem `useCan('dock')`; renderiza `SettingsDock`; Modo recebe `onNavigate`.
4. `settings-index.ts`: ids `mode.*` → `dock.*` (§3.4), `page: 'dock'`, `caps` e o mesmo texto de rótulo; acrescentar "dock barra" às palavras onde faltar.
5. `settings-closed.tsx`: nota "No dock o Neko fica sempre: é o botão do painel. Data, ícones de status e da bandeja ficam em Dock."
6. `CONTRATOS.md`: §2 (linha 111), §5 (281-282) e §6 (342-347 e a linha `tray` da #37), apontando para "Ajustes › Dock"; uma linha "sem `dock`, a página Dock some".
7. Migrar testes e cenas (tabela da §4).

**Testes:**
- `ajustes.test.mjs`:
  - `navPages([])` com 10 páginas, Dock depois de Modo;
  - `navPages(['dock'])` sem Dock;
  - todo id `dock.*` com `page: 'dock'`;
  - `searchSettings('abertos primeiro').entries[0].id === 'dock.openFirst'`.
- Os 3 testes migrados.
- Cenas novas em `ajustes-arrumar.mjs`:
  - `ajustes-dock`: layout Dock, M e G, nos 7 temas em M e Padrão em G (presets de `lib/style.ts` importados como nos testes, ou o `THEMES` de `scenes/estilo.mjs`). Cada chave manda `notchConfigSave` só com o campo dela mudado em `dock`, e nada cortado;
  - `ajustes-dock-notch`: layout Notch; aviso no topo; as chaves salvam; nenhum `dockNotifWatch` enquanto o selo está desligado;
  - `ajustes-dock-linux`: as capacidades do `linux/capabilities.js` deixam só 4 linhas, sem palavra de Windows;
  - `ajustes-modo-enxuto`: Notch e Dock; "Reservar espaço" com texto à vista; o atalho leva à página Dock; `capabilities { appBar: false }` faz a reserva sumir; `{ dock: false }` faz Dock sumir da coluna e o atalho também.
- Regressão:
  - `dock-notif-mapa` (o chip continua funcionando na página Dock);
  - `ajustes-modo-topo`, `dock-arrastar`, `dock-miniaturas`, `dock-notificacoes`, `dock-bandeja` (migradas);
  - `estilo-paginas` (10 páginas, 22 px);
  - `ai`, `linuxAjustes`, `busca-dock`.

**Roteiro no notch real (orquestrador):**
1. Backup, build, `-Reabrir`.
2. Modo Notch:
   - Ajustes › Dock mostra o aviso;
   - desligar "Data" e voltar ao Dock › Completo: a data some do dock.
3. Dock · Completo:
   - Modo mostra "Reservar espaço" com explicação e o atalho; o atalho abre Dock;
   - "Miniaturas" e "Ícones da bandeja" mudam o dock na hora;
   - o chip "N sem ícone" (se houver) abre a folha.
4. Buscar "abertos primeiro", "miniaturas" e "no topo", nos dois modos.
5. Conjunto de chaves da seção `notch` igual ao do backup.
6. Restaurar o backup.

**Riscos:**
- Altura do cartão "Ícones e selo" com 4 linhas, mais o chip, mais o atalho da AR3: medir agora, deixando ~40 px de folga.
- Muitas cenas migradas: o executor roda todas e cola o resumo de cada uma.
- **Fases novas do dock passam a mexer em `settings-dock.tsx`, não em `settings-mode.tsx`:** avisar nos próximos planos.

**Depende de:** AR1 juntada; #37 juntada (`mode.tray` e `dock-bandeja.mjs`).

### 5.3 AR3: folha "Notificações por app" com caminho e volta (`note-setup #40`, `PREVIEW_SLOT=54`, P, ~120 linhas)
**Objetivo:**
- a entrada da folha vira a linha fixa "Notificações por app ›", logo abaixo de "Notificações no selo", sempre que o selo está ligado;
- a folha mostra de onde veio ("Ajustes › Dock") e tem Voltar;
- a folha abre também no Modo Notch, para ver e desfazer os ajustes.

**Fora:** mudar o mapa, a lista do host, a privacidade e os grupos da folha.

**Arquivos:**
- `ui/src/components/panel-sheet.tsx`
- `ui/src/components/dock-notif-sheet.tsx` (o `NotifAppsChip` vira `NotifAppsLink`, ou é trocado; texto do "pausado")
- `ui/src/components/settings-dock.tsx`
- `ui/src/lib/settings-pages.ts` e `ui/src/lib/settings-index.ts` (`dock.notifApps`)
- `CONTRATOS.md` (§2, linha do `dockNotifWatch`: "a linha 'Notificações por app' de Ajustes › Dock ou a folha")
- testes: `dock-notif-mapa.test.mjs`, `ajustes.test.mjs`
- cenas: `dock-notif-mapa.mjs` e uma cena nova em `ajustes-arrumar.mjs`

**Passos:**
1. `PanelSheet`: prop `trail`. Raiz: só ‹ (`aria-label` "Voltar para Dock", `title` "Voltar (Esc)") que chama `onClose`. Com `onBack`: ‹ e X como hoje. O Esc não muda.
2. `NotifAppsLink` (no lugar do `NotifAppsChip`), feito com `SettingsLink`:
   - rótulo "Notificações por app", detalhe "Em qual ícone cada app mostra o selo", `data-setting="dock.notifApps"`;
   - pílula âmbar "N sem ícone", só quando urgente e com `data-notif-chip`;
   - **só assina o `useDockNotifList` com o layout Dock**. No layout Notch a linha não mostra número, e quem assina é a folha ao abrir, como hoje. Isso evita uma leitura do host com o dock fora da tela.
   - `notifChipLabel` e `notifChipUrgent` ficam iguais (têm teste).
3. `DockNotifSheet`: `trail="Ajustes › Dock"`. O texto do pausado vira "Sem leitura agora (Modo Notch, Modo Jogo ou dock fora da tela). O que você ajustou continua valendo."
4. `settings-dock.tsx`: a linha entra logo abaixo de "Notificações no selo" e o chip sai. A folha fecha se o selo for desligado (como hoje).
5. `settings-index.ts`: a entrada `dock.notifApps` (`caps` [`dockBadges`]) leva as palavras de mapa, que saem de `dock.notifications`.

**Testes:**
- `dock-notif-mapa.test.mjs`: as palavras novas em `dock.notifApps`.
- `ajustes.test.mjs`: `searchSettings('associar')` e `searchSettings('whatsapp')` devolvem primeiro `dock.notifApps`.
- Cena `dock-notif-mapa` migrada:
  - a linha está na tela antes da lista chegar;
  - `dockNotifWatch [true]` no Dock;
  - a pílula "3 sem ícone" é âmbar e tem ≤ 18 px;
  - clicar na linha abre a folha com o trail;
  - ‹ na raiz fecha;
  - Esc na escolha volta, Esc na lista fecha, e o painel de Ajustes continua;
  - **clicar em "Dock" na coluna com a folha aberta fecha a folha**;
  - M, G e Floresta.
- Cena nova `ajustes-dock-folha-notch`: layout Notch, nenhum `dockNotifWatch` ao abrir a página; abrir a linha manda `[true]`; com `available: false` aparecem só os ajustados, com o texto novo; fechar manda `false`.
- Regressão: `dock-notificacoes`, `ajustes-dock`, `estilo-paginas`.

**Roteiro no notch real (orquestrador):**
1. Backup, build, `-Reabrir`.
2. Dock · Completo › Ajustes › Dock › "Notificações por app ›" (com WhatsApp ou outro app com toast pendente): a pílula aparece; a folha mostra "Ajustes › Dock"; ‹ volta; "Associar a…" e Esc.
3. Clicar em "Dock" na coluna com a folha aberta: fecha.
4. Modo Notch › Dock › a mesma linha: "Sem leitura agora…" e só os ajustados, com Desfazer.
5. Log do host: nada de "Notificações: falhou".
6. Restaurar o backup.

**Riscos:**
- A assinatura só no layout Dock tem de casar com o `createNotifWatch` (contagem de assinantes): a linha e a folha juntas nunca podem deixar `on` preso. Testar abrir e fechar 3 vezes.
- Mudar o cabeçalho do `PanelSheet` afeta só esta folha (é o único uso hoje).

**Depende de:** AR2 juntada.

## 6. Ordem, dependências e o que não roda junto
| # | Fase | Pode ir quando | Não roda junto com | Tamanho |
| :--- | :--- | :--- | :--- | :--- |
| #38 | AR1 | **depois de juntar a #37** | #37; qualquer fase que mexa em `settings-index.ts`, `settings-pages.ts`, `settings-view.tsx`, `settings-claude.tsx` ou `settings-usage.tsx` | M |
| #39 | AR2 | depois da AR1 | #37 e qualquer fase em `settings-mode.tsx`, `settings-index.ts`, `settings-pages.ts`, nas cenas do dock ou no `CONTRATOS.md` §2/§5/§6 | M |
| #40 | AR3 | depois da AR2 | fases em `dock-notif-sheet.tsx`, `panel-sheet.tsx`, `settings-dock.tsx` ou `CONTRATOS.md` §2 | P |

Nenhuma das três mexe no host. Dá para rodar em paralelo:
- o **S0** (jump list, script avulso);
- a **T5**, se ela não acrescentar linha nos Ajustes; se acrescentar, vai para `settings-dock.tsx` depois da AR2;
- **não** a T3: ela é revista e mexe em `dock-bar.tsx` e nos selos.

Os números #38 a #40 valem se nada entrar no meio; senão, as próximas livres na hora.

## 7. Riscos gerais
- **#37 em andamento:** ela acrescenta `mode.tray`, a 9ª linha em `settings-mode.tsx`, e a cena `dock-bandeja.mjs`. A AR1 já não pode começar antes de ela ser juntada, e a AR2 migra o que ela trouxe.
- **Cenas que dependem de texto:** 12 arquivos de cena e 3 de teste (tabela da §4). Cada fase lista a saída das cenas migradas. Número de linha citado neste plano é da `22479b7`: reler na main do momento.
- **Espaço:**
  - a coluna fica nos mesmos 22 px;
  - o cartão "Ícones e selo" e os cartões de Claude/Uso com as abas são os pontos apertados: medir com o `pageCheck` em M e G e nos 7 temas (a pílula âmbar e o `SettingsLink` usam `white/…` sobre fundo escuro; todos os temas são escuros);
  - no Minimal e no Neon, conferir o contraste da pílula.
- **Hábito:** quem já se acostumou a achar o dock em Modo encontra o atalho "Apps, ícones e selo do dock ›" no mesmo lugar, e a busca leva direto.
- **Sem mudança de host ou de config:** o roteiro de cada fase compara o conjunto de chaves da seção `notch` antes e depois. Qualquer chave a mais ou a menos é bug.

## 8. Perguntas para o Gustavo (com a resposta que o planejador recomenda)
1. **Onde arrumar a vaga para a página Dock?** A coluna não cabe mais uma página.
   - **Recomendo: "Uso da IA" vira uma aba dentro de "Claude"** ("Integração | Uso da IA"), como o Neko tem "Humores | Aparência". Os chips de uso continuam abrindo direto nela.
   - Alternativa: o Dock vira uma aba dentro de Modo ("Modo | Dock"). Esconde mais o dock, que foi o que confundiu.
2. **A página Dock aparece também no Modo Notch**, com o aviso "valem quando o modo for Dock", para configurar antes de trocar e para desfazer ajustes de "Notificações por app"? **Recomendo: sim.**
3. **"Embaixo · No topo" e "Reservar espaço" ficam em Modo**, junto da escolha do modo e da barra do Windows, e a página Dock fica só com o que aparece na barra? **Recomendo: sim.** Os dois dizem onde o dock fica e quanto da tela ele ocupa, e os desenhos dos quadros já mostram isso.
4. **Chip de uso duplicado:** a chave fica só em Faixa, e a aba Uso da IA ganha o atalho "Chip de uso na faixa ›"? **Recomendo: sim.** Uma chave só para cada coisa, e a busca para de mostrar dois resultados iguais.

## Arquivos de referência
- `notch2/ui/src/components/`: `settings-view.tsx`, `settings-mode.tsx`, `settings-parts.tsx`, `settings-claude.tsx`, `settings-usage.tsx`, `settings-closed.tsx`, `settings-search.tsx`, `dock-notif-sheet.tsx`, `panel-sheet.tsx`, `option-row.tsx`
- `notch2/ui/src/lib/`: `settings-pages.ts`, `settings-index.ts`, `reveal-setting.ts`, `dock-notif-map.ts`, `shell.ts`, `settings.ts`
- `notch2/ui/src/hooks/use-dock-notif-list.ts`
- `notch2/host/notifications.ps1` (lido só para confirmar que `dockNotifWatch` com o dock fora da tela responde `available: false`, sem erro), `settings.ps1` e `settings-extra.ps1` (chaves pt ↔ en, que não mudam)
- `notch2/CONTRATOS.md`: §2 (linha 111), §5 (281-282), §6 (342-347)
- `notch2/linux/capabilities.js` e `diagnostico.js`
- `notch2/ui/tools/scenes/` e `tools/testes/` (tabela da §4)
- Worktree da #37 (só leitura): `.claude/worktrees/confident-pascal-e7838f`, com `mode.tray`, `dock.tray` ↔ `dock.bandeja` e `tools/scenes/dock-bandeja.mjs`
