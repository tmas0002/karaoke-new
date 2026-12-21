$src = $PSScriptRoot
$dst = Join-Path (Split-Path $PSScriptRoot -Parent) "karaoke-backup"
New-Item -ItemType Directory -Path $dst -Force | Out-Null
$ts = Get-Date -Format "yyyyMMdd_HHmm"
$zip = "$dst\karaoke-new_$ts.zip"
$items = Get-ChildItem $src -Exclude "node_modules",".git"
Compress-Archive -Path $items.FullName -DestinationPath $zip -Force
Get-ChildItem "$dst\karaoke-new_*.zip" | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item -Force
Write-Host "BACKUP_OK: $zip"
