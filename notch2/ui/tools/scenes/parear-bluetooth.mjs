// Cenas de Bluetooth › Parear aparelho novo: o botão na tela Bluetooth, buscando, lista (tipo, LE e sinal), pareando, confirmar PIN, mostrar PIN,
// pareado (volta sozinho à lista), falhas (PIN digitado, não pronto, nada por perto), rádio desligado e sem capacidade (Linux).
// Slot de preview 71 (PREVIEW_SLOT=71). Dados inventados; nenhum aparelho de verdade. Recebe os ajudantes de tools/preview.mjs.
export default function scenes(ctx) {
  const { evaluate, host, clickText, shot, sleep, load, hoverOpen } = ctx
  const ok = (cond) => (cond ? 'ok' : 'ERRADO')
  const sent = async (type) => ((await evaluate('window.__sent')) ?? []).filter((m) => m.type === type)

  const PAIRED = [
    { id: 'bt:001122334455', name: 'Fone Exemplo Pro', kind: 'headset', connected: true, level: 82, le: false, canConnect: true, busy: null },
    { id: 'bt:00112233aabb', name: 'Mouse Exemplo', kind: 'mouse', connected: false, level: null, le: true, canConnect: false, busy: null },
  ]
  const FOUND = [
    { id: 'n1', name: 'Fone Exemplo Novo', kind: 'headset', le: false, signal: 90 },
    { id: 'n2', name: 'Teclado Exemplo K2', kind: 'keyboard', le: true, signal: 70 },
    { id: 'n3', name: 'Celular de Exemplo', kind: 'phone', le: false, signal: 60 },
    { id: 'n4', name: 'Mouse Exemplo MX', kind: 'mouse', le: true, signal: 40 },
    { id: 'n5', name: 'Controle Exemplo', kind: 'controller', le: false, signal: 20 },
    { id: 'n6', name: 'Aparelho sem sinal com um nome bem comprido para testar o corte', kind: 'other', le: true, signal: null },
  ]
  const caps = (btPair) => ({ type: 'capabilities', platform: btPair ? 'windows' : 'linux', shell: btPair ? 'wpf-webview2' : 'electron', hostVersion: 'preview', caps: { btPair } })
  const radio = (on) => ({ type: 'bluetooth', radio: { available: true, on }, devices: PAIRED })

  // Abre a tela Bluetooth (aba Note) com a lista de pareados
  async function openBluetooth({ btPair = true, on = true } = {}) {
    await load(); await host(caps(btPair)); await hoverOpen()
    await clickText('Controle'); await sleep(300)
    await clickText('Bluetooth: aparelhos pareados e bateria'); await sleep(200)
    await host(radio(on)); await sleep(300)
  }
  // Abre a subtela "Parear novo" e entrega a lista de aparelhos
  async function openPair() {
    await openBluetooth()
    await clickText('Parear novo'); await sleep(250)
  }
  const buttons = () => evaluate(`[...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean)`)

  return {
    'parear-bluetooth': async () => {
      console.log('Bluetooth › Parear aparelho novo')

      // ----- a tela Bluetooth ganha o botão -----
      await openBluetooth()
      await shot('parear-bt-0-lista-pareados')
      const labels = await buttons()
      console.log('  botão "Parear novo" na tela Bluetooth:', ok(labels.includes('Parear novo')), '| "Configurações" continua:', ok(labels.some((t) => t.startsWith('Configurações'))))

      // ----- buscando -----
      await clickText('Parear novo'); await sleep(250)
      console.log('  pede a busca ao host (btScan on):', ok((await sent('btScan')).some((m) => m.on === true)))
      await host({ type: 'btFound', scanning: true, devices: [] }); await sleep(250)
      await shot('parear-bt-1-buscando')

      // ----- lista -----
      await host({ type: 'btFound', scanning: true, devices: FOUND }); await sleep(300)
      await shot('parear-bt-2-lista')
      const text = await evaluate(`document.querySelector('.notch').innerText`)
      console.log('  lista mostra nome, tipo e LE:', ok(/Fone Exemplo Novo/.test(text) && /Teclado · LE/.test(text) && /Parear/.test(text)))

      // ----- pareando (fone: ConfirmOnly) -----
      await clickText('Parear com Fone Exemplo Novo'); await sleep(250)
      console.log('  clicar manda btPair com o id da lista:', ok((await sent('btPair')).some((m) => m.id === 'n1')))
      await host({ type: 'btPairState', id: 'n1', stage: 'pairing', pin: null, reason: null })
      await host({ type: 'btFound', scanning: false, devices: FOUND }); await sleep(250)
      await shot('parear-bt-3-pareando')

      // ----- celular: confirmar o PIN -----
      await host({ type: 'btPairState', id: 'n1', stage: 'confirmPin', pin: '482915', reason: null }); await sleep(250)
      await shot('parear-bt-4-confirmar-pin')
      const pinText = await evaluate(`document.querySelector('.notch').innerText`)
      console.log('  mostra o PIN e a pergunta:', ok(/482915/.test(pinText) && /PIN confere/.test(pinText)))
      await clickText('Sim, confere'); await sleep(250)
      console.log('  "Sim, confere" manda btPairAnswer accept:', ok((await sent('btPairAnswer')).some((m) => m.id === 'n1' && m.accept === true)))

      // ----- teclado: mostrar o PIN para digitar -----
      await host({ type: 'btPairState', id: 'n1', stage: 'showPin', pin: '731904', reason: null }); await sleep(250)
      await shot('parear-bt-5-mostrar-pin')

      // ----- pareado: confirma e volta à lista de pareados sozinho -----
      await host({ type: 'btPairState', id: 'n1', stage: 'paired', pin: null, reason: null }); await sleep(300)
      await shot('parear-bt-6-pareado')
      await sleep(2700)
      const back = await buttons()
      console.log('  depois de pareado volta à lista de pareados:', ok(back.includes('Parear novo') && !back.includes('Concluir')))
      console.log('  sair da subtela cancela e para a busca:', ok((await sent('btPairCancel')).length > 0 && (await sent('btScan')).some((m) => m.on === false)))

      // ----- PIN recusado pelo usuário -----
      await openPair()
      await host({ type: 'btFound', scanning: true, devices: FOUND }); await sleep(250)
      await clickText('Parear com Celular de Exemplo')
      await host({ type: 'btPairState', id: 'n3', stage: 'confirmPin', pin: '120456', reason: null }); await sleep(250)
      await clickText('Não'); await sleep(250)
      console.log('  "Não" manda btPairAnswer accept falso:', ok((await sent('btPairAnswer')).some((m) => m.id === 'n3' && m.accept === false)))
      await host({ type: 'btPairState', id: 'n3', stage: 'failed', pin: null, reason: 'rejected' }); await sleep(250)
      await shot('parear-bt-7-recusado')

      // ----- aparelho que pede PIN digitado: manda para as Configurações -----
      await openPair()
      await host({ type: 'btFound', scanning: true, devices: FOUND }); await sleep(250)
      await clickText('Parear com Controle Exemplo')
      await host({ type: 'btPairState', id: 'n5', stage: 'failed', pin: null, reason: 'needsPin' }); await sleep(250)
      await shot('parear-bt-8-pede-pin-digitado')
      const needs = await evaluate(`document.querySelector('.notch').innerText`)
      console.log('  needsPin explica e oferece as Configurações:', ok(/PIN digitado/.test(needs) && /Abrir Configurações/.test(needs)))
      await clickText('Abrir Configurações'); await sleep(250)
      console.log('  "Abrir Configurações" manda launch bluetooth:', ok(((await evaluate('window.__sent')) ?? []).some((m) => m.type === 'launch' && m.target === 'bluetooth')))

      // ----- aparelho não está pronto: tentar de novo -----
      await openPair()
      await host({ type: 'btFound', scanning: true, devices: FOUND }); await sleep(250)
      await clickText('Parear com Mouse Exemplo MX')
      await host({ type: 'btPairState', id: 'n4', stage: 'failed', pin: null, reason: 'notReady' }); await sleep(250)
      await shot('parear-bt-9-nao-pronto')
      await clickText('Procurar de novo'); await sleep(250)
      console.log('  "Procurar de novo" volta a pedir a busca:', ok((await sent('btScan')).filter((m) => m.on === true).length >= 2))

      // ----- busca acabou sem nada -----
      await openPair()
      await host({ type: 'btFound', scanning: false, devices: [] }); await sleep(250)
      await shot('parear-bt-10-nada-por-perto')

      // ----- Bluetooth desligado: o botão fica desabilitado -----
      await openBluetooth({ on: false })
      await shot('parear-bt-11-radio-desligado')
      const disabled = await evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Parear novo')?.disabled`)
      console.log('  rádio desligado: botão desabilitado:', ok(disabled === true))

      // ----- sem a capacidade (Linux): o botão nem aparece e a mensagem aponta para as Configurações -----
      await openBluetooth({ btPair: false })
      await shot('parear-bt-12-sem-capacidade')
      const linux = await buttons()
      console.log('  sem btPair: sem botão "Parear novo":', ok(!linux.includes('Parear novo')))
    },
  }
}
