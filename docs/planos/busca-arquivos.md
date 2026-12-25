# Busca › Arquivos

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> Planejador, 11/12/2026. `PREVIEW_SLOT=72`, **M**. **[V]** conferido; **[S]** suposição. Decidido pela recomendação.

## 1. Objetivo / fora
- Prefixo **`/`** na busca da aba Apps (uma tecla no ABNT2, não briga com `=` e `>`). Sem prefixo, última linha "Procurar “x” nos arquivos" troca para `/x`; o texto só sai do campo quando escolhe essa linha ou digita `/`.
- Enter abre; botão da linha (ou Ctrl+Enter) faz "Mostrar na pasta".
- **Fora:** conteúdo dos arquivos, histórico, copiar caminho, pastas fora do índice, ligar o serviço de indexação (admin).

## 2. Arquivos
- **Novos:**
  - `host/file-search.cs` (`Notch2.FileSearch`): `BuildQuery(words)` pura (só letras e números, até 4 palavras de até 30 caracteres, sem aspas nem curingas no SQL); `SearchAsync` (`OleDbConnection("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")` em `Task.Run`); `Rank` e `Exclude` puras; `Reveal` (`ILCreateFromPathW` + `SHOpenFolderAndSelectItems`).
  - `host/file-search.ps1`: `seq`, cache do último resultado (id → caminho), abridor trocável, timer de 100 ms só com consulta pendente.
  - `host/testes/busca-arquivos.test.ps1`; `ui/src/lib/file-search.ts`, `hooks/use-file-search.ts`, `components/file-results.tsx`; `ui/tools/scenes/busca-arquivos.mjs`, `ui/tools/testes/busca-arquivos.test.mjs`.
- **Blocos curtos:** `notch2.ps1` (dot-source depois de `apps.ps1`; switch depois de `'appsWatch'`); `cs-bundle.ps1` (`'file-search.cs'` e `$CS_BUNDLE_REFS += 'System.Data'`); `modules.ps1` (antes de `appsWatch`: `fileSearch`, `fileOpen` = `'apps'`); capacidade `fileSearch` depois de `perMonitorDpi` nos 3 arquivos; `messages.ts` (depois de `appList` e `appPin`); `lib/launcher.ts` (`kind: 'files'`; corrigir o comentário "o texto nunca vai ao host"); `apps-tab.tsx` (linhas de arquivo, placeholder "/ arquivo", dica do teclado); `tools/testes/launcher.test.mjs`; `CONTRATOS.md` §2.6 e §6.

## 3. Contratos
- U→H `fileSearch { seq, text }`: sem a `/`, até 80 caracteres; `''` cancela e aquece a conexão (mandado ao digitar a `/`).
- H→U `fileResults { seq, state:'ok'|'empty'|'unavailable'|'error', items:{ id, name, folder, kind, modified|null }[] }`: até 12; `folder` com `~`; `kind` `folder|document|picture|music|video|code|archive|other`; `seq` velho descartado.
- U→H `fileOpen { id, action:'open'|'reveal' }`: só ids do último resultado. Executáveis e scripts (`.exe .msi .lnk .bat .cmd .ps1 .vbs .js .wsf .hta .reg .scr .com`): `open` vira `reveal` (Enter nunca roda programa do índice).
- Privacidade: texto só ao host e à consulta local; log só com quantidade e tempo.

## 4. Consulta (conferida)
- `System.ItemUrl` (`file:C:/Users/...`) → tira `file:` e troca `/` por `\`. **Nunca `System.ItemPathDisplay`** (vem traduzido, `C:\Usuários\…`) [V].
- `System.Kind` vem `string[]` ou `DBNull`; `System.Size` `Decimal` [V].
- SQL: `SELECT TOP 60 System.ItemUrl, System.ItemName, System.Kind, System.DateModified FROM SYSTEMINDEX WHERE SCOPE='file:' AND System.FileName LIKE '%p1%' [AND …] ORDER BY System.DateModified DESC`.
- Tempo [V]: 1ª ~1,7 s; seguintes 80–300 ms.
- `Rank`: começa com o texto 3 > começo de palavra 2 > contém 1; empate pela data. `Exclude`: `\AppData\`, `\node_modules\`, `\.git\`, pasta começando com `.`, `$Recycle.Bin`. Data em UTC? [S].

## 5. Passos
1. `.cs` e puras. 2. `.ps1` (`unavailable` se a conexão falhar: WSearch parado). 3. `launcher.ts` e interface: espera de 200 ms, mínimo 2 letras, "Procurando…", ícones lucide por tipo, data relativa.

## 6. Testes da executora
- Puras: injeção (`'`, `%`, `_`, `"`, `--` somem); `ItemUrl` com espaço vira caminho. Consulta real só leitura. `seq` velho descartado; abridor falso (**nunca abrir de verdade**). `cs-bundle.test` (com `System.Data`), host-lint; interface conforme o modo leve (`/` e a linha de sugestão). Cena slot 72: resultados, vazio, indisponível, linha de sugestão.

## 7. Roteiro real
1. `/relat` → resultados < 1 s depois da 1ª. 2. Enter abre; "Mostrar na pasta" seleciona. 3. `.ps1` só mostra na pasta. 4. Avell: `Get-Service WSearch`; desligado → aviso de indisponível.

## 8. Riscos
- WSearch desligado no Avell [S]; índice só nas pastas do usuário (`C:\dev` fora) [S]. OleDb em `Task.Run` [S]. `.cs` quebrado derruba a compilação junta (volta a compilar um por um).
