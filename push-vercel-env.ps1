# Push app env values to the PlacementHub Vercel project (Production) from .env.vercel.production.local.
# Uses the same token file, account check, team and project as deploy.ps1. Prints key names and status only,
# never values. Run it before deploy.bat: Vercel only applies new env values on the next deploy.
#
#   .env.vercel.production.local   one KEY=value per line, only the keys to push (gitignored by .env*)
#
Set-Location $PSScriptRoot
$ErrorActionPreference = "Stop"
$expectedAccount = "lawcarelegal20-6778"
$tokenFile = Join-Path $PSScriptRoot ".env.vercel.local"
$valuesFile = Join-Path $PSScriptRoot ".env.vercel.production.local"

# Team and project IDs live in deploy.ps1 only, so they cannot drift apart.
$deployScript = Get-Content -Raw (Join-Path $PSScriptRoot "deploy.ps1")
$vercelTeam = [regex]::Match($deployScript, '\$vercelTeam\s*=\s*"([^"]+)"').Groups[1].Value
$vercelProject = [regex]::Match($deployScript, '\$vercelProject\s*=\s*"([^"]+)"').Groups[1].Value
if (-not $vercelTeam -or -not $vercelProject) { throw "Could not read team/project IDs from deploy.ps1" }

if (-not (Test-Path $tokenFile)) { throw ".env.vercel.local (VERCEL_TOKEN=...) not found" }
$token = ((Get-Content $tokenFile | Where-Object { $_ -match '^VERCEL_TOKEN=' }) -replace '^VERCEL_TOKEN=', '').Trim()
if (-not $token -or $token -eq 'PASTE_HERE') { throw "VERCEL_TOKEN is empty in .env.vercel.local" }
if (-not (Test-Path $valuesFile)) { throw ".env.vercel.production.local not found" }

$headers = @{ Authorization = "Bearer $token" }

# Same account guard as deploy.ps1.
$user = Invoke-RestMethod -Method Get -Uri "https://api.vercel.com/v2/user" -Headers $headers
$who = $user.user.username
if ($who -ne $expectedAccount) { throw "Vercel account is '$who', expected '$expectedAccount'. Refusing to push env." }
$project = Invoke-RestMethod -Method Get -Uri "https://api.vercel.com/v9/projects/$($vercelProject)?teamId=$vercelTeam" -Headers $headers
if ($project.id -ne $vercelProject) { throw "Project lookup did not return the PlacementHub project. Refusing to push env." }
Write-Host "Account: $who | project: $($project.name)"

$entries = @()
foreach ($line in Get-Content $valuesFile) {
  if ($line -match '^\s*(#|$)') { continue }
  $m = [regex]::Match($line, '^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$')
  if (-not $m.Success) { throw "Unreadable line in .env.vercel.production.local (not KEY=value)" }
  $value = $m.Groups[2].Value.Trim()
  if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) { $value = $value.Substring(1, $value.Length - 2) }
  if (-not $value) { throw "Empty value for $($m.Groups[1].Value); refusing to push a blank" }
  $entries += [pscustomobject]@{ Key = $m.Groups[1].Value; Value = $value }
}
if ($entries.Count -eq 0) { throw "No keys in .env.vercel.production.local" }

$failed = 0
foreach ($e in $entries) {
  $body = @{ key = $e.Key; value = $e.Value; type = "encrypted"; target = @("production") } | ConvertTo-Json -Compress
  try {
    $r = Invoke-WebRequest -Method Post -UseBasicParsing -ContentType "application/json" -Headers $headers -Body $body `
      -Uri "https://api.vercel.com/v10/projects/$($vercelProject)/env?teamId=$vercelTeam&upsert=true"
    Write-Host ("{0}: pushed to Production (HTTP {1}, value length {2})" -f $e.Key, [int]$r.StatusCode, $e.Value.Length)
  } catch {
    $failed++
    $code = 0; try { $code = [int]$_.Exception.Response.StatusCode } catch {}
    Write-Host ("{0}: FAILED (HTTP {1})" -f $e.Key, $code)
  }
}

# Confirm by listing names and targets only (values are not requested).
$list = Invoke-RestMethod -Method Get -Uri "https://api.vercel.com/v9/projects/$($vercelProject)/env?teamId=$vercelTeam" -Headers $headers
foreach ($e in $entries) {
  $hit = @($list.envs | Where-Object { $_.key -eq $e.Key -and ($_.target -contains 'production') })
  Write-Host ("{0}: present in Production = {1}" -f $e.Key, ($hit.Count -gt 0))
}
exit $failed
