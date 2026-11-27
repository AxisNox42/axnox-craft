//! Installed apps, read from the Windows uninstall list (what Settings → 앱 shows). Tauri's NSIS
//! installer writes `...\CurrentVersion\Uninstall\<product name>` with DisplayVersion,
//! InstallLocation, UninstallString and DisplayIcon.
use crate::model::Installed;

/// Values in these keys are often wrapped in quotes.
pub fn unquote(s: &str) -> String {
    s.trim().trim_matches('"').trim().to_string()
}

/// AxNox apps only: names starting with "AxNox", or entries whose publisher is axnox.
pub fn is_axnox(name: &str, publisher: &str) -> bool {
    name.to_ascii_lowercase().starts_with("axnox") || publisher.trim().eq_ignore_ascii_case("axnox")
}

#[cfg(windows)]
pub fn scan() -> Vec<Installed> {
    use winreg::RegKey;
    use winreg::enums::*;
    const PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    const PATH32: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall";
    let roots = [(HKEY_CURRENT_USER, PATH), (HKEY_LOCAL_MACHINE, PATH), (HKEY_LOCAL_MACHINE, PATH32)];
    let mut out: Vec<Installed> = Vec::new();
    for (hive, path) in roots {
        let Ok(list) = RegKey::predef(hive).open_subkey(path) else { continue };
        for key in list.enum_keys().flatten() {
            let Ok(k) = list.open_subkey(&key) else { continue };
            let get = |v: &str| k.get_value::<String, _>(v).unwrap_or_default();
            let name = get("DisplayName");
            let name = if name.is_empty() { key.clone() } else { name };
            if !is_axnox(&name, &get("Publisher")) || out.iter().any(|i| i.name.eq_ignore_ascii_case(&name)) {
                continue;
            }
            out.push(Installed {
                name,
                version: get("DisplayVersion"),
                location: unquote(&get("InstallLocation")),
                uninstaller: unquote(&get("UninstallString")),
                icon_exe: unquote(get("DisplayIcon").split(',').next().unwrap_or("")),
            });
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

#[cfg(target_os = "macos")]
pub fn scan() -> Vec<Installed> {
    crate::mac::scan()
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn scan() -> Vec<Installed> {
    Vec::new()
}

pub fn find(name: &str) -> Option<Installed> {
    scan().into_iter().find(|i| i.name.eq_ignore_ascii_case(name))
}
