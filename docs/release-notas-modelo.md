# Modelo das notas de uma release do Notch 2.0

Texto do corpo da release (`gh release create vX --verify-tag --title "Notch 2.0 vX" --notes-file <arquivo>`). Copie para um arquivo **fora do repositório**, troque `X.Y.Z` e os itens de "O que mudou", e publique **sem** `--prerelease` e **sem** `--draft` (o `/releases/latest` ignora os dois e os comandos abaixo deixariam de achar a versão).

> Só publique com este corpo depois que `scripts/instalar.ps1` e `notch2/linux/instalar-linux.sh` estiverem no repositório (partes 3 e 4 do plano `docs/planos/instalador.md`). O workflow confere no fim se as duas linhas de instalar estão no corpo e avisa (sem falhar) quando faltam.

---

## Notch 2.0 vX.Y.Z

### O que mudou
- (uma linha por mudança que a pessoa percebe; sem nome de arquivo)

### Instalar ou atualizar

**Windows**: cole no `cmd`, no PowerShell ou no Win+R. A mesma linha instala e atualiza.

```
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
```

**Linux** (Mint com i3, sessão X11): cole num terminal. A mesma linha instala e atualiza.

```
curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
```

**Atualizar depois:** no próprio notch, em **Ajustes › Sobre › Atualizar** (aparece quando há versão nova). Dá para repetir a linha acima, que também atualiza.

### Requisitos
- **Windows:** 10 ou 11, 64 bits. WebView2 Runtime (já vem no Windows 11; no 10: `winget install --id Microsoft.EdgeWebView2Runtime -e`). Não precisa de administrador, de Node nem de git: sem Node no PC, o instalador oferece baixar o Node.js portátil oficial (nodejs.org) só para a integração com o Claude Code.
- **Linux:** x86_64, sessão **X11** (Wayland não funciona), `curl`, `tar`, `sha256sum` e `unzip` (ou `python3`). Não precisa de Node nem de root: o instalador baixa o Electron oficial e confere o sha256.
- Quem usa o Claude Code: reabra o VS Code, os terminais e o Claude Desktop depois de instalar, para eles enxergarem a integração.

### Onde ficam as coisas
- **Programa:** Windows `%LOCALAPPDATA%\Programs\Notch`; Linux `~/.local/share/gustavo-notch`.
- **Seus dados** (ajustes, histórico, config): Windows `%LOCALAPPDATA%\gustavo-notch`; Linux `~/.local/state/gustavo-notch`. Atualizar e desinstalar **não apagam** os dados.
- No Windows o notch aparece em Configurações › Aplicativos instalados, com Desinstalar.

### Conferir o que baixou
Cada anexo tem um `.sha256` (formato do `sha256sum`). Anexos: `notch-windows.zip`, `notch-linux.tar.gz`, `instalar.ps1`, `instalar-linux.sh` e `notch-ui-dist.zip` (para clones sem Node), cada um com o seu `.sha256`.
