# ---------- CAPACIDADES ----------
# Conta à interface o que este host sabe fazer. Chave ausente em caps vale "sim" para a interface
# (um host antigo continua funcionando); a fase de preparação para Linux preenche as chaves.
# Usa: $VERSION, Send-ToUi

# Manda a mensagem capabilities (chamada no ready)
function Send-Capabilities {
    Send-ToUi @{ type = 'capabilities'; platform = 'windows'; shell = 'wpf-webview2'; hostVersion = $VERSION; caps = @{} }
}
