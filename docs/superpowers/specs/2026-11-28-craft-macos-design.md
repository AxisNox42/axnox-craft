# AxNox Craft on macOS — design (short)

## Why
Let Mac users run Craft now, so other AxNox apps can follow onto Mac later through the same catalog.
Craft first; other apps stay Windows-only for now.

## Goals / non-goals
- Craft 0.2.0 runs on macOS 11+ (universal: Apple silicon + Intel), shows the catalog, keeps itself updated.
- Craft can install / launch / remove any app that has a Mac build in the catalog (none besides Craft yet).
- Apps without a Mac build show "Mac 버전 준비 중", no install button.
- Not now: Apple signing / notarization (no developer account), Mac builds of the other apps.
- Anti-goal: anything that breaks Windows Craft 0.1.1 reading the shared catalog.

## Approaches
- **GitHub Actions macOS runner, public source repo** (picked by user): free unlimited Mac minutes; source becomes public.
- Private repo: Mac minutes count 10x against the free quota.
- Build on a personal Mac: no repo needed, but manual every release.

## Decisions
- **Catalog**: optional `mac: { url, sha256, size }` per app. Old Craft ignores unknown fields.
  On macOS, Craft swaps `url/sha256/size` for the `mac` ones; apps without `mac` become unavailable.
- **Mac package**: `AxNox Craft.app` packed as `.app.tar.gz` (what Craft installs) plus a `.dmg` for first-time users.
  Release assets go to `axnox-releases` next to the Windows installer, same tag `craft-v<ver>`.
- **Installed apps on Mac**: `*.app` named `AxNox …` in `/Applications` and `~/Applications`; version from `Info.plist`
  (`CFBundleShortVersionString`).
- **Install**: extract into `~/Applications` (no admin), or over the existing copy for an update. Swap via a staging
  folder on the same volume. Clear quarantine best-effort.
- **Remove**: delete the `.app` (data in `~/Library/Application Support/<name>` stays, like Windows).
- **Launch**: `open <app>`.
- **Self-update**: download + extract next to the running `.app`, then a detached shell waits for Craft's pid to exit,
  swaps the bundle and reopens it. Refused when Craft runs from a disk image or a read-only folder.
- **Install location setting**: Windows only; hidden on Mac.
- **Window**: native traffic lights (`titleBarStyle: Overlay`, hidden title); custom min/max/close hidden on Mac.
- **Signing**: ad-hoc (`signingIdentity: "-"`). First open needs System Settings → 개인정보 보호 및 보안 → 그래도 열기.
- **Build**: `.github/workflows/macos.yml` builds `universal-apple-darwin` on push of a `craft-v*` tag or manually and
  uploads the `.dmg` and `.app.tar.gz` as a workflow artifact. Publishing to `axnox-releases` + catalog stays a local
  script (`tools/publish.ps1 -Mac`), so CI needs no cross-repo token.

## Left to the builder
Exact staging folder names, error wording, CI caching.
