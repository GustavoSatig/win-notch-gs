# Bandeja › Ícones do sistema

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Planejador, 11/12/2026. `PREVIEW_SLOT=70`, **M**. **[V]** conferido; **[S]** suposição. Decidido pela recomendação.

## 1. Objetivo / fora
- **Remover hardware com segurança:** seção "Unidades removíveis" no topo do `TrayGrid` (Apps › Bandeja e menu "^" do dock); ícone USB na fileira da bandeja do dock quando há unidade; botão "Ejetar".
- **Microfone e câmera em uso:** chip no notch fechado e no dock (`ClosedChips`), com os apps na dica. Sempre ligado (aviso de privacidade).
- **Fora:** localização em uso; chip de USB no Modo Notch (fica em Apps › Bandeja); unidade sem nenhum app na bandeja (raro).

## 2. Arquivos
- **Novos:**
  - `host/system-icons.cs` (`Notch2.SysIcons`): `Drives.List()` (volume → `IOCTL_STORAGE_GET_DEVICE_NUMBER` → disco por `SetupDi` + `GUID_DEVINTERFACE_DISK` → sobe por `CM_Get_Parent` até `CM_DEVCAP_REMOVABLE`; só USB/SD/MMC por `IOCTL_STORAGE_QUERY_PROPERTY`; sem admin [V], C: deu `bus=17` NVMe; letras do mesmo disco juntas); `Drives.EjectAsync(instanceId)` (`CM_Locate_DevNode` + `CM_Request_Device_Eject`, veto vira código); `DriveWatch` (`System.Threading.Timer` 2 s com `GetLogicalDrives`, chama a janela só quando muda); `ConsentWatch` (`RegNotifyChangeKeyValue` com subtree em `HKCU\…\CapabilityAccessManager\ConsentStore\microphone` e `\webcam`; em uso = `LastUsedTimeStop == 0` e `Start > 0` [V: 10 apps de microfone, 4 de câmera no ThinkPad]; `NonPackaged` `C:#…#app.exe` confere se o processo está aberto).
  - `host/system-icons.ps1`: `$win.Add_Loaded`/`Add_Closed` próprios; ejetor trocável `$script:DRIVE_EJECTOR`; nome do app por `FileDescription` ou nome do pacote; ícone por `Get-AppIconKey` [V].
  - `host/testes/icones-sistema.test.ps1`; `ui/src/lib/system-icons.ts`, `hooks/use-drives.ts`, `hooks/use-privacy.ts`, `components/drives-section.tsx`, `components/privacy-chip.tsx`; `ui/tools/scenes/icones-sistema.mjs`, `ui/tools/testes/icones-sistema.test.mjs`.
- **Blocos curtos:** `notch2.ps1` (dot-source depois de `tray.ps1`; switch depois de `trayWatch…`); `cs-bundle.ps1` (`'system-icons.cs'`); capacidades `drives` e `privacyUse` depois de `trayMenu` nos 3 arquivos (Linux `false`); `messages.ts` (depois de `tray` e de `trayKill`); `closed-pill.tsx` (`<PrivacyChip/>` primeiro); `tray-grid.tsx` (`<DrivesSection/>` no topo); `dock-bar.tsx` (ícone USB); `lib/tray.ts` (`trayMenuHeight(count, drives)` + teste); `notch.tsx` (2 linhas: `useDrives()` e altura, ~l. 483); `CONTRATOS.md` §2.7 e §6.

## 3. Contratos
- U→H `sysIcons` (pede estado).
- H→U `drives { items:{ id, label, letters, size|null, busy }[] }` (`id` opaco `d1…`; `label` "Kingston (E:)").
- H→U `privacy { mic:{name,icon|null}[], cam:{name,icon|null}[] }`; os dois só quando muda.
- U→H `driveEject { id }` → H→U `driveEjectResult { id, ok, reason:'inUse'|'failed'|null, label }`; a interface mostra "Pode remover" ou "Em uso por algum app" por 5 s.

## 4. Passos
1. `.cs` com puras (filtro de barramento, junção de letras, veto → motivo, ConsentStore → lista).
2. `.ps1`: vigias, mensagens, ejeção em Task com timer.
3. Interface: chip de microfone (âmbar) e câmera (verde), sem animação em loop; seção e ícone USB; altura do menu.

## 5. Testes da executora
- `Drives.List()` e ConsentStore de verdade (só leitura); puras com dados inventados; ejetor falso. **Nunca** `CM_Request_Device_Eject`, nada escrito no registro. Compilação depois dos tipos do host; `cs-bundle.test`, host-lint, todos os testes; interface conforme o modo leve. Cena slot 70: só microfone, microfone+câmera, Modo Dock; 2 unidades, "Ejetando…", "Em uso", "Pode remover"; "^" com altura certa.

## 6. Roteiro real
1. Pendrive: ícone USB e seção. 2. Arquivo aberto no Bloco de Notas → Ejetar → "Em uso"; fechar → "Pode remover". 3. Cartão SD. 4. Chamada no Discord/Gravador de Voz → chip de microfone com o app; Câmera → chip de câmera; somem em ~1 s.

## 7. Riscos
- Ejetar sem admin [S]. Nome do app nem sempre vem no veto. `Stop = 0` velho (conferência do processo). Vários `Add_Loaded`/`Add_Closed` por módulo é padrão novo [S].
