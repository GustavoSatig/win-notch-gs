# Configurações rápidas › Botões que faltam

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Planejador, 11/12/2026, só leitura. `PREVIEW_SLOT=69`, **M**. **[V]** conferido; **[S]** suposição. Decidido pela recomendação. Testado no ThinkPad (só leitura): avião pelo `IRadioManager` criado pelo CLSID; hotspot pelo `NetworkOperatorTetheringManager` (capacidade, estado, clientes, SSID).

## 1. Objetivo / fora
- Fileira nova na aba Note, abaixo de Wi-Fi/Bluetooth/Modo Jogo: **Modo avião**; **Hotspot** (SSID, conectados, "Mostrar senha"); **Projetar** (Só esta tela, Duplicar, Estender, Só a segunda).
- Saem do menu "Windows" da aba Apps os itens `project`, `airplane`, `hotspot`. Win+P pelo teclado fica como saída de emergência.
- Já no notch [V]: Wi-Fi, Bluetooth, brilho, volume, energia, bateria, teclado.
- **Fora:** luz noturna; transmitir (Win+K) e proximidade (sem API); economia de energia (sem API pública [S]); localização (admin); acessibilidade/legenda (menu Windows); comandos no launcher.

## 2. Arquivos
- **Novos:**
  - `host/quick-settings.cs` (`Notch2.Quick`, C# 5): `Airplane.Get()/Set(bool)` por `IRadioManager` (CLSID `581333F6-28DB-41BE-BC7A-FF201F12F3F6`, IID `DB3AFBFB-08E6-46C6-AA70-BF9A34C30AB7`, pelo CLSID; `GetSystemRadioState` deu `enabled=1` [V]; avião = `SetSystemRadioState(0)`); `Display.Read()` (`QueryDisplayConfig(QDC_DATABASE_CURRENT)` = topologia, `QDC_ALL_PATHS` = telas); `Display.Apply(mode)` (`SetDisplayConfig(SDC_APPLY | SDC_TOPOLOGY_*)`, no lugar do `DisplaySwitch.exe`; structs próprias, sem mexer no `monitors.cs`).
  - `host/quick-settings.ps1`: hotspot pelo WinRT (`CreateFromConnectionProfile`, `StartTetheringAsync`/`Stop…` com Task acompanhada por timer, padrão do `bluetooth.ps1`); `quickWatch` lê a cada 3 s; executores trocáveis em `$script:QUICK_RUNNERS`; `$win.Add_Closed({ Stop-QuickSettings })` próprio.
  - `host/testes/config-rapidas.test.ps1`; `ui/src/lib/quick-settings.ts`, `hooks/use-quick-settings.ts`, `components/quick-toggles.tsx`; `ui/tools/scenes/config-rapidas.mjs`, `ui/tools/testes/config-rapidas.test.mjs`.
- **Blocos curtos (âncoras):** `notch2.ps1` (dot-source depois de `device.ps1`; no switch, linha depois de `'brightness', 'volume'…`); `cs-bundle.ps1` (`$CS_BUNDLE += 'quick-settings.cs'` depois de `$CS_BUNDLE_REFS +=`); capacidade `quickSettings` depois de `gameMode` em `capabilities.ps1`, `lib/capabilities.ts`, `linux/capabilities.js` (`false`); `messages.ts` (H→U depois de `controls`, U→H depois de `kbLayout`); `device-panel.tsx` (`<QuickToggles/>` no `ControlsCard`, entre os blocos e o `Segmented`); `windows-menu.tsx` (tirar 3 itens); `CONTRATOS.md` §2.5 e §6.

## 3. Contratos
- U→H `quickWatch { on }`.
- H→U `quick { airplane:{available,on}, hotspot:{available,on,busy,reason,ssid,clients,max}, display:{available,mode,busy} }`; `reason`: `'noInternet'|'policy'|'hardware'|'wifiOff'|'failed'|null`; `display.mode`: `'internal'|'clone'|'extend'|'external'|null`; `display.available` = 2+ telas.
- U→H `quickAction`: `{ action:'airplane', on }` | `{ action:'hotspot', on }` | `{ action:'display', mode }` (lista fixa no host).
- U→H `hotspotPassword` → H→U `hotspotPassword { value: string|null }`, só a pedido; senha nunca no log.

## 4. Passos
1. `.cs` e puras (topologia ↔ modo; capacidade/estado do tethering → `reason`).
2. `.ps1`: leitura, ações, Task do hotspot. Depois de projetar, o host reinicia sozinho (`DisplayKey`) [V].
3. Interface: fileira `h-7`; Projetar abre popover com 4 opções e marca a atual; desligado com "Só uma tela ligada"; "Aplicando…".
4. Capacidade, Linux, `CONTRATOS.md`.

## 5. Testes da executora
- C# em `powershell.exe` separado, tipos do host antes. `Airplane.Get`, `Display.Read` e leitura do hotspot de verdade (só leitura). **Nunca** `Set`, `Apply` nem `StartTethering`: executores falsos. Puras; host-lint; `*.test.ps1`. Interface conforme o modo leve do `executor.md`. Cena slot 69: avião on/off; hotspot com 2 clientes e senha; popover; uma tela só; Linux sem fileira.

## 6. Roteiro real
1. Avião liga/desliga; Wi-Fi e Bluetooth acompanham. 2. Hotspot: celular vê o SSID, conecta, clientes sobem; desligar. 3. Monitor externo: 4 modos (notch reinicia ~10 s). 4. Sem externo: Projetar desligado.

## 7. Riscos
- `SetSystemRadioState` sem admin [S]. AX201 compartilhando o próprio Wi-Fi pode dar `hardware` [S]. "Só a segunda" com monitor apagado: Win+P.
