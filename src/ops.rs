//! Install / update / uninstall / launch. Each step reports through `report(phase, pct, message)`.
use crate::model::{CatalogApp, Installed};
use std::path::{Path, PathBuf};
use std::process::Command;

pub type Report<'a> = &'a mut dyn FnMut(&str, f32, &str);

/// Arguments for the NSIS installer. `/D=` must come last and must not be quoted.
pub fn installer_args(target_dir: Option<&str>) -> String {
    match target_dir.map(str::trim).filter(|d| !d.is_empty()) {
        Some(d) => format!("/S /D={d}"),
        None => "/S".to_string(),
    }
}

/// Arguments for Craft updating itself. The installer closes the running Craft (Restart Manager),
/// replaces it, and `/R` starts the new version. `/UPDATE` keeps shortcuts as the user left them.
pub fn self_update_args(target_dir: Option<&str>) -> String {
    match target_dir.map(str::trim).filter(|d| !d.is_empty()) {
        Some(d) => format!("/S /UPDATE /R /D={d}"),
        None => "/S /UPDATE /R".to_string(),
    }
}

/// Folder to install into: the existing install for an update, `<root>\<name>` when a root is
/// set, otherwise let the installer pick its default.
pub fn target_dir(app: &CatalogApp, existing: Option<&Installed>, install_root: &str) -> Option<String> {
    if let Some(i) = existing.filter(|i| !i.location.is_empty()) {
        return Some(i.location.clone());
    }
    let root = install_root.trim();
    if root.is_empty() { None } else { Some(format!("{root}\\{}", app.name)) }
}

fn file_name(app: &CatalogApp) -> String {
    let raw = app.url.rsplit(['/', '\\']).next().unwrap_or("");
    let raw = raw.split('?').next().unwrap_or("");
    let lower = raw.to_ascii_lowercase();
    if lower.ends_with(".exe") || lower.ends_with(".tar.gz") {
        raw.to_string()
    } else if cfg!(target_os = "macos") {
        format!("{}-{}.app.tar.gz", app.id, app.version)
    } else {
        format!("{}-{}-setup.exe", app.id, app.version)
    }
}

/// Downloads the installer into `temp` and checks its SHA-256. A file that fails the check is removed.
pub fn download_installer(app: &CatalogApp, temp: &Path, report: Report) -> Result<PathBuf, String> {
    let dest = temp.join(file_name(app));
    report("download", 0.0, "내려받는 중");
    crate::download::fetch(&app.url, &dest, app.size, |done, total| {
        let pct = if total > 0 { done as f32 / total as f32 } else { 0.0 };
        report("download", pct.min(1.0), "내려받는 중");
    })?;
    report("verify", 1.0, "파일 확인 중");
    if let Err(e) = crate::download::verify(&dest, app.sha256.as_deref()) {
        let _ = std::fs::remove_file(&dest);
        return Err(e);
    }
    Ok(dest)
}

#[allow(unreachable_code, unused_variables)]
pub fn install(app: &CatalogApp, install_root: &str, temp: &Path, report: Report) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return crate::mac::install(app, temp, report);
    let existing = crate::installed::find(&app.name);
    let dest = download_installer(app, temp, report)?;
    report("install", 1.0, if existing.is_some() { "업데이트 설치 중" } else { "설치 중" });
    let result = run_installer(&dest, target_dir(app, existing.as_ref(), install_root).as_deref())
        .map_err(|code| installer_error(&app.name, code))
        .and_then(|_| match crate::installed::find(&app.name) {
            Some(_) => Ok(()),
            None => Err("설치가 끝났지만 설치된 앱을 찾지 못했습니다. 설치 파일을 직접 실행해 보세요".into()),
        });
    let _ = std::fs::remove_file(&dest);
    result
}

/// Craft updating itself: downloads the installer and starts it detached. Returns once it runs;
/// the caller must then quit, the installer replaces Craft and starts the new version.
#[allow(unreachable_code, unused_variables)]
pub fn start_self_update(app: &CatalogApp, install_root: &str, temp: &Path, report: Report) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return crate::mac::start_self_update(app, temp, report);
    let existing = crate::installed::find(&app.name);
    let dest = download_installer(app, temp, report)?;
    report("install", 1.0, "Craft를 새 버전으로 바꾸고 다시 시작합니다");
    spawn_detached(&dest, &self_update_args(target_dir(app, existing.as_ref(), install_root).as_deref()))
}

/// Setup files left from earlier self-updates (the running installer cannot be deleted by Craft).
pub fn clean_temp(temp: &Path) {
    let Ok(list) = std::fs::read_dir(temp) else { return };
    for e in list.flatten() {
        if e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("exe") || x.eq_ignore_ascii_case("gz")) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

#[cfg(windows)]
fn spawn_detached(exe: &Path, args: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    Command::new(exe)
        .raw_arg(args)
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("설치 파일을 실행하지 못했습니다: {e}"))
}

#[cfg(not(windows))]
fn spawn_detached(_exe: &Path, _args: &str) -> Result<(), String> {
    Err("이 운영체제에서는 설치할 수 없습니다".into())
}

/// Why the installer failed, in words the user can act on. `code` is the installer exit code, or
/// `None` when it could not be started. NSIS exits with 2 when it aborts, which for an update almost
/// always means the app is still running and could not be closed (e.g. AxNox Focus with process
/// protection on).
pub fn installer_error(name: &str, code: Option<i32>) -> String {
    match code {
        Some(2) => format!(
            "{name}이(가) 실행 중이라 바꾸지 못했습니다. {name}을(를) 완전히 종료한 뒤 다시 업데이트하세요 \
             (트레이에 남아 있으면 트레이 메뉴나 앱 설정에서 종료)"
        ),
        Some(c) => format!("설치가 실패했습니다 (종료 코드 {c})"),
        None => "설치 파일을 실행하지 못했습니다".into(),
    }
}

/// Runs the installer silently. Err carries the exit code (None: it did not start / no code).
#[cfg(windows)]
fn run_installer(exe: &Path, dir: Option<&str>) -> Result<(), Option<i32>> {
    use std::os::windows::process::CommandExt;
    let status = Command::new(exe).raw_arg(installer_args(dir)).status().map_err(|_| None)?;
    if status.success() { Ok(()) } else { Err(Some(status.code().unwrap_or(-1))) }
}

#[cfg(not(windows))]
fn run_installer(_exe: &Path, _dir: Option<&str>) -> Result<(), Option<i32>> {
    Err(None)
}

#[allow(unreachable_code)]
pub fn uninstall(name: &str, report: Report) -> Result<(), String> {
    let inst = crate::installed::find(name).ok_or("이미 제거된 앱입니다")?;
    #[cfg(target_os = "macos")]
    {
        report("uninstall", 1.0, "제거 중");
        return crate::mac::uninstall(&inst);
    }
    if inst.uninstaller.is_empty() {
        return Err("이 앱의 제거 프로그램을 찾지 못했습니다. Windows 설정 → 앱에서 제거하세요".into());
    }
    report("uninstall", 1.0, "제거 중");
    // NSIS uninstallers copy themselves to %TEMP% and return at once; wait until the entry is gone.
    let status = Command::new(&inst.uninstaller)
        .arg("/S")
        .status()
        .map_err(|e| format!("제거 프로그램을 실행하지 못했습니다: {e}"))?;
    if !status.success() {
        return Err(format!("제거가 실패했습니다 (종료 코드 {})", status.code().unwrap_or(-1)));
    }
    for _ in 0..60 {
        if crate::installed::find(name).is_none() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    Err("제거가 30초 안에 끝나지 않았습니다. 잠시 뒤 새로고침해 보세요".into())
}

/// The exe to start: `<install folder>\<exe>` from the catalog, else the uninstall entry's icon exe.
pub fn exe_path(inst: &Installed, exe: Option<&str>) -> Option<PathBuf> {
    let from_catalog = exe.filter(|e| !e.is_empty() && !inst.location.is_empty()).map(|e| Path::new(&inst.location).join(e));
    let from_icon = Some(PathBuf::from(&inst.icon_exe)).filter(|p| p.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")));
    from_catalog.filter(|p| p.is_file()).or(from_icon.filter(|p| p.is_file()))
}

#[allow(unreachable_code, unused_variables)]
pub fn launch(name: &str, exe: Option<&str>) -> Result<(), String> {
    let inst = crate::installed::find(name).ok_or("설치되어 있지 않은 앱입니다")?;
    #[cfg(target_os = "macos")]
    return crate::mac::launch(&inst);
    let path = exe_path(&inst, exe).ok_or("실행 파일을 찾지 못했습니다. 다시 설치해 보세요")?;
    let mut cmd = Command::new(&path);
    if let Some(dir) = path.parent() {
        cmd.current_dir(dir);
    }
    cmd.spawn().map(|_| ()).map_err(|e| format!("앱을 실행하지 못했습니다: {e}"))
}
