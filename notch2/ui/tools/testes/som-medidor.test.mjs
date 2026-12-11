// Medidor de pico da tela Som (lib/sound.ts: peakOf, masterPeakOf, shownPeak) e o contrato audioPeaks no host e na interface
// Rodar (em notch2/ui): node tools/testes/som-medidor.test.mjs   (ou node --test tools/testes/*.test.mjs)
import './ts.mjs'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { peakOf, masterPeakOf, shownPeak } = await import('../../src/lib/sound.ts')
const source = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')

const PEAKS = { master: 62, apps: [{ pid: 0, peak: 12 }, { pid: 4100, peak: 88 }, { pid: 77, peak: 0 }] }

test('peakOf: pico do app pelo pid, inclusive 0 (sons do sistema)', () => {
  assert.equal(peakOf(PEAKS, 4100), 88)
  assert.equal(peakOf(PEAKS, 0), 12)
  assert.equal(peakOf(PEAKS, 77), 0)
})

test('peakOf: pid que não veio na mensagem vale 0 (a barra existe, parada)', () => {
  assert.equal(peakOf(PEAKS, 999), 0)
  assert.equal(peakOf({ master: null, apps: [] }, 4100), 0)
})

test('peakOf: sem audioPeaks (null) devolve null: a barra não aparece (Linux, ou o primeiro ainda não chegou)', () => {
  assert.equal(peakOf(null, 4100), null)
  assert.equal(peakOf(null, 0), null)
})

test('peakOf: valor fora de 0 a 100 ou inválido é limitado', () => {
  const odd = { master: 0, apps: [{ pid: 1, peak: 150 }, { pid: 2, peak: -5 }, { pid: 3, peak: Number.NaN }, { pid: 4, peak: 41.6 }] }
  assert.equal(peakOf(odd, 1), 100)
  assert.equal(peakOf(odd, 2), 0)
  assert.equal(peakOf(odd, 3), 0)
  assert.equal(peakOf(odd, 4), 42)
})

test('masterPeakOf: pico geral, ou null sem medidor', () => {
  assert.equal(masterPeakOf(PEAKS), 62)
  assert.equal(masterPeakOf({ master: 0, apps: [] }), 0)
  assert.equal(masterPeakOf({ master: null, apps: [] }), null)
  assert.equal(masterPeakOf(null), null)
  assert.equal(masterPeakOf({ master: 300, apps: [] }), 100)
})

test('shownPeak: mudo zera a barra; sem medidor continua sem barra', () => {
  assert.equal(shownPeak(70, false), 70)
  assert.equal(shownPeak(70, true), 0)
  assert.equal(shownPeak(0, true), 0)
  assert.equal(shownPeak(null, true), null)
  assert.equal(shownPeak(null, false), null)
})

test('contrato: a interface conhece audioPeaks e o host manda o JSON pronto do C#, só com a tela aberta', () => {
  assert.match(source('../../src/contracts/messages.ts'), /\{ type: 'audioPeaks' \} & AudioPeaks/)
  const ps1 = source('../../../host/audio.ps1')
  assert.match(ps1, /\$PEAK_MS = 100\b/)
  assert.match(ps1, /\[Notch2\.Sound\.Meters\]::Json\(\)/)
  assert.match(ps1, /PostWebMessageAsJson\(\$json\)/)
  assert.doesNotMatch(ps1, /type\s*=\s*'audioPeaks'/, 'o JSON não é montado no PowerShell (ConvertTo-Json a 10 Hz)')
  // o audioWatch desligado para o medidor, e o medidor se desliga sozinho se o painel fechar (só o $audioTimer é parado lá)
  assert.match(ps1, /if \(-not \$on\) \{ \$audioTimer\.Stop\(\); Stop-PeakMeter;/)
  assert.match(ps1, /if \(-not \$audioTimer\.IsEnabled\) \{ Stop-PeakMeter; return \}/)
})

test('contrato: o host só manda audioPeaks quando mudou (compara com o último enviado)', () => {
  const ps1 = source('../../../host/audio.ps1')
  assert.match(ps1, /\$json -cne \$script:peaksSent/)
})

test('troca de saída: o host confere o padrão depois de trocar e tem plano B (página de som do Windows)', () => {
  const ps1 = source('../../../host/audio.ps1')
  assert.match(ps1, /\$done = \[Notch2\.Sound\.Devices\]::SetDefault\(\$id\)/)
  assert.match(ps1, /Start-Process 'ms-settings:sound'/)
  assert.match(ps1, /'audioDefault' \{ \$id = \[string\]\$msg\.id; if \(\$script:audioIds -contains \$id\) \{ Set-AudioDefault \$id \} \}/)
  const cs = source('../../../host/audio.cs')
  assert.match(cs, /public static bool SetDefault\(string id\)/)
  assert.match(cs, /public static string DefaultId\(int flow\)/)
})

test('Linux: o host do Linux não manda audioPeaks (sem medidor, sem barra)', () => {
  assert.doesNotMatch(source('../../../linux/audio.js'), /audioPeaks/)
})
