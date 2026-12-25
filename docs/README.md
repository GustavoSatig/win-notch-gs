# Documentação do Notch 2.0

Comece por aqui.

## Quero instalar
- [`README.md`](../README.md) (curto, com o comando) e [`notch2/INSTALAR.md`](../notch2/INSTALAR.md) (completo, no Windows).
- Linux: [`notch2/linux/LEIAME.md`](../notch2/linux/LEIAME.md).

## Quero saber o que falta ou o que já tem
- [`quadro.md`](quadro.md): o que está em andamento, o que vem, o que está travado e o que espera o seu teste.
- [`feito.md`](feito.md): o que já existe, desde qual versão e com qual plano.
- [`ideias-para-depois.md`](ideias-para-depois.md): ideias soltas e o que foi recusado.

## Vou desenvolver
- [`CLAUDE.md`](../CLAUDE.md): a máquina, as regras e as lições aprendidas.
- [`retomada.md`](retomada.md): decisões do Gustavo, segurança e o ritual da orquestradora.
- [`notch2/CONTRATOS.md`](../notch2/CONTRATOS.md): o contrato entre o host, a interface, o Linux e o celular.
- [`NOTCH2.md`](../NOTCH2.md): o que o Notch 2.0 é, a arquitetura, o visual e como rodar.
- [`planos/`](planos/): como cada frente foi desenhada. A linha **Estado** no topo de cada plano vale sobre o resto do texto.
- [`refatoracao-modos-notch-dock.md`](refatoracao-modos-notch-dock.md): especificação dos modos Notch e Dock, citada no código.
- [`release-notas-modelo.md`](release-notas-modelo.md): modelo das notas de cada versão.
- [`PLAN.md`](../PLAN.md): só o setup do Avell (não é o Notch).

## Onde mora cada coisa

| Informação | Casa única | Quem lê |
| :--- | :--- | :--- |
| Instalar e atualizar | `README.md` (curto), `INSTALAR.md` e `LEIAME.md` (completos) | quem instala |
| O que falta, o que está travado, o que testar | `docs/quadro.md` | Gustavo, sessão nova |
| O que já existe, desde quando, com qual plano | `docs/feito.md` | Gustavo, planejador |
| Detalhe de cada fase, testes e como desfazer | `LOG.md` | quem investiga |
| Novidade para quem usa | `notch2/ui/src/data/novidades.json` | quem usa o notch |
| Como foi desenhado | `docs/planos/<frente>.md` | executora |
| Contrato em vigor | `notch2/CONTRATOS.md` | quem programa |
| Regra e lição | `CLAUDE.md` | toda sessão |
| Decisão do Gustavo e ritual | `docs/retomada.md` | orquestradora |
| Ideia solta ou recusada | `docs/ideias-para-depois.md` | Gustavo |

## A regra de cada fase juntada

Junto com a fase, a orquestradora faz quatro coisas. Podem ir num commit de docs logo em seguida, que já leva o código do commit da fase:

1. Entrada no `LOG.md` (o que mudou e como desfazer).
2. Tira a linha do `docs/quadro.md` e põe no `docs/feito.md`; o que só o Gustavo testa vai para "Esperando você".
3. Atualiza a linha **Estado** do plano.
4. Se quem usa percebe a mudança, põe um item em `novidades.json`.

O quadro nunca tem item riscado nem marca de feito. Documento novo não nasce solto em `docs/`: vai para `planos/` ou `historico/`.

As citações dentro de `docs/planos/`, do `LOG.md` e de `historico/` ficam como registro da época, e o teste `notch2/ui/tools/testes/docs.test.mjs` não as confere.

## Histórico (`historico/`)

- [`quadro-dez-2026.md`](historico/quadro-dez-2026.md): o quadro antigo, com o que rodava em cada dia.
- [`retomada-dez-2026.md`](historico/retomada-dez-2026.md): a retomada antiga, com os resumos de 20 e 22/12.
- [`notch2-status-dez-2026.md`](historico/notch2-status-dez-2026.md): status por fase, ondas e perguntas respondidas.
- [`ideias-dez-2026.md`](historico/ideias-dez-2026.md): as ideias com o detalhe de cada uma.
- [`retomada-wip.md`](historico/retomada-wip.md): trabalho pela metade guardado em 12/12.
- [`prompt-orquestrador-conta-ultra.md`](historico/prompt-orquestrador-conta-ultra.md): pedido usado numa conta com limite maior.
- [`pesquisa-ferramentas-22-12.md`](historico/pesquisa-ferramentas-22-12.md): pesquisa de ferramentas parecidas.
- [`referencias-ferramentas.md`](historico/referencias-ferramentas.md): referências antigas de ferramentas.
- [`referencia-notchpixel.md`](historico/referencia-notchpixel.md): o que aproveitar do NotchPixel.
