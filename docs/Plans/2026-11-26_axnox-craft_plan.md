# AxNox Craft — 시리즈 앱 모음 설치기

## 목표
AxNox 시리즈 앱을 한 곳에서 보고, 내려받아 설치하고, 실행·업데이트·제거한다.

## 범위 (MVP)
- 앱 목록: GitHub 저장소의 `catalog.json`을 읽는다(기본 `AxisNox42/axnox-releases`의 main 브랜치).
- 상태: 이 PC에 설치되어 있는지 Windows 제거 목록(레지스트리 `Uninstall\<제품 이름>`)으로 판단. 설치됨 / 업데이트 있음 / 설치 안 됨.
- 설치·업데이트: 설치 파일(NSIS)을 내려받고 SHA-256을 확인한 다음 조용히(`/S`) 실행. 업데이트는 원래 설치 위치에 덮어씀.
- 실행: 설치 위치의 exe를 실행.
- 제거: `uninstall.exe /S`. 앱 데이터(`%APPDATA%\<제품 이름>`)는 남는다.
- 설정: 카탈로그 주소(URL 또는 로컬 파일 경로), 새로 설치할 기본 위치(비우면 설치 파일 기본값).

## catalog.json
```json
{
  "apps": [
    {
      "id": "mail",
      "name": "AxNox Mail",          // = 제품 이름 = 레지스트리 키 이름
      "tagline": "Gmail·네이버 메일을 한곳에서",
      "description": "...",
      "exe": "axnox-mail.exe",
      "version": "0.1.0",
      "url": "https://github.com/.../AxNox.Mail_0.1.0_x64-setup.exe",
      "sha256": "…",
      "size": 4123456,
      "icon": "https://raw.githubusercontent.com/.../icons/mail.png"   // 선택
    }
  ]
}
```
앱을 올릴 때는 `tools/publish.ps1`이 설치 파일을 릴리스로 올리고 catalog.json을 갱신한다.

## Rust ↔ UI
| command | 결과 |
|---|---|
| `list_apps()` | `{ apps: [AppView], source, error }`. 카탈로그를 못 읽어도 설치된 앱은 보여줌 |
| `install_app(id)` | 바로 반환. 진행은 `job` 이벤트 |
| `uninstall_app(id)` | 바로 반환. 진행은 `job` 이벤트 |
| `launch_app(id)` | 실행 |
| `get_settings()` / `save_settings(s)` | 설정 |

`job` 이벤트: `{ id, phase: download|verify|install|uninstall|done|error, pct, message }`

## 디자인
README 토큰 그대로. 사이드바 148px(전체 / 설치됨 / 설정), 본문은 앱 카드 그리드. 카드 안에 진행 바(`.bar`), 상태 pill(`.ok`=설치됨, `.work`=업데이트). 새 색·폰트 없음.

## 비공개 앱 (2026-11-28 추가)

- **AxNox Sounds**는 개인용 비공개 앱입니다. catalog.json에서 뺐고, `src/lib.rs`의 `PRIVATE_APPS`에 있어 catalog에 다시 들어가거나 이 PC에 설치되어 있어도 `merge`가 목록에서 뺍니다.
- `tools/publish.ps1`의 `$PrivateApps`도 같은 목록이며 올리기를 거부합니다. 비공개 앱을 추가·해제할 때는 두 곳을 함께 고칩니다.

## 비공개 저장소 (2026-11-26 변경)

`AxisNox42/axnox-releases`는 **비공개**입니다.
- Craft는 GitHub 주소(github.com, api.github.com, raw.githubusercontent.com)에만 토큰을 붙입니다. 토큰은 `AXNOX_GITHUB_TOKEN` 환경 변수에서, 없으면 `gh auth token`에서 가져옵니다 (`src/github.rs`). 리다이렉트(서명된 다운로드 주소)에는 ureq가 토큰을 떼고 보냅니다.
- catalog의 `url`은 릴리스 자산 API 주소(`api.github.com/repos/…/releases/assets/<id>`)이고, `Accept: application/octet-stream`으로 받습니다.
- 아이콘은 `<img>`가 토큰을 못 보내므로 `128x128.png`를 data URL로 catalog에 넣습니다.
- 실제 확인: `cargo test -p axnox_craft live_ -- --ignored` (catalog → 설치 파일 받기 → SHA-256).
- gh 로그인이 없는 PC에서는 목록이 404로 보이고, 오류 배너에 `gh auth login` 안내가 나옵니다.
