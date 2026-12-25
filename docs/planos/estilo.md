# Fase Estilo: cor, borda e brilho do notch e do dock

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> **Status: implementado (07/12/2026**, E1 → E2 → E3 na sessão `note-setup #13`, junto da onda B; ver `LOG.md`). O texto abaixo é o plano original e fica como histórico. Base: main `58de7d7`.
> **Pré-requisito:** refatoração dos modos (`docs/refatoracao-modos-notch-dock.md`). Este plano usa os nomes que vêm dela (`lib/surface.ts`, `lib/bounds.ts`, `components/dock-stack.tsx`, `bounds.rects`, Notch · Neko/Faixa, Dock · Neko/Completo). O executor confere esses arquivos na main antes de começar.

## 1. O que existe hoje (conferido no código)
- **Fundo:** fixo no CSS (`index.css`, `.notch-surface`): degradê `#060609 → #111118 → #191923` + tom de 10% da cor do humor embaixo. Ombros (`.notch-shoulder-left/right`) em `#060609`. O anel do ponto de não lidos usa `ring-[#0d0d12]` em `dock-bar.tsx` e `notch.tsx`.
- **Borda:** fixa (`.notch-border`), 1 px com máscara: transparente no topo, cor do humor a 75% embaixo; na ilha flutuante o topo fica branco a 13%.
- **Brilho:** `.notch-glow` com `box-shadow: 0 12px 32px -12px var(--mood), 0 3px 16px -6px <70%>`, opacidade 0,6. Só "respira" (animação infinita) com o painel aberto. Some com `data-glow='false'` e `data-hidden` (Neko pendurado/sentado).
- **Configurável hoje:** só o brilho e a cor do humor (`notch.neko`: `brilho` geral e, por humor, `cor` e `brilho` null/true/false), resolvidos em `resolveMoodStyle`. `--mood` tem transição de 600 ms. Fundo, borda, força do brilho e diferença notch × dock **não existem**.
- **Dock:** hoje é a mesma caixa `.notch`, com as mesmas camadas. Região: 12 px nas laterais, 6 embaixo, 0 em cima. Reserva `40+6+4` → sobram 4 px livres em cima do dock.
- **Neko:** corpo de cor fixa (`#5A5488 → #2C2944`), contorno e olhos na cor do humor. Pendurado e sentado ficam sem fundo e com região justa (`tight`).
- **Texto:** branco fixo (~426 `text-white*` e ~229 `bg-white*` em 53 componentes).
- **Host:** `Save-NotchSettings` monta a seção **do zero**: chave nova que não estiver nele é apagada no primeiro salvamento.
- **Capacidades:** `lib/capabilities.ts` e `capabilities.ps1` já existem; chave ausente vale `true`.

## 2. Investigação (o que foi conferido e o que é suspeita)
- **`backdrop-filter`:** desfoca só o que a própria página desenha atrás do elemento, nunca a área de trabalho. O WebView2 transparente não enxerga o que está atrás da janela. É conhecimento do Chromium e de relatos parecidos (WKWebView, Firefox), **não testado nesta máquina**. Teste de 5 min: `backdrop-filter: blur(20px)` na `.notch-surface` com fundo a 50%, `npm run dev` + host `-Dev`, print em 24 bits.
- **`DwmEnableBlurBehindWindow`:** desde o Windows 8 só faz alfa, sem desfoque (doc da Microsoft "DWM blur behind"). O host já usa isso com região vazia só pela transparência.
- **Acrílico de verdade** (`DwmSetWindowAttribute` 38 = `DWMWA_SYSTEMBACKDROP_TYPE`, 3 = acrílico, com `DwmExtendFrameIntoClientArea`; ou `SetWindowCompositionAttribute` ACCENT 4, sem documentação). **Suspeita forte, sem teste:** pintam o retângulo inteiro da região (o `SetWindowRgn` recorta o efeito, o alfa por pixel do WebView2 não). Problemas:
  - a margem de 30 px do brilho viraria um bloco de vidro;
  - a região cresce antes da animação, então o vidro piscaria maior que a caixa;
  - região arredondada (`CreateRoundRectRgn`) fica serrilhada.

  Além disso, some com "Efeitos de transparência" desligado ou na economia de bateria, e não existe no Linux. **Recomendação: sem vidro nesta fase.** Se o Gustavo quiser, vira uma investigação à parte.
- **Custo de GPU:** `box-shadow` parado é desenhado uma vez; durante a mola de tamanho é redesenhado a cada quadro, como hoje. A força do brilho muda opacidade e espalhamento, **nunca o blur além de 32 px**. Nada de `filter`/`backdrop-filter`, nada de loop no fechado.
- **Brilho × região clicável:** brilho médio vai ~32 px embaixo, 20 nos lados, 8 em cima.
  - Faixa e ilha: margem de 30 + ombros 10 comporta.
  - Neko pendurado/sentado: sem fundo e região 30×22/30×24 → o estilo não se aplica, só a cor do humor no Neko.
  - Dock · Completo: brilho de fora seria cortado (6 px embaixo, 0 em cima) → na base do dock o brilho vai **por dentro** (`inset`), sem mudar a região nem roubar clique das janelas maximizadas.
  - Cartões em cima do dock já têm margem de 30 (refatoração 3.3) → brilho de fora.
- **Linux (conhecimento, sem teste):**
  - Electron com `transparent: true` no X11 precisa de compositor. Cinnamon (Muffin) tem: transparência e brilho funcionam, desfoque não. i3 sem `picom` não tem: o fundo transparente vira preto.
  - O recorte por região no Electron (`setShape`) também recorta o desenho.
  - Por isso, capacidade nova `transparency` (ausente = `true`, o host Windows não muda nada; o host Linux manda `false` sem compositor).
  - Com `false`, a interface usa a **variante sólida**: sem brilho, sem ombros, borda por dentro e `data-solid`.
  - O host Linux lê `estilo.*.fundo.cor` do próprio `config.json` para pintar o fundo da janela (`backgroundColor`). Sem mensagem nova.
  - A fase AI fala em Tauri (`Capabilities.shell` só aceita `'tauri'`); o host Linux agora é Electron. Ajuste fica com a AI.
- **Contraste:** fundo claro exigiria trocar o branco fixo em 53 arquivos → **só fundos escuros**. A interface limita a luminosidade com `clampDark` (OKLab L ≤ 0,40); cor clara posta à mão no config aparece escurecida, com aviso na página. O corpo do Neko some num fundo roxo parecido, mas o contorno na cor do humor mantém a silhueta; a prévia mostra o Neko no humor escolhido.

## 3. Objetivo e fora de escopo
**Objetivo:** fundo, borda e brilho configuráveis, cada um com liga/desliga, para o notch (Faixa, ilha, avisos, menus, painel) e para o dock (base e cartões). Estilo igual ou separado entre os dois, temas prontos + personalizado e prévia ao vivo. O tema **Padrão** fica igual a hoje.

**Fora:** vidro/acrílico; fundo claro; translucidez; estilo no Neko pendurado ou sentado; cor do corpo do Neko (é do Neko novo); host Linux; estilo por monitor.

## 4. Contratos
**`config.json` › `notch.estilo` (pt):**
```json
"estilo": {
  "dockIgual": true,
  "notch": {
    "fundo":  { "cor": "#191923", "topo": "#060609", "humor": true },
    "borda":  { "ligada": true, "cor": "humor", "largura": 1 },
    "brilho": { "ligado": true, "cor": "humor", "forca": "medio" }
  },
  "dock": { "...": "mesmo formato" }
}
```
- `fundo.cor`: `#RRGGBB` (a cor de baixo). `fundo.topo`: `#RRGGBB` ou `null` (fundo sólido). `fundo.humor`: tom do humor embaixo.
- `borda.cor`: `"humor" | "neutra" | "#RRGGBB"`. `borda.largura`: `1 | 2`.
- `brilho.cor`: `"humor" | "#RRGGBB"`. `brilho.forca`: `"suave" | "medio" | "forte"`.
- Valor inválido vira o padrão; chave desconhecida é descartada (como no resto do `settings-extra.ps1`).
- **Sem chave `tema`:** o tema selecionado é deduzido comparando os valores (não sai de sincronia).
- **Migração** (só sem `estilo`): os dois lados recebem o Padrão com `brilho.ligado = neko.brilho`.
- `neko.brilho` fica congelado no config (a interface devolve o valor recebido) e deixa de ser lido. `neko.humores.*.brilho` continua como ajuste por humor; `null` passa a seguir o `brilho.ligado` do Estilo.

**Interface (`lib/settings.ts`):**
```ts
export type GlowStrength = 'soft' | 'medium' | 'strong'
export interface SurfaceStyle {
  background: { color: string; top: string | null; moodTint: boolean }
  border: { on: boolean; color: 'mood' | 'neutral' | string; width: 1 | 2 }
  glow: { on: boolean; color: 'mood' | string; strength: GlowStrength }
}
export interface StyleSettings { dockSameAsNotch: boolean; notch: SurfaceStyle; dock: SurfaceStyle }
// NotchSettings ganha style: StyleSettings; NekoSettings.glow fica (obsoleto, não é desenhado)
```

**Mensagens:** `notchConfig` e `notchConfigSave` ganham `style`. Nenhuma mensagem nova. `Capability` ganha `'transparency'`.

## 5. Ondas e arquivos
**E1: contrato, host e desenho (sem página nova)**
- `host/settings-extra.ps1`: `$STYLE_STRENGTHS`, `ConvertTo-SurfaceStyle`, `ConvertTo-StyleSettings($raw, $neko)` (com a migração), `ConvertFrom-UiStyle`, `ConvertTo-UiStyle`. Reaproveita `ConvertTo-ExtraColor`.
- Host (`Get/Send/Save-NotchSettings`; depois da AJ ficam em `settings.ps1`): `estilo` no Get, `style` no Send e `estilo` no Save. **O Save é obrigatório**, senão o primeiro salvamento apaga o estilo.
- `lib/settings.ts`: tipos, `DEFAULT_SETTINGS.style`, `normalizeSettings`.
- Novo `lib/style.ts` (funções puras, testável com `node`): `STYLE_PRESETS`, `DEFAULT_SURFACE` (= Padrão), `presetOf(style)`, `clampDark(hex)`, `GLOW_TABLE` (sombra e extensão de cada força), `surfaceFor(style, 'notch' | 'dock')` (respeita `dockIgual`), `styleVars(surface, moodColor, caps)` → variáveis CSS `--bg`, `--bg-top`, `--bg-tint`, `--border-c`, `--border-w`, `--glow-c`, `--glow-a`, `--glow-shadow`.
- Novo `components/surface-layers.tsx`: brilho, ombros, fundo e borda num lugar só, prop `kind: 'box' | 'dockBase' | 'card'`. Usado no `notch.tsx`, no `dock-stack.tsx` e na prévia (que mostra exatamente o que o notch desenha).
- `index.css`: camadas lendo as variáveis; ombros com `var(--bg-top)`; `.notch[data-solid='true']` (sem brilho e sem ombros); brilho por dentro em `kind='dockBase'`.
- `notch.tsx`, `dock-stack.tsx`, `dock-bar.tsx`: aplicar `styleVars`/`SurfaceLayers`; trocar `#0d0d12` por `var(--bg)`.
- `lib/neko-style.ts`: `resolveMoodStyle` recebe o `glow.on` do Estilo.
- `lib/capabilities.ts`: +1 linha (`transparency`).

Passos da E1, na ordem: (1) `lib/style.ts` + teste `node`; (2) `settings-extra.ps1` + teste PS 5.1; (3) as 3 linhas do host; (4) tipos e normalização; (5) `SurfaceLayers` + CSS; (6) ligar no `notch.tsx` e no `dock-stack.tsx`; (7) preview.

**E2: página Estilo (depois da E1)**
- Novos `components/settings-style.tsx` e `components/style-preview.tsx`.
- `settings-view.tsx`, `lib/settings-pages.ts` (página `style`, rótulo "Estilo", ícone `Palette`, logo depois de "Faixa").
- `lib/settings-index.ts`: ids `style.theme`, `style.same`, `style.background`, `style.border`, `style.glow`. Sai `neko.glow` (as palavras dele vão para `style.glow`). Palavras: "cor fundo tema aparencia borda contorno brilho glow vidro escuro dock".
- `settings-neko.tsx`: sai a chave geral de brilho, entra "Brilho geral fica em Ajustes › Estilo"; a mini-pílula usa `SurfaceLayers`.

**Layout da página** (~590×250, nada passa do fundo):
- Topo: `StylePreview` com faixa e dock pequenos sobre papel de parede falso, Neko com 7 bolinhas de humor para trocar a cor da prévia (o painel real já muda na hora).
- Linha de temas: chips com amostra; "Personalizado" acende quando nenhum tema bate.
- Segmented "Notch | Dock" + chave "Mesmo estilo no dock".
- Três linhas: **Fundo** (10 tons escuros, Degradê, Tom do humor), **Borda** (chave, Humor/Neutra/tons, 1–2 px), **Brilho** (chave, Humor/tons, Suave/Médio/Forte).
- Botão "Padrão".
- No dock, o brilho mostra a nota "na base fica por dentro". Sem transparência (`can(caps,'transparency') === false`): brilho e ombros desativados com o motivo "Sem compositor: estilo sólido".

E1 e E2 rodam em sequência; pode ser um executor só, com um commit por onda.

### E3: limite do Claude na borda (pedido do Gustavo, 07/12)
A linha de brilho da borda do dock (e da faixa no Modo Notch) vira a barra do limite de 5 h do Claude:
- **Preenchimento:** da esquerda para a direita até o % usado da janela de 5 h, na cor do nível (`levelColor` de `lib/usage.ts`: verde, âmbar, vermelho). O resto da linha fica com o brilho de hoje, bem apagado.
- **Fonte:** a mesma do chip de uso (`useUsage`/`worstWindow`, a janela de 5 h; sem 5 h, a da semana). Nada de leitura nova.
- **Leitura velha** (`stale`, mais de 2 h, ou a volta do limite já passou depois da leitura): a barra fica tracejada e apagada, e o tooltip diz "leitura de X h atrás". Nunca mostrar 0% inventado.
- **Sem leitura:** só o brilho de hoje.
- **Sem animação em loop** (240 Hz): a barra só muda quando chega leitura nova, com transição de 300 ms na largura.
- **Ajuste:** em Ajustes › Estilo, "Limite do Claude na borda" (padrão ligado). Desligado = brilho como hoje.
- **Arquivos:** dentro do `SurfaceLayers` (nova camada `limit`), `index.css`, `settings-style.tsx`, `lib/style.ts` (chave `limiteNaBorda` ↔ `limitOnEdge`, com `settings-extra.ps1`).
- **Aceite:** com uso em 42% a borda fica preenchida até 42% em verde; com 80%, âmbar; com 95%, vermelho; leitura velha tracejada; desligado igual a antes; `document.getAnimations()` sem animação infinita no fechado.

## 6. Testes do executor
- `npm ci && npm run build && npm run lint` em `notch2/ui`. Parser (`[Parser]::ParseFile`, 0 erros) nos `.ps1` mexidos, com BOM e o mesmo fim de linha do arquivo (no clone do ThinkPad os arquivos são LF; no Avell, CRLF no working tree). Usar o Edit tool.
- **PS 5.1 com dot-source de `settings-extra.ps1`:** config sem `estilo` com `neko.brilho` false → os dois lados com brilho desligado; lixo (`cor: "red"`, `forca: 7`, `largura: 3`, `topo: 5`, `dock: []`) → padrões sem erro; ida e volta pt → UI → pt igual; `dockIgual` ausente → `true`; `Save` simulado não perde o `estilo`.
- **`node` importando `lib/style.ts`:** `clampDark('#FFFFFF')` dá L ≤ 0,40; todo preset passa no `clampDark` sem mudar; extensão de cada força ≤ 32 embaixo, ≤ 40 nos lados, ≤ 30 em cima (ilha) e 0 na base do dock; `surfaceFor` com `dockIgual` devolve o do notch.
- **Preview headless:** `notch2/ui/tools/preview.mjs` se a refatoração ou a AI já o trouxeram; senão, a receita da refatoração §8 no scratchpad, com `NOTCH_DIST` e `PREVIEW_SLOT` próprios, DSF 1,5 e 1.
  - Cenas: 6 temas × {Faixa repouso, Faixa com Claude trabalhando, ilha, painel aberto, aviso de permissão, Dock · Completo, cartão em cima do dock} + `transparency:false` + fundo `#FFFFFF` posto à mão.
  - Padrão contra a main: diferença ≤ 4 por canal (o degradê de 3 paradas pode não bater no byte).
  - Conferir nas `bounds` enviadas que a extensão do brilho cabe no retângulo. Abrir os PNGs.
- **Animações:** em cada tema, no fechado, no dock e no Neko, depois de 1 s: `document.getAnimations()` com `iterations === Infinity` = **0** e `requestAnimationFrame` contado por 5 s = **0**. No painel aberto: 1 animação com brilho, 0 sem.

## 7. Roteiro no notch real (orquestrador)
1. Copiar o `config.json` para `.bak`, buildar e reabrir com `Invoke-CimMethod` + `conhost --headless ... -Reabrir`.
2. Abre igual a antes (print em 24 bits antes e depois no Padrão); `estilo` aparece na primeira gravação e `neko.brilho` continua lá.
3. Passar pelos temas na Faixa, ilha, avisos, menu e painel; repetir em Dock · Completo e Dock · Neko → cartão.
4. Brilho Forte: print nas bordas da região, sem corte reto.
5. Janela maximizada: clicar na faixa logo acima do dock, sem área morta.
6. Dock com estilo próprio (desligar "Mesmo estilo").
7. Tela cheia, Modo Jogo (criar `modo-jogo.ativo`), "Outra tela" no monitor externo.
8. GPU e CPU do `msedgewebview2` parado com Forte ≈ Padrão.
9. Abrir e fechar o painel 10 vezes; no ThinkPad (GPU integrada) o Gustavo confere a fluidez.
10. Se der errado: restaurar o `.bak`.

## 8. Riscos
- `Save-NotchSettings` e `ConvertFrom-UiStyle` montam do zero: esquecer um campo apaga a escolha. Teste de ida e volta cobre.
- `SetWindowRgn` recorta o desenho: brilho fora da tabela é cortado. Extensão numa constante só (`GLOW_TABLE`), testada.
- Dock: brilho de fora na base roubaria clique ou seria cortado → por dentro. Não aumentar a região de cima do dock.
- 240 Hz: transições de cor de uma vez só, sem `filter`, sem loop no fechado.
- Contraste: `clampDark` só na interface; hex claro posto à mão é escurecido, não recusado.
- Conflitos: refatoração dos modos (`notch.tsx`, `dock-stack.tsx`, `index.css`) → o Estilo vem depois; Neko N1 (`settings-neko.tsx`, `neko-style.ts`, `settings-extra.ps1`) → o "Restaurar tudo" do Neko passa a restaurar só os humores (ajustar `neko-novo.md`); fase AI (`capabilities.ts`, `settings-extra.ps1`).
- Linux: a variante sólida só é testada no preview (`transparency:false`); o comportamento real do Electron no i3 e no Cinnamon é suspeita.

## 9. Perguntas para o Gustavo (com recomendação)
**Respondidas em 07/12:** todas como recomendado (sem vidro; mesmo estilo no notch e no dock com a chave "Estilo próprio no dock"; brilho e borda pelo humor; sem fundo claro; paleta de 10 tons escuros; brilho por dentro da base do dock; liga/desliga geral do brilho vai para Estilo), e os temas são os 6 propostos **mais o Neon** (preto com brilho forte).

1. **Vidro:** sim ou não? **Não**: o `backdrop-filter` não desfoca a área de trabalho e o acrílico do Windows vira um retângulo que não casa com o brilho, a região e as animações. Translucidez sem desfoque também não: atrapalha a leitura.
2. **Notch e dock:** mesmo estilo ou cada um o seu? **Mesmo estilo por padrão**, com a chave "Estilo próprio no dock".
3. **Cor do brilho (e da borda):** humor ou fixa? **Humor por padrão** (mostra o estado do Claude), com opção de cor fixa.
4. **Temas prontos:** **Padrão** (o de hoje), **Grafite** (cinza neutro, borda neutra, brilho suave), **Meia-noite** (azul-marinho), **Ameixa** (roxo escuro), **Floresta** (verde escuro), **Minimal** (preto sólido, sem borda e sem brilho). Outro, ou um "Neon" (preto com brilho forte)?
5. **Fundo claro:** **não** (texto branco fixo em 53 componentes).
6. **Cor do fundo:** **só a paleta de 10 tons escuros na interface** (hex livre só editando o config).
7. **Brilho na base do dock:** **por dentro**, sem mudar a área clicável; cartões em cima do dock usam o brilho de fora.
8. **Liga/desliga geral do brilho:** sai do Neko e vai para Estilo (no Neko fica só o ajuste por humor)? **Sim.**

Fontes: [Blur behind (DWM)](https://learn.microsoft.com/en-us/windows/win32/dwm/blur-ovw), [Materiais do Windows (Desktop Acrylic)](https://learn.microsoft.com/en-my/windows/apps/develop/ui/materials), [web.dev backdrop-filter](https://web.dev/articles/backdrop-filter), [Mozilla 1850979](https://bugzilla.mozilla.org/show_bug.cgi?id=1850979), [Apple forums 760727](https://developer.apple.com/forums/thread/760727), [Q&A blur em WPF/Win32](https://learn.microsoft.com/en-us/answers/a/152907)
