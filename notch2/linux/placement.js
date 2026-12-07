// @ts-check
'use strict'
// Mensagem `placement` do Linux: o notch fica fixo no topo da tela principal (sem arrastar, sem ilha, sem dock).
// Formato = interface `Placement` de ui/src/lib/settings.ts. Montada num lugar só: se o contrato mudar, muda aqui.

function placementMessage() {
  return { type: 'placement', dx: 0, floating: false, up: false, dragging: false, moved: false, layout: 'notch', edgeGap: 30 }
}

module.exports = { placementMessage }
