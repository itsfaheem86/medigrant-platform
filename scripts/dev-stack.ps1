# Starts the whole stack for local development and demos, each service in its own PowerShell window.
#
#   powershell -ExecutionPolicy Bypass -File scripts\dev-stack.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\dev-stack.ps1 -Stop     (closes every window it opened)
#
# Needs Docker Desktop running. Each service reads its own git-ignored .env file:
#   apps/services/core/.env, apps/services/payments/.env, apps/services/notifications/.env
#
#   Postgres + ElasticMQ   5432, 9324
#   Core API               http://localhost:3001/api   (Swagger at /api/docs)
#   Payments               http://localhost:3003
#   Notifications worker   no port
#   Admin portal           http://localhost:5173
#   Patient site           http://localhost:4000
#   Clinic demo page       http://localhost:4100/demo/  (the chat widget on a hospital's own site)

param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$title = 'medigrant'

if ($Stop) {
    Get-CimInstance Win32_Process |
        Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -match "medigrant-dev:" } |
        ForEach-Object { taskkill /PID $_.ProcessId /T /F | Out-Null }
    Write-Host 'Stopped the stack windows.' -ForegroundColor Yellow
    exit 0
}

# Opens a window that loads a .env file (if given) into its environment and runs the command, keeping the window open.
function Start-Service([string]$name, [string]$dir, [string]$command, [string]$envFile = '') {
    $load = ''
    if ($envFile) {
        $load = "Get-Content '$envFile' | Where-Object { `$_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object { " +
                "`$k, `$v = `$_ -split '=', 2; [Environment]::SetEnvironmentVariable(`$k.Trim(), `$v.Trim().Trim('`"')) }; "
    }
    $script = "`$host.UI.RawUI.WindowTitle = '$title - $name'; Write-Host 'medigrant-dev: $name' -ForegroundColor Cyan; " +
              "Set-Location '$dir'; $load$command"
    Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $script | Out-Null
    Write-Host "  started $name"
}

Write-Host 'Starting Postgres and ElasticMQ...' -ForegroundColor Cyan
docker compose -f "$repo\infra\local\docker-compose.yml" up -d db elasticmq

Write-Host 'Applying migrations...' -ForegroundColor Cyan
Push-Location $repo
pnpm --filter @medigrant/api prisma:deploy
Pop-Location
Push-Location "$repo\apps\services\notifications"
npx prisma migrate deploy
Pop-Location

# Payments runs from its jar. Built once when it is missing; rebuild with: apps\services\payments\mvnw -DskipTests package
$jar = "$repo\apps\services\payments\target\payments-0.0.1-SNAPSHOT.jar"
if (-not (Test-Path $jar)) {
    Write-Host 'Building the payments service...' -ForegroundColor Cyan
    Push-Location "$repo\apps\services\payments"
    .\mvnw.cmd -q -DskipTests package
    Pop-Location
}

# The chat widget bundle for the clinic demo page.
Push-Location $repo
pnpm --filter @medigrant/chatbot build | Out-Null
Pop-Location

Write-Host 'Opening a window per service:' -ForegroundColor Cyan
Start-Service 'payments' "$repo\apps\services\payments" "java -jar '$jar'" "$repo\apps\services\payments\.env"
Start-Service 'core-api' "$repo\apps\services\core" 'pnpm dev'
Start-Service 'notifications' "$repo\apps\services\notifications" 'pnpm dev'
Start-Service 'admin' "$repo\apps\client\admin" 'pnpm dev'
Start-Service 'patient' "$repo\apps\client\patient" 'pnpm dev'
Start-Service 'clinic-demo' "$repo\packages\chatbot" 'python -m http.server 4100'

Write-Host ''
Write-Host 'Admin portal:  http://localhost:5173' -ForegroundColor Green
Write-Host 'Patient site:  http://localhost:4000' -ForegroundColor Green
Write-Host 'Clinic demo:   http://localhost:4100/demo/' -ForegroundColor Green
Write-Host 'API docs:      http://localhost:3001/api/docs' -ForegroundColor Green
Write-Host 'Logins use the seeded demo password. Stop everything with: scripts\dev-stack.ps1 -Stop'
