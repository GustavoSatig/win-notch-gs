# Commit atual do repositório lido direto de .git (sem rodar o git)
# Usado pelo host (Ajustes › Sobre) e por scripts\notch.ps1. Só define funções.

# Pasta .git de verdade: em worktree, .git é um arquivo com "gitdir: <caminho>"
function Resolve-GitDir([string]$repoRoot) {
    $dot = Join-Path $repoRoot '.git'
    if ([IO.Directory]::Exists($dot)) { return $dot }
    if ([IO.File]::Exists($dot)) {
        $line = ([IO.File]::ReadAllText($dot)).Trim()
        if ($line -match '^gitdir:\s*(.+)$') {
            $dir = $Matches[1].Trim()
            if (-not [IO.Path]::IsPathRooted($dir)) { $dir = Join-Path $repoRoot $dir }
            if ([IO.Directory]::Exists($dir)) { return $dir }
        }
    }
    $null
}

# { commit = hash completo ou $null; branch = nome ou $null (HEAD solto) } ; $null se não for repositório
function Get-GitHeadInfo([string]$repoRoot) {
    try {
        $gitDir = Resolve-GitDir $repoRoot
        if (-not $gitDir) { return $null }
        $headFile = Join-Path $gitDir 'HEAD'
        if (-not [IO.File]::Exists($headFile)) { return $null }
        $head = ([IO.File]::ReadAllText($headFile)).Trim()
        if ($head -match '^[0-9a-f]{40}$') { return @{ commit = $head; branch = $null } }
        if ($head -notmatch '^ref:\s*(.+)$') { return $null }
        $ref = $Matches[1].Trim()
        $branch = $(if ($ref -match '^refs/heads/(.+)$') { $Matches[1] } else { $ref })
        # worktree: as refs ficam na pasta comum (arquivo commondir)
        $dirs = @($gitDir)
        $common = Join-Path $gitDir 'commondir'
        if ([IO.File]::Exists($common)) {
            $c = ([IO.File]::ReadAllText($common)).Trim()
            if (-not [IO.Path]::IsPathRooted($c)) { $c = Join-Path $gitDir $c }
            $dirs += [IO.Path]::GetFullPath($c)
        }
        foreach ($d in $dirs) {
            $refFile = Join-Path $d ($ref -replace '/', '\')
            if ([IO.File]::Exists($refFile)) {
                $hash = ([IO.File]::ReadAllText($refFile)).Trim()
                if ($hash -match '^[0-9a-f]{40}$') { return @{ commit = $hash; branch = $branch } }
            }
            $packed = Join-Path $d 'packed-refs'
            if ([IO.File]::Exists($packed)) {
                foreach ($l in [IO.File]::ReadAllLines($packed)) {
                    if ($l -match '^([0-9a-f]{40})\s+(.+)$' -and $Matches[2].Trim() -eq $ref) { return @{ commit = $Matches[1]; branch = $branch } }
                }
            }
        }
        return @{ commit = $null; branch = $branch }
    } catch { return $null }
}
