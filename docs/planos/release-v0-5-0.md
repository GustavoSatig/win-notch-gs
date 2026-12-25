# Release v0.5.0 do Notch 2.0: plano

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

Status: **implementado**: a `v0.5.0` foi publicada em 08/12/2026 e a `v0.5.1` em 10/12/2026 (tags no repositório). A `v0.6.0` saiu em 18/12/2026 pelo mesmo caminho (seção 4). O texto abaixo é o plano original e fica como histórico. Base: `main` em `99ef2f6`.

## 1. O que é uma release aqui e por quê
- Uma release é uma **tag `vX.Y.Z` com uma Release no GitHub**. Ela recebe os anexos `notch-ui-dist.zip` (a interface React já compilada) e `notch-ui-dist.zip.sha256`.
- Serve para a máquina **sem Node** (ex.: ThinkPad do trabalho, sem admin) ter a interface sem compilar nada. O resto (host PowerShell, scripts, hooks) continua vindo do clone do repositório.
- Hoje não existe nenhuma release nem tag: o `Notch.cmd` numa máquina sem Node **falha** na etapa da interface.
- Fora do escopo: empacotar o host, instalador `.exe`/MSI, assinatura de código, atualização automática pelo notch.

## 2. Como o mecanismo funciona hoje
**Quem gera o zip:** `.github/workflows/release-ui.yml` (ativo, nunca rodou).
- Dispara em `release: published` ou na mão (`workflow_dispatch` com a tag).
- Checkout da tag, Node 22, `npm ci` e `npm run build` em `notch2/ui`; grava `dist/.notch-build.json` (`origem:"release"`, release, commit, quando); `zip -r -X` a partir da raiz do `dist`; `sha256sum`; anexa os dois arquivos com `gh release upload --clobber`.
- Declara `contents: write`, então deve funcionar mesmo com a permissão padrão do Actions em `read`.

**Quem baixa:** `scripts/notch.ps1` (`Install-UiFromRelease` / `Step-UiWithoutNode`), chamado pelo `Notch.cmd` (opção 1) ou pelo Sobre.
1. `Find-NodeTool` procura Node 20.19+ (`NOTCH_SEM_NODE=1` finge que não tem).
2. **Com Node:** `npm ci` e `npm run build` só se o hash de `src`, `public`, `index.html`, `vite.config.ts`, `package*.json` e `tsconfig*` mudou. Não toca no GitHub.
3. **Sem Node:** oferece `winget install --id OpenJS.NodeJS.LTS -e` (padrão: não). Recusando, `Step-UiWithoutNode`:
   - `GET https://api.github.com/repos/GustavoSatig/win-notch-gs/releases/latest`, sem token (`NOTCH_RELEASE_API` troca o endereço);
   - se o `dist` já é da mesma `tag_name`, não faz nada;
   - baixa o zip numa pasta temporária e confere o sha256 (do `.sha256` ou do `digest` do asset). **Sem hash, não instala**; hash diferente, descarta;
   - `Expand-ZipSafe` recusa entradas fora da pasta (zip slip) e exige `index.html`;
   - regrava `.notch-build.json` e troca o `notch2/ui/dist` inteiro.
4. A integração do Claude fica desligada sem Node.

**Garantias:** o sha256 protege contra download corrompido; a autenticidade depende da conta do GitHub e do HTTPS. Authenticode só existe nas DLLs do WebView2 (do nuget.org, conferidas em `baixar-webview2.ps1`), não na release.

**Fatos a lembrar:** `/releases/latest` **ignora pré-release e rascunho** (se a v0.5.0 sair como pré-release, a instalação sem Node falha). O índice do git está em LF (o CRLF vem do `core.autocrlf`, sem `.gitattributes`): o zip "Source code" vem em LF, inclusive o `Notch.cmd`. Versões atuais: host `$VERSION = '0.4.0'` (linha 13 de `notch2/host/notch2.ps1`), `notch2/ui/package.json` em `0.1.0`; o notch antigo (`notch/notch.ps1`) se chama "v0.6".

**Falta para a 1ª release:** subir a versão, README e licença, revisão de dados pessoais, criar tag e release, ver o workflow rodar pela primeira vez, testar no ThinkPad sem Node.

## 3. Checklist antes da release
**Versão**
- [ ] `notch2/host/notch2.ps1`: `$VERSION = '0.5.0'` (Edit tool; arquivo com BOM, fim de linha como já está).
- [ ] `notch2/ui/package.json` e lock em `0.5.0`: `npm version 0.5.0 --no-git-tag-version` em `notch2/ui` (muda o hash de `src`: o Avell recompila no próximo `Notch.cmd`).
- [ ] Sobre mostra "Versão 0.5.0"; `notch2.log` mostra `Iniciado v0.5.0`.

**Changelog (notas da release, curadas por área, só funcionalidades do notch)**
- [ ] A partir das seções de status do `NOTCH2.md` e das linhas "Notch 2.0" do `LOG.md`: notch fechado/aberto; Claude Code (sessões, perguntas, fila, uso); mídia e agenda; dock e barra; Wi-Fi, Bluetooth e Docker; Modo Jogo e FPS; instalador.
- [ ] Incluir requisitos, instalação em 3 passos e limitações: sem Node não há integração com o Claude; FPS pede admin; a status line não roda no painel do VS Code; recursos da Avell só com o app da Avell.
- [ ] Nada que mexe no sistema do Avell (firewall, celular, Tailscale), nem IPs, nomes de aparelhos ou caminhos pessoais.

**Repo público: varredura (só leitura)**
- [ ] Segredos nos arquivos atuais e no histórico (`git log -p --all` com padrões de token/chave privada); alertas de secret scanning do repo, se houver acesso.
- [ ] Dados pessoais nos arquivos atuais: IPs de rede privada e nomes de aparelhos em `LOG.md` e `PLAN.md`; caminhos absolutos com o nome do usuário; contexto pessoal no `CLAUDE.md` (decisão do Gustavo).
- [ ] Histórico: há alguns commits antigos com e-mail corporativo na autoria. Decidir entre aceitar (recomendado) e reescrever com force push.
- [ ] `.gitignore` cobre `dist/`, `node_modules/`, `notch2/host/lib/`, `*.log`, `.env*`, `notch-config.json`, `.claude/settings.local.json`; conferir que `git ls-files` não lista nada disso.
- [ ] O zip da release só tem o build de `notch2/ui/src`; conferir que o `src` não tem nada pessoal.

**Licença e README**
- [ ] `LICENSE` (decisão; recomendo MIT). Sem licença, o código é público mas "todos os direitos reservados".
- [ ] `README.md` hoje fala do setup do Avell. Reescrever com o Notch 2.0 em primeiro lugar: o que é, requisitos, instalar (`git clone --branch v0.5.0` ou o "Source code" da release, depois `Notch.cmd` → 1), link para `notch2/INSTALAR.md`, "seus dados ficam em `%LOCALAPPDATA%`", licença. O setup do Avell vira seção secundária.
- [ ] `notch2/INSTALAR.md`: "clone na tag da release" e como atualizar um clone fixado numa tag.
- [ ] `.gitattributes` com `*.cmd text eol=crlf` (o zip "Source code" traz o `Notch.cmd` em CRLF).
- [ ] Descrição do repo no GitHub (`gh repo edit --description`; mexe no GitHub, só com ok do Gustavo).

**Workflow (recomendado):** passo novo no `release-ui.yml`, antes do build, que falha se a tag não bater com o `$VERSION` do host:
```yaml
- name: Versão do host bate com a tag
  run: |
    v=$(grep -oP "^\\\$VERSION\s*=\s*'\K[^']+" notch2/host/notch2.ps1)
    test "v$v" = "$TAG" || { echo "notch2.ps1 diz $v, a tag é $TAG"; exit 1; }
```

## 4. Passo a passo da release (quem roda é o orquestrador, com ok do Gustavo)
1. Commit de preparação na `main` (versão, README, LICENSE, `.gitattributes`, passo do workflow). Gustavo testa; depois push.
2. Conferir localmente: `npm ci && npm run build && npm run lint` em `notch2/ui`; parser em `scripts/notch.ps1` e `notch2/host/notch2.ps1`.
3. `git tag -a v0.5.0 -m "Notch 2.0 v0.5.0"` e `git push origin v0.5.0`.
4. Notas num arquivo fora do repo: `gh release create v0.5.0 --verify-tag --title "Notch 2.0 v0.5.0" --notes-file <notas.md>`. **Sem `--prerelease` e sem `--draft`.**
5. O workflow "Interface pronta (release)" roda sozinho (1 a 3 min): `gh run watch`. Enquanto roda, a instalação sem Node falha com "a última release não tem o arquivo" (esperado).
6. Conferir: `gh release view v0.5.0 --json assets` lista o zip e o `.sha256`; baixar os dois numa pasta vazia e comparar `Get-FileHash -Algorithm SHA256`; o zip tem `index.html`, `assets/` e `.notch-build.json` na raiz.
7. Se o workflow falhar por infraestrutura: `gh workflow run release-ui.yml -f tag=v0.5.0`. Se o código mudou, ver rollback.

Empacotar na mão (só se a Action não der): `tar -a -c -f notch-ui-dist.zip -C notch2/ui/dist .` (o `Compress-Archive` do 5.1 grava `\` nos nomes), `sha256sum` no formato `<hash>  notch-ui-dist.zip` e `gh release upload`.

## 5. Depois da release
**Teste de instalação limpa no ThinkPad (sem admin e sem Node)**
1. Se já existe instalação velha: `Notch.cmd` → 4 Desinstalar (dados à escolha).
2. `git clone --branch v0.5.0 --depth 1 https://github.com/GustavoSatig/win-notch-gs.git %USERPROFILE%\win-notch-gs` (HEAD solto; `git pull` fica desligado, esperado).
3. Com Node instalado, forçar o caminho sem Node: `$env:NOTCH_SEM_NODE='1'; .\Notch.cmd -Acao Instalar`. Sem Node de verdade: dois cliques no `Notch.cmd` → 1 e recusar o winget.
4. Conferir: nenhum pedido de admin; "sha256 conferido"; "pacote da release v0.5.0 instalado"; notch abre em ~10 s; `Notch.cmd` → 2 diz "pacote pronto da release v0.5.0"; `notch2.log` com `Iniciado v0.5.0` sem erro; Sobre mostra 0.5.0; rodar a opção 1 de novo dá "nada a fazer".
5. Caminho sem git (secundário): "Source code (zip)" pelo navegador. Ver se o `Notch.cmd` roda e se Smart App Control, WDAC ou antivírus reclamam da marca de "baixado da internet"; se sim, `Get-ChildItem -Recurse | Unblock-File` (sem admin) e anotar no `INSTALAR.md`.

**Versão nova (v0.5.1, v0.6.0):** subir `$VERSION` e `package.json`, commitar e seguir a seção 4 com tag nova. Máquina com Node e clone na `main`: Sobre → Puxar do GitHub (ou `Notch.cmd` → 1). Máquina sem Node, clone numa tag: `git fetch --tags && git checkout v0.5.1` e `Notch.cmd` → 1. **Nunca** trocar o anexo de uma tag que já saiu (máquinas que já instalaram não baixam de novo): corrigiu, sai tag nova.

**Rollback:** preferir corrigir numa tag nova. Esconder rápido: `gh release edit v0.5.0 --draft=true` (na 1ª release a instalação sem Node volta a falhar com mensagem clara). Apagar de vez: `gh release delete v0.5.0 --cleanup-tag`, só com ok do Gustavo. Máquina já instalada: `git checkout <tag anterior>`, apagar `notch2/ui/dist` e `Notch.cmd` → 1 (os dados em `%LOCALAPPDATA%\gustavo-notch` não são afetados).

## 6. Riscos
- **Pré-release/rascunho** não aparece em `/releases/latest`: a instalação sem Node falha. Mitigação: release normal.
- **Workflow nunca testado:** a 1ª execução é a de verdade. Mitigação: ensaio local (seção 9) e `workflow_dispatch` para repetir.
- **Janela entre publicar e anexar o zip:** alguns minutos com "não tem o arquivo". Aceitável.
- **Host e interface fora de sincronia:** sem Node, quem dá `git pull` na `main` fica com host à frente da interface da última release. Mitigação: clone na tag (orientar no `INSTALAR.md`).
- **Smart App Control:** a release não traz exe nem DLL (só HTML/JS/CSS que o WebView2 assinado carrega). O risco é o zip do código-fonte com marca de internet e políticas da empresa (`ConstrainedLanguage`, `AllSigned`), que o `Notch.cmd` → 2 já detecta.
- **O sha256 vem da mesma release que o zip:** pega arquivo corrompido, não conta comprometida. Atestado de build fica fora de escopo.
- **Visibilidade do repo público:** a release não acrescenta código novo à exposição, só deixa o projeto mais visível; por isso a varredura e a limpeza de dados pessoais (seção 3) vêm antes.
- **LF no zip "Source code":** um `.cmd` em LF normalmente roda, mas não está testado. Mitigação: `.gitattributes`.
- **Confusão de números:** o notch antigo é "v0.6" e o Notch 2.0 sai em v0.5.0; as notas deixam claro que a versão é do Notch 2.0.

## 7. Decisões em aberto (com recomendação)
1. **Numeração:** `v0.5.0` (continua o host 0.4.0). Correção sobe o patch, função nova sobe o minor, 1.0 só com o instalador estável em mais de uma máquina.
2. **Pré-release ou não:** release **normal**, com "versão inicial" no texto.
3. **Changelog:** só nas notas da release, por área; sem `CHANGELOG.md` por enquanto.
4. **Automatizar:** criação **manual** (`gh release create`) + Action atual que anexa o zip, com a checagem tag = `$VERSION`.
5. **Licença:** MIT.
6. **Dados pessoais:** tirar IP e nomes de aparelhos dos arquivos atuais; **não reescrever o histórico** (force push, quebra clones, o conteúdo já foi público).
7. **README:** reescrever focado no Notch 2.0 e **sem print** por enquanto (ou com dados fictícios).
8. **`.gitattributes` para `*.cmd`:** sim.

## 8. Fora de escopo
Empacotar o host ou o app inteiro; instalador `.exe`/MSI ou winget; assinatura de código e atestado de build; atualização automática pelas releases dentro do notch; renomear a pasta de dados `gustavo-notch` e os mutex; reescrever o histórico; Linux (fase AI) e dividir o host (fase AJ); criar a release automaticamente na tag.

## 9. Execução (quando for a hora)
Executor (Sonnet) num worktree `release-v0-5-0` (branch `feature/release-v0-5-0`).

**Arquivos do executor:** a linha do `$VERSION` em `notch2/host/notch2.ps1`; `notch2/ui/package.json` e `package-lock.json`; `.gitattributes` (novo); o passo novo em `.github/workflows/release-ui.yml`.
**Arquivos do orquestrador:** `README.md`, `LOG.md`, `PLAN.md`, `NOTCH2.md`, `notch2/INSTALAR.md`, `LICENSE` e as notas da release (fora do repo).

**Passos:** (1) `$VERSION` = 0.5.0 com o Edit (conferir BOM `EF BB BF`); (2) `npm version 0.5.0 --no-git-tag-version`; (3) criar `.gitattributes`; (4) passo novo no workflow; (5) ensaio de release falsa.

**Testes do executor:** `npm ci && npm run build && npm run lint`; parser PowerShell em `notch2/host/notch2.ps1` e `scripts/notch.ps1`; passo de versão do workflow no Git Bash com `TAG=v0.5.0` (passa) e `TAG=v0.4.0` (falha).

**Ensaio de release falsa (sem GitHub):** zipar o `dist` com `tar -a -c -f` numa pasta temporária; gerar o `.sha256` e um `latest.json` no formato da API (`tag_name`, `assets[].name`, `assets[].browser_download_url`); servir a pasta num servidor `node` em `127.0.0.1` (só loopback, sem regra de firewall); no worktree, com `NOTCH_SEM_NODE=1`, `NOTCH_DATA_DIR=<temp>` e `NOTCH_RELEASE_API=http://127.0.0.1:<porta>/latest.json`, rodar `scripts\notch.ps1 -Acao Instalar -Sim -SemClaude -SemIniciar -SemAbrir`.

| Caso | Esperado |
| :--- | :--- |
| (a) instala | `.notch-build.json` com `origem: release` |
| (b) roda de novo | "nada a fazer" |
| (c) `.sha256` errado | recusa e o `dist` fica intacto |
| (d) sem asset | mensagem clara |
| (e) zip com entrada `../x` | recusa |
| (f) `-Acao Verificar` | "pacote pronto da release" |

Se faltar `notch2/host/lib` no worktree, copiar da main antes. Teste de LF: `git archive --format=zip HEAD` numa pasta temporária, extrair e rodar `cmd /c Notch.cmd -Acao Verificar` (só lê); anotar se o `.cmd` em LF funciona.

**Teste real (orquestrador):** Avell com `Notch.cmd` → 1 (recompila por causa do `package.json`) e Sobre mostrando 0.5.0; depois a release (seção 4) e o roteiro do ThinkPad (seção 5).

## 10. Perguntas para o Gustavo
1. Publicar como release **normal** com o número `v0.5.0`?
2. Licença: MIT, outra ou nenhuma?
3. Tirar IP e nomes de aparelhos do `LOG.md` e `PLAN.md`? Aceita deixar o histórico como está?
4. README novo focado no Notch 2.0: sem print, ou com print de dados fictícios?
5. O ThinkPad tem git e Node? Com Node, posso forçar o teste "sem Node" com `NOTCH_SEM_NODE=1`?
6. Notas só na release (sem `CHANGELOG.md`) e criação manual + Action atual com a checagem de versão: ok?
