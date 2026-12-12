# Quadro do notch (o que está sendo feito agora)

> Lista viva, curta, em português simples: **Frente › Fase (parte X de Y)**. A orquestradora atualiza a cada sessão aberta, juntada ou testada. Atualizado em 12/12/2026. Ponto de retomada completo: `docs/retomada.md`. Histórico detalhado: `LOG.md`; status antigo por fase: `NOTCH2.md`; planos: `docs/planos/`.

## Fazendo agora
Cinco executoras em paralelo (o Gustavo pediu para aproveitar o limite). Sem commit nelas; a orquestradora junta **uma por vez** e arquiva a sessão na hora. Quem retomar confere no `git log` quais já entraram.

| Sessão | Frente › Fase | Plano |
| :--- | :--- | :--- |
| #32 | Celular › Área de transferência entre o PC e o celular (AT) | `celular-extras.md` |
| #33 | Celular › Mandar link e arquivo (parte 1 de 2): do celular para o PC (EV1) | `celular-extras.md` |
| #34 | Janelas › Visão de tarefas do notch (parte 1 de 2) (JV1) | `celular-extras.md` |
| #35 | Celular › Atalhos (AS) | `celular-extras.md` |
| #36 | Celular › Touchpad e teclado (TP) | `celular-extras.md` |
| #37 | Documentação: ponto de retomada para outro orquestrador | `docs/retomada.md` |

## Próximas (uma por vez, só quando o Gustavo pedir)
1. Celular › Mandar link e arquivo (parte 2 de 2): do PC para o celular (EV2)
2. Janelas › Alt+Tab do notch (parte 2 de 2) (JV2)
3. Celular › O notch inteiro no celular (parte 2 de 4): aba Note, som e aparelhos (NI2) — plano `celular-notch-inteiro.md`
4. Notch › Modo fino (MF)
5. Celular › O notch inteiro no celular (parte 3 de 4): Claude, Fila, Apps e Tela (NI3)
6. Celular › O notch inteiro no celular (parte 4 de 4): Ajustes pelo celular (NI4)
7. Celular › KDE Connect junto do notch (parte 7) — só no Avell
8. Celular › Acordar o Avell: teste em casa, no cabo (WL1); botão "Acordar" só se passar (WL2)
9. Segundo monitor pelo celular — **recomendação: não fazer** (se quiser, spacedesk, só no Avell)

Executoras em modo leve (sem `npm ci`, build e preview no worktree); a orquestradora roda tudo na junção.

## Juntadas na main (12/12)
Celular partes 1 a 6 e "controlar a tela", Painel de todos os notes, Tailscale pelo notch, Avisos do Claude respondíveis, Abrir com o note desligado, Nunca perder os notes do painel, Notch inteiro no celular (parte 1 de 4). Detalhe no `LOG.md`, entradas de 11 e 12/12. Última: `00135c2`.

## Esperando você (Gustavo)
- **Atualizar o Avell** (`git pull; cd notch2\ui; npm ci; npm run build` e reabrir o Notch), parear de novo pelo QR ou levar o painel de outro endereço, ligar os ajustes de ver e controlar a tela (e o espelho, se quiser). Sem isso, o app do celular mostra a UI velha em todos os cards.
- **Testes reais no Android:** Permitir/Negar na notificação; apps e energia (3 confirmações e contagem de 15 s); ver a tela; controlar a tela (pinça, clique, teclado); abrir o app com o note desligado; levar o painel para outro endereço; espelho do notch; Tailscale pela chave do notch (Avell e ThinkPad); volume do ThinkPad no card.
- **Teste no notch real** das fases já juntadas e não testadas: barra no topo, botões e atalhos, reordenar arrastando, Win+1…9, ícones da bandeja, Ajustes partes 1, 2 e 3, Claude › Previsão da cota, Som › Medidor por app, Busca › Launcher, Bandeja › Menu e fechar app, Energia › Menu do ⊞, Som › Aviso das teclas, Central de notificações, Dock › Recentes, Conexões › Comandos de fora, Claude › Uso por conta, Configurações rápidas › Botões que faltam, Parear Bluetooth, Busca › Arquivos, Ícones do sistema, Acabamento (partes 1 a 3), selo com mapa manual, botão do meio, impressora (com a sua chave). Roteiros nos planos.
- **No Avell:** teste do KDE Connect (~5 min, `docs/referencias-ferramentas.md`), WL1 (Wake-on-LAN, em casa, no cabo), Modo Jogo e FPS numa partida de CS2.

## Ideias guardadas
`docs/ideias-para-depois.md` (doc única, KDE Connect + impressora, app Android) e `docs/referencias-ferramentas.md` (Seelen, Windhawk, Flow Launcher, phonebox, EarTrumpet).
