// Fila de prompts: anotados no notch, usados quando o Claude termina (o host guarda em fila.json no LOCALAPPDATA)
export interface QueueItem {
  id: string
  text: string
}
