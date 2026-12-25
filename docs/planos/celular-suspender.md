# Celular › Alcançar o note com o Windows suspenso (3 partes)

> **Estado (25/12/2026): arquivado.** Vale sobre qualquer status abaixo. Não virou fase. Ver `docs/ideias-para-depois.md`.

> Plano do planejador (12/12/2026, só leitura, rodado em Sonnet por causa do limite da semana). **[medido]** = lido nesta máquina, sem admin. **[doc]** = Microsoft Learn ou Tailscale (link junto). **[S]** = suposição, a validar no teste.
> **Fora do escopo, por decisão do Gustavo (12/12):** hibernação, Wake-on-LAN, hardware extra (Raspberry, ESP32, roteador com WoL) e deixar o Tailscale sempre ligado no ThinkPad da firma (ali ele só liga de vez em quando, pela chave do notch: decidido em 16/12). Hibernado ou desligado, o celular não alcança o note: ver `celular-extras.md` §WL (parado).
> **Nada aqui começou.** Cada parte só roda quando o Gustavo pedir.
>
> **Decisões de 16/12/2026:** o **Wake-on-LAN está arquivado** (ver `celular-extras.md` §WL) e do "alcançar o suspenso" **fica só a parte 1** (o ajuste de plano de energia, sem código), se ele sentir falta; as partes 2 e 3 estão **arquivadas**. O conteúdo abaixo fica como histórico.
>
> **Decidido em 16/12 (pente-fino §9, item 9):** no ThinkPad da firma o Tailscale é só "de vez em quando, pela chave do notch" (como diz a `docs/retomada.md`); o que está fora do escopo é deixá-lo sempre ligado para alcançar o note suspenso.

| Parte | Nome para o Gustavo | Tamanho |
| :--- | :--- | :--- |
| 1 | Celular › Alcançar o note suspenso (parte 1 de 3): teste de viabilidade, sem código | P |
| 2 | Celular › Alcançar o note suspenso (parte 2 de 3): "Manter o note acordado" | M |
| 3 | Celular › Alcançar o note suspenso (parte 3 de 3): avisos no app | P a M |

## 1. Resposta direta

Suspenso de verdade (Modern Standby), o celular provavelmente **não** alcança o note. É inferência da documentação, não medida: o teste da parte 1 confirma ou derruba.

Caminho a alcançar: celular → Tailscale → `tailscale serve` (só tailnet, sem Funnel) → ponte Node em `127.0.0.1:47630` (processo do usuário, aberto pelo host do notch) → host.

- O Windows só registra "padrões de acordar" no Wi-Fi para o que serve ao próprio Windows (push de e-mail, notificações, apps em uso) [doc: https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/wi-fi-power-management-for-modern-standby-platforms]. Um pacote do Tailscale não está nessa lista [S].
- Remote Desktop e compartilhamento de arquivos só acordam o PC por cabo (Ethernet), não por Wi-Fi [doc: https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/modern-standby-wake-sources]. Este note usa Wi-Fi.
- Depois da fase DAM (Desktop Activity Moderator), o Windows **para** os apps de desktop e não os deixa rodar em nenhum momento da suspensão. Só serviços de terceiros rodam, limitados a 1 s de atividade a cada 30 s [doc: https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/prepare-software-for-modern-standby]. A ponte Node e o host do notch são processos de usuário: ficam congelados. O serviço do Tailscale (Running/Automatic [medido]) fica de pé e limitado, mas não tem quem responda do outro lado.
- A tomada ajuda só a manter o Wi-Fi associado: na bateria o Windows pode desligar a rede em standby [doc]. Não faz o pacote acordar a CPU.
- O Tailscale não documenta o comportamento em suspensão; a doc de exit node no Windows manda "prevent your device from sleeping" [doc: https://tailscale.com/docs/features/exit-nodes?tab=windows]. Um nó que dorme não atende.
- O Wi-Fi Intel AX201 não aparece em `powercfg /devicequery wake_programmable`; só a Realtek cabeada está armada [medido].

### O que muda o jogo

- [medido] No plano atual (Balanceado), **na tomada**, "Suspender após" = 0 (nunca) e "Desligar a tela após" = 0 (nunca). Na bateria são 3 min nos dois (reconferido pela orquestradora).
  - Na tomada o Windows não suspende sozinho. O que suspende é ação explícita: o menu Suspender do notch, o `pc.sleep` do celular, o botão de energia (= Suspender) ou fechar a tampa.
  - [medido pelo planejador, não reconferido] **Fechar a tampa = HIBERNAR**, na tomada e na bateria (índice 2). Hibernar nunca é alcançável.
  - [medido] Os logs mostram o hábito: todo dia o note é suspenso por volta de 00:30 por "Application API" (menu ou botão) e acorda de manhã (Power-Troubleshooter evento 1, fonte do despertar "Unknown", ou seja, tecla do Gustavo). É a única suspensão regular.
- [doc] Modern Standby é "tela apagada". Antes do DAM existe a fase NoCS, onde o Windows espera o timeout de suspensão e as power requests. Uma power request bloqueia a NoCS para sempre na tomada.
  - [S] Com a tela apagando na tomada e a suspensão em "nunca", o note fica em NoCS, acordado e alcançável, sem código nenhum. **Nunca foi testado:** hoje a tela também não apaga na tomada.
- `powercfg /requests` e `powercfg /sleepstudy` pedem admin (recusaram). Só o Gustavo roda, em terminal admin, **um comando por vez**, com a explicação de uma linha antes.

## 2. Opções (do mais simples ao mais pesado)

1. **Ajuste de plano, sem código.** Custo: 5 min. Risco: baixo.
   - Manter "Suspender na tomada = nunca" (já é assim).
   - Se quiser a tela apagada fora de casa: "Desligar a tela após" na tomada = por exemplo 10 min.
   - Tampa na tomada = "Não fazer nada" em vez de Hibernar. Risco: aquecer se fechar e esquecer na mochila.
   - Regra de uso: ao sair de casa, **Bloquear** (Win+L, ou `windows.lock` no celular), nunca Suspender.
   - [S] O Avell Custom Control (Office, Balance, Turbo) pode mexer no plano. Reler `powercfg /query` depois de trocar o modo.
2. **"Manter acordado" no notch** (código, parte 2). Custo: M. Risco: baixo a médio.
   - O host segura uma power request só enquanto: ajuste ligado + celular pareado + na tomada.
   - Usa `PowerCreateRequest` / `PowerSetRequest(PowerRequestSystemRequired)` via `Add-Type` (passa no SAC). Sem display request. Aparece em `powercfg /requests` com o texto "Notch: celular pareado".
   - Não ajuda contra Suspender explícito (menu, botão, tampa) [S, comportamento conhecido da API].
   - Só vale se o plano mudar (por exemplo suspender em 15 min na tomada) ou se algo resetar o plano. Hoje seria redundante.
   - Consumo: PC ativo com a tela apagada, i9-12900HX ocioso ≈ 10 a 20 W [S], ventoinha parada. Na bateria o pedido **não** é segurado (vale o padrão de 3 min).
3. **Aviso no app** (parte 3). Não faz o note acordar, só explica a ausência.
4. **Fora do escopo** (decisão do Gustavo): Wake-on-LAN, hibernação, hardware extra, Tailscale sempre ligado no ThinkPad (ali é só de vez em quando, decidido em 16/12).

## 3. Recomendação

1. Fazer a **parte 1** (teste, sem código) primeiro: prova "suspenso = inalcançável" e "tela apagada = alcançável".
2. Se o teste confirmar: ficar com a **opção 1** (plano) mais a **parte 3** (avisos). Resolve o caso real e sai barato.
3. A **parte 2** só entra se o Gustavo quiser suspensão por tempo na tomada, ou se o plano voltar a mudar sozinho.

---

## Parte 1 de 3 — Teste de viabilidade (P, sem código, com o Gustavo presente)

Matriz a preencher (cada célula: alcança sim ou não, tempo da resposta, observação):

- **A.** Tela apagada, suspensão "nunca", tomada, Wi-Fi.
- **B.** Suspender pelo menu do notch.
- **C.** Suspender pelo botão de energia.
- **D.** Tampa fechada (hibernar hoje). Só se o Gustavo topar hibernar uma vez; senão registrar "não testado".
- **E.** Suspensão por inatividade (tela apaga e depois suspende sozinho).
- **F.** (opcional) Mesma suspensão, mas com cabo de rede. Testa a frase da Microsoft de que o acesso remoto só funciona por Ethernet. Só se o cabo de casa existir.

Passos (quem executa é o Gustavo, avisado antes; o executor só roteiriza):

1. **Preparo, na tomada.** Em terminal admin, um comando por vez: `powercfg /requests` (base) e `powercfg /query SCHEME_CURRENT SUB_SLEEP`. Anotar que o Avell aparece "ok" no card do app.
2. Celular em **dados móveis**, Wi-Fi do celular desligado, Tailscale ligado.
3. **Célula A**, sem suspender: para a tela apagar sozinha, `powercfg /change monitor-timeout-ac 2` (avisado e reversível: voltar com `... 0`). Esperar a tela apagar. Em T+1, T+5 e T+15 min abrir o app e olhar o card (ok sim/não, tempo da resposta). Mandar uma ação inofensiva pelo app (leitura da aba Agora) e anotar: mostra se a ponte e o host atendem.
4. **Célula B:** Menu do notch › Suspender e anotar T0. Conferir no celular em T+1, T+5, T+15, T+30 e T+60 min (a de 60 é opcional): card ok ou não, tempo ou erro. Acordar pela tecla e anotar quantos segundos até o card voltar a "ok" (estimativa: Tailscale leva 10 a 30 s [S]).
5. **Célula E:** `powercfg /change standby-timeout-ac 2` e `monitor-timeout-ac 1`, só para o teste. Mesmo roteiro de marcas. Depois voltar os valores originais (standby 0 e monitor 0 na tomada).
6. Depois de acordar, em terminal admin: `powercfg /sleepstudy /output <pasta temporária>\ss.html` e abrir o arquivo. Olhar duração de cada sessão, % em DRIPS e atividade do Wi-Fi. No Event Viewer: Kernel-Power 506 e 507, Power-Troubleshooter 1 (fonte do despertar).
7. Anotar a matriz no `LOG.md` com data, os valores originais e como desfazer cada `powercfg`.
8. Se a **célula A** der "não alcança": a hipótese central (tela apagada = alcançável) cai. Parar e voltar ao Gustavo, sem código.
9. Reverter todos os `powercfg /change` ao fim.

## Parte 2 de 3 — "Manter o note acordado" (M; só se o Gustavo pedir depois da parte 1)

Ajuste `celular.manterAcordado` (padrão **desligado**) no config (chave em português) e `phone.keepAwake` na interface, no estilo dos outros ajustes de Celular.

**Contrato:** dentro de `phone.state` (host → interface) entra `keepAwake: 'on' | 'off' | 'battery'`. `battery` = ajuste ligado, mas na bateria o pedido está solto.

**Arquivos**
- Novos: `notch2/host/phone-awake.ps1` (lógica; carregado pelo `notch2.ps1` depois de `phone-inbox.ps1`), `notch2/host/phone-awake.cs` (P/Invoke de `PowerCreateRequest`, `PowerSetRequest`, `PowerClearRequest`; entra em `cs-bundle.ps1`), `notch2/host/testes/acordado.test.ps1`.
- Alterados: `notch2/host/phone.ps1` (o `Update-Phone` de 5 s chama `Update-PhoneAwake`), `notch2/host/settings-extra.ps1`, `notch2/ui/src/lib/settings.ts`, `notch2/ui/src/components/settings-phone.tsx`, `notch2/CONTRATOS.md` (§2.11 e §9).

**Passos**
1. `phone-awake.cs`: C# 5 (sem `?.`, `$""`, `out var`). Uma classe com `Acquire(string reason)` e `Release()`, que segura o `HANDLE` da request, idempotente. Testar carregando antes os tipos do host (lição do projeto).
2. `phone-awake.ps1`: `Test-PhoneAwakeWanted` = ajuste ligado **e** celular pareado (≥ 1 aparelho no estado da ponte) **e** `SystemInformation.PowerStatus.PowerLineStatus` = Online. Pega e solta a request conforme isso muda; ao fechar o host (`Stop-Phone`), solta. Sem timer novo: só o de 5 s existente.
3. **Ao voltar da suspensão:** o host hoje não escuta eventos de energia. Ligar `Microsoft.Win32.SystemEvents.PowerModeChanged` (Resume) e chamar `Update-Phone -Force`, para a ponte e o `tailscale serve` serem conferidos logo. O host já reinicia quando as telas mudam (`DisplayKey`): conferir que acordar não dispara reinício duplo.
4. UI: interruptor "Manter o note acordado enquanto o celular está pareado e na tomada" em Ajustes › Celular. Dica: "só impede a suspensão por tempo; Suspender no menu, no botão e fechar a tampa continuam funcionando."
5. Linhas no `LOG.md`, `NOTCH2.md` e `CONTRATOS.md`.

**Testes:** valor ausente ou inválido = desligado; teste do host com função de energia falsa (tomada sim/não, celular pareado sim/não): `Acquire` e `Release` nos momentos certos e uma vez só; uma execução real de `Acquire` seguida de `Release` na máquina de teste é segura (não suspende nada); build da UI, `host-lint`, testes existentes de Celular; `Get-AuthenticodeSignature` para qualquer DLL nova (nenhuma prevista).

**Riscos:** [S] `PowerRequestSystemRequired` pode não segurar a NoCS no Modern Standby como o `PowerRequestExecutionRequired`: a parte 1 mede sem request; na parte 2, medir com `powercfg /requests` (admin, pelo Gustavo) e testar as duas. `PowerLineStatus` pode demorar a mudar ao tirar da tomada (reavaliar a cada 5 s). Calor com a tampa fechada: por isso o padrão é desligado.

## Parte 3 de 3 — Avisos no app (P a M; independe do teste)

1. **Texto do card quando o note não responde.** Hoje: "Fora de alcance (desligado ou sem Tailscale)" (`CARD_TEXT.network` em `phone-logic.ts`) e, com histórico, "Fora de alcance · visto há 2 h: notch aberto, 1 esperando" (`unreachableCardText` em `panel-seen.ts`). Novo: "Fora de alcance: pode estar suspenso, desligado ou sem rede." O app não distingue os três por fora (a rede some do mesmo jeito): dizer isso, sem inventar um motivo exato.
2. **`pc.sleep` pelo celular.** Hoje manda a contagem de 15 s do host e suspende, sem avisar que depois não há como voltar pelo celular. Acrescentar na confirmação: "Depois de suspender, o celular não acorda o note. Para voltar, use o teclado ou o botão do PC." Gravar `sleepAt` (ms) no estado visto daquele note; com ele fora de alcance, o card mostra "Suspenso por você às 23:50".
3. **Arquivos:** `notch2/ui/src/phone/phone-logic.ts` (texto), `notch2/ui/src/phone/panel-seen.ts` (campo opcional `sleepAt`; o `parseSeen` só aceita campos conhecidos, então entra ali e nos testes), `notch2/ui/src/phone/panel-app.tsx` (gravar ao confirmar o pedido de suspender), `notch2/ui/src/phone/control-logic.ts` e a tela de controle (a confirmação de `pc.sleep`).
4. **Testes:** `sleepAt` ausente, válido, inválido e removido junto com o note (testes de `panel-seen` já existentes); cena de prévia do card fora de alcance com e sem `sleepAt`.
5. Sem mudança na ponte nem em contratos de rede: tudo no aparelho (`localStorage`), só números e horários, nenhum texto de sessão.

## Perguntas para o Gustavo (ainda sem resposta)

1. Quando sai de casa, o note fica na tomada com a tela ligada ou apagada? Quer a tela apagando (ex.: 10 min na tomada)? Hoje ela nunca apaga na tomada.
2. Fechar a tampa hoje hiberna. Quer mudar para "não fazer nada" na tomada? Cuidado com calor se esquecer fechado na mochila.
3. Quer fazer a parte 1 (teste de ~1 h, com você presente e terminal admin)? Se o resultado for "tela apagada alcança", para ali (opção 1 + parte 3).
4. A parte 2 só faz sentido se você quiser que o note suspenda sozinho por tempo na tomada. Quer? Se não, nem planejamos mais.
5. Quer o aviso de `pc.sleep` e o texto "pode estar suspenso" já agora (parte 3), independente do teste?
6. Você troca de modo no Avell Custom Control (Office, Balance, Turbo) no dia a dia? Se sim, vale ler o plano antes e depois da troca, para ver se ele mexe nos tempos.

## Fontes

- https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/prepare-software-for-modern-standby
- https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/modern-standby-wake-sources
- https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/wi-fi-power-management-for-modern-standby-platforms
- https://tailscale.com/docs/features/exit-nodes?tab=windows
- https://tailscale.com/docs/how-to/run-unattended
