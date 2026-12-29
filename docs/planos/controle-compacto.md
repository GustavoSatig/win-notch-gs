# Painel › Controle compacto (parte única)

> **Estado (29/12/2026): parcial.** Na main desde 29/12; falta o Gustavo ver no notch real (§5). Ver `docs/quadro.md`.

Só interface (`notch2/ui`). Nada de host, contrato de mensagens ou config novos.

## 1. O problema

Com itens escondidos pelo lápis, a aba Controle fica com buracos. A coluna da esquerda usa `justify-between` (os grupos se espalham na altura) e a da direita prende Telas e Windows no rodapé (`mt-auto` em `Tools`). A altura do painel é fixa: `TALL` = 350 em `lib/panel-size.ts`. Na edição, o selo "−" cobre os ícones de CPU, GPU, RAM, VRAM e Bateria (`badge="left"` em `control-edit.tsx`).

## 2. O que muda

**Desenho aprovado: "A. Compacto".** Vale para o PC. No celular (`useRemote()`) nada muda.

1. **Grupos juntos, em cima.** As duas colunas empilham os grupos a partir do topo, com o mesmo vão entre eles. Sem `justify-between` e sem `mt-auto`.
2. **Painel que abre para baixo** (notch no topo, ilha para baixo, dock no topo): a altura da aba Controle passa a ser a do conteúdo, a da coluna mais alta, com teto em `TALL` e no `panelCeiling`.
3. **Painel que cresce para cima** (`growsUp`: dock embaixo): continua em `TALL`. As abas não podem fugir do mouse. O espaço que sobra vai para os itens, que crescem até um limite: blocos (44 a 64 px), pílulas (30 a 40 px) e as linhas dos números (19 a 34 px). O que ainda sobrar fica embaixo, nunca no meio.
4. **A coluna mais baixa** das duas usa a mesma regra de crescer do item 3. O CSS é um só para os dois casos: na altura do conteúdo não há o que crescer.
5. **Uma conexão só à mostra** (e pelo menos um bloco, no máximo três): ela sobe para a grade dos blocos, como bloco, com o mesmo comportamento da pílula (seta, folha, tela, confirmação do Tailscale, `data-part`). O título "Conexões" some. Quatro blocos viram 2 × 2; até três ficam numa fileira. Com 2 × 2 o tamanho largo é ignorado na tela, mas não é apagado do que está salvo. Com duas ou mais conexões, o grupo continua separado.
6. **Número sozinho na última linha** (quantidade ímpar, contando acessórios e celular): ocupa as duas colunas, sem a divisória.
7. **Edição** (lápis): altura cheia (`TALL`), grupos separados como hoje (a conexão volta para "Conexões") e os escondidos à vista. Ao sair da edição o painel volta à altura do conteúdo.
8. **Selo "−" dos números:** ganha um espaço só dele à esquerda (só na edição). O ícone, o nome e o valor continuam inteiros.
9. **Tudo à mostra:** igual a hoje, em 350 px, sem rolagem nova. Se não couber com os vãos novos, os vãos cedem primeiro.
10. **Nada à mostra** numa coluna: o aviso de hoje continua, e a altura mínima do painel é 236.

## 3. Altura

- Função pura nova em `lib/panel-size.ts` ou `lib/control-layout.ts` (ex.: `controlPanelHeight`), que recebe quantos itens cada grupo mostra e devolve a altura. As medidas dos itens ficam em constantes, num lugar só. **Não medir o DOM**: os itens crescem com a sobra e a medida entraria em laço.
- Quem sabe o que está à mostra é o `DevicePanel` (e o `QuickToggles`, pelas capacidades, Tailscale e VPN). O valor sobe por um callback até o `notch.tsx` (`onContentHeight`: número, ou `null` = altura cheia). `panelHeight` ganha esse valor opcional, usado só com `pane: 'device'` e sem `growsUp`.
- **`null` (altura cheia)** com: edição, qualquer tela interna do `note-tab.tsx` (Som, Rede, VPN, Bluetooth, Modo Jogo, Docker, Impressora, Celular, 2º plano) e folha aberta na coluna da direita (Hotspot, Projetar, confirmação do Tailscale, escolher app). Fechou, volta.
- **A altura guardada (`heldH`, em `notch.tsx`)** hoje só cresce dentro da mesma tela. Continua assim para leituras que chegam depois (acessório, VPN), mas sair da edição, de uma tela interna ou de uma folha precisa deixar encolher. O mouse não pode ficar fora do painel e fechá-lo: nesses três casos, se o ponteiro ficaria fora da altura nova, só encolher quando o painel fechar ou a tela trocar. Conferir como o painel decide fechar com o mouse fora antes de escolher o jeito.
- Antes da primeira leitura do host os grupos já contam com o tamanho final, para o painel não pular ao abrir.
- A mola do painel e a região clicável já seguem `size`: não mexer nelas.

## 4. Testes

- **Puros** (`tools/testes/`): `controlPanelHeight` (tudo à mostra = 350; o caso do Gustavo; coluna vazia; mínimo 236; teto da janela), `panelHeight` (com `growsUp` ignora o valor; outras telas não mudam), regra da conexão única (0, 1 e 2 conexões; 0 a 3 blocos; edição; celular) e número ímpar. Atualizar `painel-altura.test.mjs`, `controle-editavel.test.mjs` e `central.test.mjs` se a regra antiga estiver neles.
- **Cena nova** `tools/scenes/controle-compacto.mjs`, nos zooms P, M e G:
  - o caso do Gustavo: Telas, Windows, Modo avião, Hotspot e Projetar escondidos. Nenhum vão entre grupos passa do vão padrão, a altura calculada é igual à do conteúdo (±2 px) e não há corte nem rolagem;
  - o mesmo no dock embaixo: 350 px, sobra só no fim;
  - tudo à mostra: 350 px, sem corte;
  - entrar e sair da edição, abrir e fechar a folha do Hotspot e a tela Som: a altura vai e volta;
  - selo "−" sem encostar no ícone (comparar os retângulos);
  - uma conexão só: vira bloco, liga e desliga, e a seta abre o que abria.
- **Cenas antigas** que olham a aba: `controle-editavel`, `central`, `central-botoes`, `central-tamanho`, `config-rapidas`, `tailscale`, `vpn`, `microfone`, `celular-notch-note`, `linux`, `abas-cabem`. Se uma falhar, conferir se já falhava na build limpa antes de mudar o que ela espera.

## 5. No notch real (com o Gustavo)

Abrir Controle pelo notch de cima (encolhe) e pelo dock (altura cheia, blocos maiores), passar por todas as abas, esconder e mostrar itens, usar o Tailscale como bloco, abrir Som e voltar. O painel não pode fechar sozinho ao encolher.
