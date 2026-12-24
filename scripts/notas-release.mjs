// Corpo da release: junta docs/release-notas-modelo.md com as novidades da versão (notch2/ui/src/data/novidades.json) e grava em UTF-8.
// Uso: node scripts/notas-release.mjs 0.10.0 <arquivo fora do repositório>      (aceita também a tag, v0.10.0; sem o arquivo, só imprime)
// Não usar ">" no PowerShell 5.1: ele regrava a saída em outra codificação e estraga os acentos.
// Sai com código 1 se a versão não tem novidades escritas ou se o modelo perdeu uma marca. Só Node, sem dependência.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

const MODEL = new URL('../docs/release-notas-modelo.md', import.meta.url)
const NEWS = new URL('../notch2/ui/src/data/novidades.json', import.meta.url)
const MARK = '<!-- novidades -->'
const ONLY = { windows: 'só no Windows', linux: 'só no Linux' }

/** As novidades de uma versão em Markdown: grupo em negrito e uma linha por item, com onde fica e em qual sistema */
export function newsMarkdown(items) {
  const groups = new Map()
  for (const item of items) groups.set(item.grupo, [...(groups.get(item.grupo) ?? []), item])
  return [...groups]
    .map(([group, list]) => {
      const lines = list.map((item) => {
        const extra = [item.onde, ONLY[item.so]].filter(Boolean).join('; ')
        return `- ${item.texto}${extra ? ` (${extra})` : ''}`
      })
      return `**${group}**\n${lines.join('\n')}`
    })
    .join('\n\n')
}

/** O corpo inteiro: o que vem depois da primeira linha "---" do modelo, com a versão e as novidades no lugar das marcas */
export function releaseBody(model, news, tag) {
  const version = String(tag ?? '').replace(/^v/, '')
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('diga a versão: node scripts/notas-release.mjs 0.10.0')
  const items = news.versoes?.find((v) => v.versao === version)?.itens ?? []
  if (items.length === 0) throw new Error(`a versão ${version} não tem novidades em notch2/ui/src/data/novidades.json`)
  const [, ...rest] = model.replace(/\r\n/g, '\n').split('\n---\n')
  const body = rest.join('\n---\n').trim()
  for (const mark of [MARK, 'vX.Y.Z']) if (!body.includes(mark)) throw new Error(`docs/release-notas-modelo.md está sem "${mark}" depois da linha ---`)
  return body.replaceAll('vX.Y.Z', `v${version}`).replace(MARK, () => newsMarkdown(items)) + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const body = releaseBody(fs.readFileSync(MODEL, 'utf8'), JSON.parse(fs.readFileSync(NEWS, 'utf8')), process.argv[2])
    if (process.argv[3]) fs.writeFileSync(process.argv[3], body)
    else process.stdout.write(body)
  } catch (error) {
    console.error('notas-release: ' + error.message)
    process.exitCode = 1
  }
}
