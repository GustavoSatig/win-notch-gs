# Energia › Limite de carga da Avell (plano)

> **Estado (25/12/2026): travado.** Vale sobre qualquer status abaixo. Espera a sonda de 5 minutos no Avell. Ver `docs/quadro.md`.

> Plano do planejador (21/12/2026, Opus, só leitura). Código de âncora: **LC** (LC0 = sonda, LC1 = parte 1, LC2 = parte 2). Para falar com o Gustavo: "Energia › Limite de carga da Avell (parte X de 2)".
> Base: main `167ca43`, v0.8.0. Só no Avell (`$HAS_AVELL`). Linux, ThinkPad, celular e API local ficam de fora.
> **Status:** esperando a sonda LC0 com o Gustavo (§4), que destrava as duas partes.

## 1. O que foi investigado (só leitura)

**[V]** = conferido no Avell; **[S]** = suposição a conferir.

- [V] O app é o `ControlCenter3` 5.24.49.7 (UWP). Ele não mexe no hardware sozinho: fala por MQTT (`Win32\M2Mqtt.Net.dll`) com os serviços do fabricante, que rodam como SYSTEM: `GCUBridge` (`C:\Program Files\OEM\Avell Custom\UniwillService\GCUBridge.exe`, automático) e `GCUService.exe` (`...\MyControlCenter\`, com `ACPIDriverDll.dll`).
- [V] O app tem a tela **"Modo de proteção da bateria"** com três opções (textos de `Strings_Json/pt-br.json`): "Modo de alta capacidade" (padrão), "Modo Balanceado" e "Modo Estacionário" ("Mais adequado para trabalhar com adaptador… Altamente recomendado para prolongar a vida útil da bateria"). Também tem "Calibração da bateria".
- [V] O estado fica em `HKLM\SOFTWARE\OEM\GamingCenter2\BatteryProtection2`: `HealthProtectionStatus` (DWORD) **= 0 hoje** e `TypeCAdaptorPriorityStatus = 0`. Usuários têm **só leitura**; Administradores e SISTEMA, controle total. O notch lê sem admin e não grava (quem aplica é o serviço).
- [S] Valores: 0 = alta capacidade, 1 = balanceado, 2 = estacionário. **A sonda LC0 confirma.**
- [S] Percentuais não documentados (um guia de revenda fala em 100% / ~95% / ~85%; o driver Linux da Uniwill chama Standard / Trickle / Long Life). **Não mostrar percentual na interface.**
- [S] Com o perfil limitado, o Windows pode mostrar "100%" ou "carregando" parado.
- [V] O WMI `root\WMI` tem a interface ACPI da Uniwill (`AcpiTest_MULong`, acesso ao EC). Nenhum método foi chamado. Escrever no EC por fora do serviço exige admin e briga com o app: **descartado**.
- [V] `GCUBridge` escuta em `0.0.0.0:13688` (fora do escopo; só registro).
- [V] `scripts/avell-modo.ps1` já dirige o app por UI Automation e clique. Para o limite, a confirmação vem do registro (melhor que o `avell-modo.txt`).
- [V] Encaixe no host: `Send-Controls` em `notch2/host/device.ps1` (~l. 318) monta `avell = @{ mode; busy }`; a troca roda por `Start-NoteScript` com `$script:avellProc`, e o fim do script chama `Send-Controls`.
- [V] Encaixe na interface: célula "Bateria" do cartão Sistema em `device-panel.tsx` (~l. 470); folhas por `PanelSheet` no `sheetHost` (só no PC).

## 2. Opções

| Opção | Como | Prós | Contras |
|---|---|---|---|
| **A. Ler o registro e trocar pelo app (UI Automation)** | Leitura em `HKLM\...\BatteryProtection2`; troca por script igual ao `avell-modo.ps1` | Sem admin; quem aplica é o serviço oficial; a leitura confirma a troca; reversível no app | O app abre uns segundos; depende dos nomes da tela |
| B. MQTT direto ao serviço | Falar com o broker local | Sem abrir o app | Protocolo não documentado, frágil, risco de comando errado |
| C. Escrever no EC pelo WMI | `SetULong` no registrador | Instantâneo | Admin; passa por cima do serviço; risco à bateria |
| D. Gravar o registro | `Set-ItemProperty` como admin | Simples | Admin e provavelmente não aplica nada |

**Recomendação: A.** Leitura na parte 1 (já útil sozinha); troca na parte 2, igual ao Modo Avell, depois da sonda.

## 3. Divisão

- **LC0 › Sonda** (orquestradora com o Gustavo, ~5 min): mapear os valores do registro e os elementos da tela de Bateria. Não muda nada no repo.
- **LC1 › parte 1 de 2 (P): ver o modo no notch.** A célula Bateria mostra o modo e abre a folha "Bateria" com o modo e "Abrir o app da Avell".
- **LC2 › parte 2 de 2 (P): trocar pelo notch.** A folha ganha as 3 opções, que acionam `scripts/avell-bateria.ps1`.
- As duas mexem em `host/device.ps1` e `device-panel.tsx`: **uma de cada vez**, LC1 antes.

Fora: celular, atalhos, launcher, Modo Jogo, Linux, calibração, percentuais, qualquer escrita em registro/WMI/EC, prioridade USB-C (`TypeCSupport = 0`).

## 4. LC0 › Sonda (orquestradora, com o Gustavo)

1. Ler o valor atual: `(Get-ItemProperty 'HKLM:\SOFTWARE\OEM\GamingCenter2\BatteryProtection2').HealthProtectionStatus`
2. O Gustavo abre o Avell Custom Control › Bateria e diz qual modo está marcado. Escolhe **Balanceado**: ler de novo. **Estacionário**: ler de novo. Volta para **Alta capacidade**: ler de novo. Anotar "modo → número".
3. Com o app na tela de Bateria e **sem clicar em nada**, gravar os elementos (só leitura; nada vai para o repo):
   ```powershell
   Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
   $AE=[System.Windows.Automation.AutomationElement]; $S=[System.Windows.Automation.TreeScope]; $T=[System.Windows.Automation.Condition]::TrueCondition
   $w = $AE::RootElement.FindAll($S::Children,$T) | ? { $_.Current.Name -match 'Gaming Center|Control ?Center|Avell' } | select -First 1
   $w.FindAll($S::Descendants,$T) | % { $st=''; $t=$null; $s2=$null
     if ($_.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern,[ref]$t)) { $st=" [toggle $($t.Current.ToggleState)]" }
     if ($_.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern,[ref]$s2)) { $st+=" [sel $($s2.Current.IsSelected)]" }
     '{0,-24} | {1} | {2}{3}' -f $_.Current.ControlType.ProgrammaticName.Replace('ControlType.',''), $_.Current.AutomationId, $_.Current.Name, $st } |
     Set-Content "$env:TEMP\avell-bateria-elementos.txt" -Encoding utf8
   ```
   Anotar: o item do menu lateral que leva à Bateria; os nomes dos 3 modos; se a escolha é RadioButton/SelectionItem ou "imagem + texto"; se o modo marcado aparece no dump.
4. O Gustavo deixa o modo que quiser (pergunta 1).
5. **Portão:** se o `HealthProtectionStatus` **não mudar** com as trocas, a parte 1 vira só o botão "Abrir o app da Avell" e a parte 2 fica suspensa. Se mudar, colar a tabela e os nomes aqui e seguir.

**Resultado da sonda:** _(preencher)_

## 5. Contratos

### Host → interface (`controls`, só no Avell)
```
avell: { mode, busy, charge }    // charge novo
charge: { mode: 'capacity' | 'balanced' | 'stationary' | null, raw: number | null } | null
```
- `charge = null`: chave/valor ausente ou leitura falhou; a interface esconde o limite.
- `mode = null` com `raw` numérico: fora da tabela; a interface mostra "Desconhecido".
- `busy` é um só para as duas automações da Avell (nunca rodam juntas).
- Fora do Avell: `avell: null`, inclusive no Linux.
- PS 5.1: `$chargeOut = $null` antes e só depois na tabela (o `host-lint` barra `$(if …)` em `@{}`).

### Interface → host (só na LC2)
`{ type: 'avellCharge', mode: 'capacity' | 'balanced' | 'stationary' }`
- Recusa calada (`return`) sem `$HAS_AVELL`, com `avellProc` ou `gameProc` rodando, `mode` fora da lista, `charge` ilegível ou modo igual ao atual.
- Aceito: `Start-NoteScript 'avell-bateria.ps1' @('-Modo', 'Capacity'|'Balanced'|'Stationary')` em `$script:avellProc`; depois `Send-Controls`.

### Tabela de valores
- Host: `$AVELL_CHARGE_MODES = @{ 0 = 'capacity'; 1 = 'balanced'; 2 = 'stationary' }` (**trocar pelos números da sonda**). O script da LC2 tem a mesma; um teste confere.

### Config e arquivos
Nada novo em config nem nos dados. Log do script em `avell.log` ("Avell: bateria Estacionário confirmado (raw 2)" / "não confirmou em 8 s").

## 6. LC1 › parte 1 de 2: ver o modo no notch

| Arquivo | Muda |
|---|---|
| `notch2/host/device.ps1` | `$AVELL_CHARGE_KEY`, `$AVELL_CHARGE_MODES`, `$script:AVELL_CHARGE_READER` (trocável nos testes), `Get-AvellCharge`, `charge` no `Send-Controls`; cabeçalho "Expõe" |
| `notch2/host/testes/limite-carga.test.ps1` (novo, BOM) | testes do host |
| `notch2/ui/src/lib/device.ts` | tipos `AvellCharge`/`AvellChargeMode`; `normalizeControls` sanea `avell.charge` |
| `notch2/ui/src/components/battery-sheet.tsx` (novo) | folha "Bateria" |
| `notch2/ui/src/components/device-panel.tsx` | `sheetHost` no `SystemCard`; célula Bateria vira botão só com `charge` e `sheetHost` |
| `notch2/ui/tools/testes/limite-carga.test.mjs` (novo) | normalização |
| `notch2/ui/tools/scenes/limite-carga.mjs` (novo, slot livre) | prévia |
| `notch2/CONTRATOS.md` | `controls.avell.charge` |

**Passos**
1. Leitura pela visão de 64 bits: `[Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine','Registry64').OpenSubKey('SOFTWARE\OEM\GamingCenter2\BatteryProtection2')`, `GetValue('HealthProtectionStatus')`, `Dispose`, tudo em `try`; devolve `[int]` ou `$null`. Nunca grava.
2. `Get-AvellCharge` converte pela tabela e devolve `@{ mode; raw }` ou `$null`. Só dentro do `Send-Controls` (sem timer novo).
3. `Send-Controls`: `$chargeOut = $null`; com `$HAS_AVELL`, `$chargeOut = Get-AvellCharge`; `avell = @{ mode; busy; charge = $chargeOut }`.
4. `normalizeControls`: objeto com `raw` inteiro de 0 a 255 → `{ mode (da lista ou null), raw }`; `{}`, texto ou ausente → `null`.
5. Célula Bateria: marquinha discreta (ex.: `ShieldCheck` 10 px) quando o modo não é `capacity`; `title` "Bateria: 80% · na tomada · proteção: Estacionário"; vira botão (`aria-label="Bateria: proteção da carga"`) que abre a folha; no modo de edição do layout e no celular continua como hoje.
6. Folha `BatterySheet`: nível e estado; "Proteção da bateria: <modo>"; uma linha por modo, sem percentual (ex.: Estacionário = "Para quem vive na tomada: a carga para antes de 100%."); aviso "Com a proteção ligada, o Windows pode mostrar a bateria cheia ou 'carregando' parada."; botão "Abrir o app da Avell" (`actions.launch('avell')`). `Esc` fecha. Claro e escuro legíveis.
7. `CONTRATOS.md`: campo novo do `controls` e linha da capacidade `avell`.

**Testes da executora**
- `limite-carga.test.ps1` com leitor falso: 0, 1, 2 → três modos; 99 → `mode $null`, `raw 99`; `$null` → `charge $null`; leitor que lança → `charge $null` sem derrubar; `$HAS_AVELL = $false` → `avell $null`; JSON com `charge: null` (nunca `{}`) e com o objeto.
- Parser e BOM, `host-lint`, e `controle`, `energia`, `modos`, `config-rapidas`, `celular-espelho`, `api`.
- Interface: build, lint, `tools/testes` e `test:phone`.
- Cena `limite-carga` (M e G, Padrão e Floresta, claro e escuro): cada modo, desconhecido, `charge` nulo, fora do Avell, folha abrindo e fechando no Esc, célula com 2 acessórios.

## 7. LC2 › parte 2 de 2: trocar pelo notch

| Arquivo | Muda |
|---|---|
| `scripts/avell-bateria.ps1` (novo, BOM) | `-Modo Capacity\|Balanced\|Stationary` e `-Listar` |
| `scripts/testes/avell-bateria.test.ps1` (novo) | testes do script |
| `notch2/host/device.ps1` | trata `avellCharge` |
| `notch2/host/testes/limite-carga.test.ps1` | casos da mensagem |
| `ui/src/contracts/messages.ts`, `hooks/use-device-actions.ts`, `components/battery-sheet.tsx` | interface (3 opções) |
| `ui/tools/scenes/limite-carga.mjs` | casos de troca |
| `notch2/CONTRATOS.md` | mensagem nova |

**Passos**
1. Script na estrutura do `avell-modo.ps1` (copiar os helpers): abre `shell:AppsFolder\ControlCenter3_h329z55cwnj8g!App`, acha a janela, navega até a Bateria pelo nome da sonda (funcionando vindo da Home, do Mode Selecting e da Bateria), escolhe o modo como a sonda mostrou, fecha o app.
2. Confirma pelo registro: espera até 8 s (de 500 em 500 ms) o número da tabela; loga "confirmado" ou "não confirmou"; código 0 ou 1.
3. `-Listar`: navega até a Bateria e grava o dump, sem escolher.
4. O `avell-modo.ps1` precisa continuar achando "Performance" quando o app abrir na Bateria; se o menu lateral não estiver em todas as telas, ajuste mínimo de navegação nele.
5. Host: `'avellCharge'` no `switch` do `device.ps1`, com as guardas do §5, reaproveitando `$script:avellProc`.
6. Interface: 3 opções (como o `ModeOption` do Modo Avell), a atual marcada; com `busy`, "Trocando…" e "O app da Avell abre rapidinho para trocar"; "Abrir o app da Avell" no rodapé.

**Testes da executora (sem abrir o app)**
- Script: parser e BOM; `ValidateSet`; tabela igual à do host (pela AST); confirmação com leitor falso (muda → 0; não muda em 8 s → 1), com a função isolada.
- Host com `Start-NoteScript` falso: válido → 1 chamada certa; inválido, igual ao atual, `avellProc`/`gameProc` rodando, `charge` nulo, sem Avell → nenhuma.
- Interface: build, lint, suíte, cena (clique manda `avellCharge`; `busy` desabilita; modo atual não manda nada).

## 8. Roteiro no notch real (orquestradora, no Avell, com o Gustavo)

**LC1:** notch reaberto com log limpo; célula Bateria com o `title` certo e a folha com o modo da sonda; trocar no app da Avell e reabrir a aba Note: a folha acompanha; no modo de edição a célula não abre a folha; celular sem erro.

**LC2:** escolher Balanceado na folha (app abre e fecha, `avell.log` "confirmado", registro certo, folha atualiza); repetir partindo de cada tela do app; trocar o Modo Avell depois e ver que ainda funciona; Modo Jogo durante uma troca é barrado; deixar no modo escolhido; em 1 ou 2 dias na tomada a porcentagem para antes de 100% (ou o Windows mostra cheia).

## 9. Riscos

- **Valores do registro não confirmados:** sonda antes; número fora da tabela vira "Desconhecido".
- **O app muda numa atualização:** leitura cai em `null` calada; o script loga "não achei" e fecha o app; a confirmação pelo registro evita dizer "trocado" à toa.
- **Duas automações abrindo o app juntas:** um só `avellProc` e guarda do `gameProc`.
- **Windows mostrando "cheia"/"carregando" parada:** aviso na folha.
- **A proteção não recupera os 66% de saúde**, só reduz o desgaste daqui para frente. A calibração (Fase 0 do `PLAN.md`) pede voltar para Alta capacidade antes; fica fora.
- **Clique por coordenada** (se a tela for "imagem + texto") mexe no cursor ~200 ms, como no Modo Avell.
- Nada exige admin, nada novo precisa de assinatura, nada é instalado. Desfazer = voltar os arquivos; o modo se troca no próprio app.

## 10. Perguntas para o Gustavo (com recomendação)

1. **Qual modo no dia a dia?** Recomendo **Estacionário** (vive na tomada; o próprio app recomenda).
2. **Fazer a parte 2 ou basta ver o modo e abrir o app?** Recomendo fazer: é pequena e usa o caminho do Modo Avell.
3. **Topa os ~5 min da sonda?** É o que destrava as duas partes.
4. (Fora desta fase) **Calibração única da bateria** da Fase 0 agora? Se sim, antes da proteção ficar ligada de vez.

Fontes: [Uniwill laptop extra features (kernel Linux)](https://kernel.org/doc/html/latest/admin-guide/laptops/uniwill-laptop.html), [Maximizing Your WootBook Battery Life (Wootware)](https://blog.wootware.co.za/maximizing-your-wootbook-battery-life-a-complete-guide).
