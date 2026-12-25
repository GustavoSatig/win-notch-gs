# Celular › Controlar o PC e Ver a tela do PC (anotações de 12/12/2026)

> **Estado (25/12/2026): arquivado.** Vale sobre qualquer status abaixo. Anotações antigas; a função saiu pelo plano `celular-mais-controles.md`. Ver `docs/ideias-para-depois.md`.

> **O plano oficial de "Ver a tela do PC" é a Fase B de `docs/planos/celular-mais-controles.md`** (feito pela outra conta). Este arquivo guarda só as anotações do dia 12/12, o estado do `tailscale serve` e a seção do note da firma.
>
> Anotações da conversa do Gustavo com a orquestradora em 12/12/2026. **Não é plano fechado.** "Controlar o PC" já existe e só precisa ser ligado e testado. "Ver a tela do PC" é ideia nova do Gustavo e ainda precisa do planejador antes de qualquer código. Plano-base do celular: `docs/planos/celular.md`.

## 1. Onde estamos (12/12/2026)
- Notch atualizado no Avell: main até `5e791fe`, `npm ci` e `npm run build` limpos (interface e `phone`), notch reaberto na v0.5.1, ponte do celular no ar.
- **Painel do celular publicado na tailnet** pelo Gustavo, com `tailscale serve --bg --https=443 http://127.0.0.1:47630` (só a tailnet, sem Funnel). Endereço: `https://satig-note.tailX.ts.net/`.
  - Antes disso ele ligou **HTTPS Certificates** no console do Tailscale (o nome do PC fica num registro público de certificados; já estava aceito no plano).
  - Desfazer: `& "C:\Program Files\Tailscale\tailscale.exe" serve --https=443 off`.
  - Conferido: `serve status` = "tailnet only"; a ponte escuta só em `127.0.0.1:47630`; nenhuma regra de firewall nova. Está anotado no `LOG.md`.
- App instalado na tela inicial do celular (POCO X8 Pro) e pareado por QR (Ajustes › Celular › Conectar celular).
- Config do notch hoje: `celular.ligado = true`, **`api.ligada = false`** (isso trava o controle, ver abaixo).

## 2. Controlar o PC pelo celular (já existe)
- **Como usar:** no app, tocar no card do **Avell** abre o detalhe, com a seção "Controlar o PC": estado do PC (CPU, memória, bateria), cota do Claude, play/pausa/faixa, volume, mudo do som e do microfone, Modo Jogo (pede confirmação), perfil de energia ou da Avell e Bloquear. Código: `notch2/ui/src/phone/control.tsx`, `notch2/phone/actions.js`, `notch2/host/api.ps1`.
- **O que falta para funcionar:** cada ação vira um pedido da **API local do notch** (arquivo em `api\pedidos`, `origem: celular`). Com `api.ligada = false` a ponte responde `409 desligada` e todos os botões falham. O Gustavo precisa ligar **Ajustes › Sobre › "API local (scripts e atalhos)"** no notch (um clique). Quem for orquestrar não deve editar o `config.json` com o notch aberto: o host regrava o arquivo.
- **Fora do controle, de propósito:** abrir ou reiniciar o notch, comando livre, dormir e desligar.
- **Teste que só o Gustavo faz (celular na mão):** com a API ligada, tocar em cada botão e ver se o PC reage (mídia, volume, mudo, microfone, Bloquear, perfil da Avell, Modo Jogo ligando e desligando com a confirmação). Se algum falhar: `%LOCALAPPDATA%\gustavo-notch\notch2.log`, `tailscale serve status` e a ponte local em `127.0.0.1:47630`.

## 3. Ver a tela do PC pelo celular (ideia nova, sem plano)
**Pedido do Gustavo:** "ver a tela principal do note ou do PC que tem o notch, daquele que está conectado". Hoje o notch só manda estado e comandos, não imagem.

**Proposta de partida (para o planejador validar, nada decidido):**
- **Só ver. Sem mouse e sem teclado**, no começo. Controle remoto de entrada é outra fase, bem mais arriscada, só se o Gustavo pedir depois.
- A tela mostra tudo (senhas, Pix, conversas), então:
  - só liga quando o Gustavo toca em "Ver tela" no celular;
  - aviso visível no notch enquanto alguém estiver vendo;
  - desliga sozinha depois de um tempo parada ou quando o app sai da tela;
  - não grava, não guarda e não registra nenhuma imagem; só captura enquanto há um celular vendo;
  - **desligada no Modo Jogo** (FACEIT AC e Gamers Club AC: nada de handle do processo do jogo, nada de injeção);
  - mesma autenticação de toda rota `/api` (Bearer do pareamento, `Host` da tailnet, `Tailscale-User-Login` igual ao dono); nunca Funnel, nunca porta nova.
- **Esboço técnico (a validar):** captura no host por C# via `Add-Type` (padrão do `cs-bundle.ps1`; o repo já provou que `CopyFromScreen` em bitmap de 24 bits funciona), imagem reduzida para a largura do celular, JPEG a poucos quadros por segundo, entregue pela ponte (`notch2/phone/server.js`) como sequência de imagens ou polling, vista numa tela nova do app (`notch2/ui/src/phone/`). Cuidar do custo de CPU (a tela do Avell é 2560x1600 a 240 Hz, escala 150%) e do monitor externo (27G2G4): qual tela mostrar.
- **Perguntas para o Gustavo (o planejador deve levar):**
  1. Só ver agora, e controle de mouse/teclado depois, ou nunca?
  2. Qual tela: a principal, ou escolher entre o note e o monitor?
  3. Basta tocar no celular para ligar (com aviso no notch), ou o PC deve pedir confirmação?
  4. Quanto tempo parada até desligar sozinha?
- **Fora:** ThinkPad da firma (ver seção 4), Linux, gravação de tela, áudio.

## 4. Note da firma (ThinkPad), hoje não dá
- O ThinkPad não tem Tailscale e **a regra do projeto é não instalar Tailscale em máquina da empresa**. Funnel, túneis (cloudflared/ngrok), porta local e push de saída da máquina da empresa estão **descartados** (`docs/planos/celular.md`).
- O app já tem o card manual "Sem Tailscale (PC da empresa)", que só serve de atalho, sem conexão.
- Ver ou controlar o note da firma só entraria com algo que a empresa permita explicitamente. Hoje não existe nada assim. Não é para a orquestradora tentar contornar.

## 5. Próximos passos (em ordem)
1. **Gustavo:** ligar "API local" em Ajustes › Sobre e testar os botões do controle no celular.
2. **Orquestradora:** chamar o `planejador` para escrever o plano de "Celular › Ver a tela do PC" (salvar neste arquivo ou em `docs/planos/celular-ver-tela-plano.md`), com as perguntas da seção 3 e os riscos (CPU, privacidade, Modo Jogo, monitor externo).
3. **Gustavo:** responder as perguntas e dar o ok. **Só depois** abrir sessão executora (regras no `CLAUDE.md` e em `.claude/agents/executor.md`).
4. Depois da junção: testes, `LOG.md`, `NOTCH2.md`, `docs/quadro.md`, commit e push.
5. Segue na fila, sem relação: "Celular › KDE Connect junto do notch" (só no Avell).

## 6. Referências
- `docs/planos/celular.md` (ponte, pareamento, `tailscale serve`, painel de todos os notes, controle), `notch2/CONTRATOS.md` §3.1 e §9, `docs/quadro.md`, `docs/ideias-para-depois.md`.
