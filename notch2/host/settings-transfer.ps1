# ---------- LEVAR OS AJUSTES PARA OUTRO PC ----------
# Encaixe da parte 4 (docs/planos/perfis.md §6): o notch2.ps1 já entrega as mensagens aqui; por enquanto não faz nada e a capacidade settingsTransfer é falsa.
# Usa:       nada por enquanto
# Expõe:     $SETTINGS_TRANSFER_READY, Invoke-SettingsTransferAction
# Mensagens: settingsTransfer, settingsExport, settingsImportPick, settingsImportApply, settingsImportCancel, settingsImportUndo (da interface); settingsTransfer (para a interface)

$SETTINGS_TRANSFER_READY = $false   # capacidade settingsTransfer (capabilities.ps1)

function Invoke-SettingsTransferAction($msg) { }
