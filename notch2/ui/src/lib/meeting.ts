// Links de reunião (Meet, Teams, Zoom) achados nos eventos da agenda. Só https desses domínios;
// o host confere de novo antes de abrir

const HOSTS = ['meet.google.com', 'teams.microsoft.com', 'teams.live.com']

/** Link de reunião permitido? (https, porta padrão, sem usuário, domínio conhecido) */
export function isMeetingUrl(text: string) {
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || text.length > 2048) return false
  const host = url.hostname.toLowerCase()
  return HOSTS.includes(host) || host === 'zoom.us' || host.endsWith('.zoom.us')
}

/** Primeiro link de reunião nos textos (na ordem dada); null se nenhum */
export function findMeetingUrl(texts: (string | undefined)[]) {
  for (const text of texts) {
    if (!text) continue
    for (const match of text.matchAll(/https:\/\/[^\s"'<>\\|]+/gi)) {
      const url = match[0].replace(/[.,;:)\]>]+$/, '') // pontuação colada no fim do link
      if (isMeetingUrl(url)) return url
    }
  }
  return null
}
