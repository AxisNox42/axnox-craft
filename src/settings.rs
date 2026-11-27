use crate::model::Settings;
use std::path::Path;

pub fn load(dir: &Path) -> Settings {
    std::fs::read_to_string(dir.join("settings.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn save(dir: &Path, s: &Settings) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("설정 폴더를 만들지 못했습니다: {e}"))?;
    let text = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    let tmp = dir.join("settings.json.tmp");
    std::fs::write(&tmp, text).map_err(|e| format!("설정을 저장하지 못했습니다: {e}"))?;
    std::fs::rename(&tmp, dir.join("settings.json")).map_err(|e| format!("설정을 저장하지 못했습니다: {e}"))
}

/// Trims fields; an empty catalog means "back to the default".
pub fn normalize(mut s: Settings) -> Settings {
    s.catalog = s.catalog.trim().to_string();
    s.install_root = s.install_root.trim().trim_matches('"').trim_end_matches(['\\', '/']).to_string();
    if s.catalog.is_empty() {
        s.catalog = Settings::default().catalog;
    }
    s
}
