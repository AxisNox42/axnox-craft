//! AxNox Hub client: a tester joins with a one-time invite code and sends feedback about AxNox
//! apps. The token lives in `hub.json` in Craft's data folder and never goes to the UI.
//!
//! Server API (see `Axnox_Hub/README.md`): POST /v1/redeem {code} -> {token},
//! GET /v1/me -> {tester}, POST /v1/feedback {app, version, kind, text, context} -> {id}.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::Path;

pub const DEFAULT_SERVER: &str = "https://168-110-5-67.sslip.io";
/// Same limit the server enforces.
pub const MAX_TEXT: usize = 20_000;
pub const KINDS: [&str; 3] = ["bug", "idea", "general"];

/// What `hub.json` holds.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct HubConfig {
    #[serde(default)]
    pub server: String,
    #[serde(default)]
    pub token: String,
    /// A join request waiting for an admin (instead of an invite code).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub application: Option<Application>,
}

/// A sent join request: the secret proves it is ours when checking on it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Application {
    pub id: i64,
    pub secret: String,
    pub name: String,
    #[serde(default)]
    pub sent: i64,
}

impl HubConfig {
    pub fn server_or_default(&self) -> String {
        if self.server.trim().is_empty() { DEFAULT_SERVER.to_string() } else { self.server.clone() }
    }
}

/// What the UI sees: never the token.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct HubStatus {
    pub server: String,
    pub connected: bool,
    pub tester: Option<i64>,
    /// Set when a saved token no longer works or the server could not be reached.
    pub error: Option<String>,
    /// This tester may approve requests, make invite codes and lock testers out.
    #[serde(default)]
    pub admin: bool,
    /// Name on a join request still waiting for approval.
    #[serde(default)]
    pub applying: Option<String>,
}

impl HubStatus {
    pub fn off(server: String, error: Option<String>) -> HubStatus {
        HubStatus { server, connected: false, tester: None, error, admin: false, applying: None }
    }
}

pub fn load(dir: &Path) -> HubConfig {
    std::fs::read_to_string(dir.join("hub.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

pub fn save(dir: &Path, c: &HubConfig) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| format!("데이터 폴더를 만들지 못했습니다: {e}"))?;
    let text = serde_json::to_string_pretty(c).map_err(|e| e.to_string())?;
    let tmp = dir.join("hub.json.tmp");
    std::fs::write(&tmp, text).map_err(|e| format!("Hub 연결 정보를 저장하지 못했습니다: {e}"))?;
    std::fs::rename(&tmp, dir.join("hub.json")).map_err(|e| format!("Hub 연결 정보를 저장하지 못했습니다: {e}"))
}

/// Trims the address and drops a trailing slash. Only https, except plain http to this PC (a
/// local test server); the token must not travel in the clear.
pub fn normalize_server(s: &str) -> Result<String, String> {
    let s = s.trim().trim_end_matches('/');
    if s.is_empty() {
        return Ok(DEFAULT_SERVER.to_string());
    }
    let local = ["http://127.0.0.1", "http://localhost"].iter().any(|p| s == *p || s.starts_with(&format!("{p}:")));
    if !(s.starts_with("https://") || local) || s.contains(char::is_whitespace) {
        return Err("서버 주소는 https:// 로 시작해야 합니다".into());
    }
    Ok(s.to_string())
}

/// Invite codes are printed as `B0FF-858E-F905`; accept any case and stray spaces.
pub fn normalize_code(s: &str) -> String {
    s.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_ascii_uppercase()
}

/// The short ascii name the server accepts for `app`: the catalog id, or a slug of the product
/// name for apps the catalog does not list (`local:AxNox Switch` -> `switch`).
pub fn app_key(id: &str) -> String {
    let raw = id.strip_prefix("local:").unwrap_or(id).trim();
    let raw = raw.strip_prefix("AxNox ").or_else(|| raw.strip_prefix("axnox ")).unwrap_or(raw);
    let mut out = String::new();
    for c in raw.chars() {
        if c.is_ascii_alphanumeric() || c == '_' || c == '.' {
            out.push(c.to_ascii_lowercase());
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let out: String = out.trim_matches('-').chars().take(40).collect();
    if out.is_empty() { "app".into() } else { out }
}

/// Version as the server accepts it (short ascii) or empty.
fn clean_version(v: &str) -> String {
    let v = v.trim();
    if v.len() <= 40 && v.bytes().all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c)) { v.into() } else { String::new() }
}

/// Turns an HTTP failure into a message for the tester.
pub fn error_text(code: Option<u16>, what: &str) -> String {
    match code {
        Some(403) => "초대 코드가 틀렸거나 이미 사용한 코드입니다".into(),
        Some(401) => "Hub 연결이 취소됐습니다. 새 초대 코드로 다시 연결하세요".into(),
        Some(429) => "피드백을 너무 자주 보냈습니다. 1분 뒤에 다시 보내세요".into(),
        Some(400) => format!("{what}: 서버가 내용을 받지 않았습니다"),
        Some(c) => format!("{what}: Hub 서버가 오류를 돌려줬습니다 ({c})"),
        None => format!("{what}: Hub 서버에 연결하지 못했습니다. 인터넷 연결과 서버 주소를 확인하세요"),
    }
}

fn call(req: ureq::Request, body: Option<Value>, what: &str) -> Result<Value, String> {
    call_coded(req, body, what).map_err(|(_, e)| e)
}

/// Like [`call`], keeping the HTTP status of a failure.
fn call_coded(req: ureq::Request, body: Option<Value>, what: &str) -> Result<Value, (Option<u16>, String)> {
    let res = match body {
        Some(b) => req.set("Content-Type", "application/json").send_string(&b.to_string()),
        None => req.call(),
    };
    match res {
        Ok(r) => {
            let text = r.into_string().map_err(|e| (None, format!("{what}: 응답을 읽지 못했습니다: {e}")))?;
            serde_json::from_str(&text).map_err(|_| (None, format!("{what}: Hub 서버가 아닌 곳의 응답입니다. 서버 주소를 확인하세요")))
        }
        Err(ureq::Error::Status(code, _)) => Err((Some(code), error_text(Some(code), what))),
        Err(_) => Err((None, error_text(None, what))),
    }
}

/// Spends an invite code and returns the token.
pub fn redeem(server: &str, code: &str) -> Result<String, String> {
    let code = normalize_code(code);
    if code.is_empty() {
        return Err("초대 코드를 입력하세요".into());
    }
    let v = call(crate::catalog::agent().post(&format!("{server}/v1/redeem")), Some(json!({ "code": code })), "연결하지 못했습니다")?;
    v["token"].as_str().filter(|t| !t.is_empty()).map(String::from).ok_or_else(|| "연결하지 못했습니다: 응답에 토큰이 없습니다".into())
}

/// Checks the saved token; returns the tester number and whether they are an admin.
/// `Err((true, _))`: the token was revoked.
pub fn me(server: &str, token: &str) -> Result<(i64, bool), (bool, String)> {
    let req = crate::catalog::agent().get(&format!("{server}/v1/me")).set("Authorization", &format!("Bearer {token}"));
    let v = call_coded(req, None, "연결 상태를 확인하지 못했습니다").map_err(|(c, e)| (c == Some(401), e))?;
    let id = v["tester"].as_i64().ok_or_else(|| (false, "연결 상태를 확인하지 못했습니다: 응답 형식이 다릅니다".to_string()))?;
    Ok((id, v["admin"].as_bool().unwrap_or(false)))
}

// ----- join requests (no invite code) ----------------------------------------------------------

/// Checks the request fields like the server does.
pub fn application_body(name: &str, note: &str) -> Result<Value, String> {
    let (name, note) = (name.trim(), note.trim());
    if name.is_empty() || name.chars().count() > 40 {
        return Err("이름(닉네임)을 1~40자로 적어 주세요".into());
    }
    if note.chars().count() > 500 {
        return Err("한마디는 500자까지 쓸 수 있습니다".into());
    }
    Ok(json!({ "name": name, "note": note }))
}

/// Sends a join request; returns (id, secret).
pub fn apply(server: &str, body: Value) -> Result<(i64, String), String> {
    let what = "신청하지 못했습니다";
    let v = call_coded(crate::catalog::agent().post(&format!("{server}/v1/applications")), Some(body), what).map_err(|(c, e)| match c {
        Some(429) => "신청을 너무 자주 보냈습니다. 한 시간 뒤에 다시 해 주세요".into(),
        Some(503) => "지금은 기다리는 신청이 많아 받지 않습니다. 나중에 다시 해 주세요".into(),
        _ => e,
    })?;
    match (v["id"].as_i64(), v["secret"].as_str()) {
        (Some(id), Some(s)) if !s.is_empty() => Ok((id, s.to_string())),
        _ => Err(format!("{what}: 응답 형식이 다릅니다")),
    }
}

/// Where a join request stands.
#[derive(Debug, PartialEq)]
pub enum Check {
    Pending,
    Rejected,
    /// The token, handed out only this once.
    Approved(String),
    /// Unknown to the server (or its token was already taken).
    Gone,
}

pub fn check(server: &str, a: &Application) -> Result<Check, String> {
    let v = call(crate::catalog::agent().post(&format!("{server}/v1/applications/{}/check", a.id)), Some(json!({ "secret": a.secret })), "신청 상태를 확인하지 못했습니다")?;
    Ok(match v["status"].as_str() {
        Some("pending") => Check::Pending,
        Some("rejected") => Check::Rejected,
        Some("approved") => match v["token"].as_str() {
            Some(t) if !t.is_empty() => Check::Approved(t.to_string()),
            _ => Check::Gone,
        },
        _ => Check::Gone,
    })
}

// ----- admin -----------------------------------------------------------------------------------

/// What the admin card can do: (method, path, body) for the server.
pub fn admin_request(action: &str, id: Option<i64>, name: &str) -> Result<(&'static str, String, Option<Value>), String> {
    let need_id = || id.filter(|i| *i > 0).ok_or_else(|| "대상을 고르세요".to_string());
    Ok(match action {
        "applications" => ("GET", "/v1/admin/applications".into(), None),
        "testers" => ("GET", "/v1/admin/testers".into(), None),
        "approve" | "reject" => ("POST", format!("/v1/admin/applications/{}", need_id()?), Some(json!({ "approve": action == "approve" }))),
        "revoke" => ("POST", format!("/v1/admin/testers/{}/revoke", need_id()?), None),
        "feedback" => ("GET", "/v1/admin/feedback?limit=300".into(), None),
        "delete-feedback" => ("POST", format!("/v1/admin/feedback/{}/delete", need_id()?), None),
        "invite" => {
            let name = name.trim();
            if name.is_empty() || name.chars().count() > 40 {
                return Err("받을 사람 이름을 1~40자로 적어 주세요".into());
            }
            ("POST", "/v1/admin/invites".into(), Some(json!({ "name": name })))
        }
        _ => return Err(format!("알 수 없는 관리 작업: {action}")),
    })
}

pub fn admin(server: &str, token: &str, action: &str, id: Option<i64>, name: &str) -> Result<Value, String> {
    let (method, path, body) = admin_request(action, id, name)?;
    let agent = crate::catalog::agent();
    let url = format!("{server}{path}");
    let req = if method == "GET" { agent.get(&url) } else { agent.post(&url) }.set("Authorization", &format!("Bearer {token}"));
    let body = if method == "POST" && body.is_none() { Some(json!({})) } else { body };
    call_coded(req, body, "관리 작업을 하지 못했습니다").map_err(|(c, e)| match c {
        Some(403) => "관리자만 할 수 있습니다".into(),
        Some(404) => "이미 처리됐거나 없는 항목입니다".into(),
        Some(400) if action == "revoke" => "자기 자신은 끊을 수 없습니다".into(),
        _ => e,
    })
}

/// Feedback the UI sends.
#[derive(Deserialize, Clone, Debug)]
pub struct Feedback {
    /// App id from the app list (`focus`, `local:AxNox Switch`).
    pub app: String,
    pub app_name: String,
    #[serde(default)]
    pub version: String,
    pub kind: String,
    pub text: String,
}

/// Checks the feedback and builds the request body. `craft_version`/`os` go into `context`.
pub fn feedback_body(f: &Feedback, craft_version: &str, os: &str) -> Result<Value, String> {
    let text = f.text.trim();
    if text.is_empty() {
        return Err("피드백 내용을 적어 주세요".into());
    }
    if text.len() > MAX_TEXT {
        return Err(format!("피드백이 너무 깁니다 (최대 {MAX_TEXT}자)"));
    }
    if !KINDS.contains(&f.kind.as_str()) {
        return Err("피드백 종류를 고르세요".into());
    }
    Ok(json!({
        "app": app_key(&f.app),
        "version": clean_version(&f.version),
        "kind": f.kind,
        "text": text,
        "context": { "app_name": f.app_name, "craft_version": craft_version, "os": os },
    }))
}

/// Sends feedback; returns its id on the server.
pub fn send_feedback(server: &str, token: &str, body: Value) -> Result<i64, String> {
    let req = crate::catalog::agent().post(&format!("{server}/v1/feedback")).set("Authorization", &format!("Bearer {token}"));
    let v = call(req, Some(body), "피드백을 보내지 못했습니다")?;
    Ok(v["id"].as_i64().unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_addresses() {
        assert_eq!(normalize_server("").unwrap(), DEFAULT_SERVER);
        assert_eq!(normalize_server(" https://hub.example.com/ ").unwrap(), "https://hub.example.com");
        assert_eq!(normalize_server("http://127.0.0.1:8787").unwrap(), "http://127.0.0.1:8787");
        assert!(normalize_server("http://hub.example.com").is_err());
        assert!(normalize_server("http://localhost.evil.com").is_err());
        assert!(normalize_server("hub.example.com").is_err());
    }

    #[test]
    fn codes_and_app_keys() {
        assert_eq!(normalize_code(" b0ff-858e - f905 "), "B0FF-858E-F905");
        assert_eq!(app_key("focus"), "focus");
        assert_eq!(app_key("local:AxNox Switch"), "switch");
        assert_eq!(app_key("local:My App 2"), "my-app-2");
        assert_eq!(app_key("local:한글"), "app");
    }

    #[test]
    fn feedback_is_checked() {
        let f = |kind: &str, text: &str| Feedback { app: "local:AxNox Mail".into(), app_name: "AxNox Mail".into(), version: "0.2.0".into(), kind: kind.into(), text: text.into() };
        let b = feedback_body(&f("bug", "  창이 안 열려요 "), "0.2.0", "windows").unwrap();
        assert_eq!(b["app"], "mail");
        assert_eq!(b["text"], "창이 안 열려요");
        assert_eq!(b["context"]["os"], "windows");
        assert!(feedback_body(&f("bug", "   "), "0.2.0", "windows").is_err());
        assert!(feedback_body(&f("rant", "x"), "0.2.0", "windows").is_err());
        assert!(feedback_body(&f("idea", &"가".repeat(MAX_TEXT)), "0.2.0", "windows").is_err());
    }

    #[test]
    fn config_round_trip_and_errors() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(dir.path()), HubConfig::default());
        let c = HubConfig { server: "https://h.example".into(), token: "t".into(), application: Some(Application { id: 3, secret: "axa_x".into(), name: "민수".into(), sent: 1 }) };
        save(dir.path(), &c).unwrap();
        assert_eq!(load(dir.path()), c);
        assert!(error_text(Some(403), "x").contains("초대 코드"));
        assert!(error_text(None, "x").contains("연결하지 못했습니다"));
        // older hub.json without the request field still loads
        std::fs::write(dir.path().join("hub.json"), r#"{"server":"","token":"t"}"#).unwrap();
        assert_eq!(load(dir.path()).application, None);
    }

    #[test]
    fn requests_and_admin_actions_are_checked() {
        assert_eq!(application_body(" 민수 ", " 안녕 ").unwrap(), json!({ "name": "민수", "note": "안녕" }));
        assert!(application_body("  ", "").is_err());
        assert!(application_body(&"가".repeat(41), "").is_err());
        assert!(application_body("a", &"가".repeat(501)).is_err());
        assert_eq!(admin_request("approve", Some(7), "").unwrap(), ("POST", "/v1/admin/applications/7".into(), Some(json!({ "approve": true }))));
        assert_eq!(admin_request("reject", Some(7), "").unwrap().2, Some(json!({ "approve": false })));
        assert_eq!(admin_request("revoke", Some(2), "").unwrap().1, "/v1/admin/testers/2/revoke");
        assert_eq!(admin_request("invite", None, " 지수 ").unwrap().2, Some(json!({ "name": "지수" })));
        assert!(admin_request("approve", None, "").is_err());
        assert!(admin_request("invite", None, " ").is_err());
        assert!(admin_request("drop", None, "").is_err());
        assert_eq!(admin_request("feedback", None, "").unwrap().0, "GET");
        assert_eq!(admin_request("delete-feedback", Some(3), "").unwrap().1, "/v1/admin/feedback/3/delete");
        assert!(admin_request("delete-feedback", None, "").is_err());
    }
}
