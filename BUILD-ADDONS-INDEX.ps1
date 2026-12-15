<#
 Builds addons\index.json from the folders in addons\ that contain an addon.json.
 Run after adding or removing addon folders:
   powershell -ExecutionPolicy Bypass -File .\BUILD-ADDONS-INDEX.ps1
#>
$dir = Join-Path $PSScriptRoot "addons"
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$folders = Get-ChildItem -LiteralPath $dir -Directory |
  Where-Object { Test-Path (Join-Path $_.FullName "addon.json") } |
  ForEach-Object { $_.Name }
$json = if ($folders) { ConvertTo-Json -InputObject @($folders) } else { "[]" }
Set-Content -LiteralPath (Join-Path $dir "index.json") -Value $json -Encoding UTF8
Write-Host "Addons indexed: $($folders.Count)"
foreach ($f in $folders) { Write-Host "  - $f" }
