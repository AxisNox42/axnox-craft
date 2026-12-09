<#
.SYNOPSIS
  docs/design/social/social-preview.html 을 1280×640 PNG 로 찍습니다 (GitHub 링크 미리보기 카드).
  만든 뒤 https://github.com/AxisNox42/axnox-releases/settings → Social preview → Edit → Upload 로 올립니다.
#>
$ErrorActionPreference = 'Stop'
$dir = Join-Path (Split-Path -Parent $PSScriptRoot) 'docs\design\social'
$html = Join-Path $dir 'social-preview.html'
$png = Join-Path $dir 'social-preview.png'
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$edgeProfile = Join-Path $env:TEMP 'axnox-social-edge'
& $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$edgeProfile" `
  --window-size=1280,640 --screenshot="$png" ([Uri]$html).AbsoluteUri | Out-Null
if (-not (Test-Path $png)) { throw '캡처 실패' }
Write-Host "만듦: $png ($((Get-Item $png).Length) bytes)"
