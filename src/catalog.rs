//! Loads `catalog.json` from a URL or a local path.
use crate::model::Catalog;
use std::time::Duration;

pub fn parse(text: &str) -> Result<Catalog, String> {
    let cat: Catalog = serde_json::from_str(text).map_err(|e| format!("앱 목록 형식이 올바르지 않습니다: {e}"))?;
    for app in &cat.apps {
        if app.id.trim().is_empty() || app.name.trim().is_empty() || app.url.trim().is_empty() {
            return Err("앱 목록에 id·name·url이 비어 있는 항목이 있습니다".into());
        }
    }
    Ok(cat)
}

/// Picks this platform's installer. On macOS the `mac` asset replaces `url/sha256/size`; apps
/// without one keep their entry with an empty `url`, which marks them unavailable.
pub fn for_platform(mut cat: Catalog, mac: bool) -> Catalog {
    if mac {
        for app in &mut cat.apps {
            match app.mac.take() {
                Some(m) => {
                    app.url = m.url;
                    app.sha256 = m.sha256;
                    app.size = m.size;
                }
                None => {
                    app.url = String::new();
                    app.sha256 = None;
                    app.size = None;
                }
            }
        }
    }
    cat
}

pub fn is_remote(source: &str) -> bool {
    let s = source.trim().to_ascii_lowercase();
    s.starts_with("http://") || s.starts_with("https://")
}

pub fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout_read(Duration::from_secs(30))
        .user_agent("AxNox-Craft")
        .build()
}

pub fn load(source: &str) -> Result<Catalog, String> {
    let source = source.trim();
    if source.is_empty() {
        return Err("앱 목록 주소가 비어 있습니다. 설정에서 입력하세요".into());
    }
    let text = if is_remote(source) {
        // Cache-buster so a fresh publish shows up without waiting for the CDN.
        let sep = if source.contains('?') { '&' } else { '?' };
        let url = format!("{source}{sep}t={}", now_secs());
        match crate::github::get(&url) {
            Ok(r) => r.into_string().map_err(|e| format!("앱 목록을 읽지 못했습니다: {e}"))?,
            Err(ureq::Error::Status(404, _)) => {
                return Err(format!("앱 목록을 찾지 못했습니다 (404). 저장소에 catalog.json이 올라가 있는지 확인하세요.{}", crate::github::not_found_hint(source)));
            }
            Err(ureq::Error::Status(401 | 403, _)) => return Err("GitHub 로그인이 만료됐거나 저장소 권한이 없습니다. gh auth login 으로 다시 로그인하세요".into()),
            Err(ureq::Error::Status(code, _)) => return Err(format!("앱 목록 서버가 오류를 돌려줬습니다 ({code})")),
            Err(e) => return Err(format!("인터넷에 연결하지 못해 앱 목록을 받지 못했습니다: {e}")),
        }
    } else {
        std::fs::read_to_string(source).map_err(|e| format!("앱 목록 파일을 열지 못했습니다 ({source}): {e}"))?
    };
    // Some editors save JSON with a BOM.
    parse(text.trim_start_matches('\u{feff}'))
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}
