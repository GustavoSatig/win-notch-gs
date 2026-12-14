// Modo fino (Modo Notch): a linha de repouso no topo, no lugar da faixa e do Neko pendurado. Só a cor e o brilho:
// a cor vem de --thin-c (a da borda do Estilo, ou a do humor; ver thinLineColor em lib/style.ts) e o brilho é a camada .notch-glow do próprio notch
// (styles/thin.css), que some com o brilho desligado no Estilo. Nada de texto, chip nem botão: o mouse parado nela abre o painel.
export function ThinLine() {
  return <div className="notch-thin-line" data-part="thin-line" aria-hidden />
}
