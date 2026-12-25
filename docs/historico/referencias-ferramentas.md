> **Histórico.** Texto de dezembro de 2026, guardado inteiro. O que vale hoje está em `docs/README.md`.
<!-- fim do cabeçalho -->

# Referências: ferramentas parecidas com o notch (11/12/2026)

> Pesquisa do planejador, só leitura de README/wiki (nenhum código aberto, nada instalado). **[V]** = conferido na fonte; **[S]** = suposição, testar antes. Nada daqui começou: cada item só vira fase (`Hub - notch #N`) quando o Gustavo pedir.

O notch é MIT (`LICENSE`): código MIT de terceiros pode entrar mantendo o aviso de copyright; código GPL/AGPL **não** (obrigaria o repo a mudar de licença).

## Resumo por ferramenta

| Ferramenta | Licença | Roda com o SAC? | Usar junto? | O que aproveitar |
| :--- | :--- | :--- | :--- | :--- |
| [EarTrumpet](https://github.com/File-New-Project/EarTrumpet) | MIT [V] | sim, Store assinada [V] | não precisa | mixer por app, trocar saída padrão |
| [Flow Launcher](https://github.com/Flow-Launcher/Flow.Launcher) | MIT [V] | provavelmente não, sem assinatura [V/S] | não | busca/launcher com prefixos (`>` comandos, `=` cálculo) |
| [phonebox](https://github.com/ersinkoc/phonebox) | MIT [V] | agente do PC sem assinatura [V/S] | não | protocolo para o app Android, previsão da cota, API local de push |
| [Seelen UI](https://github.com/eythaann/Seelen-UI) | AGPL-3.0 [V] | sim, assinado [V] | **não**: troca a barra e tem dock próprio, briga com o notch | só ideias: launcher tipo Rofi, áreas de trabalho, temas |
| [Windhawk](https://github.com/ramensoftware/windhawk) | GPL-3.0 [V] | exe assinado; DLLs dos mods provavelmente não [S] | **não**: injeta em quase todo processo, risco com FACEIT/Gamers Club | só a técnica, como referência |

"Phonebox" = `ersinkoc/phonebox` (Android antigo como painel de mesa do PC, por USB ou Tailscale, HTTPS com certificado fixado, pareamento por QR). Parecidos: Sefirah, Neptune, Phone Link.

## Ideias para o notch

| Ideia | Fonte | Onde entra | Tamanho |
| :--- | :--- | :--- | :--- |
| Mixer de áudio por app (volume, mudo, pico) e trocar a saída padrão | EarTrumpet | módulo de mídia/áudio | M |
| Teste do KDE Connect pela CLI (abaixo) — **arquivado (16/12)** | — | decide a ideia 2 de `ideias-para-depois.md` | P |
| API local do notch: ações por ID (arquivo de pedido ou pipe), só local | phonebox | host | M |
| Busca/launcher no notch: apps (`shell:AppsFolder`), cálculo, comandos do notch | Flow, Seelen | aba Buscar + atalho | M/G |
| Previsão de quando a cota do Claude acaba (ritmo de uso) e hora do reset | phonebox | Claude › Uso da IA | P |
| Allow/Deny do Claude pelo celular | phonebox | depois do app Android | M |
| Indicador de áreas de trabalho virtuais | Seelen | dock/barra | P/M |

Fora: instalar Seelen, Windhawk, Flow ou o agente do phonebox; copiar código GPL/AGPL. Mandar um app para outro dispositivo de saída usa API não documentada que pode quebrar no Insider [S].

## Conexões (ideias 2 e 3 de `ideias-para-depois.md`)
> **Atualização (16/12/2026):** o **KDE Connect foi arquivado** e o "app Android próprio" virou a **PWA** (decisão "sem APK"). O texto desta seção é histórico.

- **KDE Connect no Windows:**
  - A config fica em `%LOCALAPPDATA%\Packages\KDEe.V.KDEConnect_*\LocalCache\Local\kdeconnect\<aparelho>\` (já usada em `scripts/celular*.ps1`).
  - A `kdeconnect-cli` tem `-l`, `--ping-msg`, `--ring`, `--share`, `--list-notifications` e no Windows fala com o `dbus-daemon.exe` do pacote [V parcial]. Se o SAC deixar executar de dentro do pacote da Store [S], o notch mostra o celular conectado e ganha "tocar o celular" e "mandar arquivo".
  - **Bateria e mídia do celular não vêm:** a CLI não tem bateria (bug KDE 505252) e o plugin de bateria saiu da versão da Store (bug 479722) [V].
  - Teste curto no Avell: achar `kdeconnect-cli.exe`, `Get-AuthenticodeSignature`, rodar `-l`.
  - Pesquisa 2 (11/12, Sonnet): um relato de usuário da versão Store diz que o `kdeconnect-cli` roda e o `kdeconnect-sms` não ([fórum KDE](https://discuss.kde.org/t/launch-sms-window-by-default/49951)); o exe fica em `WindowsApps\KDEe.V.KDEConnect_<versão>\bin\` (caminho muda a cada versão). Assinatura de cada exe, lista de comandos que funcionam e o "Executar comando" depois da 25.04 (bug 503575) estão sem fonte. D-Bus direto não vale o esforço. Arquivo mandado pelo celular cai numa pasta configurável: o notch pode vigiar com `FileSystemWatcher`.
  - Teste no Avell (sem admin, ~5 min): `Get-AppxPackage *KDEConnect*` (pegar `InstallLocation`), listar a pasta `bin`, `Get-AuthenticodeSignature` nos exes, `Get-Command kdeconnect-cli` e `kdeconnect-cli -l`.
  - Notificações do celular só com liberação do Gustavo (mesma regra das notificações do Windows).
- **App Android próprio:** seguir o modelo do phonebox: pareamento por QR com código de conferência, TLS fixado, celular só pede "ação por ID" (comandos e chaves ficam no PC), porta só na interface do Tailscale (regra 4). A API local do notch é o passo comum ao KDE Connect, à busca e ao app.

## Ordem recomendada
**Estado em 16/12/2026:** todos os itens abaixo já foram feitos ou decididos.
1. ~~Teste do KDE Connect (P, no Avell)~~ — **arquivado em 16/12** (decisão do Gustavo: a PWA do celular cobre o que ele queria). O texto da seção "Conexões" acima fica como histórico.
2. ~~Mixer de áudio por app (M)~~ — ✅ feito (Som, volume e mudo por app; medidor de pico em `Hub - notch #2`).
3. ~~Previsão da cota do Claude (P)~~ — ✅ feito (`Hub - notch #3`).
4. ~~API local do notch (M)~~ — ✅ feito (Conexões › Comandos de fora, 12/12).
5. ~~Busca/launcher (M/G)~~ — ✅ feito (Busca › Launcher no notch, `Hub - notch #4`).
