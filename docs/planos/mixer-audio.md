# Mixer de áudio: medidor de pico e plano B da troca de saída

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Plano do planejador (11/12/2026, só leitura). Base: `main` em `01d2eb2`. Sessão: `Hub - notch #2`, `PREVIEW_SLOT=55`, P/M (~150 linhas + testes). Perguntas (fim) respondidas pela recomendação ("pode dale", 11/12).

**O mixer já existe** (F1 Som: `notch2/host/audio.cs` + `audio.ps1`, `ui/src/components/sound-view.tsx`; Linux por `pactl` em `notch2/linux/audio.js`): volume e mudo por app, troca de saída/microfone pela `IPolicyConfig`. Esta fase faz só o que falta.

## Objetivo / fora
- **Objetivo:** em Note › Som, medidor de pico ao vivo por app e no volume geral. Na troca de saída, conferir se pegou; se não, abrir a página de som do Windows.
- **Não muda:** volume/mudo por app, troca de saída e microfone, mudo do microfone, teste de som.
- **Fora:** mandar um app para outra saída (`IAudioPolicyConfigFactory`); apps em saída que não é a padrão; medidor no Linux; medidor com o notch fechado ou no dock.

## Arquivos (exclusivos desta fase)
- `notch2/host/audio.cs`: interface `IAudioMeterInformation`; classe `Meters`; `SetDefault` devolve `bool`; `DefaultId` público.
- `notch2/host/audio.ps1`: timer do medidor e plano B no `audioDefault`.
- `notch2/ui/src/lib/sound.ts`, `hooks/use-sound.ts`, `components/sound-view.tsx`.
- `notch2/ui/src/contracts/messages.ts`: uma linha.
- `notch2/CONTRATOS.md`: §2.4 e §8.7 (uma linha cada).
- Novos: `notch2/ui/tools/testes/som-medidor.test.mjs`, `notch2/ui/tools/scenes/som-medidor.mjs` (prefixo `som-medidor-`).
- **Não mexe:** `notch2.ps1`, `slider.tsx` (compartilhado), Ajustes.

## Contratos
- **H→U `audioPeaks`:** `{ type: 'audioPeaks', master: number | null, apps: { pid: number; peak: number }[] }`. Pico de 0 a 100, mesma escala do teste do microfone (-60 a 0 dB); `pid` 0 = sons do sistema; sessões do mesmo app viram uma, com o maior pico.
- Mandado só com `audioWatch` ligado, a cada 100 ms, só se mudou (dois envios seguidos todo zero não se repetem). Para no `audioWatch: false`.
- JSON pronto no C# (`[Notch2.Sound.Meters]::Json()`) e enviado por `$script:core.PostWebMessageAsJson` (como o `Update-Usage`), sem `ConvertTo-Json` a cada 100 ms.
- Sem capacidade nova: o host Linux nunca manda `audioPeaks`; a interface só desenha a barra depois do primeiro. §8.7: "medidor de pico: não (o `pactl` não dá pico; seria um `parec` por app)".
- **`audioDefault`** (formato igual): o host chama `SetDefault` e relê o padrão; se deu erro ou não virou o id pedido: log, abre `ms-settings:sound` e manda `Send-Audio` para desfazer o que a interface já mostrou.

## Passos
1. `audio.cs`:
   - `[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064")] interface IAudioMeterInformation`, vtable na ordem: `GetPeakValue(out float)`, `GetMeteringChannelCount`, `GetChannelsPeakValues`, `QueryHardwareSupport`.
   - Nenhuma classe COM nova: usar `Enumerator()` (já cria pelo CLSID).
   - `Meters.Json()`: pico do aparelho por `Activate` do dispositivo de saída padrão com o IID do medidor; pico por app por cast da `IAudioSessionControl2` (mesmo caminho do `ISimpleAudioVolume`); pula sessões expiradas; nunca lança (erro → `null`).
   - C# 5: sem `?.`, `$""`, `out var`.
2. `SetDefault`: depois das 3 funções, compara `DefaultId(OUTPUT|INPUT)` com o pedido e devolve `bool`; ajustar quem chama.
3. `audio.ps1`: `$PEAK_MS = 100` e `$peakTimer`; `Set-AudioWatch` liga/desliga o `$peakTimer` junto com o `$audioTimer`; plano B no ramo `audioDefault`; atualizar o cabeçalho `# Mensagens:`.
4. Interface: `AudioPeaks` em `lib/sound.ts` + função pura `peakOf(peaks, pid)`; `useSound` guarda `peaks` (volta a `null` ao fechar a tela); em `sound-view.tsx`, linha de 2 px embaixo de cada `AppVolume` e do "Volume geral", largura por `transform: scaleX` com transição de 100 ms (nada em loop), cor `bg-white/40`.
5. `CONTRATOS.md` §2.4 e §8.7.

## Testes da executora
- `notch2/ui`: `npm ci`, `npm run build`, `npm run lint`, `node tools/testes/som-medidor.test.mjs` (cobre `peakOf`, pid ausente → 0, `null`, barra ausente sem `audioPeaks`).
- Host: parser e `notch2/host/testes/host-lint.ps1`; `cs-bundle.test.ps1`; `host-snapshot.ps1`.
- `powershell.exe` separado com os tipos do host carregados antes (bundle), depois `audio.cs`: `[Notch2.Sound.Tester]::PlayTone()` e, durante o tom, `[Notch2.Sound.Meters]::Json()` mostra o próprio `$PID` com pico > 0 e `master` > 0; em silêncio tudo 0; `SetDefault(<id atual>)` = `True`; `SetDefault('id-falso')` = `False` ou lança, com o ramo do plano B exercitado com `Start-Process` simulado. **Não trocar para outro aparelho de verdade.**
- Preview: `NOTCH_DIST=<worktree>/notch2/ui/dist PREVIEW_SLOT=55 node tools/preview.mjs <scratchpad>/som som-medidor-*`. Cenas: com picos, app mudo, sem `audioPeaks` (Linux), lista longa com rolagem. Conferir: nada cortado, a barra não empurra o slider para fora do cartão.

## Roteiro no notch real (orquestradora)
1. Spotify tocando, Note › Som: barra do Spotify e a geral se mexem, as outras paradas; mudo no Spotify zera a barra dele.
2. CPU do host com a tela aberta 30 s × fechada: no máximo ~1% de um núcleo a mais; ao fechar, os `audioPeaks` param.
3. No Avell (26300): trocar para o fone e voltar para a caixa, conferir que trocou. Plano B só pelo log do teste da executora.
4. Gustavo testa.

## Riscos
- `IPolicyConfig` não é documentada (a F1 já usa; não verificado no 26300). Vtable mudada num Insider: de `E_NOINTERFACE` a método errado; está em try/catch. A conferência pós-troca pega a falha calada. Se falhar sempre: desligar a troca e deixar só o link `ms-settings:sound`.
- Timer de 100 ms na thread da interface: por isso o JSON sai do C# e só vai quando muda, só com a tela aberta.
- 240 Hz: a transição de 100 ms com som contínuo redesenha quase sempre (só com a tela aberta). Se pesar, tirar a transição.

## Perguntas (respondidas pela recomendação)
1. Medidor sempre ligado com a tela Som aberta (sem botão): **sim**.
2. Escopo menor, sem mandar app para outra saída: **sim**.
