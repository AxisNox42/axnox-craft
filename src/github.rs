//! HTTP GET with GitHub sign-in, so a private releases repo works.
//!
//! The token comes from `AXNOX_GITHUB_TOKEN`, else from `gh auth token` (GitHub CLI login).
//! It is only sent to GitHub's own hosts; ureq drops it on redirects (the signed asset URL).
use std::sync::Mutex;

static TOKEN: Mutex<Option<String>> = Mutex::new(None);

pub fn is_github_host(url: &str) -> bool {
    let rest = url.trim().split_once("://").map(|(_, r)| r).unwrap_or("");
    let host = rest.split(['/', '?', '#']).next().unwrap_or("").to_ascii_lowercase();
    matches!(host.as_str(), "github.com" | "api.github.com" | "raw.githubusercontent.com")
}

/// Release asset API URL (`.../releases/assets/<id>`): needs `Accept: application/octet-stream`.
pub fn is_asset_api(url: &str) -> bool {
    let u = url.to_ascii_lowercase();
    u.contains("://api.github.com/repos/") && u.contains("/releases/assets/")
}

fn gh_token() -> Option<String> {
    let mut cmd = std::process::Command::new("gh");
    cmd.args(["auth", "token"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = cmd.output().ok()?;
    let t = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !t.is_empty()).then_some(t)
}

pub fn token() -> Option<String> {
    if let Ok(t) = std::env::var("AXNOX_GITHUB_TOKEN") {
        if !t.trim().is_empty() {
            return Some(t.trim().to_string());
        }
    }
    let mut cached = TOKEN.lock().ok()?;
    if cached.is_none() {
        *cached = gh_token();
    }
    cached.clone()
}

/// `raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>` → the contents API URL for the same file.
/// The raw CDN caches for 5 minutes even with a cache-buster; the API is always fresh.
pub fn raw_to_api(url: &str) -> Option<String> {
    let rest = url.trim().strip_prefix("https://raw.githubusercontent.com/")?;
    let rest = rest.split(['?', '#']).next()?;
    let mut parts = rest.splitn(4, '/');
    let (owner, repo, git_ref, path) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    if [owner, repo, git_ref, path].iter().any(|s| s.is_empty()) {
        return None;
    }
    Some(format!("https://api.github.com/repos/{owner}/{repo}/contents/{path}?ref={git_ref}"))
}

pub fn get(url: &str) -> Result<ureq::Response, ureq::Error> {
    let mut url = url.trim().to_string();
    let token = if is_github_host(&url) { token() } else { None };
    let mut raw_api = false;
    if token.is_some() {
        if let Some(api) = raw_to_api(&url) {
            url = api;
            raw_api = true;
        }
    }
    let mut req = crate::catalog::agent().get(&url);
    if let Some(t) = token {
        req = req.set("Authorization", &format!("Bearer {t}"));
    }
    if raw_api {
        req = req.set("Accept", "application/vnd.github.raw");
    } else if is_asset_api(&url) {
        req = req.set("Accept", "application/octet-stream");
    }
    req.call()
}

/// Hint added to 404s from GitHub: a private repo looks missing when not signed in.
pub fn not_found_hint(url: &str) -> &'static str {
    if is_github_host(url) && token().is_none() {
        " 비공개 저장소라면 GitHub CLI로 로그인하세요 (gh auth login)"
    } else {
        ""
    }
}
