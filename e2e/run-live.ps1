# Runs the end-to-end suite and prints each test as it finishes.
#
#   PowerShell:  cd C:\Users\user\Desktop\Intreview\e2e
#                .\run-live.ps1
#   cmd:         cd C:\Users\user\Desktop\Intreview\e2e
#                powershell -ExecutionPolicy Bypass -File run-live.ps1
#
# The full output is also saved to .run\live.log.
# For a browser window that shows each test step by step, run:  npx playwright test --ui

$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot

$runDir = Join-Path $PSScriptRoot '.run'
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$log = Join-Path $runDir 'live.log'

Write-Host "Starting the end-to-end suite. Live output is also saved to $log" -ForegroundColor Cyan

# Extra arguments go to Playwright, for example:  .\run-live.ps1 --headed
npx playwright test --reporter=list @args 2>&1 | Tee-Object -FilePath $log

$code = $LASTEXITCODE
if ($code -eq 0) {
    Write-Host "PASSED: all tests finished without failures." -ForegroundColor Green
} else {
    Write-Host "FAILED: exit code $code. Failures are listed above and in $log" -ForegroundColor Red
}
exit $code
