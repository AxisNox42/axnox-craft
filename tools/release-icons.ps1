<#
.SYNOPSIS
  ui/icons.js 의 앱 아이콘(APP_LOOK)을 256×256 PNG 로 찍어 axnox-releases 저장소 assets/<id>.png 로 올립니다.
  publish.ps1 이 만드는 릴리스 본문이 이 그림을 씁니다. 아이콘을 바꿨을 때만 다시 돌리면 됩니다.
.EXAMPLE
  .\release-icons.ps1            # 공개 앱 전부
  .\release-icons.ps1 -NoUpload   # 찍기만 (docs/design/social/icons/)
#>
param(
  [string[]]$Apps = @('AxNox Craft', 'AxNox Emote', 'AxNox Focus', 'AxNox Mail', 'AxNox Switch', 'AxNox Video'),
  [string]$MainRepo = 'AxisNox42/axnox-releases',
  [switch]$NoUpload
)
$ErrorActionPreference = 'Stop'
$social = Join-Path (Split-Path -Parent $PSScriptRoot) 'docs\design\social'
$out = Join-Path $social 'icons'
New-Item -ItemType Directory -Force $out | Out-Null
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$edgeProfile = Join-Path $env:TEMP 'axnox-social-edge'
$page = ([Uri](Join-Path $social 'app-icon.html')).AbsoluteUri

foreach ($app in $Apps) {
  $id = ($app -replace '^AxNox\s*', '').ToLower()
  $png = Join-Path $out "$id.png"
  Remove-Item $png -ErrorAction SilentlyContinue
  # Edge prints harmless errors on stderr, which PowerShell 5.1 turns into terminating errors under 'Stop'.
  & { $ErrorActionPreference = 'Continue'
    & $edge --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$edgeProfile" `
      --default-background-color=00000000 --window-size=256,256 --screenshot="$png" "$page`?app=$([Uri]::EscapeDataString($app))" 2>&1 | Out-Null }
  if (-not (Test-Path $png)) { throw "$app 캡처 실패" }
  if ($NoUpload) { continue }
  $sha0 = & { $ErrorActionPreference = 'Continue'; gh api "repos/$MainRepo/contents/assets/$id.png" --jq .sha 2>$null }
  $body = @{ message = "$app release icon"; content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($png)) }
  if ($LASTEXITCODE -eq 0 -and $sha0) { $body.sha = $sha0 }
  $tmp = New-TemporaryFile
  [IO.File]::WriteAllText($tmp, ($body | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false))
  gh api -X PUT "repos/$MainRepo/contents/assets/$id.png" --input $tmp | Out-Null
  $code = $LASTEXITCODE; Remove-Item $tmp
  if ($code) { throw "assets/$id.png 올리기 실패" }
  Write-Host "올림: assets/$id.png"
}
