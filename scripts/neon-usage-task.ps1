# #1975 - run once a day by the owner's "MerQify Neon usage" scheduled task (operator runbook,
# "Daily Neon usage report (#1975)"). Updates this checkout to origin/main, then runs the collector
# against every Neon project the owner has a key for and pushes the figures to the platform.
#
# It runs whatever origin/main holds, with the production Neon keys. Only the owner merges to main
# (staging -> main promotions), which is what makes that safe; never point this at a branch.
param(
  [string]$Secrets = "E:\GitRepositories\shoplocal\secrets"
)

$repo = Split-Path -Parent $PSScriptRoot
$out = Join-Path $env:LOCALAPPDATA "MerQify\neon-usage"
New-Item -ItemType Directory -Force $out | Out-Null
$log = Join-Path $out "task.log"

function Write-Log([string]$text) { $text | Out-File -Append -Encoding utf8 $log }

Write-Log "=== $(Get-Date -Format o)"
git -C $repo fetch -q origin main 2>&1 | ForEach-Object { Write-Log "$_" }
git -C $repo checkout -q --detach origin/main 2>&1 | ForEach-Object { Write-Log "$_" }

Push-Location $repo
try {
  npx -y tsx@4 scripts/neon-usage-report.ts --include-production --push production `
    --secrets-dir $Secrets --out $out 2>&1 | ForEach-Object { Write-Log "$_" }
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
Write-Log "exit $code"
exit $code
