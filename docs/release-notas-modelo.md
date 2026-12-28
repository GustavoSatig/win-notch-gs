# Modelo das notas de uma release do Notch

Texto do corpo da release (`gh release create vX --verify-tag --title "Notch vX" --notes-file <arquivo>`). O corpo é o que vem depois da linha `---` e **sai pronto do comando abaixo**, com a versão e os itens de "O que mudou"; grave num arquivo **fora do repositório** e publique **sem** `--prerelease` e **sem** `--draft` (o `/releases/latest` ignora os dois e os comandos abaixo deixariam de achar a versão).

```
node scripts/notas-release.mjs X.Y.Z <arquivo>
```

> **Novidades:** são escritas uma vez só, em `notch2/ui/src/data/novidades.json` (até 12 itens por versão e 140 caracteres por texto; `so` = `windows` ou `linux`; preencha a `data`). O notch mostra as mesmas depois de atualizar (Ajustes › Sobre › O que mudou), então mudança de texto se faz lá, não aqui nem na release. O workflow falha se a tag não tiver itens.
>
> O exe e a linha do Win+R só valem depois que a release traz o `Instalar-Notch.exe` e o `janela.ps1` (jobs `janela` e `janela-anexar` do workflow). Se esses jobs falharem, o pacote e o comando do console saem do mesmo jeito: nesse caso apague os jeitos 1 e 2 do corpo e deixe só o 3. A linha do Win+R foi ensaiada no Avell em 27/12/2026, com o Smart App Control ligado, e entra no corpo; antivírus ainda pode barrar esse formato.
>
> Só publique com este corpo depois que `scripts/instalar.ps1` e `notch2/linux/instalar-linux.sh` estiverem no repositório (partes 3 e 4 do plano `docs/planos/instalador.md`). O workflow confere no fim se as duas linhas de instalar estão no corpo e avisa (sem falhar) quando faltam.

---

## Notch vX.Y.Z

### O que mudou
<!-- novidades -->

### Instalar ou atualizar

**Windows**: três jeitos, do mais simples ao mais manual. Todos instalam e atualizam, sem administrador.

1. **Baixe o [`Instalar-Notch.exe`](https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/Instalar-Notch.exe) e dê dois cliques.** Abre uma janela com um botão **Instalar** (ou **Atualizar**, se já tem o notch) e mostra o andamento. Ele não tem assinatura digital, então o Windows avisa **"O Windows protegeu o computador"**: clique em **Mais informações** e depois em **Executar assim mesmo**. Se o seu PC usa o Smart App Control, ele bloqueia o exe sem esse botão: use o jeito 2 ou 3.
2. **Se o Windows bloquear o exe:** aperte **Win+R**, cole a linha abaixo e dê Enter. Abre a mesma janela, e um console fica visível por trás (pode deixar). Se a janela não abrir em 20 segundos, olhe o console: costuma ser internet ou bloqueio do antivírus. Antivírus ou TI barrando a linha: não contorne, use o jeito 3.

```
powershell -nop -c "irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/janela.ps1|iex"
```

3. **Pelo console, sem janela:** cole no `cmd`, no PowerShell ou no Win+R. A mesma linha instala e atualiza.

```
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; irm https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar.ps1 | iex"
```

Na janela dá para desmarcar **Abrir junto com o Windows** e **Mostrar o Claude Code no notch**; a escolha vale também para o Atualizar do próprio notch.

**Linux** (sessão X11; feito no Mint com i3 e Cinnamon, outros desktops testados em containers): cole num terminal. A mesma linha instala e atualiza.

```
curl -fsSL https://github.com/GustavoSatig/win-notch-gs/releases/latest/download/instalar-linux.sh | sh
```

**Atualizar depois:** no próprio notch, em **Ajustes › Sobre › Atualizar** (aparece quando há versão nova). Dá para repetir a linha acima, que também atualiza.

### Requisitos
- **Windows:** 10 ou 11, 64 bits. A janela (jeitos 1 e 2) pede o PowerShell 5.1 que já vem no Windows. WebView2 Runtime (já vem no Windows 11; no 10: `winget install --id Microsoft.EdgeWebView2Runtime -e`). Não precisa de administrador, de Node nem de git: sem Node no PC, o instalador oferece baixar o Node.js portátil oficial (nodejs.org) só para a integração com o Claude Code.
- **Linux:** x86_64, sessão **X11** (Wayland não funciona), `curl`, `tar`, `sha256sum` e `unzip` (ou `python3`). Não precisa de Node nem de root: o instalador baixa o Electron oficial e confere o sha256.
- Quem usa o Claude Code: reabra o VS Code, os terminais e o Claude Desktop depois de instalar, para eles enxergarem a integração.

### Onde ficam as coisas
- **Programa:** Windows `%LOCALAPPDATA%\Programs\Notch`; Linux `~/.local/share/gustavo-notch`.
- **Seus dados** (ajustes, histórico, config): Windows `%LOCALAPPDATA%\gustavo-notch`; Linux `~/.local/state/gustavo-notch`. Atualizar e desinstalar **não apagam** os dados.
- No Windows o notch aparece em Configurações › Aplicativos instalados, com Desinstalar.

### Conferir o que baixou
Cada anexo tem um `.sha256` (formato do `sha256sum`). Anexos: `notch-windows.zip`, `notch-linux.tar.gz`, `instalar.ps1`, `instalar-linux.sh`, `Instalar-Notch.exe`, `janela.ps1` e `notch-ui-dist.zip` (para clones sem Node), cada um com o seu `.sha256`. O `.sha256` do exe e do `janela.ps1` pega download corrompido; **não prova quem fez o arquivo** (não há assinatura digital).
