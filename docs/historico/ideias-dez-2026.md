> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

# Ideias para depois (lista viva)

> Anotadas pelo Gustavo em 11/12/2026 e atualizadas na faxina de 16/12/2026. Cada item só vira fase (`Hub - notch #N`) quando ele pedir; o que já foi feito ou decidido está marcado em cada seção. Este arquivo é onde as ideias soltas ficam registradas até lá.

## 1. Doc única e organizada (fazer no fim de tudo)
- Ter um TODO/backlog em doc dentro do repo, que receba também o que **já foi feito**, para virar documentação (e não só o que falta).
- Organizar a pasta `docs/`: hoje ela tem os planos por fase em `docs/planos/` e alguns documentos soltos na raiz (`refatoracao-modos-notch-dock.md`, `prompt-orquestrador-conta-ultra.md`), e o histórico está espalhado entre `LOG.md`, `NOTCH2.md`, `PLAN.md` e `CONTRATOS.md`.
- A ordem e o formato (índice, o que vai para "concluídos", o que continua vivo) ficam para combinar quando chegar a hora.

## 2. Notch junto com o KDE Connect e o OctoPrint — **KDE Connect arquivado (16/12/2026); OctoPrint feito**
> **Atualização (16/12):** o Gustavo **arquivou o KDE Connect** (a PWA do celular já cobre touchpad, área de transferência, arquivos e controle do PC). A impressora **está no notch** (sessão `note-setup #29`, 10/12; nunca rodou com a chave real) e **já vai ao celular pelo espelho do notch** (Celular › O notch inteiro, parte 2 de 4, 14/12). O texto abaixo fica como histórico.
- **Ideia:** ligar o notch ao KDE Connect e mostrar algum dado do celular junto com os dados da impressora (OctoPrint), tudo no mesmo lugar. Quais dados exatamente ainda está em aberto.
- **Já existe:**
  - KDE Connect (Microsoft Store) e Tailscale instalados no Avell e pareados com o celular pelo IP do Tailscale (`PLAN.md` fase do celular; comandos remotos em `scripts/celular*.ps1`).
  - Impressora OctoPrint no notch (sessão #29), que depende da chave de API que só o Gustavo cria (`docs/planos/impressora-octoprint.md`).
- **Em aberto:**
  - Quais dados do celular entram (bateria, mídia, outros).
  - Se e como o notch fala com o KDE Connect no Windows (a viabilidade não foi investigada).
  - Notificação do celular é texto de conversa: só entraria com ele liberando, como a regra de privacidade das notificações do Windows.

## 3. App Android próprio para o notch (sonho) — **virou a PWA; decisão "sem APK" (12/12/2026)**
> **Atualização (16/12):** o "app Android" virou o **app do celular em PWA** (instala pela tela inicial, pelo Tailscale; plano `docs/planos/celular.md`). A decisão do Gustavo foi **sem APK**: a PWA atualiza com o PC e não esbarra no Smart App Control nem em loja. As partes 1 a 7 e os extras estão na main (ver `docs/quadro.md`). O texto abaixo fica como histórico.
- Um app no celular que fala com o notch pelo Tailscale, para controlar e ver o note (e a impressora) sem depender só do KDE Connect.
- **Cuidados que já valem:**
  - Qualquer porta nova no note abre só na interface do Tailscale, nunca no perfil Public (regra 4 do `CLAUDE.md`).
  - Chave ou token fica só com o Gustavo, fora do repositório e do log.
- Antes de qualquer plano: decidir se o KDE Connect cobre o que ele quer ou se vale um app novo.

## 4. Ferramentas de referência
- Seelen UI, Windhawk, Flow Launcher, phonebox e EarTrumpet: o que aproveitar, licença e o que fica fora em `docs/referencias-ferramentas.md` (11/12/2026). Segunda pesquisa, com notches, docks e monitores de agentes: `docs/pesquisa-ferramentas-22-12.md`. Do que aproveitar, o mixer por app, a previsão da cota, a API local e o launcher **já estão feitos**.

## 5. Central configurável: o que aparece, onde fica e o que cada botão abre (anotada em 15/12/2026)
- **Origem:** um amigo do Gustavo que usa o notch no Linux (Flameshot na captura de tela e um gerenciador de tarefas feito por ele) pediu poder escolher qual app abre em cada botão do cartão Sistema. O Gustavo ampliou: deixar **configurável tudo da aba Controle**.
- **Ideia inicial (sem plano ainda):**
  - **O que aparece:** ligar e desligar cada botão e cada bloco da aba Controle (Hotspot, Tailscale, VPN, Modo avião, Projetar, Captura, Gerenciador, Segundo plano, Docker, Impressora, Celular, teclado...).
  - **Disposição:** ver uma **prévia** de como vai ficar e, se couber, **arrastar para mudar a ordem e aumentar ou diminuir** o tamanho do bloco ("seria muito foda").
  - **O que cada um executa:** escolher o app que cada botão abre, no Windows e no Linux (ex.: Captura → Flameshot ou ShareX; Gerenciador → app próprio). Padrão continua sendo o app do sistema.
- **O que já existe e pesa na decisão:**
  - No Linux os comandos saem de uma **lista fixa** (`notch2/linux/launch.js`: a interface só manda o nome do atalho e vale o primeiro programa que existir no PATH; ex.: `gnome-screenshot` vem antes do `flameshot`). No Windows os atalhos também vão por nome. Hoje não existe "comando livre".
  - A aba Controle foi reorganizada em 15/12 (`docs/planos/central-organizacao.md`): a regra dos botões, a grade de 3 colunas e as folhas na direita é a base natural para isso.
- **Cuidados que já valem:** o app de cada botão só pode ser definido pela tela de Ajustes **do PC**, nunca pelo celular nem pela API local (senão vira "executar comando" por controle remoto); nada de passar pelo shell; quando o programa não existe, o botão avisa em vez de falhar calado.
- **Decisão do Gustavo (15/12):** **nada sai da tela por enquanto** (Modo avião, Projetar, Captura e Gerenciador de Tarefas ficam). Primeiro termina a fila de hoje; depois essa frente é planejada (`planejador`) e só então executada.

## 6. Modo Jogo abre apps (Steam e FACEIT) — ideia de 10/12/2026
- **Ideia do Gustavo (ainda sem plano nem código):** o Modo Jogo ganha uma lista **"abrir ao ligar"**: Steam (só se não estiver aberta), o app da FACEIT e, como opção desligada por padrão, o CS2. A lista fica na **config do notch** (`config.json › modoJogo`), na mesma engrenagem do Modo Jogo (aba Controle).
- **Vale para o botão do notch e para o do celular:** os dois rodam o mesmo `scripts/modo-jogo.ps1` e leem a mesma config, então a lista nova valeria para os dois. Hoje o script só fecha apps (`fecharApps`, `encerrarSegundoPlano`), desliga o WSL e põe a Avell em Turbo. Fechar "tudo menos o Claude" foi descartado (pode perder trabalho sem salvar).
- **O anti-cheat só liga pelo app da FACEIT:** medido em 10/12, com o app da FACEIT aberto o anti-cheat **não** roda (o serviço `FACEITService` fica em Manual e parado). Quem liga o anti-cheat e abre o CS2 é o app da FACEIT ao clicar em jogar. Por isso não existe um passo "abrir o CS depois do anti-cheat" para automatizar, e ligar o serviço na mão (admin) não deve ser feito.
- **Cuidados:** os apps a abrir vêm da lista do Menu Iniciar validada pelo host, nunca de um caminho solto vindo do celular. É fase de host (`game.ps1`, `modo-jogo.ps1` e a tela de config): roda sozinha em relação às outras fases do host.
- **Estado (16/12):** está no quadro (`docs/quadro.md`, "Próximas") e no pente fino (`docs/planos/pente-fino.md`, decisão 7). **Só planejar quando o Gustavo pedir.**
