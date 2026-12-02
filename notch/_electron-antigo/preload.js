// Ponte segura entre a tela (index.html) e o processo principal
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notch', {
  // Recebe os dados do sistema (cpu, ram, hora)
  aoReceberDados: (callback) => ipcRenderer.on('dados', (_e, dados) => callback(dados)),
  // Avisa se o mouse esta em cima da pilula (true/false)
  mouseNaPilula: (dentro) => ipcRenderer.send('mouse-na-pilula', dentro)
});
