# Notch no lugar do Windows: o que ainda cai na interface do Windows

> **Estado (25/12/2026): feito.** Vale sobre qualquer status abaixo. Registro: `docs/feito.md`.

> **Status (16/12/2026): as 10 linhas viraram fase e estão na main** (Bandeja › Menu e fechar app, Energia › Menu do ⊞, Central de notificações, Aviso das teclas, Botões que faltam, Ícones do sistema, Parear Bluetooth, Busca › Arquivos, Visão de tarefas em 12/12 e Alt+Tab em 14/12; ver `LOG.md`). Falta o teste no notch real de várias. O texto abaixo é o levantamento original.
>
> Levantamento do planejador (11/12/2026, só leitura). **[V]** conferido; **[S]** suposição. Cada linha vira fase só quando o Gustavo pedir. Regra: a solução é trazer a função para o notch, nunca abrir a tela do Windows.

| Onde | Hoje | Equivalente nas ferramentas | Fase sugerida | Tam. |
| :--- | :--- | :--- | :--- | :--- |
| Bandeja: menu e sair dos apps | "Bandeja do Windows" (Win+B) [V] | RetroBar e zebar: menu do app pela espiã [V] | **Bandeja › Menu e fechar app** (`bandeja-menu-fechar.md`) | G |
| Botão direito no ⊞ | Win+X (`powerMenu`) [V] | Flow: comandos de sistema [S]; Seelen: Iniciar próprio [V] | **Energia › Menu do ⊞**: Bloquear, Suspender, Reiniciar, Desligar, Sair (com confirmação) e Gerenciador de Tarefas, Dispositivos, Terminal | P |
| Central de notificações (Win+N) | "Notificações do Windows" [V] | Seelen: painéis de notificação [V] | **Notificações › Central dentro do notch** (`central-notificacoes.md`) | G |
| Teclas de volume e brilho | Aviso (OSD) do Windows | Seelen: "Custom Flyouts" [V] | **Som e brilho › Aviso próprio das teclas** (antes: teste para esconder o OSD no 26300 [S]) | M |
| Win+A: o que falta | `ms-settings` (avião, luz noturna, hotspot, acessibilidade), Win+P, Win+K [V] | Seelen: painéis próprios [V] | **Configurações rápidas › Botões que faltam**: projetar (`DisplaySwitch.exe`), hotspot (WinRT tethering), avião (rádios) [S]; luz noturna fora (registro não documentado); transmitir não dá | M |
| Ícones do sistema na bandeja | Ejetar USB, uso de microfone/câmera ausentes [V] | — | **Bandeja › Ícones do sistema**: ejetar (`CM_Request_Device_Eject`), microfone/câmera pelo `ConsentStore` (só leitura) [S] | M |
| Parear Bluetooth novo | Configurações do Windows | — | **Bluetooth › Parear aparelho novo** (WinRT `DeviceInformation.Pairing`) [S] | M |
| Busca de arquivos (Win+S) | fora da busca do notch [V] | Flow e Seelen [V] | **Busca › Arquivos** pelo índice do Windows (`Search.CollatorDSO`) [S] | M |
| Visão de tarefas | Win+Tab [V] | Seelen [V] | **Janelas › Visão de tarefas do notch** (grade com miniaturas DWM; trocar de área de trabalho fica fora) | G |
| Alt+Tab | Windows | Seelen [V] | **Janelas › Alt+Tab do notch** (gancho de teclado) | G |
| Tecla Win | abre o Iniciar do Windows (a tecla do notch vem desligada) [V] | — | sem fase: ligar em Ajustes › Teclado | — |
| Calendário, rede, som, bateria, Wi-Fi, Bluetooth, mixer | já no notch [V] | — | — | — |

Fora: banners dos toasts, Win+V/Win+., Snap, Widgets/Copilot, tela de bloqueio, "Não perturbe" (sem API pública), seletor de janelas do Insider no topo.

## Ordem recomendada
1. Bandeja › Menu e fechar app (próxima do host, na frente de "Recentes no menu").
2. Energia › Menu do ⊞ (P).
3. Notificações › Central dentro do notch (depois de "Comandos de fora").
4. Som e brilho › Aviso próprio das teclas (começa por teste de viabilidade).
5. Configurações rápidas › Botões que faltam.
6. Bandeja › Ícones do sistema.
7. Bluetooth › Parear aparelho novo.
8. Busca › Arquivos.
9. Janelas › Visão de tarefas do notch.
10. Janelas › Alt+Tab do notch (opcional).

"Claude › Uso por conta" continua no fim da fila do host.
