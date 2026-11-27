<#
.SYNOPSIS
  AxNox 앱 하나를 GitHub 릴리스로 올리고 Craft가 읽는 catalog.json을 갱신합니다.

.EXAMPLE
  .\publish.ps1 -App Axnox_Mail -Tagline "Gmail·네이버 메일을 한곳에서"
.EXAMPLE
  .\publish.ps1 -App Axnox_Craft -Mac D:\dl\craft-macos
  Mac 빌드(CI 결과물 폴더: *_<버전>_universal.app.tar.gz, .dmg)를 같은 릴리스에 올리고 catalog 항목에 mac 을 넣습니다.
  같은 버전의 Windows 판을 먼저 올려 두어야 합니다.
  (먼저 그 앱 폴더에서 npm run build 로 NSIS 설치 파일을 만들어 두세요. -Build 를 주면 여기서 빌드합니다.)

  필요: gh 로그인(gh auth status).
  릴리스: Craft 는 $MainRepo(axnox-releases), 그 외 앱은 $AppsRepo(axnox-apps)에 올립니다.
  catalog.json 은 항상 $MainRepo 에 있습니다 (Craft 기본 목록 주소).
  설치 파일 주소는 API 자산 주소, 아이콘은 catalog.json 안에 data URL로 넣습니다 (비공개 저장소에서도 동작).
#>
param(
  [Parameter(Mandatory)] [string]$App,
  [string]$Tagline,
  [string]$Description,
  [string]$Id,   # catalog id; default: folder name without NN_ / axnox_ prefixes
  [string]$Repo,  # release repo; default: $MainRepo for craft, $AppsRepo for everything else
  [string]$MainRepo = 'AxisNox42/axnox-releases',
  [string]$AppsRepo = 'AxisNox42/axnox-apps',
  [string]$Mac,  # folder with the macOS build (from the "macOS build" workflow artifact)
  [switch]$Build
)
$ErrorActionPreference = 'Stop'
$series = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$dir = Join-Path $series $App
if (-not (Test-Path $dir)) { throw "앱 폴더가 없습니다: $dir" }

if ($Build) { Push-Location $dir; try { npm run build; if ($LASTEXITCODE) { throw '빌드 실패' } } finally { Pop-Location } }

$conf = Get-Content (Join-Path $dir 'src-tauri\tauri.conf.json') -Raw -Encoding utf8 | ConvertFrom-Json
$name = $conf.productName; $version = $conf.version
# 비공개 앱(src/lib.rs PRIVATE_APPS 와 같게 유지): 개인용이라 배포하지 않습니다.
$PrivateApps = @('AxNox Sounds')
if ($PrivateApps -contains $name) { throw "$name 은(는) 비공개 앱이라 Craft로 배포하지 않습니다 (src/lib.rs PRIVATE_APPS)" }
$cargo = Get-Content (Join-Path $dir 'src-tauri\Cargo.toml') -Raw -Encoding utf8
$bin = if ($cargo -match '(?s)\[\[bin\]\]\s*name\s*=\s*"([^"]+)"') { $Matches[1] } else { ($cargo -split "`n" | Select-String '^name\s*=\s*"([^"]+)"' | Select-Object -First 1).Matches[0].Groups[1].Value }
$id = if ($Id) { $Id.ToLower() } else { $App.ToLower() -replace '^\d+_', '' -replace '^axnox[_-]', '' }

if (-not $Repo) { $Repo = if ($id -eq 'craft') { $MainRepo } else { $AppsRepo } }
$tag = "$id-v$version"

function Send-ReleaseFile($file) {
  $asset = ($file.Name -replace ' ', '.')   # GitHub replaces spaces in asset names with dots
  & { $ErrorActionPreference = 'Continue'; gh release view $tag --repo $Repo *> $null }  # may not exist yet
  # Out-Host: gh prints the release URL, which must not become part of this function's return value.
  if ($LASTEXITCODE -eq 0) { gh release upload $tag "$($file.FullName)#$asset" --repo $Repo --clobber | Out-Host }
  else { gh release create $tag "$($file.FullName)#$asset" --repo $Repo --title "$name $version" --notes "$name $version" | Out-Host }
  if ($LASTEXITCODE) { throw '릴리스 업로드 실패' }
  $assets = gh release view $tag --repo $Repo --json assets | ConvertFrom-Json
  $u = ($assets.assets | Where-Object { $_.name -eq $asset } | Select-Object -First 1).apiUrl
  if (-not $u) { throw "올린 파일의 주소를 찾지 못했습니다 ($asset)" }
  $u
}

# Workspace apps build into <app>\target, standalone ones into <app>\src-tauri\target.
if (-not $Mac) {
$nsis = Join-Path $dir 'target\release\bundle\nsis'
$setup = @('target', 'src-tauri\target') | ForEach-Object {
  Get-ChildItem (Join-Path $dir "$_\release\bundle\nsis") -Filter "*_${version}_*-setup.exe" -ErrorAction SilentlyContinue
} | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $setup) { throw "설치 파일이 없습니다 ($nsis, 버전 $version). npm run build 를 먼저 하거나 -Build 를 쓰세요" }

$sha = (Get-FileHash $setup.FullName -Algorithm SHA256).Hash.ToLower()
Write-Host "$name $version (Windows) → $Repo ($tag)"
$url = Send-ReleaseFile $setup
}

function Put-RepoFile($path, [byte[]]$bytes, $message) {
  # Craft (any version) rejects the whole catalog if a url is not a single string: check before upload.
  if ($path -eq 'catalog.json') {
    $check = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    foreach ($a in @($check.apps)) {
      $bad = ($a.url -isnot [string]) -or ($a.url -notmatch '^https?://')
      if ($a.mac) { $bad = $bad -or ($a.mac.url -isnot [string]) -or ($a.mac.url -notmatch '^https?://') }
      if ($bad) { throw "catalog.json 의 $($a.id) url 이 올바르지 않습니다 (주소 하나여야 함)" }
    }
  }
  $sha0 = & { $ErrorActionPreference = 'Continue'; gh api "repos/$MainRepo/contents/$path" --jq .sha 2>$null }
  $body = @{ message = $message; content = [Convert]::ToBase64String($bytes) }
  if ($LASTEXITCODE -eq 0 -and $sha0) { $body.sha = $sha0 }
  $tmp = New-TemporaryFile
  [IO.File]::WriteAllText($tmp, ($body | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false))
  gh api -X PUT "repos/$MainRepo/contents/$path" --input $tmp | Out-Null
  Remove-Item $tmp
  if ($LASTEXITCODE) { throw "$path 올리기 실패" }
}

# Icon: embedded so it shows from a private repo (img tags can't send a token)
$iconFile = Join-Path $dir 'src-tauri\icons\128x128.png'
$icon = $null
if (Test-Path $iconFile) { $icon = 'data:image/png;base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($iconFile)) }

# catalog.json
$raw = & { $ErrorActionPreference = 'Continue'; gh api "repos/$MainRepo/contents/catalog.json" --jq .content 2>$null }
$catalog = if ($LASTEXITCODE -eq 0 -and $raw) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($raw -join ''))) | ConvertFrom-Json } else { [pscustomobject]@{ apps = @() } }
$old = @($catalog.apps) | Where-Object { $_.id -eq $id } | Select-Object -First 1

if ($Mac) {
  if (-not $old -or $old.version -ne $version) { throw "앱 목록의 $id 가 $version 이 아닙니다. 같은 버전의 Windows 판을 먼저 올리세요" }
  $tar = Get-ChildItem $Mac -Filter "*_${version}_universal.app.tar.gz" | Select-Object -First 1
  $dmg = Get-ChildItem $Mac -Filter "*_${version}_universal.dmg" | Select-Object -First 1
  if (-not $tar -or -not $dmg) { throw "$Mac 에 버전 $version 의 .app.tar.gz / .dmg 가 없습니다" }
  Write-Host "$name $version (macOS) → $Repo ($tag)"
  $macUrl = Send-ReleaseFile $tar
  Send-ReleaseFile $dmg | Out-Null
  $macAsset = [ordered]@{ url = $macUrl; sha256 = (Get-FileHash $tar.FullName -Algorithm SHA256).Hash.ToLower(); size = $tar.Length }
  $old | Add-Member -NotePropertyName mac -NotePropertyValue ([pscustomobject]$macAsset) -Force
  $apps = @(@($catalog.apps) | Where-Object { $_.id -ne $id }) + $old | Sort-Object name
  $json = [pscustomobject]@{ apps = @($apps) } | ConvertTo-Json -Depth 5
  Put-RepoFile 'catalog.json' ([Text.UTF8Encoding]::new($false).GetBytes($json)) "$name $version (macOS)"
  Write-Host "완료: $name $version Mac 판이 Craft 목록에 올라갔습니다"
  return
}

$entry = [ordered]@{
  id = $id; name = $name
  tagline = if ($Tagline) { $Tagline } elseif ($old) { $old.tagline } else { '' }
  description = if ($Description) { $Description } elseif ($old) { $old.description } else { '' }
  exe = "$bin.exe"; version = $version; url = $url; sha256 = $sha; size = $setup.Length; icon = $icon
}
# A Mac build of the same version stays; an older one would point Mac users at the old version.
if ($old -and $old.mac -and $old.version -eq $version) { $entry.mac = $old.mac }
elseif ($old -and $old.mac) { Write-Host "참고: Mac 판은 이전 버전이라 목록에서 뺐습니다. -Mac 으로 $version Mac 판을 올리세요" }
$apps = @(@($catalog.apps) | Where-Object { $_.id -ne $id }) + [pscustomobject]$entry | Sort-Object name
$json = [pscustomobject]@{ apps = @($apps) } | ConvertTo-Json -Depth 5
Put-RepoFile 'catalog.json' ([Text.UTF8Encoding]::new($false).GetBytes($json)) "$name $version"
Write-Host "완료: $name $version 이(가) Craft 목록에 올라갔습니다"
