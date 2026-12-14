param(
    [ValidateRange(1024, 65535)][int]$FrontendPort = 5175
)
$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$dataDir = Join-Path $projectRoot 'data'
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null

function Test-Port([int]$Port) {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(500)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch { return $false } finally { $client.Dispose() }
}

function Test-Http([string]$Url) {
    try { return (Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3).StatusCode -eq 200 }
    catch { return $false }
}

function Start-ServiceProcess([string]$Name, [int]$Port, [string]$Url, [string]$Exe, [string]$Arguments, [string]$Directory) {
    if (Test-Http $Url) { Write-Host "[READY] $Name already running: $Url"; return }
    if (Test-Port $Port) { throw "$Name port $Port is occupied but health check failed. No existing process was stopped." }
    $stdout = Join-Path $dataDir "$Name-start.stdout.log"
    $stderr = Join-Path $dataDir "$Name-start.stderr.log"
    $process = Start-Process -FilePath $Exe -ArgumentList $Arguments -WorkingDirectory $Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    Write-Host "[START] $Name (PID $($process.Id))"
    $deadline = (Get-Date).AddSeconds(60)
    do {
        if (Test-Http $Url) { Write-Host "[READY] $Name : $Url"; return }
        $process.Refresh()
        if ($process.HasExited) { throw "$Name exited ($($process.ExitCode)). See $stdout and $stderr" }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)
    throw "$Name did not become healthy within 60 seconds. See $stdout and $stderr"
}

function Read-DotEnv([string]$Path) {
    $values = @{}
    if (Test-Path -LiteralPath $Path) {
        foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
            if ($line -match '^\s*(?:export\s+)?(MINIO_ACCESS_KEY|MINIO_SECRET_KEY)\s*=\s*(.*?)\s*$') {
                $key, $value = $Matches[1], $Matches[2]
                if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) { $value = $value.Substring(1, $value.Length - 2) }
                else { $value = ($value -replace '\s+#.*$', '').Trim() }
                $values[$key] = $value
            }
        }
    }
    return $values
}

try {
    $python = $env:CITY_PYTHON
    if (-not $python) { $python = 'E:\Environment\Anaconda\envs\city\python.exe' }
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    $node = if ($nodeCommand) { $nodeCommand.Source } else { 'E:\software\node\nodejs\node.exe' }
    $minio = Join-Path $projectRoot 'tools\minio\minio.exe'
    $vite = Join-Path $projectRoot 'frontend-react\node_modules\vite\bin\vite.js'
    foreach ($file in @($python, $node, $minio, $vite)) {
        if (-not (Test-Path -LiteralPath $file)) { throw "Required file not found: $file" }
    }
    if ($FrontendPort -in @(8012, 9000, 9001)) { throw 'Frontend port conflicts with another project service.' }

    $minioData = Join-Path $dataDir 'minio'
    New-Item -ItemType Directory -Path $minioData -Force | Out-Null
    $settings = Read-DotEnv (Join-Path $projectRoot 'backend\.env')
    $previousUser, $previousPassword = $env:MINIO_ROOT_USER, $env:MINIO_ROOT_PASSWORD
    try {
        if (-not $env:MINIO_ROOT_USER) { $env:MINIO_ROOT_USER = if ($settings.MINIO_ACCESS_KEY) { $settings.MINIO_ACCESS_KEY } else { 'minioadmin' } }
        if (-not $env:MINIO_ROOT_PASSWORD) { $env:MINIO_ROOT_PASSWORD = if ($settings.MINIO_SECRET_KEY) { $settings.MINIO_SECRET_KEY } else { 'minioadmin' } }
        Start-ServiceProcess 'minio' 9000 'http://127.0.0.1:9000/minio/health/live' $minio "server `"$minioData`" --address 127.0.0.1:9000 --console-address 127.0.0.1:9001" $projectRoot
    } finally { $env:MINIO_ROOT_USER = $previousUser; $env:MINIO_ROOT_PASSWORD = $previousPassword }
    if (-not (Test-Http 'http://127.0.0.1:9001')) { throw 'MinIO API is ready but the console on 9001 is unavailable.' }
    Start-ServiceProcess 'backend' 8012 'http://127.0.0.1:8012/api/health' $python '-m uvicorn app.main:app --host 127.0.0.1 --port 8012' (Join-Path $projectRoot 'backend')
    Start-ServiceProcess 'frontend' $FrontendPort "http://127.0.0.1:$FrontendPort" $node "`"$vite`" --configLoader native --host 127.0.0.1 --port $FrontendPort --strictPort" (Join-Path $projectRoot 'frontend-react')
    if (-not (Test-Http "http://127.0.0.1:$FrontendPort/api/health")) { throw 'Frontend API proxy health check failed.' }
    Write-Host ''
    Write-Host "Frontend:      http://localhost:$FrontendPort"
    Write-Host 'Backend docs:  http://127.0.0.1:8012/docs'
    Write-Host 'MinIO console: http://127.0.0.1:9001'
    Write-Host "Logs:          $dataDir\*-start.*.log"
    Write-Host 'All services are healthy. You may close this window.'
} catch {
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
