# Craft macOS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Craft 0.2.0 builds and runs on macOS (universal), installs/updates Mac builds from the catalog, and updates itself.

**Architecture:** Catalog gains an optional `mac` asset; `catalog::for_platform` swaps it in on macOS and blanks `url` for apps without one. Platform code lives behind `cfg(target_os = "macos")` in a new `src/mac.rs`; pure helpers (plist parsing, platform swap) stay un-gated so Windows tests cover them. CI builds on `macos-latest`; publishing stays local.

**Tech Stack:** Rust (core lib + Tauri 2 shell), vanilla JS UI, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-28-craft-macos-design.md`

## Global Constraints
- macOS minimum `11.0`; target `universal-apple-darwin`; ad-hoc signing `"-"`.
- Version `0.2.0` in `Cargo.toml`, `src-tauri/Cargo.toml`, `tauri.conf.json`, `package.json`.
- Old Windows Craft 0.1.1 must still parse the catalog (only add optional fields).
- Mac assets: `AxNox.Craft_<ver>_universal.app.tar.gz` (catalog) and `AxNox.Craft_<ver>_universal.dmg`, in release `craft-v<ver>` of `AxisNox42/axnox-releases`.
- User-facing text in Korean.

## Review Focus
- Mac catalog entry for an app with no `mac` → card shows "Mac 버전 준비 중", install refused with a message (test: `for_platform_mac_blanks_apps_without_mac`).
- Plist values with XML entities / whitespace → read correctly (test: `plist_string_reads_short_version`).
- Craft running from `/Volumes/...` (dmg) → self-update refused with "응용 프로그램 폴더로 옮긴 뒤" message (test: `self_bundle_refuses_volumes`).
- Tar containing no `.app` → install error, old app left in place (covered in `mac::install_bundle` by ordering: remove old only after new is found).
- Windows build unaffected: `cargo test` and `npm run build` on Windows still pass.

---

### Task 1: Catalog `mac` asset + platform swap
**Files:** Modify `src/model.rs`, `src/catalog.rs`, `src/lib.rs`; Test `tests/core.rs`
**Produces:** `model::Asset { url: String, sha256: Option<String>, size: Option<u64> }`; `CatalogApp.mac: Option<Asset>`; `catalog::for_platform(cat: Catalog, mac: bool) -> Catalog`; `AppView.available: bool` (= `!url.is_empty()`).
- [ ] Tests: parse catalog with/without `mac`; `for_platform(.., true)` swaps url/sha/size; app without `mac` gets `url == ""`; `merge` sets `available=false` for it; `for_platform(.., false)` unchanged.
- [ ] Implement; `commands::list_apps` calls `for_platform(c, cfg!(target_os="macos"))`; `install_app` errors "Mac 버전이 아직 없습니다" when url empty.
- [ ] `cargo test` passes; commit.

### Task 2: macOS platform code
**Files:** Create `src/mac.rs`; Modify `src/installed.rs`, `src/ops.rs`, `src/lib.rs`, `src-tauri/src/commands.rs`; Test `tests/core.rs`
**Produces:** `mac::plist_string(xml: &str, key: &str) -> Option<String>`; `mac::bundle_of(exe: &Path) -> Option<PathBuf>`; `mac::self_update_blocked(bundle: &Path) -> Option<&'static str>`; gated: `mac::scan() -> Vec<Installed>`, `mac::install_bundle(archive, dest_dir, name)`, `mac::spawn_swap(staged, bundle, pid)`.
- [ ] Tests (un-gated helpers): `plist_string_reads_short_version`, `bundle_of` from `.../X.app/Contents/MacOS/x`, `self_bundle_refuses_volumes`.
- [ ] Gated impl: scan `/Applications`, `~/Applications` for `AxNox*.app`; version via `plist_string` (fallback `plutil -extract ... raw`); install = `tar -xzf` into `<dest>/.axnox-staging-<id>`, find `.app`, remove old, rename, `xattr -dr com.apple.quarantine`; uninstall = `remove_dir_all`; launch = `open`; self-update = stage next to running bundle, detached `sh` waits for pid, swaps, `open`s.
- [ ] `ops::install/uninstall/launch/start_self_update` dispatch to mac on macOS; `refuse_self` message per OS; `clean_temp` also removes `.gz`.
- [ ] `cargo test` on Windows passes; commit.

### Task 3: Mac window + UI
**Files:** Create `src-tauri/tauri.macos.conf.json`; Modify `ui/main.js`, `ui/app.css`, `ui/index.html`
- [ ] Mac conf: targets `["app","dmg"]`, icon list incl. `icons/icon.icns`, `macOS.minimumSystemVersion "11.0"`, `signingIdentity "-"`, window `decorations true`, `titleBarStyle "Overlay"`, `hiddenTitle true`.
- [ ] UI: `html.mac` when `navigator.userAgent` has `Mac`; hide `.wc`, pad brand for traffic lights; hide install-root field; cards with `available === false` show pill "Mac 버전 준비 중" and no install button.
- [ ] Check in browser preview with mock (`?mac=1` flag in mock sets an unavailable app); commit.

### Task 4: Version, CI, publishing
**Files:** Create `.github/workflows/macos.yml`; Modify versions, `tools/publish.ps1`
- [ ] Bump to 0.2.0. Workflow: `macos-latest`, rust targets aarch64+x86_64, `npm ci`, `npx tauri build --target universal-apple-darwin`, tar the `.app` as `AxNox.Craft_<ver>_universal.app.tar.gz`, upload dmg + tar as artifact `craft-macos`. Triggers: `workflow_dispatch`, tags `craft-v*`.
- [ ] `publish.ps1 -Mac <dir>`: upload both files to `craft-v<ver>`, set `mac` on the catalog entry; Windows publish keeps an existing `mac`.
- [ ] Create public repo `AxisNox42/axnox-craft`, push, run workflow until green.

### Task 5: Release
- [ ] Windows `npm run build` + `publish.ps1 -App Axnox_Craft`; download CI artifact; `publish.ps1 -App Axnox_Craft -Mac <dir>`; verify catalog has `mac` and anonymous download hash matches; README mentions Mac.
