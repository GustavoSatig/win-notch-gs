# Ideias para depois (lista viva)

> Anotadas pelo Gustavo em 11/12/2026. Nada daqui começou: cada item só vira fase (`Hub - notch #N`) quando ele pedir. Este arquivo é onde as ideias soltas ficam registradas até lá.

## 1. Doc única e organizada (fazer no fim de tudo)
- Ter um TODO/backlog em doc dentro do repo, que receba também o que **já foi feito**, para virar documentação (e não só o que falta).
- Organizar a pasta `docs/`: hoje ela tem os planos por fase em `docs/planos/` e alguns documentos soltos na raiz (`refatoracao-modos-notch-dock.md`, `prompt-orquestrador-conta-ultra.md`), e o histórico está espalhado entre `LOG.md`, `NOTCH2.md`, `PLAN.md` e `CONTRATOS.md`.
- A ordem e o formato (índice, o que vai para "concluídos", o que continua vivo) ficam para combinar quando chegar a hora.

## 2. Notch junto com o KDE Connect e o OctoPrint
- **Ideia:** ligar o notch ao KDE Connect e mostrar algum dado do celular junto com os dados da impressora (OctoPrint), tudo no mesmo lugar. Quais dados exatamente ainda está em aberto.
- **Já existe:**
  - KDE Connect (Microsoft Store) e Tailscale instalados no Avell e pareados com o celular pelo IP do Tailscale (`PLAN.md` fase do celular; comandos remotos em `scripts/celular*.ps1`).
  - Impressora OctoPrint no notch (sessão #29), que depende da chave de API que só o Gustavo cria (`docs/planos/impressora-octoprint.md`).
- **Em aberto:**
  - Quais dados do celular entram (bateria, mídia, outros).
  - Se e como o notch fala com o KDE Connect no Windows (a viabilidade não foi investigada).
  - Notificação do celular é texto de conversa: só entraria com ele liberando, como a regra de privacidade das notificações do Windows.

## 3. App Android próprio para o notch (sonho)
- Um app no celular que fala com o notch pelo Tailscale, para controlar e ver o note (e a impressora) sem depender só do KDE Connect.
- **Cuidados que já valem:**
  - Qualquer porta nova no note abre só na interface do Tailscale, nunca no perfil Public (regra 4 do `CLAUDE.md`).
  - Chave ou token fica só com o Gustavo, fora do repositório e do log.
- Antes de qualquer plano: decidir se o KDE Connect cobre o que ele quer ou se vale um app novo.

## 4. Ferramentas de referência
- Seelen UI, Windhawk, Flow Launcher, phonebox e EarTrumpet: o que aproveitar, licença e o que fica fora em `docs/referencias-ferramentas.md` (11/12/2026).
