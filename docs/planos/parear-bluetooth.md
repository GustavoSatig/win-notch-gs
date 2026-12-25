# Bluetooth › Parear aparelho novo

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Planejador, 11/12/2026. `PREVIEW_SLOT=71`, **M**. **Não mexe no `cs-bundle.ps1`.** **[V]** conferido; **[S]** suposição. Decidido pela recomendação.

## 1. Objetivo / fora
- Botão "Parear novo" na tela Bluetooth abre subtela no `BluetoothView`: procura por 30 s (clássico e LE), lista com tipo e sinal, "Parear" com PIN de confirmação. "Configurações" fica só como saída de emergência.
- **Fora:** esquecer aparelho; PIN digitado (`ProvidePin`: aviso manda às Configurações); Linux (`false`).

## 2. Arquivos
- **Novos:**
  - `host/winrt/bluetooth-pair.cs` (`Notch2.BtPair`, C# 5). Em subpasta de propósito: o `cs-bundle.test` só olha `host/*.cs` [V] e o `Add-Type` recusa referência a winmd [V].
    - `DeviceWatcher` de `AssociationEndpoint` com AQS de protocolo BT `{e0cbf06c-…}` ou BLE `{bb7bb05e-…}` e `System.Devices.Aep.IsPaired:=False`; pede `SignalStrength`, `Bluetooth.Cod.Major/Minor`, `Le.Appearance.Category`, `Le.IsConnectable` [S nos nomes].
    - `Pair(id)`: `Pairing.Custom.PairingRequested` com deferral; aceita `ConfirmOnly | ConfirmPinMatch | DisplayPin`; `ConfirmOnly` aceita sozinho (o clique já é a confirmação); `DisplayPin` aceita e mostra o PIN; `ConfirmPinMatch` espera a interface (30 s, sem resposta recusa). `Answer(bool)`, `Cancel()`. Avisa a janela pelo `Dispatcher`. Sem `AsTask`: `op.Completed = …`.
  - `host/bluetooth-pair.ps1`: compila sob demanda no primeiro `btScan` com `CSharpCodeProvider` (`GenerateInMemory`), referências `%WINDIR%\System32\WinMetadata\Windows.Devices.winmd` e `Windows.Foundation.winmd`, `<runtime>\System.Runtime.dll`, `System.Runtime.InteropServices.WindowsRuntime.dll`, `System.dll`, `System.Core.dll` e o WindowsBase (`[System.Windows.Threading.Dispatcher].Assembly.Location`). Testado [V]: compilou e rodou `FindAllAsync` (4 pareados) com o lambda do `PairingRequested`. Com `System.Runtime.WindowsRuntime.dll` pede o `Windows.winmd` inteiro (só no SDK) e não compila [V]. Pareou → `Start-BluetoothRead` [V]. `$win.Add_Closed` próprio.
  - `host/testes/parear-bluetooth.test.ps1`; `ui/src/lib/bluetooth-pair.ts`, `hooks/use-bluetooth-pair.ts`, `components/bluetooth-pair-view.tsx`; `ui/tools/scenes/parear-bluetooth.mjs`, `ui/tools/testes/parear-bluetooth.test.mjs`.
- **Blocos curtos:** `notch2.ps1` (dot-source depois de `bluetooth.ps1`; switch depois de `'btWatch', 'btLink'`); `modules.ps1` (depois da linha de `btWatch`: `btScan`, `btPair`, `btPairAnswer`, `btPairCancel` = `'acessorios'`); capacidade `btPair` depois de `bluetooth` nos 3 arquivos; `messages.ts` (depois de `bluetooth` e `btLink`); `bluetooth-view.tsx` (botão, subtela, "nenhum pareado" aponta para "Parear novo"); `CONTRATOS.md` §2.5 (depois do `btLink`) e §6.

## 3. Contratos
- U→H `btScan { on }`.
- H→U `btFound { scanning, devices:{ id, name, kind, le, signal|null }[] }` (`id` opaco `n1…`; sem nome fica de fora; até 30, pelo sinal; `kind` usa `BluetoothKind`).
- U→H `btPair { id }` (um por vez; a busca para durante).
- H→U `btPairState { id, stage:'pairing'|'confirmPin'|'showPin'|'paired'|'failed', pin|null, reason:'timeout'|'rejected'|'needsPin'|'notReady'|'failed'|null }`.
- U→H `btPairAnswer { id, accept }` (só em `confirmPin`), `btPairCancel`. Máximo 60 s.

## 4. Passos
1. `.cs`: puras (classe → tipo; resultado → motivo; AQS), watcher, pareamento.
2. `.ps1`: compilação sob demanda, validação dos ids, timers de 30 e 60 s.
3. Interface: lista; PIN grande com "Confere? Sim / Não"; mensagens por motivo.

## 5. Testes da executora
- Compila em `powershell.exe` separado depois dos tipos do host; puras; PowerShell com sessão falsa (id desconhecido ignorado; resposta fora de `confirmPin` ignorada; um por vez); busca real só leitura 10 s. **Nunca chamar `Pair`.** Host-lint; interface conforme o modo leve. Cena slot 71: buscando, lista, confirmar PIN, mostrar PIN, pareado, `needsPin`.

## 6. Roteiro real
Fone em pareamento → Parear → conecta; mouse BLE; teclado (mostrar PIN); celular (PIN igual → Sim); cancelar no meio; aparelho que pede PIN digitado → aviso.

## 7. Riscos
- Pareamento personalizado em app desktop sem pacote [S]. Aviso "Swift Pair" do Windows [S]. Nomes das propriedades AEP [S].
