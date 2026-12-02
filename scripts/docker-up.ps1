# Последовательная сборка — меньше шансов уронить Docker Desktop
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..

$services = @(
  "bookflow",
  "cardboost",
  "cashpulse",
  "hookfactory-web",
  "hookfactory-bot",
  "smetavoice",
  "snaptutor"
)

$env:COMPOSE_PARALLEL_LIMIT = "1"

foreach ($s in $services) {
  Write-Host "`n==> Building $s ..."
  docker compose build $s
  if ($LASTEXITCODE -ne 0) { throw "Build failed: $s" }
}

Write-Host "`n==> Starting all services..."
docker compose up -d
docker compose ps
Write-Host "`nDone. See DOCKER.md"
