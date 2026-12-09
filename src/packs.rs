//! UI packs: each AxNox app serves files in `<config>/AxNox/ui/<app>/` before its built-in UI
//! (see `src-tauri/src/ui_custom.rs` and https://github.com/AxisNox42/axnox-ui). Craft shows that
//! folder, fills it from a pack on AxNox Hub, uploads it as a pack, and clears it.
//!
//! Hub API: GET /v1/packs?app= -> {packs}, GET /v1/packs/{id} -> {pack, files: {path: base64}},
//! POST /v1/packs {app, name, description, files} -> {id}, DELETE /v1/packs/{id}.
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// Apps that read an override folder: (key, product name).
pub const APPS: [(&str, &str); 6] = [("craft", "AxNox Craft"), ("emote", "AxNox Emote"), ("focus", "AxNox Focus"), ("mail", "AxNox Mail"), ("switch", "AxNox Switch"), ("video", "AxNox Video")];
/// Same limits the server enforces.
pub const EXTS: [&str; 13] = ["html", "css", "js", "json", "svg", "png", "jpg", "jpeg", "webp", "gif", "woff2", "ttf", "txt"];
pub const MAX_FILES: usize = 64;
pub const MAX_B64: usize = 1_500_000;

pub fn known_app(app: &str) -> Result<(), String> {
    if APPS.iter().any(|(k, _)| *k == app) { Ok(()) } else { Err(format!("UI 팩을 쓰지 않는 앱입니다: {app}")) }
}

/// `%APPDATA%` on Windows, `~/Library/Application Support` on macOS, `~/.config` elsewhere.
fn config_root() -> Option<PathBuf> {
    #[cfg(windows)]
    return std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(target_os = "macos")]
    return std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support"));
    #[cfg(all(unix, not(target_os = "macos")))]
    return std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")));
}

/// The override folder for `app`, whether or not it exists.
pub fn ui_dir(app: &str) -> Result<PathBuf, String> {
    known_app(app)?;
    config_root().map(|r| r.join("AxNox").join("ui").join(app)).ok_or_else(|| "사용자 설정 폴더를 찾지 못했습니다".into())
}

/// `img/logo.svg`: short plain segments and an allowed extension.
pub fn path_ok(p: &str) -> bool {
    let seg_ok = |s: &str| !s.is_empty() && !s.starts_with('.') && s.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c));
    let ext = p.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    p.len() <= 120 && p.split('/').count() <= 4 && p.split('/').all(seg_ok) && ext.is_some_and(|e| EXTS.contains(&e.as_str()))
}

pub fn is_script(p: &str) -> bool {
    p.ends_with(".js") || p.ends_with(".html")
}

/// What the UI shows about an app's override folder.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct LocalUi {
    pub app: String,
    pub dir: String,
    /// Files the app would use (allowed paths only).
    pub files: Vec<String>,
    /// `.disabled` is in the folder: the app ignores it.
    pub disabled: bool,
    /// Name from `pack.json`, if any.
    pub name: String,
    pub description: String,
    /// `data:` URL of the folder's `preview.png|webp|jpg`, when small enough.
    pub preview: Option<String>,
}

/// Card picture files, in the order the server looks for them.
pub const PREVIEWS: [(&str, &str); 4] = [("preview.png", "image/png"), ("preview.webp", "image/webp"), ("preview.jpg", "image/jpeg"), ("preview.jpeg", "image/jpeg")];

fn local_preview(dir: &Path) -> Option<String> {
    PREVIEWS.iter().find_map(|(f, mime)| {
        let bytes = std::fs::read(dir.join(f)).ok().filter(|b| b.len() <= 120 * 1024)?;
        Some(format!("data:{mime};base64,{}", b64_encode(&bytes)))
    })
}

/// Relative `/`-separated paths of every file under `dir` (skips dot files and folders).
fn walk(dir: &Path, prefix: &str, out: &mut Vec<String>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let rel = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
        match e.file_type() {
            Ok(t) if t.is_dir() => walk(&e.path(), &rel, out),
            Ok(t) if t.is_file() => out.push(rel),
            _ => {}
        }
    }
}

pub fn local(app: &str, dir: &Path) -> LocalUi {
    let mut files = Vec::new();
    walk(dir, "", &mut files);
    files.retain(|f| path_ok(f));
    files.sort();
    let meta: Value = std::fs::read_to_string(dir.join("pack.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    LocalUi {
        app: app.into(),
        dir: dir.display().to_string(),
        files,
        disabled: dir.join(".disabled").exists(),
        name: meta["name"].as_str().unwrap_or_default().trim().to_string(),
        description: meta["description"].as_str().unwrap_or_default().trim().to_string(),
        preview: local_preview(dir),
    }
}

/// The upload body for `dir`, checked against the server's limits.
pub fn pack_body(app: &str, dir: &Path, name: &str, description: &str) -> Result<Value, String> {
    known_app(app)?;
    let name = name.trim();
    let description = description.trim();
    if name.is_empty() || name.chars().count() > 60 {
        return Err("팩 이름을 1~60자로 적어 주세요".into());
    }
    if description.chars().count() > 500 {
        return Err("설명은 500자까지 쓸 수 있습니다".into());
    }
    let mut all = Vec::new();
    walk(dir, "", &mut all);
    let (ok, skipped): (Vec<String>, Vec<String>) = all.into_iter().partition(|f| path_ok(f));
    if !skipped.is_empty() {
        return Err(format!("올릴 수 없는 파일이 있습니다: {} (영문·숫자 이름, 허용 확장자만)", skipped.join(", ")));
    }
    if ok.is_empty() {
        return Err("폴더가 비어 있습니다. 바꿀 파일을 먼저 넣어 주세요".into());
    }
    if ok.len() > MAX_FILES {
        return Err(format!("파일이 너무 많습니다 (최대 {MAX_FILES}개)"));
    }
    let mut files = BTreeMap::new();
    let mut size = 0;
    for f in ok {
        let bytes = std::fs::read(dir.join(&f)).map_err(|e| format!("{f}을(를) 읽지 못했습니다: {e}"))?;
        let b = b64_encode(&bytes);
        size += b.len();
        files.insert(f, b);
    }
    if size > MAX_B64 {
        return Err("팩이 너무 큽니다 (파일 합계 약 1MB까지)".into());
    }
    Ok(json!({ "app": app, "name": name, "description": description, "files": files }))
}

/// Replaces `dir` with the pack's files: writes a sibling folder first, then swaps it in.
pub fn install(dir: &Path, files: &Value) -> Result<usize, String> {
    let map = files.as_object().filter(|m| !m.is_empty() && m.len() <= MAX_FILES).ok_or("팩 내용이 올바르지 않습니다")?;
    let mut decoded = Vec::new();
    for (p, v) in map {
        if !path_ok(p) {
            return Err(format!("팩에 허용되지 않는 파일 경로가 있습니다: {p}"));
        }
        let bytes = v.as_str().and_then(b64_decode).ok_or_else(|| format!("팩 파일을 풀지 못했습니다: {p}"))?;
        decoded.push((p.clone(), bytes));
    }
    let parent = dir.parent().ok_or("설치 폴더가 올바르지 않습니다")?;
    std::fs::create_dir_all(parent).map_err(|e| format!("폴더를 만들지 못했습니다: {e}"))?;
    let tmp = dir.with_extension("new");
    let _ = std::fs::remove_dir_all(&tmp);
    for (p, bytes) in &decoded {
        let target = tmp.join(p);
        if let Some(d) = target.parent() {
            std::fs::create_dir_all(d).map_err(|e| format!("폴더를 만들지 못했습니다: {e}"))?;
        }
        std::fs::write(&target, bytes).map_err(|e| format!("{p}을(를) 쓰지 못했습니다: {e}"))?;
    }
    reset(dir)?;
    std::fs::rename(&tmp, dir).map_err(|e| format!("팩을 적용하지 못했습니다: {e}"))?;
    Ok(decoded.len())
}

/// Removes the override folder: the app goes back to its built-in UI.
pub fn reset(dir: &Path) -> Result<(), String> {
    match std::fs::remove_dir_all(dir) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("폴더를 지우지 못했습니다. 열려 있는 파일이 있으면 닫고 다시 하세요: {e}")),
    }
}

// ----- Hub calls -------------------------------------------------------------------------------

fn authed(req: ureq::Request, token: &str) -> ureq::Request {
    req.set("Authorization", &format!("Bearer {token}"))
}

fn call(req: ureq::Request, body: Option<&Value>, what: &str) -> Result<Value, String> {
    let res = match body {
        Some(b) => req.set("Content-Type", "application/json").send_string(&b.to_string()),
        None => req.call(),
    };
    match res {
        Ok(r) => r.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).ok_or_else(|| format!("{what}: 응답을 읽지 못했습니다")),
        Err(ureq::Error::Status(404, _)) => Err(format!("{what}: 팩이 없습니다 (이미 지워졌을 수 있어요)")),
        Err(ureq::Error::Status(413, _)) => Err(format!("{what}: 팩이 너무 큽니다")),
        Err(ureq::Error::Status(code, _)) => Err(crate::hub::error_text(Some(code), what)),
        Err(_) => Err(crate::hub::error_text(None, what)),
    }
}

/// Packs for `app`, or for every app when `app` is empty.
pub fn list(server: &str, token: &str, app: &str) -> Result<Value, String> {
    if !app.is_empty() {
        known_app(app)?;
    }
    let v = call(authed(crate::catalog::agent().get(&format!("{server}/v1/packs?app={app}")), token), None, "UI 팩 목록을 받지 못했습니다")?;
    Ok(v["packs"].clone())
}

/// `(info, files)` of one pack.
pub fn fetch(server: &str, token: &str, id: i64) -> Result<(Value, Value), String> {
    let v = call(authed(crate::catalog::agent().get(&format!("{server}/v1/packs/{id}")), token), None, "UI 팩을 받지 못했습니다")?;
    Ok((v["pack"].clone(), v["files"].clone()))
}

pub fn upload(server: &str, token: &str, body: &Value) -> Result<i64, String> {
    let v = call(authed(crate::catalog::agent().post(&format!("{server}/v1/packs")), token), Some(body), "UI 팩을 올리지 못했습니다")?;
    Ok(v["id"].as_i64().unwrap_or(0))
}

pub fn delete(server: &str, token: &str, id: i64) -> Result<(), String> {
    call(authed(crate::catalog::agent().delete(&format!("{server}/v1/packs/{id}")), token), None, "UI 팩을 지우지 못했습니다").map(|_| ())
}

// ----- base64 (standard alphabet, padded) ------------------------------------------------------

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(B64[(n >> 18) as usize & 63] as char);
        out.push(B64[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    out
}

pub fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let s = s.as_bytes();
    if s.len() % 4 != 0 {
        return None;
    }
    let val = |c: u8| B64.iter().position(|&b| b == c).map(|v| v as u32);
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    for (i, q) in s.chunks(4).enumerate() {
        let last = i == s.len() / 4 - 1;
        let pad = q.iter().rev().take_while(|&&c| c == b'=').count();
        if pad > 2 || (pad > 0 && !last) {
            return None;
        }
        let mut n = 0u32;
        for &c in &q[..4 - pad] {
            n = n << 6 | val(c)?;
        }
        n <<= 6 * pad as u32;
        out.push((n >> 16) as u8);
        if pad < 2 {
            out.push((n >> 8) as u8);
        }
        if pad < 1 {
            out.push(n as u8);
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trips() {
        for s in ["", "f", "fo", "foo", "foob", "fooba", "foobar", "가나다 body{}"] {
            assert_eq!(b64_decode(&b64_encode(s.as_bytes())).unwrap(), s.as_bytes(), "{s}");
        }
        assert_eq!(b64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(b64_encode(b"fo"), "Zm8=");
        assert!(b64_decode("Zm8").is_none());
        assert!(b64_decode("Zm=8").is_none());
        assert!(b64_decode("Zg==Zg==").is_none());
        assert!(b64_decode("!!!!").is_none());
    }

    #[test]
    fn paths() {
        assert!(path_ok("app.css") && path_ok("img/a.svg") && path_ok("pack.json"));
        for no in ["../a.css", "a/../b.css", ".disabled", "x.exe", "noext", "/a.css", "한.css"] {
            assert!(!path_ok(no), "{no}");
        }
    }

    #[test]
    fn upload_install_and_reset() {
        let root = tempfile::tempdir().unwrap();
        let src = root.path().join("craft");
        std::fs::create_dir_all(src.join("img")).unwrap();
        std::fs::write(src.join("app.css"), "body{color:red}").unwrap();
        std::fs::write(src.join("img/a.svg"), "<svg/>").unwrap();
        std::fs::write(src.join(".disabled"), "").unwrap();
        std::fs::write(src.join("pack.json"), r#"{"name":" 빨강 ","description":"d"}"#).unwrap();

        let l = local("craft", &src);
        assert_eq!((l.files.len(), l.disabled, l.name.as_str(), l.preview.is_none()), (3, true, "빨강", true));
        std::fs::write(src.join("preview.png"), b"PNG").unwrap();
        assert_eq!(local("craft", &src).preview.as_deref(), Some("data:image/png;base64,UE5H"));
        std::fs::remove_file(src.join("preview.png")).unwrap();

        let body = pack_body("craft", &src, "빨강", "").unwrap();
        assert_eq!(body["files"].as_object().unwrap().len(), 3, "dot files stay home");
        assert!(pack_body("sounds", &src, "x", "").is_err());
        assert!(pack_body("craft", &src, "  ", "").is_err());
        std::fs::write(src.join("run.exe"), "x").unwrap();
        assert!(pack_body("craft", &src, "x", "").unwrap_err().contains("run.exe"));

        let dst = root.path().join("mail");
        std::fs::create_dir_all(&dst).unwrap();
        std::fs::write(dst.join("old.css"), "x").unwrap();
        assert_eq!(install(&dst, &body["files"]).unwrap(), 3);
        assert_eq!(std::fs::read_to_string(dst.join("app.css")).unwrap(), "body{color:red}");
        assert!(dst.join("img/a.svg").is_file());
        assert!(!dst.join("old.css").exists(), "install replaces the folder");
        assert!(!dst.with_extension("new").exists());

        assert!(install(&dst, &json!({ "../evil.css": "eA==" })).is_err());
        assert!(install(&dst, &json!({ "a.css": "not base64" })).is_err());
        assert!(dst.join("app.css").is_file(), "a refused pack leaves the folder alone");

        reset(&dst).unwrap();
        assert!(!dst.exists());
        reset(&dst).unwrap();
    }
}
