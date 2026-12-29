// Usos › Lembretes com Soneca (parte 2 de 3): o que o launcher entende ("> lembrar 15m revisar o PR"), a lista guardada (30 itens, JSON estragado), vencido durante o sono,
// soneca, o cartão na fila de avisos e o que ele nunca mostra (texto em chamada). Sem React: o desenho está na cena lembretes.mjs
// Rodar (em notch2/ui): node --test tools/testes/lembretes.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// localStorage de mentira (o store lê e grava nele ao carregar)
const disk = new Map()
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) }

const r = await import('../../src/lib/reminders.ts')
const store = await import('../../src/lib/reminders-store.ts')
const { resolveSurface } = await import('../../src/lib/surface.ts')
const { resolveSurfaces, cardOwner, CARD_KINDS } = await import('../../src/lib/surface-owner.ts')
const stack = await import('../../src/lib/card-stack.ts')
const { SIZES, NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')
const { SELF_CARDS } = await import('../../src/lib/surface.ts')
const launcher = await import('../../src/lib/launcher.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const MIN = 60_000
const DAY = 86_400_000
// quinta 24/12/2026 14:00:00 (hora local)
const NOW = new Date(2026, 11, 24, 14, 0, 0).getTime()
const at = (day, h, m) => new Date(2026, 11, day, h, m, 0).getTime()
const ok = (text, now = NOW) => {
  const p = r.parseReminder(text, now)
  assert.ok(p.ok, `"${text}" devia entender e deu ${p.ok ? '' : p.issue}`)
  return p
}
const issue = (text, now = NOW) => {
  const p = r.parseReminder(text, now)
  assert.equal(p.ok, false, `"${text}" devia falhar`)
  return p.issue
}

// ---------- o que o launcher entende ----------

test('minutos: 15m, 15 min, 15min e 90 minutos', () => {
  for (const when of ['15m', '15 m', '15min', '15 min', '15 minutos']) {
    const p = ok(`${when} revisar o PR`)
    assert.equal(p.at, NOW + 15 * MIN, when)
    assert.equal(p.text, 'revisar o PR', when)
  }
  assert.equal(ok('90 minutos almoço').at, NOW + 90 * MIN)
  assert.equal(ok('1m teste').at, NOW + MIN)
})

test('horas: 1h, 2 horas, 1h30, 1h30m e 1h 30 min', () => {
  assert.equal(ok('1h ligar').at, NOW + 60 * MIN)
  assert.equal(ok('2 horas ligar').at, NOW + 120 * MIN)
  assert.equal(ok('1h30 ligar').at, NOW + 90 * MIN)
  assert.equal(ok('1h30m ligar').at, NOW + 90 * MIN)
  assert.equal(ok('1h 30 min ligar').at, NOW + 90 * MIN)
  assert.equal(ok('2h ligar').text, 'ligar')
  assert.equal(ok('48h tirar o lixo').at, NOW + 48 * 60 * MIN, '48h é duração (a hora do relógio vai até 23)')
})

test('o "30" solto depois da hora é texto, não minutos', () => {
  const p = ok('1h 30 itens da lista')
  assert.equal(p.at, NOW + 60 * MIN)
  assert.equal(p.text, '30 itens da lista')
})

test('relógio: 14:30, 9:05, 14h30 e 15h (hora de 2 dígitos)', () => {
  assert.equal(ok('14:30 reunião').at, at(24, 14, 30))
  assert.equal(ok('16:00 reunião').at, at(24, 16, 0))
  assert.equal(ok('15h30 reunião').at, at(24, 15, 30))
  assert.equal(ok('15h reunião').at, at(24, 15, 0))
  assert.equal(ok('14h30 reunião').text, 'reunião')
})

test('virada do dia: hora que já passou hoje vai para amanhã (também à meia-noite)', () => {
  assert.equal(ok('9:00 café').at, at(25, 9, 0), '9:00 já passou: amanhã')
  assert.equal(ok('13:59 almoço').at, at(25, 13, 59))
  assert.equal(ok('14:00 agora').at, at(25, 14, 0), 'exatamente agora também vai para amanhã')
  const lateNight = new Date(2026, 11, 24, 23, 50, 0).getTime()
  assert.equal(ok('00:10 dormir', lateNight).at, new Date(2026, 11, 25, 0, 10, 0).getTime())
  const newYear = new Date(2026, 11, 31, 22, 0, 0).getTime()
  assert.equal(ok('08:00 ano novo', newYear).at, new Date(2027, 0, 1, 8, 0, 0).getTime(), 'vira o ano')
})

test('amanhã (com e sem acento, "h" de 1 dígito) sempre é o dia seguinte', () => {
  assert.equal(ok('amanhã 9:00 dentista').at, at(25, 9, 0))
  assert.equal(ok('amanha 9:00 dentista').at, at(25, 9, 0))
  assert.equal(ok('Amanhã 9h dentista').at, at(25, 9, 0))
  assert.equal(ok('amanhã 15:00 dentista').at, at(25, 15, 0), 'mesmo com a hora ainda por vir hoje')
  assert.equal(ok('amanhã 9:30 dentista').text, 'dentista')
  assert.equal(issue('amanhã dentista'), 'when', 'amanhã sem hora')
  assert.equal(issue('amanhã 15m dentista'), 'when', 'amanhã com duração não faz sentido')
  assert.equal(issue('amanhã 25:00 dentista'), 'when')
})

test('o que falta ou não faz sentido volta com a dica certa', () => {
  assert.equal(issue(''), 'empty')
  assert.equal(issue('   '), 'empty')
  assert.equal(issue('revisar o PR'), 'when')
  assert.equal(issue('15m'), 'text', 'quando sem o quê')
  assert.equal(issue('14:30'), 'text')
  assert.equal(issue('0m teste'), 'short')
  assert.equal(issue('25:00 teste'), 'when', 'hora que não existe')
  assert.equal(issue('14:61 teste'), 'when')
  assert.equal(issue('30h30 teste'), 'when')
  assert.match(r.parseReminder('revisar', NOW).hint, /lembrar 15m revisar o PR/, 'a dica traz o exemplo')
  assert.match(r.parseReminder('', NOW).hint, /lembrar 15m revisar o PR/)
})

test('no máximo 7 dias à frente', () => {
  assert.equal(ok(`${7 * 24}h tarefa`).at, NOW + 7 * DAY)
  assert.equal(issue(`${7 * 24 + 1}h tarefa`), 'far')
  assert.equal(issue('99999m tarefa'), 'when', 'mais de 4 dígitos nem é número de minutos')
  assert.equal(issue('20000m tarefa'), 'when')
  assert.equal(ok('9999m tarefa').at, NOW + 9999 * MIN, '9999 min são menos de 7 dias')
})

test('o texto: espaços juntos, no máximo 120 letras, acento e maiúscula preservados', () => {
  assert.equal(ok('15m   Ligar   para o   João').text, 'Ligar para o João')
  assert.equal(ok('15m ' + 'x'.repeat(300)).text.length, r.TEXT_MAX)
  assert.equal(ok('amanhã 9:00 ReUnião ÁÉ').text, 'ReUnião ÁÉ')
})

test('reminderArgs: o começo "lembrar" depois do ">" e o resto', () => {
  assert.equal(r.reminderArgs('lembrar 15m revisar'), '15m revisar')
  assert.equal(r.reminderArgs('  Lembrar 15m revisar'), '15m revisar')
  assert.equal(r.reminderArgs('lembrar'), '')
  assert.equal(r.reminderArgs('lembrete 1h x'), '1h x')
  assert.equal(r.reminderArgs('lembrarx 1h x'), null)
  assert.equal(r.reminderArgs('lem'), null, 'meio caminho continua na lista de comandos')
  assert.equal(r.reminderArgs('jogo'), null)
})

test('rótulos: "Lembrar às 15:40: revisar o PR", amanhã e outro dia', () => {
  const p = ok('40m revisar o PR')
  assert.equal(r.previewLabel(p, NOW), 'Lembrar às 14:40: revisar o PR')
  assert.equal(r.previewLabel(ok('amanhã 9:00 dentista'), NOW), 'Lembrar amanhã às 09:00: dentista')
  assert.equal(r.previewLabel({ at: at(27, 9, 0), text: 'x' }, NOW), 'Lembrar dom 27/12 às 09:00: x')
  assert.equal(r.whenLabel(at(24, 15, 0), NOW), '15:00')
  assert.equal(r.whenLabel(at(25, 9, 0), NOW), 'amanhã 09:00')
})

// ---------- a lista guardada ----------

const item = (id, atMs, extra = {}) => ({ id, text: 'texto ' + id, at: atMs, createdAt: NOW, snoozed: false, ...extra })

test('lista: JSON estragado, tipo errado e item torto não derrubam nada', () => {
  assert.deepEqual(r.loadReminders(null, NOW), [])
  assert.deepEqual(r.loadReminders('', NOW), [])
  assert.deepEqual(r.loadReminders('{estragado', NOW), [])
  assert.deepEqual(r.loadReminders('{"a":1}', NOW), [])
  assert.deepEqual(r.loadReminders('"texto"', NOW), [])
  const raw = JSON.stringify([item('a', NOW + MIN), null, 7, 'x', { id: 'b' }, { id: 'c', text: '', at: NOW + MIN, createdAt: NOW }, { id: 'd', text: 'x', at: 'amanhã', createdAt: NOW }, { id: 'e', text: 'x', at: NOW + MIN }, item('f', NOW + 2 * MIN)])
  assert.deepEqual(r.loadReminders(raw, NOW).map((x) => x.id), ['a', 'f'])
})

test('lista: ordem pelo horário, id repetido uma vez só, data absurda descartada, "adiado" só com true', () => {
  const raw = JSON.stringify([item('b', NOW + 2 * MIN), item('a', NOW + MIN), item('a', NOW + 5 * MIN), item('longe', NOW + 30 * DAY), item('s', NOW + 3 * MIN, { snoozed: 'sim' })])
  const list = r.loadReminders(raw, NOW)
  assert.deepEqual(list.map((x) => x.id), ['a', 'b', 's'])
  assert.equal(list[0].at, NOW + MIN, 'vale o primeiro com o mesmo id')
  assert.equal(list[2].snoozed, false)
})

test('lista: no máximo 30 itens, ao ler e ao criar', () => {
  const many = Array.from({ length: 45 }, (_, i) => item('i' + i, NOW + (i + 1) * MIN))
  assert.equal(r.loadReminders(JSON.stringify(many), NOW).length, r.REMINDERS_MAX)
  assert.equal(r.REMINDERS_MAX, 30)
  let list = []
  for (let i = 0; i < 30; i += 1) {
    const out = r.addToList(list, item('n' + i, NOW + (30 - i) * MIN))
    assert.ok(out.ok)
    list = out.list
  }
  assert.equal(list.length, 30)
  assert.ok(list.every((x, i) => i === 0 || list[i - 1].at <= x.at), 'ordenada')
  const full = r.addToList(list, item('extra', NOW + MIN))
  assert.deepEqual(full, { ok: false, issue: 'full' })
  assert.equal(list.length, 30, 'a lista cheia não muda')
})

test('vencidos: os que passaram (inclusive durante o sono do computador), do mais antigo ao mais novo; o próximo timer só olha o futuro', () => {
  const list = [item('futuro', NOW + 10 * MIN), item('velho', NOW - 3 * 60 * MIN), item('agora', NOW), item('novo', NOW - MIN)]
  assert.deepEqual(r.dueReminders(list, NOW).map((x) => x.id), ['velho', 'novo', 'agora'])
  assert.equal(r.nextReminderAt(list, NOW), NOW + 10 * MIN)
  assert.equal(r.nextReminderAt([item('p', NOW - MIN)], NOW), null)
  assert.equal(r.nextReminderAt([], NOW), null)
  assert.equal(r.nextReminderAt([item('a', NOW + 9 * MIN), item('b', NOW + 2 * MIN)], NOW), NOW + 2 * MIN)
})

test('soneca: conta a partir de agora (não do horário original) e marca como adiado', () => {
  const late = NOW + 40 * MIN // acordou 40 min depois do horário
  const list = [item('a', NOW), item('b', NOW + 30 * MIN)]
  const out = r.snoozeInList(list, 'a', 5, late)
  const a = out.find((x) => x.id === 'a')
  assert.equal(a.at, late + 5 * MIN)
  assert.equal(a.snoozed, true)
  assert.deepEqual(out.map((x) => x.id), ['b', 'a'], 'reordena')
  assert.equal(out.find((x) => x.id === 'b').snoozed, false)
  assert.deepEqual(r.SNOOZE_MINUTES, [5, 15])
  assert.deepEqual(r.snoozeInList(list, 'não existe', 5, late).map((x) => x.at), [NOW, NOW + 30 * MIN])
  assert.deepEqual(r.removeFromList(list, 'a').map((x) => x.id), ['b'])
})

test('em chamada o cartão mostra só "Lembrete", nunca o texto', () => {
  const rem = item('a', NOW, { text: 'SENTINELA-senha do cofre' })
  assert.equal(r.cardText(rem, true), 'Lembrete')
  assert.equal(r.cardText(rem, false), 'SENTINELA-senha do cofre')
})

// ---------- a lista no localStorage ----------

test('store: cria, adia, remove e grava em notch.reminders.v1; cheia devolve full', () => {
  assert.equal(r.REMINDER_STORAGE_KEY, 'notch.reminders.v1')
  assert.equal(store.getReminders().length, 0)
  let heard = 0
  const off = store.subscribeReminders(() => (heard += 1))
  const now = Date.now()
  assert.equal(store.addReminder(now + 5 * MIN, '  revisar o PR  ', now), 'ok')
  const [a] = store.getReminders()
  assert.equal(a.text, 'revisar o PR')
  assert.equal(a.snoozed, false)
  assert.equal(JSON.parse(disk.get('notch.reminders.v1'))[0].id, a.id)
  store.snoozeReminder(a.id, 15, now)
  assert.equal(store.getReminders()[0].at, now + 15 * MIN)
  assert.equal(store.getReminders()[0].snoozed, true)
  store.removeReminder(a.id)
  assert.equal(store.getReminders().length, 0)
  assert.equal(JSON.parse(disk.get('notch.reminders.v1')).length, 0)
  const before = heard
  store.removeReminder('não existe')
  store.snoozeReminder('não existe', 5)
  assert.equal(heard, before, 'id que não existe não avisa ninguém')
  for (let i = 0; i < 30; i += 1) assert.equal(store.addReminder(now + (i + 1) * MIN, 'x' + i, now), 'ok')
  assert.equal(store.addReminder(now + 40 * MIN, 'a 31ª', now), 'full')
  assert.equal(store.getReminders().length, 30)
  off()
  for (const x of [...store.getReminders()]) store.removeReminder(x.id)
})

test('store: createFromText entende, cria e diz o que faltou', () => {
  const none = store.createFromText('revisar o PR')
  assert.equal(none.ok, false)
  assert.equal(none.parsed.issue, 'when')
  assert.equal(store.getReminders().length, 0)
  assert.deepEqual(store.createFromText('15m revisar o PR'), { ok: true })
  assert.equal(store.getReminders().length, 1)
  assert.equal(store.getReminders()[0].text, 'revisar o PR')
  for (let i = 0; i < 29; i += 1) store.createFromText(`${i + 1}m x`)
  const full = store.createFromText('1h mais um')
  assert.equal(full.ok, false)
  assert.equal(full.full, true)
  for (const x of [...store.getReminders()]) store.removeReminder(x.id)
})

// ---------- o cartão na superfície ----------

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, reminder: false, sent: false, focusDone: false, vpnGame: false, keyOsd: false, phoneClip: false, screenshot: false, phoneInbox: false, battery: false, usage: false, summary: false, printer: false,
  remotePower: false, altTab: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, news: false, quiet: false, held: false,
}
const s = (o) => resolveSurface({ ...NONE, ...o })

test('surface: o lembrete fica logo abaixo da reunião e acima de fila mandada, foco, VPN e dos avisos de baixa prioridade', () => {
  assert.equal(s({ reminder: true }).card, 'reminder')
  assert.equal(s({ reminder: true, meeting: true }).card, 'meeting')
  assert.equal(s({ reminder: true, done: 'plain' }).card, 'done')
  assert.equal(s({ reminder: true, request: 'permission' }).card, 'permission')
  for (const low of [{ sent: true }, { focusDone: true }, { vpnGame: true }, { shortcutCard: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }, { screenCard: true }])
    assert.equal(s({ reminder: true, ...low }).card, 'reminder', JSON.stringify(low))
})

test('surface: não some no Modo fino; no Modo Jogo não aparece; em chamada continua (sem o texto)', () => {
  assert.equal(s({ reminder: true, thin: true }).card, 'reminder')
  assert.equal(s({ reminder: true, quiet: true }).card, 'reminder')
  assert.equal(s({ reminder: true, game: true }).card, null)
  assert.equal(s({ reminder: true, game: true, quiet: true }).card, null)
  assert.equal(s({ reminder: true, game: false }).card, 'reminder', 'ao sair do jogo o cartão volta')
  assert.equal(s({ layout: 'dock', reminder: true }).card, 'reminder', 'no Modo Dock também')
})

test('surface: aparece sozinho (botões só respondem depois do tempo de armar) e o mouse em cima não abre o painel por cima dele', () => {
  assert.ok(SELF_CARDS.includes('reminder'))
  assert.ok(NO_AUTO_OPEN.includes('reminder'))
  assert.deepEqual(SIZES.reminder, { w: 520, h: 54, r: 22 })
})

test('Os dois: o lembrete é do notch; a janela do dock nunca o mostra (a interface dele não dispara nada)', () => {
  assert.ok(CARD_KINDS.includes('reminder'))
  assert.equal(cardOwner('reminder', 'dock'), 'notch')
  assert.equal(cardOwner('reminder', 'notch'), 'notch')
  const both = resolveSurfaces({ ...NONE, layout: 'both', reminder: true }, 'notch', 'notch')
  assert.equal(both.notch.card, 'reminder')
  assert.equal(both.dock.card, null)
  assert.equal(resolveSurfaces({ ...NONE, layout: 'both', reminder: true }, 'dock', 'dock').dock.card, null, 'nem com o painel aberto no dock')
})

test('Os dois: o hook roda só no Notch (uma assinatura), então o lembrete dispara uma vez', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.equal((notch.match(/useReminders\(/g) ?? []).length, 1)
  const dockFiles = ['../../src/components/dock-surface.tsx', '../../src/components/dock-bar.tsx', '../../src/components/dock-stack.tsx']
  for (const f of dockFiles) assert.doesNotMatch(read(f), /useReminders|reminders-store/, f)
  // o launcher da janela do dock só grava na lista (o cartão sai do hook do notch)
  assert.doesNotMatch(read('../../src/components/apps-tab.tsx'), /useReminders\(/)
})

// ---------- fila de avisos ----------

test('fila: o lembrete está em CLEAR e CARD_LABEL, então a fila não para nele', () => {
  const pend = (o) => stack.pendingCards({ ...NONE, ...o })
  assert.deepEqual(pend({ reminder: true }), ['reminder'])
  assert.deepEqual(pend({ reminder: true, meeting: true, battery: true }), ['meeting', 'reminder', 'battery'])
  assert.deepEqual(pend({ reminder: true, sent: true, usage: true }), ['reminder', 'sent', 'usage'], 'depois do lembrete a fila continua')
  assert.deepEqual(pend({ request: 'permission', reminder: true, focusDone: true }), ['permission', 'reminder', 'focus'])
  const st = stack.cardStack(pend({ reminder: true, battery: true }), 0, 0)
  assert.equal(st.total, 2)
  assert.deepEqual(st.others, ['battery'])
  assert.equal(stack.CARD_LABEL.reminder, 'Lembrete')
})

test('fila: em chamada a dica do chip "+N" só leva o rótulo, nunca o texto do lembrete', () => {
  const pend = stack.pendingCards({ ...NONE, meeting: true, reminder: true, quiet: true })
  const st = stack.cardStack(pend, 0, 0)
  const title = stack.moreTitle(st.others)
  assert.equal(title, 'Também esperando: Lembrete')
  const src = read('../../src/lib/card-stack.ts')
  assert.doesNotMatch(src, /reminders|\.text/, 'o card-stack nem conhece o texto dos lembretes')
  assert.equal(stack.moreTitle(['reminder', 'battery']), 'Também esperando: Lembrete, Bateria')
})

// ---------- o hook e o cartão (leitura do código) ----------

test('hook: um timer só, wake, janela visível, Modo Jogo, chamada sem som e 60 s no cartão', () => {
  const hook = read('../../src/hooks/use-reminders.ts')
  assert.match(hook, /dueReminders\(current, now\)/)
  assert.match(hook, /nextReminderAt\(current, now\)/)
  assert.equal((hook.match(/window\.setTimeout\(check/g) ?? []).length, 1, 'um setTimeout de conferência')
  assert.match(hook, /message\.type === 'wake'/)
  assert.match(hook, /visibilitychange/)
  assert.match(hook, /REMINDER_SHOW_MS/)
  assert.equal(r.REMINDER_SHOW_MS, 60_000)
  // Modo Jogo: vai para o sino e o cartão espera
  assert.match(hook, /if \(game\) \{\s*for \(const r of due\) if \(!noticed\.current\.has\(`\$\{r\.id\}\|\$\{r\.at\}`\)\) bell\(r, now\)/)
  // o som sai sempre: quem cala em silêncio e em chamada é o bridge (lib/quiet.ts), num lugar só
  assert.match(hook, /send\(\{ type: 'sound', kind: 'attention' \}\)/)
  assert.doesNotMatch(hook, /inCall/)
  // sem resposta: sino e sai da lista
  assert.match(hook, /bell\(r, Date\.now\(\)\)\s*expireOf\(id\)/)
  assert.match(hook, /removeReminder\(id\)/, 'o lembrete sai da lista; a tarefa só perde o aviso (source.expire)')
  assert.match(hook, /source: 'reminder'/)
})

test('cartão: 5 min, 15 min e Feito; em chamada só "Lembrete"; o canto de baixo à esquerda livre', () => {
  const peek = read('../../src/components/reminder-peek.tsx')
  assert.match(peek, /SNOOZE_MINUTES\.map/)
  assert.match(peek, /Feito/)
  assert.match(peek, /cardText\(reminder, discreet\)/)
  assert.match(peek, /pb-2/, 'sobe o conteúdo para o contador da pilha ter a faixa')
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /discreet=\{quiet\.discreet\}/)
  assert.match(notch, /reminder: reminders\.shown !== null/)
})

test('sino: bloco "Lembretes" com a hora e o Cancelar; NoticeSource ganhou reminder', () => {
  const view = read('../../src/components/notices-view.tsx')
  assert.match(view, /data-reminders-block/)
  assert.match(view, /Cancelar/)
  assert.match(view, /removeReminder\(r\.id\)/)
  assert.match(read('../../src/lib/notices.ts'), /'vpn' \| 'reminder'/)
})

// ---------- o launcher ----------

const caps = { platform: 'windows', shell: 'wpf-webview2', hostVersion: 'x', caps: {} }
const ctx = { caps, modules: {}, game: false, layout: 'notch', powerAvailable: false, muted: false }

test('launcher: "> lembrar" está na lista de comandos (só com o ">") e o Enter só começa a frase', () => {
  assert.ok(launcher.searchCommands(ctx, '').some((c) => c.id === 'reminder.new'))
  assert.ok(launcher.searchCommands(ctx, 'lembr').some((c) => c.id === 'reminder.new'))
  assert.ok(launcher.searchCommands(ctx, 'alarme').some((c) => c.id === 'reminder.new'))
  assert.ok(!launcher.suggestCommands(ctx, 'lembrar').some((c) => c.id === 'reminder.new'), 'sem o ">" não vira sugestão depois dos apps')
  const tab = read('../../src/components/apps-tab.tsx')
  assert.match(tab, /'reminder\.new': '>lembrar '/)
  assert.match(tab, /typeQuery\(start\)/)
  assert.match(tab, /createFromText\(text, reminderText === null \? 'timer' : 'reminder'\)/)
  assert.match(tab, /!remote && parsed\.kind === 'commands'/, 'no celular não há lembrete (a lista é do PC)')
  assert.match(read('../../src/components/launcher-results.tsx'), /'reminder\.new': AlarmClock/)
})

test('launcher: o prefixo ">" entrega o texto e o reminderArgs acha o "lembrar"', () => {
  const q = launcher.parseLauncherQuery('> lembrar 15m revisar o PR')
  assert.equal(q.kind, 'commands')
  assert.equal(r.reminderArgs(q.text), '15m revisar o PR')
  assert.equal(ok(r.reminderArgs(q.text)).text, 'revisar o PR')
})

// ---------- o timer (um lembrete com contagem) ----------

const timerOk = (text) => {
  const p = r.parseTimer(text, NOW)
  assert.ok(p.ok, `"${text}" devia entender`)
  return p
}

test('timer: só duração, texto opcional ("Timer de 10 min")', () => {
  assert.deepEqual(timerOk('10m macarrão'), { ok: true, at: NOW + 10 * MIN, text: 'macarrão', timer: { minutes: 10 } })
  assert.deepEqual([timerOk('10 min').text, timerOk('1h').text, timerOk('1h30').text], ['Timer de 10 min', 'Timer de 1 h', 'Timer de 1 h 30 min'])
  assert.equal(timerOk('1h30 forno').at, NOW + 90 * MIN)
  assert.equal(timerOk('10m ' + 'a'.repeat(500)).text.length, ok('10m ' + 'a'.repeat(500)).text.length, 'o mesmo teto do lembrete')
  for (const [text, want] of [['', 'empty'], ['14:30 reunião', 'when'], ['amanhã 9:00 x', 'when'], ['macarrão', 'when'], ['0m x', 'short']]) {
    const p = r.parseTimer(text, NOW)
    assert.deepEqual([p.ok, p.issue], [false, want], text)
  }
  assert.match(r.parseTimer('', NOW).hint, /timer 10m/)
  assert.equal(r.timerArgs('timer 10m macarrão'), '10m macarrão')
  assert.equal(r.timerArgs(' Timer'), '')
  assert.equal(r.timerArgs('timers 10m'), null)
  assert.equal(r.timerArgs('lembrar 10m x'), null)
  assert.equal(r.reminderArgs('timer 10m x'), null)
})

test('timer: a linha da busca, a palavra em chamada e o mais próximo na pílula', () => {
  assert.equal(r.previewLabel(timerOk('10m macarrão'), NOW), 'Timer de 10 min até 14:10: macarrão')
  assert.equal(r.previewLabel(timerOk('10m'), NOW), 'Timer de 10 min até 14:10', 'sem repetir o texto padrão')
  assert.equal(r.cardText({ text: 'segredo', timer: { minutes: 10 } }, true), 'Timer')
  assert.equal(r.cardText({ text: 'macarrão', timer: { minutes: 10 } }, false), 'macarrão')
  const item = (id, min, timer) => ({ id, text: id, at: NOW + min * MIN, createdAt: NOW, snoozed: false, ...(timer ? { timer: { minutes: min } } : {}) })
  const list = [item('a', 1), item('b', 5, true), item('c', 9, true)]
  assert.equal(r.nearestTimer(list, NOW)?.id, 'b', 'lembrete comum não conta')
  assert.equal(r.nearestTimer(list, NOW + 5 * MIN)?.id, 'c', 'o que venceu também não')
  assert.equal(r.nearestTimer([item('a', 1)], NOW), null)
})

test('timer: lista guardada antiga continua lembrete; o campo torto sai; a soneca conta de novo', () => {
  const base = { text: 'x', at: NOW + MIN, createdAt: NOW, snoozed: false }
  const list = r.loadReminders(JSON.stringify([{ id: 'a', ...base }, { id: 'b', ...base, timer: { minutes: 10 } }, { id: 'c', ...base, timer: { minutes: '10' } }, { id: 'd', ...base, timer: 7 }, { id: 'e', ...base, timer: null }]), NOW)
  assert.deepEqual(list.map((i) => [i.id, i.timer]), [['a', undefined], ['b', { minutes: 10 }], ['c', undefined], ['d', undefined], ['e', undefined]])
  const later = r.snoozeInList(list, 'b', 5, NOW).find((i) => i.id === 'b')
  assert.deepEqual([later.at, later.timer], [NOW + 5 * MIN, { minutes: 5 }])
  assert.ok(!('timer' in r.snoozeInList(list, 'a', 5, NOW).find((i) => i.id === 'a')))
})

test('timer: criado pelo store com o campo; o relógio confere no máximo a cada 60 s', () => {
  for (const i of store.getReminders()) store.removeReminder(i.id)
  assert.deepEqual(store.createFromText('10m macarrão', 'timer'), { ok: true })
  const [saved] = JSON.parse(disk.get(r.REMINDER_STORAGE_KEY))
  assert.deepEqual([saved.text, saved.timer], ['macarrão', { minutes: 10 }])
  assert.equal(store.createFromText('macarrão', 'timer').ok, false)
  assert.match(read('../../src/hooks/use-reminders.ts'), /MAX_TIMER_MS = 60_000/)
})

test('launcher: "timer" e "foco" têm comando próprio (só com o ">"); "timer" não leva mais ao lembrete', () => {
  const ids = (text) => launcher.searchCommands(ctx, text).map((c) => c.id)
  assert.ok(ids('timer').includes('timer.new'))
  assert.ok(!ids('timer').includes('reminder.new'))
  assert.ok(ids('foco').includes('focus.new'))
  assert.ok(ids('pomodoro').includes('focus.new'))
  for (const [text, id] of [['timer', 'timer.new'], ['foco', 'focus.new']]) assert.ok(!launcher.suggestCommands(ctx, text).some((c) => c.id === id), text)
})
