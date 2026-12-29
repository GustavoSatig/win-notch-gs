# Aparência › Temas de cores (parte única)

> **Estado (29/12/2026): parcial.** Na main desde 29/12; falta o Gustavo escolher quais ficam (§7.3). Ver `docs/quadro.md`. Base `main` em `7173ee8`. **[V]** = conferido no código. **[S]** = suposição.
> Caminhos sem prefixo são de `C:\Projetos\Pessoal\note-setup\notch2\ui`.

Só interface. Nada de host, mensagem ou config.

## 1. O que existe hoje [V]

- **12 temas prontos** em Ajustes › Aparência › Estilo (`src/lib/style.ts:34-50`): Padrão, Grafite, Meia-noite, Ameixa, Floresta, Minimal, Neon, Aurora, Brasa, Lilás, Gelo e Vidro.
- Um clique (`src/components/settings-style.tsx:140`) troca fundo, borda, brilho **e** destaque. Notch, painel e dock mudam juntos com "Mesmo estilo no dock" ligado, que é o padrão.
- O tema aceso é deduzido dos valores (`presetOf`, `style.ts:221`). Nenhum nome de tema é salvo.
- Destaque separado (`src/lib/look.ts`): Branco, Humor, Capa e 6 cores fixas.
- O contraste do texto sobre o destaque é calculado; o do vidro é testado em **todos** os temas (`tools/testes/vidro.test.mjs:38`).

| Setupy | Aqui |
| :--- | :--- |
| Glass | **já existe:** Vidro |
| Dark | **já existe:** Minimal e Grafite |
| Rosé | falta |
| Sakura | falta |

**Conclusão:** o mecanismo está pronto. Faltam três coisas:
1. temas com cor que se veja no fundo: os 4 coloridos de hoje têm fundo quase preto;
2. a bolinha de cada tema mostrar a cor dele: hoje as 12 parecem pretas;
3. cinco menus com cor fixa, que ignoram o tema.

## 2. O que muda para o usuário

**Quatro temas novos**, depois de Gelo e antes de Vidro (16 no total). Borda e brilho suave na cor do destaque, sem tom do humor, como Aurora.

| Tema | id | Fundo | Topo | Destaque |
| :--- | :--- | :--- | :--- | :--- |
| Rosé | `rose` | `#301D1D` | `#130A0A` | `#F2B8A8` (novo) |
| Sakura | `sakura` | `#331626` | `#14070F` | `#F9A8D4` (novo) |
| Oceano | `oceano` | `#0A2233` | `#040C13` | `#7DD3FC` (o de Gelo) |
| Uva | `uva` | `#261A3D` | `#0E0918` | `#C4B5FD` (o de Lilás) |

**Contraste calculado** (texto sobre o cartão do painel, ponto mais claro do fundo):

| Tema | Branco | Texto a 50% | Destaque sobre o fundo | Preto sobre o destaque |
| :--- | :--- | :--- | :--- | :--- |
| Rosé | 15,9 | 4,76 | 8,4 | 12,2 |
| Sakura | 16,4 | 4,81 | 8,2 | 11,6 |
| Oceano | 14,8 | 4,81 | 8,9 | 12,6 |
| Uva | 16,2 | 4,80 | 8,0 | 11,4 |
| *Padrão, para comparar* | 17,4 | 5,02 | 15,9 | 21,0 |

Todo texto a partir de 50% de branco passa de 4,5. As dicas mais apagadas (45% e 40%) **já ficam abaixo hoje**, até no Padrão (4,34 e 3,73). Os temas novos (45%: 4,14 a 4,18) não ficam abaixo do pior fundo da paleta atual além do arredondamento (Ardósia: 4,15). Clarear essas dicas seria outra fase.

**Também muda:**
- **Bolinha do tema:** nos que têm destaque próprio, metade fundo e metade destaque. Nos outros, como hoje.
- **Linha Destaque:** duas bolinhas novas, Rosé e Sakura (`look.ts:49-56`).
- **Menus com cor fixa** passam a seguir o tema.

## 3. Como convive com o resto

| Com | Comportamento |
| :--- | :--- |
| **Destaque na Capa ou no Humor** | Igual a hoje: o tema troca o destaque pelo dele. Um clique em "Capa" ou "Humor" devolve, e o tema continua aceso, porque só a superfície conta |
| **Onda e disco da música** | Com destaque fixo, a onda usa a cor do tema; em Branco ou Capa, a da capa. Já é assim |
| **Vidro** | Os temas novos não ligam nem desligam; quem está com vidro fica com vidro. O teste de contraste do vidro os inclui sozinho |
| **Neko** | Mantém as cores dos humores. Como em Aurora, borda e brilho ficam na cor do tema |
| **Movimento e abas** | Nunca mudam com o tema |
| **"Mesmo estilo no dock" desligado** | O tema vale para o lado escolhido; o destaque é um só para os dois. Já é assim |
| **Perfis** | `estilo` e `visual` já são do perfil: cada um guarda o seu tema |
| **Levar ajustes** | Vai junto como cores. PC com versão antiga mostra as cores certas e o nome "Personalizado" |
| **Celular** | Os temas aparecem na lista sozinhos. De lá mudam só fundo, borda e brilho: o destaque fica no PC. O app do celular não muda de cor. Os dois já são assim |
| **Linux** | Funciona igual: guarda os ajustes como chegam (`notch2/linux/settings.js`). Sem compositor, as cores valem e o brilho não |

## 4. Custo
Zero: são valores de cor. Nada anima, nenhum desfoque novo. O brilho usa a força "Suave" que já existe.

## 5. Arquivos

| Arquivo | Mudança |
| :--- | :--- |
| `src/lib/style.ts:46-47` | 4 temas com o ajudante `accented`; função nova `presetSwatch(p: StylePreset): string` |
| `src/lib/look.ts:49-56` | `{ label: 'Rosé', color: '#F2B8A8' }` e `{ label: 'Sakura', color: '#F9A8D4' }` no fim da lista |
| `src/components/settings-style.tsx:146` | usa `presetSwatch` |
| `src/phone/remote-settings-look.tsx:112,116` | usa `presetSwatch`; embaixo dos temas, uma linha: "A cor de destaque se escolhe no PC." |
| `src/lib/settings-index.ts:72,77` | busca. Tema: `colorido rose rosa sakura oceano azul uva roxo vidro`. Destaque: `rose sakura rosa` |
| `src/components/key-osd.tsx:12`, `queue-target.tsx:52`, `tray-grid.tsx:151`, `windows-menu.tsx:70` | `bg-[#121219]` → `bg-[color:var(--bg-mid,#121219)]` |
| `src/components/settings-items.tsx:409` | `bg-[#14141a]` → `bg-[color:var(--bg-mid,#14141a)]` |
| `tools/testes/style.test.mjs:22`, `aparencia.test.mjs:71-83` | contagem 12 → 16 e casos novos |
| `tools/scenes/temas-cores.mjs` (novo) | §7.2 |

`--bg-mid` já é usado em outros menus (`panel-power.tsx:47`, `panel-sheet.tsx:36`) e é opaco. No Padrão dá `#111118`, praticamente a cor de hoje.

**Não tocar:** host, `glass.ts`, `index.css`, `style-preview.tsx`, `surface-preview.tsx`, `CONTRATOS.md` (o contrato não muda), `novidades.json` (entra na próxima versão, pela orquestradora).

**#156 e fase da música:** nenhum arquivo em comum. `KeyOsd` é usado pelo `panel-view.tsx`, mas as props não mudam.

## 6. Passos

1. **`style.ts`:** os 4 temas, exatamente com os valores da §2, entre `gelo` e `glass`. A ordem importa: um teste usa os 7 primeiros.
2. **`presetSwatch`:** com destaque em hex, `linear-gradient(135deg, <fundo> 50%, <destaque> 50%)`; senão, o degradê de hoje (topo, fundo). O contorno do PC (`boxShadow`, :147) continua. Ajustar o comentário de `accent` em `StylePreset` se ficar errado.
3. **`look.ts`**, depois as duas telas (PC e celular) e a busca.
4. **Menus:** trocar só a cor de fundo nos 5 lugares. Usar o Edit: os arquivos são CRLF no Avell.
5. Testes e cena.

## 7. Testes

### 7.1 A executora roda
Em `notch2/ui`: `npx tsc -b --noEmit`, `npm run lint` e `node --test tools/testes/style.test.mjs tools/testes/aparencia.test.mjs tools/testes/vidro.test.mjs tools/testes/ajustes.test.mjs tools/testes/perfis.test.mjs`. Host, sem ter mudado nada: `host\testes\visual.test.ps1`.

**Casos novos:**
- os 4 temas com fundo, topo e destaque da tabela; `clampDark` não os muda; `presetOf` devolve o id de cada um; nenhum tem `glass`;
- **contraste em todos os 16 temas**, sobre o fundo e sobre o cartão (branco a 3,5% por cima): branco ≥ 7; branco a 50% ≥ 4,5; destaque em hex sobre o cartão ≥ 3; texto sobre o destaque ≥ 4,5. Escrever a mistura no teste, no molde de `blendOnWhite` (`vidro.test.mjs`);
- `presetSwatch`: tema com destaque leva as duas cores; Padrão leva o degradê de hoje;
- cada destaque em hex dos temas existe em `ACCENT_COLORS`, para a bolinha acender;
- nenhum `.tsx` de `src/components` tem mais `bg-[#121219]` nem `bg-[#14141a]`;
- busca nos Ajustes: "sakura" e "rosé" caem em Tema do notch.

### 7.2 Cenas (a executora escreve, a orquestradora roda; slot 282)
Molde: `aparencia.mjs` (`openStyle` e `pick`). M e G.
- `temas-cores-pagina`: 16 temas sem corte lateral, prévia ainda com 96 px, 8 bolinhas no Destaque sem quebrar a linha.
- `temas-cores-cara`: para cada tema novo, foto de notch fechado, painel na Agora, painel no Controle e dock. Conferir `--accent` na raiz e o fundo enviado; movimento e abas intactos.
- `temas-cores-destaque`: tema e depois "Capa": o destaque vira `cover` e o tema segue aceso.
- `temas-cores-os-dois`: notch e dock com a mesma cor; com "Mesmo estilo" desligado, só o lado escolhido muda.
- `temas-cores-vidro`: Vidro e depois Sakura: o vidro continua em Suave; fotos com papel claro e escuro.
- `temas-cores-menus`: no Sakura, menu da bandeja, menu do Windows, escolha do destino na Fila, aviso de volume no painel e menu da ficha em "O que aparece", todos na cor do tema.

Rodar também: `aparencia-*`, `estilo-*`, `vidro-*`, `ajustes-arrumar`, `bandeja-menu`, `aviso-teclas`, `celular-notch-ajustes-visual`. Se uma falhar, conferir antes na build limpa.

### 7.3 Notch real (orquestradora)
1. Anotar o tema atual e devolvê-lo no fim.
2. Passar pelos 4 temas em Só notch, Só dock e "Os dois", com papel de parede claro e escuro.
3. Ler as dicas mais apagadas no Controle e nos Ajustes.
4. Destaque em Capa com música, depois de aplicar um tema.
5. Dois perfis com temas diferentes: trocar e voltar.
6. Fechar e abrir o notch: o tema continua.
7. Escolher um tema pelo celular: muda fundo, borda e brilho no PC; o destaque fica.

**Para o Gustavo:** passar pelos quatro e dizer qual fica e qual sai.

## 8. Riscos

| Risco | Tratamento |
| :--- | :--- |
| Dicas a 45% e 40% abaixo de 4,5 | Já é assim hoje. Fundos escolhidos para não piorar o pior caso atual; não escurecer nem clarear sem refazer a conta |
| Cor diferente na tela do Avell | Só a olho, no passo 7.3; ajustar o hex mantendo os testes |
| 16 temas ocuparem mais uma linha | A página já rola; a cena confere |
| Sobrar um menu com cor fixa | O teste procura as duas cores conhecidas; a cena mostra os cinco |

## 9. Fora
Papel de parede, fontes, pétalas, corações, partículas, tema claro, cor livre, tema próprio com nome, mudar as cores do Neko, app do celular colorido, destaque pelo celular, clarear as dicas apagadas, bordas dos avisos empilhados (`index.css:376`).

**Desfazer:** reverter o commit. Quem estiver num tema novo fica com as mesmas cores, com o nome "Personalizado".
