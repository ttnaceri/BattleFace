<#
 Sorts downloaded .glb files into the module\ sub-folders used by Battle Face.
 Usage:  powershell -ExecutionPolicy Bypass -File .\ORGANIZE-MODULES.ps1 -Source "C:\Users\You\Downloads"
 Options: -Dest (default .\module)   -Copy (copy instead of move)   -WhatIf (preview only)
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param([string]$Source = ".", [string]$Dest = ".\module", [switch]$Copy)

$map = [ordered]@{
  "weapon" = @("thermal_sniper_rifle.glb","m4_commando.glb","ak47.glb","ak47-optimized.glb","smg_model.glb","hand-held_portable_grenade_launcherrpg.glb","scifi_pistol_fx20.glb","combat_shotgun_franchi_spas_12.glb","combat_knife.glb","flare_gun.glb")
  "solider" = @("elite_federation_soldier.glb","vladimir_makarov.glb","general_shepherd.glb","ghost_mask.glb")
  "transport" = @("hacker-craft_runabout.glb","sdkfz_222.glb","low_poly_humvee_free.glb","military_apc.glb","btr-82at_apc__russian_army_warno_mod.glb","c1_ariete_italian_mbt.glb","fmtv_m1085a_6x6_cargo_truck.glb","ski_patrol_snowmobile_medpoly.glb","mh-6_little_bird_low_poly.glb","eurocopter_tiger_attack_helicopter.glb","c-17_globemaster_iii__low_poly_3d_aircraft.glb","f-111f_aardvark_with_gbu-10.glb")
  "prop" = @("gerald_ford_aircraft_carrier.glb","ocean__water_perfect_loop.glb","night_sky_visible_spectrum_monochromatic.glb")
  "extra\item" = @("bullet_caliber_9x19.glb")
}

$Source = (Resolve-Path -LiteralPath $Source).Path
if (-not (Test-Path -LiteralPath $Dest)) { New-Item -ItemType Directory -Path $Dest -Force | Out-Null }
$Dest = (Resolve-Path -LiteralPath $Dest).Path
$all = Get-ChildItem -LiteralPath $Source -Recurse -File -Filter "*.glb" -ErrorAction SilentlyContinue
$done = 0; $skipped = 0; $missing = @()

foreach ($folder in $map.Keys) {
  $target = Join-Path $Dest $folder
  if (-not (Test-Path -LiteralPath $target)) { New-Item -ItemType Directory -Path $target -Force | Out-Null }
  foreach ($name in $map[$folder]) {
    $dst = Join-Path $target $name
    if (Test-Path -LiteralPath $dst) { Write-Host "[skip]    $folder\$name" -ForegroundColor DarkGray; $skipped++; continue }
    $src = $all | Where-Object { $_.Name -ieq $name -and $_.DirectoryName -ne $target } | Select-Object -First 1
    if ($null -eq $src) { $missing += "$folder\$name"; Write-Host "[missing] $folder\$name" -ForegroundColor Yellow; continue }
    if ($Copy) { if ($PSCmdlet.ShouldProcess($src.FullName, "Copy to $target")) { Copy-Item -LiteralPath $src.FullName -Destination $dst } }
    else       { if ($PSCmdlet.ShouldProcess($src.FullName, "Move to $target")) { Move-Item -LiteralPath $src.FullName -Destination $dst } }
    Write-Host "[ok]      $($src.Name) -> $folder" -ForegroundColor Green
    $done++
  }
}
Write-Host ""
Write-Host "Done: $done placed, $skipped already in place, $($missing.Count) missing." -ForegroundColor Cyan
if ($missing.Count -gt 0) { $missing | ForEach-Object { Write-Host "  missing: $_" } }
