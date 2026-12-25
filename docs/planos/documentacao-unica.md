# Plano: Docs › Documentação num lugar só

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Escrito em 25/12/2026. Só leitura: nada foi alterado.
> **A `main` andou:** o pedido dizia `f7e8653`; agora ela está em `d207d25` (dois commits do instalador do Linux). A base deste plano é `d207d25`.
> **[V]** = conferido no arquivo, no git ou no GitHub. **[S]** = suposição, conferir antes de depender.
> Âncora: **DU1**, fase única. Sem prévia, sem host, sem dependência nova, sem release.
> Lidos: `CLAUDE.md`, `docs/quadro.md`, `docs/retomada.md`, `docs/ideias-para-depois.md`, `retomada-wip.md`, `.claude/agents/*`, `README.md`, `PLAN.md`. Só por trechos: `LOG.md`, `NOTCH2.md`, `CONTRATOS.md`, `INSTALAR.md`, `LEIAME.md`, `pente-fino.md`, pesquisas. Dos 68 planos, li os cabeçalhos.

## 0. Decisões assumidas (dá para vetar depois)

1. **Porta de entrada única: `docs/README.md`.** O GitHub mostra esse arquivo sozinho ao abrir a pasta.
2. **O TODO são dois arquivos que se completam:** `docs/quadro.md` (o que falta) e `docs/feito.md` (o que já foi feito, por frente). Fase juntada sai de um e entra no outro. Num arquivo só, toda sessão carregaria o histórico para saber o que vem.
3. **Texto velho vai inteiro para `docs/historico/`, sem reescrever.** Só assim dá para provar que nada se perdeu.
4. **Nenhum arquivo citado pelo código muda de lugar.**
5. **Um teste permanente segura a regra**, junto dos outros `node --test`. Sem ele a bagunça volta: a faxina de 16/12 já tinha criado o "quadro como fonte única", e em nove dias ele virou diário de 39 KB.
6. **"PC acordado com o Claude" fica como "não fazer"**, seguindo a recomendação do plano dela.

### Ajustes da orquestradora (25/12/2026; valem sobre o resto do plano)
- **`CLAUDE.md`, `.claude/agents/planejador.md` e `.claude/agents/executor.md` não mudam nesta fase.** São as regras do Gustavo: as trocas do §2, do §3.2 e do §6 (passo 7) nesses três arquivos vão **prontas num patch à parte**, entregue junto e aplicado só com o ok dele.
- Para o `CLAUDE.md` atual continuar certo sem o patch: o `NOTCH2.md` encolhido mantém o título `## Roteiro e perguntas pendentes` (uma linha apontando para o `docs/quadro.md`) e o `docs/retomada.md` mantém todas as seções. O teste do §7.1 tem de passar **com e sem** o patch.
- **Este plano é o 69º** e também leva a linha Estado.
- **Base:** o commit que gravou este plano na `main`. As linhas citadas do `LOG.md` até a 407 não mudaram; as do `quadro.md` podem ter andado.
- **Quem faz:** agente executor num worktree próprio, em vez de uma sessão `Hub - notch`: a fase é só de documentos e o resultado volta direto para a junção.

## 1. Formato final

```
README.md                    quem instala
CLAUDE.md                    regras, máquina e lições (carregado em toda sessão)
LOG.md                       diário: o que mudou, testes, como desfazer
PLAN.md                      só o setup do Avell (Windows, touchpad, desempenho)
NOTCH2.md                    ENCOLHE: o que é o Notch 2.0, arquitetura, visual, como rodar
docs/
  README.md                  NOVO: índice, "onde mora cada coisa" e a regra
  quadro.md                  ENCOLHE: o que falta
  feito.md                   NOVO: o que já foi feito, por frente
  ideias-para-depois.md      ideias não aprovadas e "decidido não fazer"
  retomada.md                ENCOLHE: decisões, segurança, ritual de abrir e juntar
  release-notas-modelo.md    fica (teste e script leem)
  refatoracao-modos-notch-dock.md   fica (código cita)
  planos/                    um por frente; ganha a linha "Estado"
  historico/                 NOVO: textos antigos, inteiros
notch2/CONTRATOS.md, notch2/INSTALAR.md, notch2/linux/LEIAME.md, notch2/exemplos/neko/LEIAME.md   ficam
```

| Informação | Casa única | Quem lê |
|---|---|---|
| Instalar e atualizar | `README.md` (curto), `INSTALAR.md` e `LEIAME.md` (completos) | quem instala |
| O que falta, o que está travado, o que testar | `docs/quadro.md` | Gustavo, sessão nova |
| O que já existe, desde quando, qual plano | `docs/feito.md` | Gustavo, planejador |
| Detalhe, testes e como desfazer | `LOG.md` | quem investiga |
| Novidade para quem usa | `notch2/ui/src/data/novidades.json` | quem usa |
| Como foi desenhado | `docs/planos/<frente>.md` | executora |
| Contrato em vigor | `notch2/CONTRATOS.md` | quem desenvolve |
| Regra e lição | `CLAUDE.md` | toda sessão |
| Decisão do Gustavo e ritual | `docs/retomada.md` | orquestradora |
| Ideia solta ou recusada | `docs/ideias-para-depois.md` | Gustavo |

**Regra para não espalhar de novo** (vai no `docs/README.md` e no ritual de junção). Em cada fase juntada, a orquestradora faz quatro coisas no mesmo commit:
1. escreve a entrada no `LOG.md`;
2. **tira** a linha do `quadro.md` e **põe** no `feito.md`; o que só o Gustavo testa vai para "Esperando você";
3. atualiza a linha **Estado** do plano;
4. se quem usa percebe a mudança, escreve um item no `novidades.json`.

O quadro nunca tem item riscado nem "✅". Documento novo na raiz de `docs/` não entra: vai para `planos/` ou `historico/`.

### 1.1 `docs/README.md` (até 80 linhas)
Quatro blocos: "Quero instalar", "Quero saber o que falta / o que já tem", "Vou desenvolver", "Onde mora cada coisa" (a tabela acima). Depois a regra dos quatro passos e a lista de `docs/historico/` com uma linha por arquivo.

### 1.2 `docs/quadro.md` (até 14.000 caracteres)
Manter estes títulos, porque outros documentos citam: `## Fazendo agora`, `## Próximas`, `## Esperando você`, `## Ideias guardadas`. Entra um novo: `## Travado`. O conteúdo está no §4.

### 1.3 `docs/feito.md`
- Uma seção por frente e uma linha por fase (ou por grupo de partes da mesma frente): `| Fase | O que faz | Versão | Commit | Plano |`.
- "O que faz" = uma frase, em português simples, para quem usa. Sem código de âncora nem número de sessão.
- Versão = `git tag --contains <commit> | sort -V | head -1`; vazio = "próxima".
- Ordem das seções: Notch e painel · Claude · Música e som · Controle e conexões · Dock e janelas · Os dois ao mesmo tempo · Aparência e Neko · Celular · Avisos, foco e entradas · Perfis · Jogo, energia e desempenho · Chat, Trabalho e Impressora · Linux · Instalador e versões · Docs e processo.
- No topo, tabela das versões: v0.5.0 (08/12), v0.5.1 (10/12), v0.6.0 (18/12), v0.7.0 (20/12), v0.8.0 (21/12), v0.9.0 (24/12), 0.10.0 (ainda não saiu) [V, tags].
- Fase juntada mas nunca vista funcionando ganha "falta testar" no fim da frase, e só isso. A lista do teste mora no quadro.

### 1.4 Linha "Estado" nos 68 planos
Logo abaixo do título, uma linha só, sempre neste formato:
```
> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.
```
Valores aceitos: `feito`, `parcial`, `travado`, `arquivado`. Em `parcial` e `travado`, dizer em uma frase o que falta e apontar `docs/quadro.md`. **Não mexer nos status antigos do corpo.**

## 2. Destino de cada arquivo

| Arquivo | Destino |
|---|---|
| `README.md` | Atualiza (§6, passo 8). Está velho: manda clonar e diz "sem exe próprio", mas a v0.9.0 tem `Instalar-Notch.exe` e comando de uma linha [V, `INSTALAR.md`] |
| `CLAUDE.md` | Só troca ponteiros (§6, passo 7). Nenhuma lição sai |
| `CLAUDE.local.md` | Fora do git, não tocar |
| `LOG.md` | Fica. Só a linha 407 muda (§3.2) e entra a entrada desta fase |
| `NOTCH2.md` (68 KB) | Cópia inteira em `historico/notch2-status-dez-2026.md`. Fica com: Objetivo, Arquitetura, Módulos, Visual, Como rodar e um ponteiro (até 100 linhas) |
| `PLAN.md` | Fica. Ganha uma linha no topo: "Só o setup do Avell; o Notch está em `docs/README.md`" |
| `docs/quadro.md` (39 KB) | Cópia inteira em `historico/quadro-dez-2026.md`; reescrito |
| `docs/retomada.md` | Cópia inteira em `historico/retomada-dez-2026.md`; encolhe **mantendo a numeração das seções** (planos citam §4 e §8 [V]). §1, §2, §3 e §6 viram uma linha apontando para o quadro; §4, §5, §7 e §8 ficam. Os dois resumos do topo saem |
| `docs/retomada-wip.md` | `git mv` para `historico/` |
| `docs/prompt-orquestrador-conta-ultra.md` | `git mv` para `historico/` |
| `docs/pesquisa-ferramentas-22-12.md`, `referencias-ferramentas.md`, `referencia-notchpixel.md` | `git mv` para `historico/`. O código não cita nenhum [V]. O que sobrou de ideia vai antes para `ideias-para-depois.md` |
| `docs/ideias-para-depois.md` | Fica e é reescrito (§4.4). A versão antiga vai inteira para `historico/ideias-dez-2026.md` |
| `docs/release-notas-modelo.md` | **Não mover:** lido por `scripts/notas-release.mjs:8` e `novidades.test.mjs:21`; citado em `release-ui.yml:284,294,295` [V] |
| `docs/refatoracao-modos-notch-dock.md` | **Não mover:** `closed-pill.tsx:180`, `notch.tsx:828`, `scenes/botoes.mjs:1` [V] |
| `docs/planos/*.md` (68) | Ficam no lugar e ganham a linha Estado |
| `.claude/agents/planejador.md`, `executor.md` | Trocam o que mandam ler (§6, passo 7) |
| `notch2/CONTRATOS.md` | Fica: 62 arquivos de código o citam [V]. Só o Sumário muda: faltam a §9 (ponte do celular) e a §10 (instalação por pacote) [V] |
| `notch2/INSTALAR.md` | **Não mover:** vai no pacote do Windows (`pacote-conteudo.json:24`) e a janela de instalação cita o caminho [V] |
| `notch2/linux/LEIAME.md` | **Não mover:** vai no pacote do Linux [V] |
| `notch2/exemplos/neko/LEIAME.md` | Fica (vai nos dois pacotes) |
| `notch2/linux/LOG.md` | **Apagar.** Uma entrada só, igual à de `LOG.md:805-809`, que é mais completa (tem o commit) [V]. Hoje vai junto no pacote do Linux sem servir para nada [V] |
| `avell-elementos.txt`, `webview2-versao.txt` | Fora: não são documentação |

**Referências a trocar por causa das mudanças de lugar:** `PLAN.md:159` (cita `referencias-ferramentas.md`), `CLAUDE.md:88` (cita `NOTCH2.md` › "Roteiro e perguntas pendentes") e o próprio `ideias-para-depois.md`. As citações dentro de `docs/planos/`, `LOG.md` e `historico/` ficam como estão: são registro da época, e o teste não as cobra. O `docs/README.md` diz isso em uma linha.

**O que lê documento hoje [V]:** só `novidades.test.mjs`, `notas-release.mjs` e o job `versao` do `release-ui.yml`. O pacote do Windows leva `README.md`, `INSTALAR.md` e o LEIAME do Neko; o do Linux leva `README.md`, tudo de `notch2/linux` e o LEIAME do Neko. Nada em `docs/` é empacotado.

## 3. Fonte dos fatos

**Ordem de confiança:** código e git > `LOG.md` > `novidades.json` > linha de fase no plano > `quadro.md` > `retomada.md` e `NOTCH2.md`. O git diz se está na main; o `LOG.md` diz se foi testado.

### 3.1 Contradições achadas (já com o estado certo)

| Onde | Diz | Certo |
|---|---|---|
| `quadro.md:36`, `LOG.md:1200` | falta o `shellcheck` do instalador do Linux | **Resolvido:** `97e22f9` e `d207d25` criaram o workflow "Instalador do Linux", que passou em `d207d25` [V, GitHub Actions]. Sai das pendências |
| `quadro.md:43` | a janela só chega com uma release "que o Gustavo ainda não pediu" | saiu na v0.9.0, em 24/12 [V] |
| `retomada.md:3` | falta a parte 3 da janela de instalação | juntada em 23/12, `44f9e72` [V] |
| `ideias-para-depois.md` §5 e §6 | Central configurável e Modo Jogo abre apps "sem plano" | feitas: `c7e6307`, `268eb1f`, `083917e`, `4754740`; `0fdff40`, `b2c9cb9` [V] |
| `NOTCH2.md:328` e `:415` | faltam Ajustes pelo celular, VPNs e Central configurável | só falta a parte 4 das VPNs [V] |
| `arrumar-ajustes.md:3` | a AR3 espera ok | feita, `ce8f839` [V] |
| `barra-completa-no-notch.md:3` | "nada implementado" | tudo feito [V] |
| `dock-previa-miniaturas-selos.md:3` | "rascunho aguardando respostas" | feito em 10/12 [V] |
| `celular-ajustes.md:4`, `celular-conexao.md:7`, `desempenho.md:4` | esperando o ok | feitos em 21/12, a v0.8.0 e a v0.9.0 levaram [V] |
| `vpns.md:5` | "nada aqui começou" | parte 1 feita, `e503be8` [V] |
| `brilho-externo.md:5` | a sonda "pode rodar já" | já rodou (`f7853e8`); falta a escrita. O host não tem DDC/CI [V] |
| `quadro.md:46` | sobra `neko-card` e `n3-tamanhos` com "Neko não achado" | continua certo [V, commit `b4d5a3f`], mas a mensagem não conta como ERRADO, por isso o `LOG.md:1188` diz "sem ERRADO". Vai para "Próximas" |
| vários | `claude auth login` do Avell vence entre 19 e 22/12 | o prazo passou e nenhum documento diz se foi renovado. Escrever "conferir" |

### 3.2 Dado que não deveria estar público (arquivo:linha, sem o valor)

| Onde | O que é | O que fazer nesta fase |
|---|---|---|
| `LOG.md:407`, `docs/planos/celular-ver-tela.md:9` | endereço real da rede do Tailscale | trocar por `tailX.ts.net`, como o `celular.md` já faz |
| `CLAUDE.md:71` | nome do produto da empresa | "o outro projeto do mesmo notebook" |
| `notch2/ui/tools/scenes/celular.mjs:129,161,368,462` | o mesmo nome, em dado de teste | trocar por nome neutro nas quatro linhas (a cena confere o texto) |
| `NOTCH2.md:386` | nome de aplicativo do trabalho | trocar na cópia que vai para `historico/` |
| `docs/planos/proximas-melhorias.md:67` | primeiro nome de um amigo | "do amigo" |

Procurei também token, chave, e-mail, IP, MAC e nome de máquina. Só há exemplos de teste, faixas públicas de rede e o e-mail `noreply` do GitHub [V]. O nome da empresa também está na mensagem do commit `3a4e6e4`; não mexer no histórico do git. A busca foi por padrão, então pode ter escapado algo escrito em texto corrido.

### 3.3 Estado de cada plano (de onde sai o `feito.md`)
Commits conferidos pelo título no `git log` [V]. A executora confirma com `git show --stat <hash>` só quando a frase não for óbvia.

| Plano | Estado | Commits |
|---|---|---|
| acabamento-final | feito | `2792d92` `cfb55e1` `038ac82`; retoques `344eb35` `58dcf80` `36cddfe` `9e70413` `ec75db4`; o 6º em `478bd70` |
| api-local, jumplist-t5 | feito | `24d46be` |
| arrumar-ajustes | feito | `b80622c` `f6c4217` `ce8f839` |
| aviso-volume-brilho, menu-do-iniciar | feito | `8414d11` |
| avisos-e-tempo | **parcial** | `78badd3` `5d563de`; parte 3 travada, parte 4 não fazer |
| bandeja-menu-fechar | feito | `03c1aef` |
| barra-completa-no-notch | feito | `16fe73d` `ff900b3` `d3b4f29` `292f38b` `0acab03` `1926e02`; Central e recentes nos planos deles |
| barra-sobreposta | feito | `6bea4a2` |
| botao-do-meio-previa-notch | feito | `d4c30ab` |
| brilho-externo | **parcial** | `f7853e8` (parte 1 de 3) |
| busca-arquivos, icones-do-sistema, parear-bluetooth | feito | `3df12f6` |
| busca-launcher | feito | `39ad28a` |
| celular | feito (KDE Connect arquivado) | `a9e489c` `05c8fc7` `e91979c` `5e791fe` |
| celular-ajustes | feito | `66aaa9b` `010eba2` |
| celular-conexao | feito | `2f8f341` `b2a7be1` `e7f97a4` `01b0532` `9fbe6ce` `91e74ec` `b4843d1` |
| celular-extras | feito (Wake-on-LAN arquivado; segundo monitor: não fazer) | `af4b799` `5926987` `1792127` `284fef9` `30211fb` `23d7edf` `9c91da0` |
| celular-fechar-apps | feito | `574236f` `102cea6` `7705006` `c70f48b` `1cd60d9` |
| celular-mais-controles | feito | `6528de4` `10d6e9d` `b386d0f` |
| celular-notch-inteiro, -parte3 | feito | `6db6dff` `34b2795` `8fc6df7`; modo fino `e6b2247` |
| celular-suspender | **arquivado** | sem código; sobra só o ajuste de plano de energia, se ele quiser |
| celular-ver-tela | **arquivado** | anotações; a fase saiu em `b386d0f` |
| central-configuravel | feito | `268eb1f` `083917e` `4754740` |
| central-notificacoes | feito | `a9e489c` |
| central-organizacao | feito | `68da191` `0fd940a` `093be94` `29c2c8f` |
| claude-cartao | feito | `f5a77fd` `44196c4` `6fa684c` `fe380ff` |
| claude-uso-ao-vivo | feito | `dc0f924` |
| config-rapidas-faltando, uso-por-conta | feito | `98ee8c7` |
| controle-editavel | feito | `c7e6307` `355c141` |
| desempenho | feito | `b57e1b9` `967568c` `3e07b7c` `46fa2b7` `77f61a8` `b3c5f2b` |
| dock-previa-miniaturas-selos | feito | `c090d81` `c9197ef` `cee0d4d` `b4a69e5` |
| entradas | feito | `3dca5f5` `b434f7c` `b13f546` |
| estilo | feito | `90f8e1a` `eab9037` |
| fase-ai-preparo-linux | feito | `9357822` `6504272` |
| fase-aj-host-em-camadas | feito | `41b2e00` |
| fase-linux | feito | `8adf9a5` `0404508` `2cb1fe7` |
| fase-n2-trabalho | **parcial** | `b75631a`; a lista de tickets depende de um comando fora do repo |
| fase-q-chat | feito | `2237de2` `a5594e8` |
| impressora-octoprint | feito (nunca rodou com a chave real) | `0b3cba1` |
| instalador | feito | `e29fdd6` `291188f` `1e244c0` `4331df8` `bcc6caf` `78da8ac` `478bd70` |
| instalador-janela | feito | `d70ca8b` `f42d1b6` `44f9e72` |
| limite-carga | **travado** | espera a sonda |
| linux-outros-desktops | feito | `73c09d2` `487da52` `b4b37c6` `d4d5aa6` `b61b2b6` |
| mao-rapida | feito | `0f375f8` `1b961a2` `bae20d3` `8f3abd1` `5671a08` |
| mixer-audio | feito | `adcebe3` |
| modo-jogo-apps | feito | `0fdff40` `b2c9cb9` |
| modos-2a-2b, onda-b-paralela | feito | `7ccbba7` `e10397b` `8300711` `5fbd594` |
| neko-novo | feito | `c1cee9d` `48ef27d` `540c2e0` `658c41c` `9d19a92` `83a4eb8` |
| notch-e-dock-juntos | feito | `ccfe381` `b5edf29` `745b10a` `b3fc472` `c9cf3b2` `edd347a` |
| notch-mais-vivo | feito | Visual `7bb596d` `4f23866` `7275e1a` `ad68fcf` `0c7887a` `57a2962`; Usos `a396784` `0f06007` `fe72a5a` |
| notch-no-lugar-do-windows, pente-fino | feito (levantamentos) | sem commit próprio |
| ondas-celular-desempenho | feito (roteiro) | ver os dois planos |
| organizacao-abas | feito | `d9408a6` `a37b2e2` `9358e3c` |
| organizar-o-notch | feito | `a9e489c` (partes 1, 2 e 4) `f49a6f5` (parte 3) |
| perfis | feito | `199c00d` `e00b2f6` `3bd3de2` `d258303` `90fe292` |
| previsao-cota-claude | feito | `adcc353` |
| proximas-melhorias | **parcial** | sobra "Abas do navegador na prévia", que vira ideia |
| release-v0-5-0 | feito | `cae0973` |
| selo-notificacao-mapa-manual | feito | `0cd0566` |
| vpns | feito (parte 1) | `e503be8` |
| vpns-tela | **parcial** | `23f6ea8` `84169b4` `aebf6b9` `26dcb61`; parte 4 travada |

**Versão desses commits [V]:** v0.5.0 = tudo até `b75631a`; v0.5.1 = até `eafcc6c`; v0.6.0 = de `c090d81` até o `304e805`; v0.7.0 = energia, retoques, instalador e controle editável; v0.8.0 = `celular-conexao` e `desempenho`; v0.9.0 = VPNs 2 a 6, brilho, ajustes pelo celular, modo jogo abre apps, central configurável, janela de instalação, os dois, visual, usos, cartão do Claude; próxima = tudo desde `1b961a2`.

**Fases sem plano, que também entram no `feito.md`** (commits de 02 a 05/12 e avulsos): base e Claude `3d5557d`; controles `fd5e1e6`; Modo Jogo e início com o Windows `ba457d0`; limite `37dde01`; perguntas `e62d4a6`; Ajustes `d14ce4d`; arrastar `999abe7`; fila `af6ba85`; FPS e foco `41bfe1f`; som `71ce309`; rede `26cc356`; teclado `0a435e7`; agenda `dab83c1`; apps `b3db03c`; acessórios `00a76a5`; portável `a2bd971`; barra `9acb95a`; segundo plano `6dd161d`; Bluetooth e Docker `7e94ef9`; perguntas do Desktop `e5d7b7a`; várias agendas `aeb8635`; fila por sessão `660046d`; multi-monitor `99f232a`; reabrir `959e288`; Neko `2b60ab8`; agentes `5682489`; uso da IA `2446a97`; dock `1a1fedb`; busca nos Ajustes `2a77369`; instalador e vigia `6425366`; tecla Win `6d5f201`; diagnóstico e ponteiro no Linux `822ec34` `8aeae4f`; abertura mais rápida `9704ca7` `ba8c327`; controlar a tela do PC `00135c2`; espaço do dock no jogo `0af6502`; dock sem ⊞ `35c500c`; tela preta do Controle `9b91139`; consertos de carona `0a1f7b2`. O setup do Avell (01 e 02/12) fica no `PLAN.md` e no `LOG.md`, com uma linha apontando.

## 4. Conteúdo do quadro e das ideias

Antes de listar algo como pendente, a executora confere no código (`git grep`) ou no `LOG.md`.

### 4.1 Próximas (só quando o Gustavo pedir)
1. **Versão 0.10.0:** preencher a `data` no `novidades.json` (hoje `null` [V]), subir a versão no `$VERSION` do host e nos dois `package.json` (com os locks), gerar as notas com `scripts/notas-release.mjs` e tirar o jeito 2 (Win+R) se o ensaio no Avell não tiver sido feito.
2. **Prévia › Cenas `neko-card` e `n3-tamanhos`** (pequena): não acham mais o Neko e não acusam erro.
3. **Linux › Reserva antiga ao mudar para uma tela que não encosta na base** (pequena; `LOG.md`, 24/12, fase #143). [S] que continua aberta: conferir em `reserve.js`.

### 4.2 Travado (o que destrava)
- **Tela › Brilho do monitor externo (partes 2 e 3 de 3):** `scripts/ddc-sonda.ps1 -TestarEscrita` no Avell, olhando o monitor.
- **Conexões › VPNs (parte 4 de 6):** `scripts/sonda-vpn2.ps1` três vezes no ThinkPad.
- **Energia › Limite de carga da Avell:** sonda de 5 min, trocando os três modos.
- **Avisos e tempo › Bateria do fone ao conectar (parte 3 de 4):** sonda de 2 min, ligando o fone.
- **Trabalho › Lista de tickets:** depende de um comando fora deste repo.
- **Linux do amigo:** comando e três perguntas em `linux-outros-desktops.md` §7.

### 4.3 Esperando você
Agrupar **por lugar**, uma linha por assunto, com a data da entrada do `LOG.md` onde está o detalhe. Fonte: as linhas com "Falta", "falta ver" e "Não testado" do `LOG.md` (`grep -nE "Falta|falta (o|ver|testar)|Não testado" LOG.md`, 64 numa contagem parecida), mais o "Esperando você" atual. Entrada mais nova que registra o teste derruba a antiga.
- **ThinkPad:** touchpad e mouse de verdade no volume e na música; Win+Shift+S; pergunta e pedido reais do Claude pelo teclado; trocar de rede e de monitor com perfil automático; suspender no meio do foco; VPNs; atualizar pelo Sobre da v0.8.0 para a v0.9.0.
- **Avell:** ensaio do `Instalar-Notch.exe` e da linha do Win+R; levar os ajustes de lá para o ThinkPad; partida de CS2 pela FACEIT; conferir o `claude auth login`.
- **Celular:** conexão no 4G e no Wi-Fi, zoom, sessão longa, ajustes pelo celular, permitir e negar na notificação, link e arquivo nos dois sentidos.
- **Impressora:** precisa da chave do OctoPrint.
- **Linux:** um desktop completo (painel do Cinnamon, barra do GNOME) e a segunda janela no i3.

Fases de antes de 20/12 que ele usa todo dia entram numa linha só por aparelho ("uso geral das fases até a v0.6.0"), com ponteiro para `historico/quadro-dez-2026.md`. Não marcar nada como testado sem registro.

### 4.4 `ideias-para-depois.md`
Duas listas curtas, uma linha por item, com a origem.
- **Guardadas:** abas do navegador na prévia do dock; notch vertical; e-mail nos avisos; módulos GitHub, FACEIT, Discord e notas; bateria do mouse 2.4 GHz (levar junto o que já foi testado e o que nunca enviar ao aparelho, `NOTCH2.md` › "Pendentes do ThinkPad"); áreas de trabalho virtuais; reabrir na última aba; bateria do celular; aviso "VPN caiu"; câmera da impressora; atalho de teclado do Modo Jogo e detecção do `cs2.exe`; alerta de contexto da orquestradora; o que falta no Linux (Docker, impressora, celular, API); decisões 2, 4 e 8 do `pente-fino.md` §9 que nunca viraram fase.
- **Decidido não fazer:** app Android próprio (virou a PWA), KDE Connect, Wake-on-LAN, segundo monitor pelo celular, PC acordado com o Claude, e o que está em "Vi e não vale" da pesquisa de 22/12.

## 5. Fase

**Uma só:** `Docs › Documentação num lugar só (parte 1 de 1)`. Tamanho **M**, uma executora no modelo padrão do repo. Dividir pioraria: `quadro`, `feito`, `ideias` e a linha Estado saem dos mesmos fatos.

- **Arquivos exclusivos:** todos os `.md` do repo, `notch2/ui/tools/testes/docs.test.mjs` (novo), `notch2/ui/tools/scenes/celular.mjs` (só o nome neutro).
- **Exceção que o pedido precisa dizer:** o `executor.md` proíbe editar `LOG.md`, `NOTCH2.md`, `CLAUDE.md` e `README.md`. Nesta fase pode.
- **Junto com outras fases:** pode, se a outra não mexer em `.md`. Quase toda fase mexe no `CONTRATOS.md`; ali esta só toca a linha do Sumário. Enquanto ela roda, **a orquestradora não edita quadro, `LOG.md` nem retomada**.

## 6. Passos na ordem

1. **Base.** `git merge --ff-only main`. Anotar `BASE=$(git rev-parse HEAD)`.
2. **Histórico primeiro.** Criar `docs/historico/` com as cópias inteiras de `quadro.md`, `retomada.md`, `NOTCH2.md` e `ideias-para-depois.md`, e `git mv` dos cinco arquivos do §2. Em cada um, **só acrescentar no topo** duas linhas e uma vazia:
   ```
   > **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
   <!-- fim do cabeçalho -->
   ```
3. **Prova de que nada se perdeu** (§7.2), antes de encolher qualquer coisa.
4. **`docs/feito.md`** a partir do §3.3 e do `LOG.md`.
5. **Encolher** `quadro.md`, `ideias-para-depois.md`, `retomada.md` e `NOTCH2.md` (§1 e §4).
6. **Linha Estado** nos 68 planos. Pode ser por script lendo uma lista plano → estado, respeitando o fim de linha de cada arquivo; conferir com `git diff --stat` (cada plano = 1 ou 2 linhas a mais, nenhuma a menos, fora as trocas do §3.2).
7. **Ponteiros.**
   - `CLAUDE.md`: cabeçalho ("O que falta: `docs/quadro.md`; o que já foi feito: `docs/feito.md`; índice: `docs/README.md`"); regra 8 (hoje manda marcar no `PLAN.md`; passa a ser os quatro passos do §1, e o `PLAN.md` só para o setup do Avell); "Retomar em outra máquina"; "O orquestrador junta"; "Nunca começar uma fase" (hoje aponta para o `NOTCH2.md`). O arquivo não pode crescer mais de 300 caracteres.
   - `retomada.md` §8, passo 6: os quatro passos.
   - `planejador.md`: ler `CLAUDE.md`, `docs/README.md`, `docs/quadro.md` e a seção da frente no `feito.md`, em vez do `NOTCH2.md`.
   - `executor.md`: somar `docs/quadro.md` e `docs/feito.md` à lista do que não edita.
   - `PLAN.md` (linha do topo e linha 159) e Sumário do `CONTRATOS.md`.
8. **`README.md`.** Instalar passa a ser: (1) baixar o `Instalar-Notch.exe` da última release, com o aviso do SmartScreen; (2) o comando do console (jeito 3 do `INSTALAR.md`); (3) clonar, para quem desenvolve. Atualizar: Ajustes › Sobre › Atualizar. Trocar "sem exe próprio" pelo texto certo: o notch não tem exe, só o instalador, que não é assinado. Linux: comando de uma linha, X11, testado em sete gerenciadores de janelas, Wayland não. Em "O resto deste repositório", link para `docs/README.md`. **Não citar a linha do Win+R:** falta o ensaio no Avell.
9. **Dados do §3.2.**
10. **Apagar** `notch2/linux/LOG.md`.
11. **`docs/README.md`** por último, quando os nomes estão certos.
12. **`docs.test.mjs`** (§7.1) e rodar tudo do §7.
13. **Entrada no `LOG.md`** e linha no `feito.md` sobre esta fase. Desfazer: `git revert` do commit.

## 7. Verificação

### 7.1 Teste permanente: `notch2/ui/tools/testes/docs.test.mjs`
Vale ser permanente: roda em um instante com os outros testes da junção, usa só o Node e é o que impede o quadro de virar diário outra vez. Lista de arquivos por `git ls-files -co --exclude-standard` na raiz.

**Vivos** (cobrança total): código, workflows, `README.md`, `CLAUDE.md`, `PLAN.md`, `NOTCH2.md`, `docs/*.md`, `.claude/agents/*`, `notch2/**/*.md`. **Registro** (não cobra citação): `LOG.md`, `docs/planos/`, `docs/historico/`.

| Conferência | Regra |
|---|---|
| Links | todo `[x](caminho)` relativo dos vivos existe |
| Caminhos | todo `docs/….md` e `notch2/….md` citado nos vivos existe (aceitar `\`) |
| Seções | todo `CONTRATOS(.md) §N`, `docs/….md §N` tem título com esse número no alvo, inclusive listas "§2, §3 e §5" |
| Títulos | `arquivo.md › "Título"` nos vivos existe como cabeçalho |
| Estado | cada plano tem **uma** linha `> **Estado (dd/mm/aaaa): valor.` nas 6 primeiras linhas, com valor aceito |
| Cobertura | plano `feito` aparece no `feito.md`; `parcial` ou `travado`, no `quadro.md`; `arquivado`, no `ideias-para-depois.md` |
| Quadro | até 14.000 caracteres, sem `~~` e sem `✅` |
| Raiz de `docs/` | só os sete arquivos do §1 |
| Privacidade | nenhum `.md` com `tail` + 6 dígitos hexadecimais + `.ts.net` |

- Mensagem de erro com arquivo, linha e o que fazer ("o quadro passou do limite: mova o que foi juntado para `docs/feito.md`").
- As conferências são funções puras no próprio teste, com casos falsos que **têm de falhar** (seção `§99`, link quebrado, plano sem Estado).
- **Linha de base que medi:** 428 citações de seção no repo inteiro, 0 quebradas; 0 links relativos quebrados [V, com controle negativo no caso das seções]. Se o teste acusar seção quebrada em arquivo que a fase não tocou, desconfie do extrator antes do documento: há títulos com letra (`3.0`, `N2`, `VP3`).

### 7.2 Provas de uma vez só (não viram arquivo)
1. **Cópias iguais:** para cada arquivo de `docs/historico/`, tirar o cabeçalho e comparar com `git show $BASE:<caminho antigo>`, normalizando só o fim de linha. Diferença aceita: 1 linha no `notch2-status` (a do §3.2).
2. **Nada some do `LOG.md`:** `git diff $BASE -- LOG.md` só tem a linha 407 trocada e a entrada nova.
3. **Planos:** `git diff --numstat $BASE -- docs/planos` com remoção só nos dois planos do §3.2.
4. **Commits cobertos:** listar `git log --format="%h %s"` sem `Docs:`, `Plano`, `Registra`, `Planeja` e `Quadro`, e mostrar os que não estão no `feito.md`. A sobra vai na entrega, cada uma com o motivo (correção pequena, teste, versão).
5. **Pendências cobertas:** cada item de "Esperando você" e "Travado" do quadro antigo está no novo, no `feito.md` ou nas ideias. Tabela na entrega.

### 7.3 Comandos
Em `notch2/ui`: `node --test tools/testes/docs.test.mjs`, `node --test tools/testes/novidades.test.mjs`, `npm run lint`. Na raiz: `node scripts/notas-release.mjs 0.10.0 <arquivo fora do repo>` ([S] pode reclamar da `data` vazia; comparar com o que faz na `BASE`) e `git ls-files --eol` nos arquivos tocados.
**Fica com a orquestradora:** a suíte inteira da interface, as cenas `celular-*` (por causa do nome neutro) e abrir `README.md` e `docs/README.md` no GitHub depois do push. Não há teste no notch real.

## 8. Riscos

| Risco | O que fazer |
|---|---|
| A executora resume errado e o quadro mente | cópias inteiras no histórico e as tabelas dos §3 e §4 prontas; na dúvida, "conferir" em vez de "feito" |
| Perder pendência de teste | prova 5 do §7.2 |
| Sessão aberta com documentos antigos | os títulos do quadro e a numeração da retomada continuam iguais |
| Conflito com a orquestradora escrevendo no quadro | congelar durante a fase (§5) |
| O limite do quadro barrar uma junção com pressa | é de propósito; a saída é mover linhas para o `feito.md` |
| O `README.md` novo cita algo que ainda não saiu | só o que está na v0.9.0 |
| Trocar o nome neutro quebrar a cena do celular | as quatro linhas juntas; a orquestradora roda a cena |

## 9. Fora

Gerador de site, dependência, release; reescrever o conteúdo dos planos, do `LOG.md` ou do `CONTRATOS.md`; partir o `LOG.md`; mexer no histórico do git; apagar branches `wip/*` e `claude/*`; versão em inglês; a pasta de memória do Claude, que fica fora do repo (a nota de orquestração de lá ainda diz "Sonnet xhigh" e o `CLAUDE.md` diz `high`: a orquestradora acerta à parte).

## 10. Perguntas ao Gustavo

Nenhuma trava a fase. Depois dela, só uma coisa depende dele: **o `claude auth login` do Avell foi renovado?** Sem resposta, fica em "Esperando você" como "conferir".
