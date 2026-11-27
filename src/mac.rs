//! macOS: apps are `.app` bundles in `/Applications` or `~/Applications`. Craft installs Mac builds
//! (`.app.tar.gz`) into `~/Applications`, so no admin password is needed. The helpers at the top
//! are plain text/path logic and are tested on every platform; the rest only builds on macOS.
use std::path::{Path, PathBuf};

/// The `<string>` value after `<key>{key}</key>` in an XML `Info.plist`.
pub fn plist_string(xml: &str, key: &str) -> Option<String> {
    let tag = format!("<key>{key}</key>");
    let rest = &xml[xml.find(&tag)? + tag.len()..];
    let rest = rest.trim_start();
    let rest = rest.strip_prefix("<string>")?;
    let value = &rest[..rest.find("</string>")?];
    let value = value
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&");
    Some(value.trim().to_string())
}

/// The `.app` folder that contains `exe` (`…/X.app/Contents/MacOS/x` → `…/X.app`).
pub fn bundle_of(exe: &Path) -> Option<PathBuf> {
    exe.ancestors()
        .find(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("app")))
        .map(Path::to_path_buf)
}

/// Why Craft cannot replace itself where it runs: from the disk image, or from the read-only copy
/// macOS makes when a downloaded app is opened outside the Applications folder.
pub fn self_update_blocked(bundle: &Path) -> Option<&'static str> {
    let s = bundle.to_string_lossy();
    if s.starts_with("/Volumes/") || s.contains("/AppTranslocation/") {
        return Some("Craft를 응용 프로그램 폴더로 옮긴 뒤 다시 열어 주세요. 지금 위치에서는 업데이트할 수 없습니다");
    }
    None
}

#[cfg(target_os = "macos")]
pub use imp::*;

#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use crate::model::{CatalogApp, Installed};
    use crate::ops::Report;
    use std::process::{Command, Stdio};

    fn home() -> PathBuf {
        std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/tmp"))
    }

    /// Where new apps go: `~/Applications`.
    pub fn default_dir() -> PathBuf {
        home().join("Applications")
    }

    fn app_dirs() -> [PathBuf; 2] {
        [PathBuf::from("/Applications"), default_dir()]
    }

    fn bundle_version(app: &Path) -> String {
        let plist = app.join("Contents").join("Info.plist");
        if let Some(v) = std::fs::read_to_string(&plist).ok().and_then(|x| plist_string(&x, "CFBundleShortVersionString")) {
            return v;
        }
        // Binary plist: let plutil read it.
        Command::new("/usr/bin/plutil")
            .args(["-extract", "CFBundleShortVersionString", "raw", "-o", "-"])
            .arg(&plist)
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_default()
    }

    pub fn scan() -> Vec<Installed> {
        let mut out: Vec<Installed> = Vec::new();
        for dir in app_dirs() {
            let Ok(list) = std::fs::read_dir(&dir) else { continue };
            for e in list.flatten() {
                let path = e.path();
                if !path.extension().is_some_and(|x| x.eq_ignore_ascii_case("app")) {
                    continue;
                }
                let Some(name) = path.file_stem().map(|s| s.to_string_lossy().to_string()) else { continue };
                if !crate::installed::is_axnox(&name, "") || out.iter().any(|i| i.name.eq_ignore_ascii_case(&name)) {
                    continue;
                }
                out.push(Installed {
                    version: bundle_version(&path),
                    location: path.to_string_lossy().to_string(),
                    name,
                    uninstaller: String::new(),
                    icon_exe: String::new(),
                });
            }
        }
        out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        out
    }

    /// Unpacks `archive` into `<parent>/.axnox-staging-<tag>` (same volume as the target, so the
    /// final move is a rename) and returns the `.app` inside it.
    fn extract(archive: &Path, parent: &Path, tag: &str) -> Result<PathBuf, String> {
        let staging = parent.join(format!(".axnox-staging-{tag}"));
        if staging.exists() {
            std::fs::remove_dir_all(&staging).map_err(|e| format!("이전 임시 폴더를 지우지 못했습니다: {e}"))?;
        }
        std::fs::create_dir_all(&staging).map_err(|e| format!("설치 폴더에 쓸 수 없습니다 ({}): {e}", parent.display()))?;
        let status = Command::new("/usr/bin/tar")
            .arg("-xzf")
            .arg(archive)
            .arg("-C")
            .arg(&staging)
            .status()
            .map_err(|e| format!("압축을 풀지 못했습니다: {e}"))?;
        let found = std::fs::read_dir(&staging)
            .ok()
            .and_then(|l| l.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("app"))));
        match found {
            Some(app) if status.success() => {
                // Files Craft downloads are not quarantined, but clear it in case the archive carried it.
                let _ = Command::new("/usr/bin/xattr").args(["-dr", "com.apple.quarantine"]).arg(&app).status();
                Ok(app)
            }
            _ => {
                let _ = std::fs::remove_dir_all(&staging);
                Err("받은 파일 안에 Mac 앱(.app)이 없습니다".into())
            }
        }
    }

    pub fn install(app: &CatalogApp, temp: &Path, report: Report) -> Result<(), String> {
        let existing = crate::installed::find(&app.name);
        let archive = crate::ops::download_installer(app, temp, report)?;
        report("install", 1.0, if existing.is_some() { "업데이트 설치 중" } else { "설치 중" });
        let target = match &existing {
            Some(i) if !i.location.is_empty() => PathBuf::from(&i.location),
            _ => default_dir().join(format!("{}.app", app.name)),
        };
        let parent = target.parent().ok_or("설치 위치가 올바르지 않습니다")?.to_path_buf();
        let result = extract(&archive, &parent, &app.id).and_then(|new| {
            if target.exists() {
                std::fs::remove_dir_all(&target).map_err(|e| format!("이전 버전을 지우지 못했습니다. 앱이 켜져 있다면 끄고 다시 해 보세요: {e}"))?;
            }
            std::fs::rename(&new, &target).map_err(|e| format!("앱을 옮기지 못했습니다: {e}"))?;
            if let Some(staging) = new.parent() {
                let _ = std::fs::remove_dir_all(staging);
            }
            Ok(())
        });
        let _ = std::fs::remove_file(&archive);
        result
    }

    pub fn uninstall(inst: &Installed) -> Result<(), String> {
        std::fs::remove_dir_all(&inst.location).map_err(|e| format!("앱을 지우지 못했습니다: {e}"))
    }

    pub fn launch(inst: &Installed) -> Result<(), String> {
        Command::new("/usr/bin/open").arg(&inst.location).spawn().map(|_| ()).map_err(|e| format!("앱을 실행하지 못했습니다: {e}"))
    }

    /// Stages the new Craft next to the running one, then a detached shell waits for this process
    /// to quit, swaps the bundles and opens the new one. The caller must quit after this returns.
    pub fn start_self_update(app: &CatalogApp, temp: &Path, report: Report) -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| format!("Craft 위치를 찾지 못했습니다: {e}"))?;
        let bundle = bundle_of(&exe).ok_or("Craft 앱(.app) 안에서 실행 중이 아니라 업데이트할 수 없습니다")?;
        if let Some(why) = self_update_blocked(&bundle) {
            return Err(why.into());
        }
        let parent = bundle.parent().ok_or("Craft 위치가 올바르지 않습니다")?.to_path_buf();
        let archive = crate::ops::download_installer(app, temp, report)?;
        report("install", 1.0, "Craft를 새 버전으로 바꾸고 다시 시작합니다");
        let staged = extract(&archive, &parent, "craft-update");
        let _ = std::fs::remove_file(&archive);
        let staged = staged?;
        const SCRIPT: &str = r#"while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
rm -rf "$3" && mv "$2" "$3"
rm -rf "$(dirname "$2")"
open "$3""#;
        use std::os::unix::process::CommandExt;
        Command::new("/bin/sh")
            .args(["-c", SCRIPT, "sh"])
            .arg(std::process::id().to_string())
            .arg(&staged)
            .arg(&bundle)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .process_group(0)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("업데이트를 시작하지 못했습니다: {e}"))
    }
}
