// Processo principal: cria a janela do notch e coleta os dados do sistema
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const os = require('os');
const path = require('path');

// Tamanho da janela (transparente). A pilula visivel e menor e fica no centro.
const LARGURA = 460;
const ALTURA = 170;

// Intervalo de atualizacao dos dados, em ms
const INTERVALO = 1000;

let janela = null;
let cpuAnterior = os.cpus();

// Garante que so existe um notch aberto por vez
if (!app.requestSingleInstanceLock()) app.quit();

// Calcula o uso de CPU (%) comparando os tempos atuais com a leitura anterior
function usoCpu() {
  const atual = os.cpus();
  let ocioso = 0;
  let total = 0;
  atual.forEach((cpu, i) => {
    const antes = cpuAnterior[i].times;
    const agora = cpu.times;
    const totalAntes = Object.values(antes).reduce((a, b) => a + b, 0);
    const totalAgora = Object.values(agora).reduce((a, b) => a + b, 0);
    total += totalAgora - totalAntes;
    ocioso += agora.idle - antes.idle;
  });
  cpuAnterior = atual;
  return total ? Math.round((1 - ocioso / total) * 100) : 0;
}

// Uso de RAM: % e GB usados
function usoRam() {
  const total = os.totalmem();
  const usado = total - os.freemem();
  return { pct: Math.round((usado / total) * 100), gb: (usado / 1024 ** 3).toFixed(1) };
}

function criarJanela() {
  // Centraliza no topo da tela principal
  const { width } = screen.getPrimaryDisplay().workAreaSize;

  janela = new BrowserWindow({
    width: LARGURA,
    height: ALTURA,
    x: Math.round((width - LARGURA) / 2),
    y: 0,
    frame: false,          // sem barra de titulo
    transparent: true,     // fundo invisivel, so a pilula aparece
    resizable: false,
    skipTaskbar: true,     // nao aparece na barra de tarefas
    hasShadow: false,
    focusable: false,      // nao rouba o foco do app que voce esta usando
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: true // economiza CPU quando escondido
    }
  });

  // Fica acima de tudo (inclusive janelas maximizadas)
  janela.setAlwaysOnTop(true, 'screen-saver');

  // Cliques atravessam a area transparente; a pilula reativa ao passar o mouse
  janela.setIgnoreMouseEvents(true, { forward: true });

  janela.loadFile('index.html');
}

// Renderer avisa quando o mouse entra/sai da pilula
// dentro = true -> janela recebe cliques | false -> cliques atravessam
ipcMain.on('mouse-na-pilula', (_evento, dentro) => {
  if (janela) janela.setIgnoreMouseEvents(!dentro, { forward: true });
});

app.whenReady().then(() => {
  criarJanela();

  // Envia os dados do sistema para a tela a cada INTERVALO
  setInterval(() => {
    if (!janela) return;
    janela.webContents.send('dados', { cpu: usoCpu(), ram: usoRam(), hora: new Date() });
  }, INTERVALO);
});
