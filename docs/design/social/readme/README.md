<div align="center">

<img src=".github/assets/icon.png" width="104" alt="AxNox Craft 아이콘">

# AxNox Craft

**AxNox 앱을 한곳에서 설치하고, 실행하고, 최신으로 유지하는 앱**

[![최신 버전](https://img.shields.io/github/v/release/AxisNox42/axnox-releases?style=flat-square&label=%EC%B5%9C%EC%8B%A0&color=f5a524&labelColor=1a1b1e)](https://github.com/AxisNox42/axnox-releases/releases/latest)
[![Windows 10/11](https://img.shields.io/badge/Windows-10%20%2F%2011-f5a524?style=flat-square&labelColor=1a1b1e&logo=windows&logoColor=white)](#설치)
[![관리자 권한 필요 없음](https://img.shields.io/badge/%EA%B4%80%EB%A6%AC%EC%9E%90%20%EA%B6%8C%ED%95%9C-%ED%95%84%EC%9A%94%20%EC%97%86%EC%9D%8C-4fd18b?style=flat-square&labelColor=1a1b1e)](#설치)

### [⬇ Craft 내려받기 (Windows)](https://github.com/AxisNox42/axnox-releases/releases/latest)

<sub>릴리스 페이지에서 <code>AxNox.Craft_x.y.z_x64-setup.exe</code>를 받으세요</sub>

<br>

<img src=".github/assets/screenshot.png" width="860" alt="AxNox Craft 화면: 앱 카드마다 설치·실행·업데이트 버튼, 위에 업데이트 요약 바">

</div>

<br>

## 이런 앱이에요

앱마다 GitHub를 찾아가 설치 파일을 받고 새 버전이 나왔는지 일일이 확인할 필요가 없습니다.
Craft 하나만 깔아 두면 나머지는 버튼 한 번입니다.

| | |
|---|---|
| **한 번에 설치** | 카드의 **설치**를 누르면 내려받기 → 파일 검사 → 설치까지 알아서 합니다. 설치 창도 뜨지 않아요. |
| **업데이트 알림** | 새 버전이 있으면 위쪽 요약 바에 모아 보여 주고, **모두 업데이트**로 한꺼번에 올립니다. |
| **변조 검사** | 받은 설치 파일의 SHA-256을 앱 목록 값과 비교해서, 다르면 설치하지 않습니다. |
| **실행 · 제거** | 설치된 앱을 Craft에서 바로 실행하고 지울 수 있습니다. 지워도 앱 설정·데이터는 남아요. |
| **Craft 자체 업데이트** | Craft도 목록에 있는 앱이라 새 버전이 나오면 스스로 바꾸고 다시 켜집니다. |
| **UI 팩** | 앱 화면을 바꾸는 UI 팩(예: 예전 디자인 "클래식")을 받아 앱별로 적용할 수 있습니다. |
| **테스터** | 초대 코드나 신청으로 테스터가 되면 앱 안에서 바로 의견을 보낼 수 있습니다. |

<br>

## Craft로 받을 수 있는 앱

| | 앱 | 설명 |
|:-:|---|---|
| <img src="assets/craft.png" width="36" alt=""> | **AxNox Craft** | AxNox 앱을 한곳에서 설치·업데이트 |
| <img src="assets/emote.png" width="36" alt=""> | **AxNox Emote** | 단축키로 GIF·이모지를 채팅 창에 바로 붙여넣기 |
| <img src="assets/focus.png" width="36" alt=""> | **AxNox Focus** | 게임 시간 제한과 집중 타이머 |
| <img src="assets/mail.png" width="36" alt=""> | **AxNox Mail** | Gmail·네이버 메일을 한곳에서 |
| <img src="assets/switch.png" width="36" alt=""> | **AxNox Switch** | Claude 계정 여러 개를 동시에 실행 |

새 앱이 나오면 Craft 목록에 자동으로 나타납니다. Craft를 따로 업데이트할 필요는 없어요.

<br>

## 설치

### Windows

1. **[최신 릴리스](https://github.com/AxisNox42/axnox-releases/releases/latest)** 에서 `AxNox.Craft_x.y.z_x64-setup.exe` 를 받습니다.
2. 받은 파일을 실행합니다. 내 계정에만 설치되므로 **관리자 권한이 필요 없습니다.**
3. Craft를 열고 원하는 앱의 **설치** 를 누르면 끝.

> [!NOTE]
> 설치 파일에 코드 서명이 없어서 처음 실행할 때 **"Windows의 PC 보호"** 창이 뜰 수 있습니다.
> **추가 정보 → 실행** 을 누르면 설치가 계속됩니다.

### macOS

지금 최신 버전은 Windows 판만 올라가 있습니다. Mac 판이 올라오면 릴리스 페이지에 `…_universal.dmg` 가 함께 보입니다.

<br>

## 어떻게 동작하나요

```mermaid
flowchart LR
    A["앱 목록<br>catalog.json"] -- 최신 버전 --> C(("AxNox<br>Craft"))
    B["설치 파일<br>GitHub Releases"] -- 내려받기 --> C
    C -- "SHA-256 확인 → 설치" --> P["내 PC"]
```

- **앱 목록**은 이 저장소의 [`catalog.json`](catalog.json) 하나입니다. 앱 이름·설명·최신 버전·설치 파일 주소·SHA-256이 들어 있습니다.
- **설치 파일**은 Craft만 이 저장소의 [Releases](https://github.com/AxisNox42/axnox-releases/releases)에, 다른 앱은 [**axnox-apps**](https://github.com/AxisNox42/axnox-apps/releases)에 있습니다.
- **설치 여부와 버전**은 Windows의 *설치된 앱* 목록에서 읽어 오므로, Craft 없이 직접 설치한 앱도 알아봅니다.

<br>

## 자주 묻는 질문

<details>
<summary><b>앱을 지우면 설정도 사라지나요?</b></summary>
<br>

아니요. 제거는 프로그램 파일만 지우고 앱 데이터(`%APPDATA%\<앱 이름>`)는 남겨 둡니다. 다시 설치하면 그대로 이어서 쓸 수 있어요.

</details>

<details>
<summary><b>설치 파일을 Craft 없이 직접 받고 싶어요</b></summary>
<br>

[axnox-apps Releases](https://github.com/AxisNox42/axnox-apps/releases)에서 원하는 앱의 `*-setup.exe` 를 받아 실행하면 됩니다. 이렇게 설치한 앱도 Craft가 알아보고 업데이트해 줍니다.

</details>

<details>
<summary><b>업데이트가 "실행 중이라 바꾸지 못했다"고 나와요</b></summary>
<br>

그 앱이 켜져 있어서 설치 프로그램이 파일을 바꾸지 못한 경우입니다. 앱을 완전히 종료한 뒤 다시 **업데이트** 를 누르세요. (Focus처럼 스스로 종료를 막는 앱은 앱 안에서 종료해야 합니다.)

</details>

<details>
<summary><b>목록을 못 불러온다고 나와요</b></summary>
<br>

인터넷 연결을 확인하고 사이드바 아래의 새로고침(↻)을 눌러 보세요. 목록을 못 받아도 이미 설치된 앱은 그대로 보이고 실행할 수 있습니다.

</details>

<details>
<summary><b>다른 앱 목록을 쓰고 싶어요</b></summary>
<br>

**설정 → 앱 목록 주소** 에 다른 `catalog.json` 의 웹 주소나 PC 안의 파일 경로를 넣으면 됩니다. 비워 두면 이 저장소의 기본 목록으로 돌아옵니다.

</details>

<br>

## 저장소 구성

| 저장소 | 들어 있는 것 |
|---|---|
| **[axnox-releases](https://github.com/AxisNox42/axnox-releases)** (여기) | Craft 설치 파일, 앱 목록 `catalog.json`, 앱 아이콘 `assets/` |
| **[axnox-craft](https://github.com/AxisNox42/axnox-craft)** | Craft 소스 코드 |
| **[axnox-apps](https://github.com/AxisNox42/axnox-apps)** | Emote · Focus · Mail · Switch 설치 파일 |
| **[axnox-ui](https://github.com/AxisNox42/axnox-ui)** | 앱 화면 파일과 UI 팩 |

<br>

<div align="center">
<sub>AxNox Series · Windows 10/11 x64</sub>
</div>
