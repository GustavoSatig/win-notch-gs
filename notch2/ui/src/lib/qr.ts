import qrcode from 'qrcode-generator'

/** QR Code como caminho SVG (um quadradinho por módulo escuro): sem HTML de terceiros na tela. Texto até ~200 caracteres (nível M) */
export interface QrShape {
  /** lado em módulos, sem a margem */
  size: number
  /** `M x y h1 v1 h-1 z` por módulo escuro */
  path: string
}

export function qrShape(text: string): QrShape {
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  let path = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
  }
  return { size, path }
}
