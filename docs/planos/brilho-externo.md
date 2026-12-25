# Tela › Brilho do monitor externo (DDC/CI)

> **Estado (25/12/2026): parcial.** Vale sobre qualquer status abaixo. Só a sonda (parte 1 de 3) está feita; as partes 2 e 3 esperam o teste no Avell. Ver `docs/quadro.md`.

> Plano do planejador (21/12/2026, Opus, só leitura). 3 partes: **viabilidade (BX1) → Windows (BX2) → Linux (BX3)**. Base: main `167ca43`, v0.8.0. Tamanho: BX1 P, BX2 M, BX3 P/M.
> **[V]** conferido no código ou nos docs do repo · **[S]** suposição ou conhecimento geral, que a sonda da BX1 confirma ou derruba.
> **Status:** a BX1 (sonda só de leitura) pode rodar já; a BX2 só depois de o AOC passar na sonda (com o `-TestarEscrita` rodado pelo Gustavo).

## 1. Objetivo e o que fica de fora

**Objetivo:** o slider de Brilho da aba Note passa a agir no monitor em que o notch está (no Avell, quase sempre o AOC). Uma tela "Brilho das telas" mostra um slider por tela. A tela do note continua pelo WMI; os monitores externos usam DDC/CI (VCP 0x10, "Luminance").

**Fora:** contraste, volume, entrada, modo de cor e qualquer VCP além do 0x10; escurecer por software em monitor sem DDC; "todas juntas"; teclas Fn e OSD do brilho; slider por tela no celular (continua um slider só, que segue a tela do notch); Linux até o Gustavo pedir a BX3.

## 2. Fatos

**Hoje**
- [V] `notch2/host/device.ps1:171-181`: `Get-Brightness` lê `WmiMonitorBrightness` (primeira instância = painel interno) e `Set-Brightness` chama `WmiSetBrightness` **na thread da janela** (~150 ms). Não há DDC em lugar nenhum.
- [V] O brilho entra na leitura lenta (a cada 6 s, só com `deviceWatch`); `deviceSoon` relê 700 ms depois de uma ação.
- [V] Mensagens: `controls.brightness` (0–100 ou `null`) H→U; `{ type:'brightness', value }` U→H, roteado em `notch2.ps1:347` para `Invoke-DeviceAction`. Interface em `device-panel.tsx:231-232`, `use-device-actions.ts:10`, `messages.ts:200`, `lib/device.ts:11` e `normalizeControls` (`lib/device.ts:90`).
- [V] `components/slider.tsx`: arrastando, no máximo um valor a cada 120 ms; depois de soltar, segura o valor local 1,5 s.
- [V] O cartão de controles não tem altura sobrando (`device-panel.tsx:225`). O volume já usa "slider + botão ›" que abre a tela Som (`note-tab.tsx:97,110`).

**Telas**
- [V] `monitors.cs` dá `Handle` (HMONITOR), `Key` estável, `Name` (EDID) e `Internal` por tela; `monitors.ps1` guarda `$script:monitors` e `$script:monitor` e manda `screens` (`use-screens.ts`).
- [V] Quando as telas mudam o host reinicia (`StateWatch.DisplayKey`): os HMONITOR valem a vida do processo.
- [V] Note a 150 %, AOC a 100 %. O 1280x1024 do log é a resolução do CS2, não necessariamente a do AOC. **O modelo do AOC não está registrado.**

**Regras do host**
- [V] Trabalho de fundo no C# no padrão do `gpu.cs` (`Start`/`Take`/`Busy`/`Wait`); o PowerShell só consulta num timer; **nunca** callback do C# para scriptblock.
- [V] `.cs` novo entra no `$CS_BUNDLE` com a guarda `if ($script:csBundled -notcontains 'x.cs')`; o `cs-bundle.test.ps1` confere. C# 5.
- [V] Capacidade ausente vale "sim": o Linux manda `false` para o que não tem (`linux/capabilities.js`).
- [V] O espelho do celular passa `controls` quase inteiro (`phone/mirror.js:105`); o relay aceita `brightness` com `value` 0–100 e descarta campos desconhecidos (`relay.js:43`, `phone-mirror.ps1:230`); em Modo Jogo é recusado.
- [V] Linux: `linux/brightness.js` só conhece `/sys/class/backlight`.

**DDC/CI e dxva2**
- [S] A API fica no `dxva2.dll` do System32 (Microsoft); P/Invoke por `Add-Type` passa no SAC. A sonda confere a assinatura.
- [S] Tempos: `GetVCPFeatureAndVCPFeatureReply` ~40–60 ms (monitor que não responde: 100 ms a 1 s+ até falhar); `SetVCPFeature` ~50 ms, com ≥50 ms entre comandos; string de capacidades 1–3 s; a API "alta" (`GetMonitorBrightness`) também lê as capacidades.
- [S] O painel interno (eDP) não responde DDC: usa sempre o WMI, pelo `Internal`.
- [S] O AOC pode ter "DDC/CI" desligável no menu; modos Eco/DCR travam o brilho.
- [S] Alguns monitores gravam o 0x10 na EEPROM a cada comando: juntar e espaçar.
- [S] A saída HDMI do Uniwill provavelmente vai na RTX; adaptador USB/DisplayLink e alguns hubs não passam DDC.

## 3. Decisões

1. **API baixa (VCP 0x10)**, não a `GetMonitorBrightness`; capacidades só na sonda.
2. **Todo DDC numa thread de fundo** no C# (`ddc.cs`): fila única, uma operação por vez; o PowerShell só lê o `Snapshot` num timer.
3. **Juntar as gravações:** só o último valor por tela, no mínimo 250 ms entre gravações; o valor final sempre sai.
4. **Atualização otimista**, confirmada pela releitura.
5. **Não suportado:** sem monitor físico ou 3 falhas seguidas → `unsupported`, sem nova tentativa até o host reiniciar ou a tela "Brilho das telas" abrir de novo.
6. **Alvo do slider principal = a tela do notch**; se ela é externa e `unsupported`, cai para a tela do note; sem nenhuma, `null` (slider desligado).
7. **Interface:** slider principal no lugar, com botão **›** (como o do volume, sem ganhar altura) que abre "Brilho das telas". O › só aparece com a capacidade `screenBrightness`, 2 telas ou mais e fora do celular. Com 2+ telas o rótulo vira "Brilho · <nome>".
8. **Leitura do DDC só com vigia:** a leitura lenta do `deviceWatch` pede a tela-alvo externa; a tela "Brilho das telas" liga `brightnessWatch` (todas as externas). Fechado ou tela cheia: nada.
9. **Teste sem monitor real:** `FakeBackend` no `ddc.cs` e leitor/gravador do WMI trocáveis no `.ps1`.

## 4. Divisão em partes

| Parte | Nome para o Gustavo | Tamanho | Mexe em | Depende de |
| :--- | :--- | :--- | :--- | :--- |
| BX1 | Tela › Brilho do monitor externo (parte 1 de 3: teste do monitor) | P | só `scripts/ddc-sonda.ps1` (novo) | nada |
| BX2 | Tela › Brilho do monitor externo (parte 2 de 3: Windows) | M | host + interface + contrato + Linux (só a capacidade `false`) | BX1 passou no AOC |
| BX3 | Tela › Brilho do monitor externo (parte 3 de 3: Linux) | P/M | `notch2/linux/*` | BX2 juntada **e** o Gustavo pedir |

Nada em paralelo: a BX2 toca o host e a BX3 depende do contrato da BX2. A BX2 é uma sessão só (recomendado).

## 5. BX1: teste do monitor (só leitura)

**Arquivo:** `scripts/ddc-sonda.ps1` (novo, BOM UTF-8).

**O que faz**
1. Para se não for o PowerShell 5.1.
2. `Get-AuthenticodeSignature "$env:SystemRoot\System32\dxva2.dll"`: status e assinante.
3. `Add-Type` (C# 5) com as chamadas abaixo; carrega `notch2\host\monitors.cs` só para nome, `Key` e `Internal` (`[Notch2.Monitors.Displays]::List()`, processo separado).
4. Por tela: `GetNumberOfPhysicalMonitorsFromHMONITOR`, `GetPhysicalMonitorsFromHMONITOR`, a descrição, e então:
   - 5 leituras cronometradas de `GetVCPFeatureAndVCPFeatureReply(0x10)` (mín/méd/máx em ms; atual e máximo; `GetLastWin32Error` na falha);
   - 1 leitura igual **numa thread de fundo** (`Task.Factory.StartNew(...).Wait(5000)`);
   - `GetMonitorCapabilities` (cronometrado; bit `MC_CAPS_BRIGHTNESS = 0x2`);
   - `GetCapabilitiesStringLength` + `CapabilitiesRequestAndCapabilitiesReply` (cronometrado; imprime só `model(...)` e se o `vcp(...)` tem `10`);
   - `DestroyPhysicalMonitors` no fim. A interna também é testada, só para registrar que não responde.
5. Resumo no console e em `%TEMP%\ddc-sonda.txt`, sem nada pessoal.
6. Veredito por tela: **OK** (0x10 lido, máximo > 0, média < 150 ms, leitura de fundo OK), **LENTO** (média ≥ 150 ms), **SEM DDC**.
7. **Opcional `-TestarEscrita`** (só o Gustavo, no terminal dele): avisa ("o AOC vai escurecer 10 pontos por 2 s e voltar"), pede `S/N`, grava atual−10 (ou +10 se < 10), espera 2 s, grava o original e relê. Só em tela OK, nunca na interna. **Sem o switch, não existe caminho que chame `SetVCPFeature`.**

**Declarações**
```csharp
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public struct PHYSICAL_MONITOR { public IntPtr hPhysicalMonitor; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szPhysicalMonitorDescription; }
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint count);
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint count, [Out] PHYSICAL_MONITOR[] monitors);
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool DestroyPhysicalMonitors(uint count, PHYSICAL_MONITOR[] monitors);
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr hMonitor, byte code, out uint type, out uint current, out uint max);
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool SetVCPFeature(IntPtr hMonitor, byte code, uint value);   // só no -TestarEscrita
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetMonitorCapabilities(IntPtr hMonitor, out uint caps, out uint colorTemps);
[DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetCapabilitiesStringLength(IntPtr hMonitor, out uint length);
[DllImport("dxva2.dll", SetLastError = true, CharSet = CharSet.Ansi)] public static extern bool CapabilitiesRequestAndCapabilitiesReply(IntPtr hMonitor, StringBuilder caps, uint length);
```

**Testes da executora:** parser e BOM; grep: `SetVCPFeature` só na declaração e no bloco `-TestarEscrita`; rodar a sonda **sem** `-TestarEscrita` (só lê).

**Roteiro com o Gustavo:** (1) conferir o DDC/CI ligado no menu do AOC; (2) a orquestradora roda a sonda sem o switch no Avell e mostra o resultado; (3) o Gustavo roda `powershell -ExecutionPolicy Bypass -File .\scripts\ddc-sonda.ps1 -TestarEscrita` e diz se o AOC escureceu e voltou.

**Para seguir à BX2:** AOC OK, leitura de fundo OK e escrita confirmada. **Se falhar:** ligar o DDC/CI e o modo de imagem "Padrão"; testar outra porta; se continuar SEM DDC, a frente para aqui (escurecer por software seria outra fase).

## 6. Contratos (para o `CONTRATOS.md` §2.5 na BX2)

**`controls` (H→U), campo novo**
```ts
brightness: number | null            // agora = brilho da tela-alvo (decisão 6)
brightnessTarget: { key: string; name: string; internal: boolean } | null   // tela do slider principal; null = nenhuma
```
- No host, `brightnessTarget` começa em `$null` (lição do `{}`). `normalizeControls` aceita só com `key` e `name` textos.

**`brightness` (U→H), campo opcional novo**
```ts
{ type: 'brightness'; value: number; screen?: string }   // screen = key de `screens`; sem screen = tela-alvo
```
- `value` numérico → inteiro 0–100; `screen` tem que ser `key` de `$script:monitors`, senão ignora e loga `Brilho: tela desconhecida`. Celular e relay não mudam.

**`brightnessWatch` (U→H), novo:** `{ type:'brightnessWatch'; on: boolean }`, mandado ao abrir/fechar "Brilho das telas" (contagem como o `quickWatch`). Com `on`, lê todas as externas (nova tentativa nas `unsupported`) e manda `brightnessScreens` na hora e a cada mudança. Zerado no `ready`.

**`brightnessScreens` (H→U), novo**
```ts
{ type: 'brightnessScreens'; screens: { key: string; name: string; internal: boolean; current: boolean; value: number | null; state: 'ok' | 'reading' | 'unsupported' }[] }
```
- `current` = tela do notch; `name` = rótulo do `Get-MonitorLabel`; `value` `null` em `reading`/`unsupported`; só com `brightnessWatch` ligado.

**Capacidade nova `screenBrightness`:** Windows `true` quando `Notch2.Ddc.Brightness` compilou; Linux `false` (até a BX3); `remote.ts` `'off'`.

**Espelho:** `mirror.js` (e `remote.ts`) põe `brightnessTarget` no `drop` (a `key` é ID de hardware e fica no PC); `brightnessWatch` é `drop`; `brightnessScreens` fora do `MIRROR_TYPES`.

**Config:** nada novo.

## 7. BX2: Windows

**Novos:** `notch2/host/ddc.cs` (`Notch2.Ddc`), `notch2/host/brightness.ps1` (o WMI sai do `device.ps1`), `notch2/host/testes/brilho.test.ps1`, `ui/src/components/brightness-view.tsx`, `ui/src/lib/brightness.ts`, `ui/tools/testes/brilho-telas.test.mjs`, `ui/tools/scenes/brilho-telas.mjs`.

**Alterados:** `host/device.ps1` (sai `Get-/Set-Brightness`; `Send-Controls` usa `Get-BrightnessOut`; `Invoke-DeviceAction 'brightness'` chama `Set-ScreenBrightness`; cabeçalho), `host/cs-bundle.ps1` (`ddc.cs`), `host/notch2.ps1` (dot-source do `brightness.ps1` depois do `device.ps1`; `brightnessWatch`; zerar no `ready`), `host/capabilities.ps1`, `CONTRATOS.md`, interface (`contracts/messages.ts`, `lib/device.ts`, `lib/capabilities.ts`, `lib/remote.ts`, `hooks/use-device-actions.ts` com `brightness(value, screen?)`, `components/device-panel.tsx`, `components/note-tab.tsx` com `NoteView` `'brightness'`), `phone/mirror.js`, `linux/capabilities.js` (`screenBrightness: false`), testes de listas se quebrarem.

**`ddc.cs` (C# 5)**
```csharp
public interface IDdcBackend {
    IntPtr[] Open(long hmonitor);                                   // monitores físicos da tela (vazio = sem DDC)
    bool Read(IntPtr physical, out int current, out int max);       // VCP 0x10
    bool Write(IntPtr physical, int value);                         // VCP 0x10
    void Close(IntPtr[] physicals);
}
public class RealBackend : IDdcBackend { /* dxva2, declarações da §5 */ }
public class FakeBackend : IDdcBackend {   // só testes
    public FakeBackend(int delayMs);
    public void Add(long hmonitor, bool supported, int current, int max);
    public List<int> Writes; public int Reads;
}
public class ScreenState { public string Key; public int Percent = -1; public int Max; public string State; /* ok|reading|unsupported */ public int Failures; public long LastMs; }
public static class Brightness {
    public static IDdcBackend Backend;            // padrão RealBackend; trocar só antes da 1ª chamada (ou depois de Reset)
    public static int WriteGapMs = 250, FailLimit = 3;
    public static void RequestRead(string key, long hmonitor, bool retry);
    public static void RequestWrite(string key, long hmonitor, int percent); // fica só o último por tela
    public static ScreenState[] Snapshot();
    public static bool Pending { get; }
    public static long Version { get; }
    public static void Reset();
}
```
- Uma `Thread` de fundo (`IsBackground`) sob demanda + `AutoResetEvent`; handles abertos uma vez por `key`+`hmonitor`; primeiro físico da tela.
- `pct = round(cur*100/max)`; gravado = `round(pct*max/100)`; `max <= 0` = falha.
- Nunca lança para fora; `FailLimit` falhas seguidas → `unsupported`. Nenhum delegate para o PowerShell.

**`brightness.ps1`**
- `$script:BRIGHTNESS_WMI_READER` / `$script:BRIGHTNESS_WMI_WRITER` (trocáveis) com o código de hoje; `$script:internalBrightness` = cache.
- `Get-BrightnessTargetScreen`, `Get-BrightnessOut` (só dos caches), `Update-BrightnessRead` (leitura lenta), `Set-ScreenBrightness([string]$key, $value)` (WMI na interna, `RequestWrite` na externa, cache otimista, liga o timer), `Set-BrightnessWatch([bool]$on)`, `Send-BrightnessScreens`.
- Timer `$brightnessPoll` de 250 ms, só com `Pending` ou vigia ligado e leitura em `reading`: se a `Version` mudou, `Send-Controls` (sem `-Full`) e, com vigia, `Send-BrightnessScreens`; desliga sozinho.
- `Write-NotchLog` uma vez por tela ao virar `unsupported` ou `ok` (`Brilho: AOC … DDC ok (52 ms)`).

**Interface**
- `device-panel.tsx`: botão › (o mesmo do volume, `title="Brilho das telas"`) quando `useCan('screenBrightness') && !remote && screens.length >= 2`; rótulo `Brilho` ou `Brilho · ${brightnessTarget.name}` (com `truncate`); `iconTitle` com o nome completo.
- `brightness-view.tsx`: cabeçalho "Brilho das telas" com ‹ e Esc; uma linha por tela (nome, etiqueta "tela do notch", `Slider` com `actions.brightness(v, key)`); `reading` = `pending`; `unsupported` = slider desligado e "Este monitor não aceita ajuste pelo notch. Ligue o DDC/CI no menu do monitor (e use o modo de imagem Padrão)."; `brightnessWatch` on ao montar e off ao desmontar. Tokens da `SoundView`.

**Passos:** (1) `ddc.cs` compilado sozinho num `powershell.exe` separado **depois** dos tipos do host, teste rápido com `FakeBackend`; (2) `cs-bundle` + guarda, `cs-bundle.test.ps1`; (3) `brightness.ps1`, `Send-Controls`, `Invoke-DeviceAction`, `notch2.ps1`, capacidade; (4) `brilho.test.ps1` + `host-lint` + controle, energia, celular, capacidades; (5) contrato nos dois lados, `mirror.js`, `linux/capabilities.js`, `CONTRATOS.md`; (6) interface; (7) cena e teste; build, lint, `node --test` da interface, `test:phone` e `node --test` do Linux.

**Testes da executora (sem monitor real)**
- `brilho.test.ps1`: `Backend = New-Object Notch2.Ddc.FakeBackend 40` antes de tudo e **aborta** se o backend não for o falso. Telas falsas: interna (WMI falso), externa máx 100, externa máx 50, externa sem DDC. Confere: 10 `RequestWrite` em 100 ms gravam ≤ 2 vezes com o último valor no fim; conversão com máx 50; `unsupported` depois de 3 falhas e `retry`; `Reset`; `Snapshot` < 10 ms com o backend dormindo; roteamento interna→WMI e externa→DDC; `screen` desconhecido ignorado e logado; `value` "abc", −5 e 250 recusados ou limitados; queda para a interna; sem interna e sem DDC = `null`; `ConvertTo-Json` sem `{}`; `brightnessWatch` off não lê. Padrão `Import-HostFunctions` (AST) do `gpu.test.ps1`.
- `host-lint` e `cs-bundle.test.ps1`; interface (`normalizeControls`, `normalizeBrightnessScreens`, regra do ›, `notch-remoto.test.mjs`); cena com duas telas, uma terceira sem DDC, uma tela só (sem ›) e o celular (sem ›), sem o cartão crescer.

**Roteiro no notch real (com o Gustavo; avisar antes que o AOC vai mudar de brilho)**
1. Notch no AOC, aba Note: "Brilho · <AOC>" e o valor bate com o menu do AOC.
2. Arrastar de ponta a ponta: o AOC acompanha sem engasgar o notch; ao soltar, fica.
3. `notch2.log`: uma linha "DDC ok", sem erro em rajada.
4. "Outra tela" para o note: o rótulo vira "Brilho · Tela do note" e mexe no note.
5. › "Brilho das telas": dois sliders, cada um na sua tela; Esc volta.
6. DDC/CI desligado no AOC e tela reaberta: AOC "não aceita" e o slider principal cai para o note.
7. Celular, aba Controle: mexe na tela do notch, sem ›.
8. Desconectar e reconectar o AOC: volta a funcionar.
9. `scripts/medir-notch.ps1` com o notch fechado: sem custo novo.

## 8. BX3: Linux (só quando o Gustavo pedir)

- **Antes:** o amigo (i3, notebook + externo) roda `ddcutil detect --brief`, `ddcutil getvcp 10` e `xrandr --listmonitors` e cola o resultado.
- **Arquivos:** `notch2/linux/ddc.js` (novo); `linux/device.js`, `linux/main.js` (`brightnessWatch`), `linux/capabilities.js` (`screenBrightness: hasDdcutil`), `linux/LEIAME.md`, `linux/instalar.sh` (só **avisa** sobre `i2c-dev` e o grupo `i2c`/regra udev; nunca sudo sozinho); `linux/testes/ddc.test.js` com `execFile` falso.
- **Como funciona:** `ddcutil detect --brief` uma vez (timeout 8 s, cache) guardando `bus`, conector DRM e modelo; leitura `ddcutil --bus N getvcp 10 --brief` (`VCP 10 C <cur> <max>`); gravação `ddcutil --bus N setvcp 10 <v> --noverify`; fila por barramento com a mesma regra de 250 ms; mesmo contrato da §6; a interna continua no `brightness.js`.
- **Casar tela com monitor:** pelo conector normalizado (`HDMI-A-1` ↔ `HDMI-1`/`HDMI-0`) [S]; senão pelo modelo do EDID; sem casar, `unsupported`.
- **Não escolhido:** `ddcci-driver-linux` (DKMS, uma placa só).

## 9. Riscos

1. AOC sem DDC ou com ele desligado [S]: a BX1 resolve antes da BX2.
2. Desgaste da EEPROM [S]: juntar + 250 ms + só gravar o que mudou.
3. DDC lento ou travando (até 1 s+): thread de fundo, `FailLimit`, nunca na thread da janela.
4. Corrida da thread com o PowerShell: sem callback, só `Snapshot` com lock; testado com `FakeBackend` lento.
5. HMONITOR velho: o host reinicia quando as telas mudam; falha conta e o `Reset` existe.
6. Modo Eco/DCR que trava o brilho [S]: o texto orienta; a releitura mostra o real.
7. Gravar no monitor real nos testes: o teste aborta sem backend falso; a sonda só grava com `-TestarEscrita` e confirmação.
8. Capacidade ausente vale "sim": o Linux manda `false`; o teste de capacidades cobre.
9. Espelho sem o `drop` mandaria a `key` de hardware ao celular: coberto no `notch-remoto.test.mjs`.
10. Anti-cheat: DDC é chamada comum ao driver de vídeo e só com o painel aberto [S]; risco baixo.

## 10. O que só o Gustavo testa

- Ligar o DDC/CI no AOC e rodar a sonda com `-TestarEscrita` (BX1).
- O AOC mudando de brilho de verdade (passos 2, 5, 6 e 8 da BX2) e o celular (passo 7).
- BX3: só com o amigo no i3.

## 11. Perguntas para o Gustavo (com recomendação)

1. **O slider principal mexe em qual tela?** Recomendo **a tela onde o notch está** (no Avell, o AOC), caindo para a do note se o monitor não aceitar. Alternativas: sempre a do note com o AOC só na tela ›; ou todas juntas.
2. **Pode rodar a sonda com `-TestarEscrita`?** O AOC escurece 10 pontos por ~2 s e volta. Recomendo sim, depois de conferir o DDC/CI ligado.
3. **No celular** o slider segue a tela do notch, sem lista por tela. Recomendo sim por agora.
4. **Linux (BX3)** fica para quando o amigo do i3 puder testar? Recomendo parado até você pedir.
