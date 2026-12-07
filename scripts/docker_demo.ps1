param([switch]$Stop)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Compose([string[]]$CommandArgs) {
    & docker compose @CommandArgs
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose gặp lỗi. Xem thông báo phía trên.' }
}
try {
    if (!(Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Cần cài Docker Desktop cho Windows rồi mở ứng dụng Docker Desktop.' }
    Compose @('version')
    & docker info --format '{{.OSType}}' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Hãy mở Docker Desktop, đợi Engine running rồi bấm lại.' }
    if ($Stop) { Compose @('down'); Write-Host 'Đã dừng demo và giữ volume thư viện.'; exit 0 }
    Write-Host 'Đang chuẩn bị dịch vụ. Lần đầu Docker cần Internet để tải và build image.'
    Compose @('up','-d','--wait','--wait-timeout','900')
    $port = (& docker compose port frontend 3000)
    if ($LASTEXITCODE -ne 0 -or $port -notmatch '^127\.0\.0\.1:\d+$') { throw 'Chưa xác định được cổng web của Compose.' }
    $url = "http://$port"
    if ((Invoke-RestMethod "$url/api/health" -TimeoutSec 12).status -ne 'ready') { throw 'Backend chưa sẵn sàng.' }
    Write-Host "Demo sẵn sàng tại $url"
    Start-Process $url
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
