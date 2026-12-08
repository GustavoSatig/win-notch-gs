# Pacotes do Neko: exemplo

Um bicho (`coelho.json`) e um enfeite (`flor.json`) para copiar e trocar com os amigos.

## Como instalar
1. Ajustes › Neko › Aparência › **Abrir pasta** (cria e abre a pasta `neko` dentro da pasta de dados do notch: `%LOCALAPPDATA%\gustavo-notch\neko` no Windows, `~/.local/state/gustavo-notch/neko` no Linux).
2. Copie os `.json` para lá. Aparecem sozinhos, com a etiqueta "Importado" (se não aparecer, **Recarregar**).
3. Arquivo com problema aparece na lista de avisos com o motivo; os outros continuam valendo.

## Regras
- Até 32 arquivos, de até 64 KB cada. Um arquivo = um bicho ou um enfeite.
- Bicho: `{ "format": 1, "id": "...", "name": "...", "gradient": [cor, cor], "anchors": {...}, "body": [formas] }` e, se quiser, `cheeks`, `faces` (um rosto por humor: `idle`, `working`, `waiting`, `done`, `sleepy`, `tired`, `limit`), `author` e `crisp` (pixel art).
- Enfeite: `{ "format": 1, "id": "...", "name": "...", "slot": "head" | "face" | "neck", "shapes": [formas] }`, desenhado nas posições do Neko (cabeça 32,12; olhos 32,37; pescoço 32,52): o notch leva até as âncoras de cada bicho.
- `id`: só `a-z`, `0-9` e `-`, até 32. Se for igual ao de um bicho ou enfeite que já vem no notch, vale o de fábrica (com aviso).
- Formas: `rect` (`x y w h`, `rx`), `circle` (`cx cy r`), `ellipse` (`cx cy rx ry`) e `path` (`d` só com comandos SVG e números). Tudo dentro da caixa 2..62 de um quadro 64x64; até 120 formas.
- Cores: `#RRGGBB` ou os nomes `body` (degradê do bicho), `mood` (cor do humor), `ink`, `light`, `dark`, `blush`, `none`.
- Opcional em cada forma: `stroke`, `sw` (0,5 a 4), `opacity`, `strokeOpacity`, `cap`/`join` (`"round"`), `rotate` (`[graus, cx, cy]`), `mirror` (desenha também espelhado no meio) e `part` (`ears`, `body`, `tail`, `eyes`, `mouth`, `extra`).
- Nada de SVG cru, imagem, link ou texto: o que não está na lista é ignorado ou recusa o arquivo.

O formato completo (com as mensagens de erro) está em `notch2/ui/src/lib/neko-skin.ts`.
