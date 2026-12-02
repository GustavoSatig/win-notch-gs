// Tela do notch: atualiza os numeros e controla abrir/fechar a pilula
const pilula = document.getElementById('pilula');
const el = (id) => document.getElementById(id);

// Cor da barra conforme o uso: verde (<60%), amarelo (<85%), vermelho
const corUso = (pct) => (pct < 60 ? '#34d399' : pct < 85 ? '#fbbf24' : '#f87171');

// Mouse em cima: abre a pilula e passa a receber cliques
pilula.addEventListener('mouseenter', () => {
  pilula.classList.add('aberta');
  window.notch.mouseNaPilula(true);
});

// Mouse saiu: fecha a pilula e os cliques voltam a atravessar
pilula.addEventListener('mouseleave', () => {
  pilula.classList.remove('aberta');
  window.notch.mouseNaPilula(false);
});

// dados = { cpu: %, ram: { pct, gb }, hora: Date }
window.notch.aoReceberDados((dados) => {
  const hora = new Date(dados.hora);
  el('hora').textContent = hora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  el('cpu').textContent = dados.cpu;
  el('cpu2').textContent = dados.cpu + '%';
  el('ram').textContent = dados.ram.gb + ' GB';

  el('barra-cpu').style.width = dados.cpu + '%';
  el('barra-cpu').style.background = corUso(dados.cpu);
  el('barra-ram').style.width = dados.ram.pct + '%';
  el('barra-ram').style.background = corUso(dados.ram.pct);
});
