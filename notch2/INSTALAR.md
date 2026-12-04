# Instalar o Notch 2.0 em outra máquina

Guia para o Claude Code (ou para quem for instalar) num note que **não** é o Avell A65 do Gustavo.
Exemplo: o ThinkPad do trabalho.

## Leia antes
- Aqui só se instala o **Notch 2.0** (`notch2/` + hooks do Claude em `notch/claude/`).
- **Não** rode as fases do `PLAN.md` nem os scripts de `scripts/` que mexem no sistema. Eles foram feitos para o Avell:
  - `ajustes-note.ps1`, `bandeja-intel.ps1`, `celular*.ps1`, `avell-modo.ps1`.
- O `CLAUDE.md` da raiz descreve o Avell. Das regras dele, valem aqui:
  - não desinstalar nada;
  - instalar só com `winget install --id <id> -e`;
  - nunca abrir porta de entrada;
  - avisar antes de comando de admin;
  - `.ps1` com acento precisa de BOM UTF-8.
- Máquina da empresa: não contorne política do TI (AppLocker, WDAC, GPO, antivírus).
  - Se a verificação acusar bloqueio, pare e explique o que precisa ser liberado.
- Nada aqui pede admin.
  - Só o FPS de jogo pede (`scripts/fps-permissao.ps1`), e ele é opcional.

## Requisitos
- Windows 10 ou 11, 64 bits.
- Windows PowerShell 5.1 (já vem no Windows). O instalador roda nele mesmo se for chamado pelo `pwsh`.
- Node.js 20.19 ou mais novo: `winget install --id OpenJS.NodeJS.LTS -e`. Depois, abra um terminal novo.
- WebView2 Runtime: já vem no Windows 11. No 10: `winget install --id Microsoft.EdgeWebView2Runtime -e`.
- Internet, para:
  - as DLLs do WebView2 SDK (nuget.org);
  - as dependências da interface (registry do npm).

## Instalar
Na raiz do repositório:

```powershell
# 1. Só confere os requisitos (não muda nada)
powershell -ExecutionPolicy Bypass -File .\scripts\instalar-notch.ps1 -Verificar

# 2. Instala
powershell -ExecutionPolicy Bypass -File .\scripts\instalar-notch.ps1
```

O que o passo 2 faz:
1. Baixa as DLLs do WebView2 SDK para `notch2/host/lib`. O script confere se cada DLL tem assinatura válida da Microsoft.
2. Roda `npm ci` + `npm run build` em `notch2/ui`. O resultado vai para `notch2/ui/dist`.
3. Instala os hooks do Claude Code em `~/.claude/settings.json`. Antes, faz um backup `settings.json.bak-<data>`.
   - Use `-SemClaude` para pular este passo.
4. Faz o notch abrir com o Windows e coloca "Notch" no Menu Iniciar.
   - Use `-SemIniciar` para pular este passo.
5. Abre o notch fora do terminal, para ele não fechar junto com o terminal.
   - Se já houver um notch aberto, ele fecha sozinho e o novo abre no lugar.

Para conferir que funcionou:
- O notch aparece no topo da tela.
- Abra o log em `%LOCALAPPDATA%\gustavo-notch\notch2.log`. A linha `Iniciado v…` deve aparecer sem erro depois dela.
- Numa sessão nova do Claude Code, o mascote reage. Hooks só valem em sessões abertas **depois** da instalação.

## O notch sumiu
Win, digite "Notch", Enter.
- Fechado pelo ⏻: o atalho abre o notch.
- Aberto mas sumido (processo vivo, nada na tela): o atalho pede para ele fechar e abre de novo.
  - Se ele não responder em 15 s, o atalho encerra o processo à força.
- Leva uns 10 s para aparecer.
- Também confira se ele não está no outro monitor (menu do botão direito → "Outra tela").

## O que se adapta sozinho
| Recurso | Com | Sem |
| :--- | :--- | :--- |
| Modo de desempenho | App Avell Custom Control: Office / Balance / Turbo | Modo de energia do Windows: Eficiência / Equilíbrio / Turbo (o mesmo de Configurações → Energia) |
| GPU / VRAM | `nvidia-smi` no PATH | As linhas somem |
| Atalho da Avell e "Avell em Turbo" no Modo Jogo | App da Avell | Somem |
| Bateria de acessórios | Razer (mouse e fone) e GameSir Nova (receptor); qualquer aparelho Bluetooth conectado que informa bateria ao Windows (fone, mouse, teclado); mouse USB genérico (receptor 2.4 GHz ou com fio) aparece só como "conectado" | Nada aparece |
| Bateria do note | Note com bateria | "sem bateria" |
| FPS | Permissão do `fps-permissao.ps1` (admin, opcional) | O notch funciona; só não mede FPS |

Config, agenda, apps fixados e fila ficam em `%LOCALAPPDATA%\gustavo-notch\`, fora do repositório:
- `config.json`
- `agenda.json` / `agenda.ics`
- `apps.json`
- `fila.json`

Uma máquina nova começa limpa.
- **Agenda**: o link secreto do Google Agenda se cola pelo próprio notch. Clique no relógio na aba Agora.
- **Modo Jogo**: por padrão não fecha nada. Configure na engrenagem do botão.

## Máquina da empresa: o que pode barrar
- **PowerShell em `ConstrainedLanguage`** (AppLocker/WDAC): o host não roda. Precisa de exceção do TI.
- **GPO com `AllSigned`**: bloqueia os `.ps1`. O `-ExecutionPolicy Bypass` não vence GPO.
- **Smart App Control ou WDAC**: bloqueiam exe/dll sem assinatura. O notch foi feito para passar:
  - as DLLs do WebView2 são assinadas pela Microsoft;
  - o C# é compilado em memória;
  - o Node.js é assinado.
- **Proxy da empresa**: pode barrar o nuget.org ou o npm.
  - Configure o proxy do npm (`npm config set proxy …`).
  - Ou baixe as DLLs em outra rede.
- **Antivírus**: pode estranhar o PowerShell escondido do atalho de inicialização. Se ele avisar, mostre o `notch2/host/notch2.ps1` ao TI.

## Atualizar
Depois de um `git pull`, rode o instalador de novo.
- Ele rebuilda a interface e reabre o notch.
- Ele não apaga config.

## Desfazer
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\iniciar-com-windows.ps1 -Remover   # não abre mais com o Windows
node .\notch\claude\instalar-hooks.js --remover                                          # tira só os hooks do notch
```
Depois:
1. Feche o notch: botão ⏻ no notch.
2. Apague `%LOCALAPPDATA%\gustavo-notch`, se quiser zerar config, agenda e apps.
