# Som e brilho › Aviso próprio das teclas

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). `PREVIEW_SLOT=64`, **M** (C# ~200, host ~80, interface ~150, testes ~250). **Começa por go/no-go.** Mexe em `cs-bundle.ps1`, `notch2.ps1`, `capabilities.ps1`, `messages.ts`, `notch.tsx`: roda **depois da Bandeja**. Perguntas respondidas pela recomendação. **[V]** conferido; **[S]** suposição.

## 0. Viabilidade
- Esconder o OSD do Windows 11: o HideVolumeOSD procura `NativeHWNDHost`/`DirectUIHWND` (OSD do Win10). No 11 (22H2+) não há técnica pública confiável [S]. O FluentFlyout não esconde o nativo, só detecta as teclas (`RegisterShellHookWindow` + `HSHELL_APPCOMMAND`) [V].
- **Caminho: impedir que o OSD apareça.** Gancho `WH_KEYBOARD_LL` (o host já tem um, `winkey.cs` [V]) **engole** `VK_VOLUME_UP/DOWN/MUTE` (0xAF/0xAE/0xAD) e o próprio C# muda o volume pelo Core Audio (`VolumeStepUp/Down`, mesmo passo do Windows; `SetMute`). Mudança pelo Core Audio não abre o OSD [S, o EarTrumpet faz assim]. Sem injeção, sem tocar em janela do shell.
- **Brilho fica fora:** a tecla costuma ir pelo firmware/ACPI e não passa pelo gancho [S]; esconder exigiria mexer em janela do shell (no-go).

## 1. Objetivo / fora
- Volume e mudo pelas teclas mostram a barra do notch (ícone, % e barra, 1,5 s): no Modo Notch, no notch fechado; no Modo Dock, acima do dock.
- **Fora:** brilho; botões de fone Bluetooth (APPCOMMAND OEM); tecla de microfone; teclas de mídia; Linux (capacidade falsa).

## 2. Passo 0: go/no-go (executora, ~20 min, script no scratchpad)
1. `powershell.exe` separado, timeout de 30 s, `Unhook` no `finally`. Guardar volume e mudo no começo e restaurar no fim.
2. **A:** sem gancho, `SendInput` de `VK_VOLUME_UP` e depois `DOWN`; print **24 bits** da faixa de baixo no centro 400 ms antes/depois + diff de pixels: o OSD aparece. Anotar janelas de topo novas (classe e processo).
3. **B:** gancho engolindo + C# `VolumeStepUp`: volume muda 1 passo, diff ~0, sem OSD.
4. **C:** `SetMasterVolumeLevelScalar` direto: sem OSD.
- **GO:** A mostra, B e C não. **NO-GO:** parar e avisar a orquestradora (a fase é abandonada: dois avisos na tela piorariam).

## 3. Arquivos
- **Novos:** `host/osd-keys.cs` (`Notch2.KeyOsd`), `host/osd-keys.ps1`, `host/testes/aviso-teclas.test.ps1`, `ui/src/components/key-osd.tsx`, `ui/tools/scenes/aviso-teclas.mjs`, teste da interface.
- **Alterados:** host `cs-bundle.ps1`, `notch2.ps1` (dot-source e `Sync-KeyOsd` junto do `Sync-WinKey`, l. 172 [V]), `capabilities.ps1`, mapeamento de config (`settings-extra.ps1`); interface `contracts/messages.ts`, `lib/capabilities.ts`, `lib/settings.ts`, `notch.tsx`, página de Som dos Ajustes; `linux/capabilities.js`; `CONTRATOS.md`.

## 4. Contratos
- H→U `keyOsd { kind: 'volume' | 'mute', value: number /*0-100*/, muted: boolean }`.
- Capacidade `keyOsd` (gancho instalado); Linux `false`.
- Config `notch.som.avisoDasTeclas` ↔ `sound.keyOsd`, padrão `true`; Ajustes › Som "Aviso do notch nas teclas de volume".
- Pausa (teclas voltam ao Windows): Modo Jogo, tela cheia, anti-cheat rodando (`Test-WinKeyAnticheat` [V]), config desligada.

## 5. Passos
1. `osd-keys.cs` (C# 5): `Decider` puro (vk, up, injected → Swallow/Action; não engole o próprio `SELF_MAGIC`); `Hook` em thread própria no padrão do `winkey.cs` (callback só enfileira); `Worker` com fila única, Core Audio criado **pelo CLSID**, interface própria até `VolumeStepDown`; depois do passo, `dispatcher.BeginInvoke(onOsd, valor, mudo)`. Se o Core Audio falhar, reinjetar a tecla com `SELF_MAGIC`. Volume não depende do PowerShell.
2. `osd-keys.ps1`: `Sync-KeyOsd`, `Receive-KeyOsd` → `Send-ToUi keyOsd` e `Send-Controls`, vigia que reinstala o gancho (como o `winKeyWatch`).
3. `key-osd.tsx` (some em 1,5 s, anima só enquanto aparece, sem loop) no `notch.tsx` com `reportBounds` cobrindo a barra.
4. Ajustes, capacidade, `CONTRATOS.md`.

## 6. Testes da executora
- `aviso-teclas.test.ps1` (tipos do host carregados antes): `Decider` (teclas, repetição, `SELF_MAGIC`, pausa); `Worker` com volume falso (passo, mudo, falha → reinjeção).
- Repetir o passo 0 B com o código da fase. Todos os `*.test.ps1`, `host-lint`, parser; interface build, lint, testes. Preview slot 64, cena `aviso-teclas`: 40%, mudo, Modo Notch e Dock, temas Padrão e Floresta.

## 7. Roteiro no notch real
1. Teclas de volume e mudo: só a barra do notch, volume de 2 em 2, sem OSD do Windows.
2. Segurar a tecla: repetição suave.
3. Modo Jogo (`modo-jogo.ativo`): o OSD do Windows volta.
4. Fone BT / HDMI sem volume: as teclas ainda funcionam.
5. Matar o host: as teclas voltam ao Windows.

## 8. Riscos
- Fn do Avell pode passar pelo Avell Control Center e não chegar como VK [S] (NO-GO só no Avell).
- O Windows remove gancho lento sem avisar (vigia).
- Anti-cheat: o gancho pausa como o da tecla Win.

## 9. Decisões (pela recomendação)
1. Brilho: não fazer.
2. NO-GO: desistir (não mostrar dois avisos).
