// Spike da janela: abre só a janela do notch (estratégia A) com uma página de teste, sem a interface.
// Uso (dentro do Xvfb com o i3): electron --ozone-platform=x11 tools/spike-janela.js
//   SPIKE_OPAQUE=1   força janela opaca (como se não houvesse compositor)
//   SPIKE_ZOOM=1.15  zoom do tamanho (padrão 1)
//   SPIKE_OFFSET_Y=0 deslocamento vertical
// Página: retângulo vermelho (clicável) no topo, quadrado azul fora da área clicável. Cliques que chegam viram linhas "CLIQUE ..." no stdout.
const path = require('node:path')
const { app, BrowserWindow, screen } = require('electron')
const { XConnection } = require('../wm/x11')
const { detectWm, hasCompositor } = require('../wm/detect')
const i3ipc = require('../wm/i3-ipc')
const { createNotchWindow } = require('../window')

const HTML = `<!doctype html><meta charset=utf-8><body style="margin:0;background:transparent;overflow:hidden">
<div id=n style="position:absolute;left:300px;top:0;width:300px;height:40px;background:#c33;border-radius:0 0 18px 18px"></div>
<div id=o style="position:absolute;left:100px;top:100px;width:200px;height:200px;background:#36c"></div>
<script>
for (const id of ['n','o']) document.getElementById(id).addEventListener('mousedown', () => console.log('CLIQUE ' + id))
addEventListener('focus', () => console.log('FOCO janela')); addEventListener('blur', () => console.log('BLUR janela'))
</script>`

app.whenReady().then(async () => {
  const conn = await XConnection.open()
  const wm = await detectWm(conn, { timeoutMs: 3000 })
  const compositor = process.env.SPIKE_OPAQUE ? false : await hasCompositor(conn)
  const i3Socket = await i3ipc.socketPath({ rootProperty: () => conn.getText(conn.root, 'I3_SOCKET_PATH') })
  console.log('WM', JSON.stringify(wm), 'compositor', compositor, 'i3', i3Socket, 'display', JSON.stringify(screen.getPrimaryDisplay().bounds), 'scale', screen.getPrimaryDisplay().scaleFactor)
  const w = createNotchWindow({
    BrowserWindow, screen, conn, wm, compositor,
    url: 'data:text/html;charset=utf-8,' + encodeURIComponent(HTML),
    preload: path.join(__dirname, '..', 'preload.js'), opaqueCss: '', log: (m) => console.log('LOG', m),
    zoom: Number(process.env.SPIKE_ZOOM || 1), offsetY: Number(process.env.SPIKE_OFFSET_Y || 0), i3Socket,
  })
  w.win.webContents.on('console-message', (e) => console.log(e.message))
  w.win.webContents.once('did-finish-load', async () => {
    await w.show()
    w.setBounds({ x: 300, y: 0, w: 300, h: 40 })
    console.log('PRONTO xid=' + w.xid + ' hex=0x' + w.xid.toString(16))
  })
  process.on('SIGUSR1', () => { w.setKeyboard(true); console.log('TECLADO on') })
  process.on('SIGUSR2', () => { w.setKeyboard(false); console.log('TECLADO off') })
  w.win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML))
})
app.on('window-all-closed', () => app.quit())
