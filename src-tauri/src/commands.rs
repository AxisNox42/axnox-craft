//! Thin layer: each command calls the core library. Install/uninstall run on a thread and report
//! through the `job` event so the window stays responsive.
use crate::AppState;
use axnox_craft::model::{AppList, CatalogApp, Settings};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

use axnox_craft::SELF_NAME;

#[derive(Serialize, Clone)]
struct Job {
    id: String,
    phase: String,
    pct: f32,
    message: String,
}

fn emit(app: &AppHandle, id: &str, phase: &str, pct: f32, message: &str) {
    let _ = app.emit("job", Job { id: id.into(), phase: phase.into(), pct, message: message.into() });
}

#[tauri::command]
pub async fn list_apps(app: AppHandle, state: State<'_, AppState>) -> Result<AppList, String> {
    let source = state.settings.lock().map_err(|e| e.to_string())?.catalog.clone();
    let src = source.clone();
    let (catalog, error, installed) = tauri::async_runtime::spawn_blocking(move || {
        let (catalog, error) = match axnox_craft::catalog::load(&src) {
            Ok(c) => (axnox_craft::catalog::for_platform(c, cfg!(target_os = "macos")), None),
            Err(e) => (Default::default(), Some(e)),
        };
        (catalog, error, axnox_craft::installed::scan())
    })
    .await
    .map_err(|e| e.to_string())?;
    // Keep the previous catalog when this read failed, so buttons still work offline.
    let mut cached = state.catalog.lock().map_err(|e| e.to_string())?;
    if error.is_none() {
        *cached = catalog;
    }
    let mut apps = axnox_craft::merge(&cached, &installed);
    axnox_craft::mark_self(&mut apps, &app.package_info().version.to_string());
    Ok(AppList { apps, source, error })
}

fn catalog_app(state: &AppState, id: &str) -> Result<CatalogApp, String> {
    let cat = state.catalog.lock().map_err(|e| e.to_string())?;
    cat.apps.iter().find(|a| a.id == id).cloned().ok_or_else(|| "앱 목록에 없는 앱입니다. 새로고침해 보세요".to_string())
}

/// Product name for an id: catalog apps by id, unlisted installed apps by `local:<name>`.
fn product_name(state: &AppState, id: &str) -> Result<(String, Option<String>), String> {
    if let Some(name) = id.strip_prefix("local:") {
        return Ok((name.to_string(), None));
    }
    let a = catalog_app(state, id)?;
    Ok((a.name, Some(a.exe)))
}

fn claim(state: &AppState, id: &str) -> Result<(), String> {
    let mut busy = state.busy.lock().map_err(|e| e.to_string())?;
    if !busy.insert(id.to_string()) {
        return Err("이미 작업 중인 앱입니다".into());
    }
    Ok(())
}

fn release(app: &AppHandle, id: &str) {
    if let Ok(mut busy) = app.state::<AppState>().busy.lock() {
        busy.remove(id);
    }
}

fn finish(app: &AppHandle, id: &str, result: Result<(), String>, done_msg: &str) {
    release(app, id);
    match result {
        Ok(()) => emit(app, id, "done", 1.0, done_msg),
        Err(e) => emit(app, id, "error", 0.0, &e),
    }
}

#[tauri::command]
pub fn install_app(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let entry = catalog_app(&state, &id)?;
    if entry.url.trim().is_empty() {
        return Err(format!("{}의 Mac 버전이 아직 없습니다", entry.name));
    }
    let root = state.settings.lock().map_err(|e| e.to_string())?.install_root.clone();
    let temp = crate::temp_dir();
    claim(&state, &id)?;
    if entry.name.eq_ignore_ascii_case(SELF_NAME) {
        return self_update(app, entry, root, temp, id);
    }
    std::thread::spawn(move || {
        let mut report = |phase: &str, pct: f32, msg: &str| emit(&app, &id, phase, pct, msg);
        let result = axnox_craft::ops::install(&entry, &root, &temp, &mut report);
        finish(&app, &id, result, &format!("{} {} 설치 완료", entry.name, entry.version));
    });
    Ok(())
}

/// Craft cannot overwrite its own running exe: the installer runs detached and Craft quits, so the
/// installer can replace it and start the new version (`/R`).
fn self_update(app: AppHandle, entry: CatalogApp, root: String, temp: std::path::PathBuf, id: String) -> Result<(), String> {
    std::thread::spawn(move || {
        let mut report = |phase: &str, pct: f32, msg: &str| emit(&app, &id, phase, pct, msg);
        match axnox_craft::ops::start_self_update(&entry, &root, &temp, &mut report) {
            Ok(()) => {
                emit(&app, &id, "restart", 1.0, "Craft를 새 버전으로 바꾸고 다시 시작합니다");
                std::thread::sleep(std::time::Duration::from_millis(600));
                app.exit(0);
            }
            Err(e) => finish(&app, &id, Err(e), ""),
        }
    });
    Ok(())
}

fn refuse_self(name: &str) -> Result<(), String> {
    if name.eq_ignore_ascii_case(SELF_NAME) {
        return Err(if cfg!(target_os = "macos") {
            "Craft는 Finder의 응용 프로그램 폴더에서 휴지통으로 옮겨 제거하세요".into()
        } else {
            "Craft는 Windows 설정 → 앱에서 제거하세요".into()
        });
    }
    Ok(())
}

#[tauri::command]
pub fn uninstall_app(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (name, _) = product_name(&state, &id)?;
    refuse_self(&name)?;
    claim(&state, &id)?;
    std::thread::spawn(move || {
        let mut report = |phase: &str, pct: f32, msg: &str| emit(&app, &id, phase, pct, msg);
        let result = axnox_craft::ops::uninstall(&name, &mut report);
        finish(&app, &id, result, &format!("{name} 제거 완료"));
    });
    Ok(())
}

#[tauri::command]
pub fn launch_app(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let (name, exe) = product_name(&state, &id)?;
    axnox_craft::ops::launch(&name, exe.as_deref())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    Ok(state.settings.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    let s = axnox_craft::settings::normalize(settings);
    if !s.install_root.is_empty() && !std::path::Path::new(&s.install_root).is_dir() {
        return Err(format!("설치 위치 폴더가 없습니다: {}", s.install_root));
    }
    axnox_craft::settings::save(&state.dir, &s)?;
    *state.settings.lock().map_err(|e| e.to_string())? = s.clone();
    Ok(s)
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("웹 주소만 열 수 있습니다".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| format!("브라우저를 열지 못했습니다: {e}"))
}

// ----- AxNox Hub (tester feedback) ---------------------------------------------------------------

use axnox_craft::hub::{self, Feedback, HubConfig, HubStatus};

fn hub_config(state: &AppState) -> Result<HubConfig, String> {
    Ok(state.hub.lock().map_err(|e| e.to_string())?.clone())
}

fn set_hub(state: &AppState, c: HubConfig) -> Result<(), String> {
    hub::save(&state.dir, &c)?;
    *state.hub.lock().map_err(|e| e.to_string())? = c;
    Ok(())
}

/// Connection state for the 테스터 tab. With a saved token it asks the server whether the token
/// still works; a revoked token is forgotten so the tester can join again with a new code.
/// Without one, a waiting join request is checked: once approved, its token is saved here.
#[tauri::command]
pub async fn hub_status(state: State<'_, AppState>) -> Result<HubStatus, String> {
    let c = hub_config(&state)?;
    let server = c.server_or_default();
    if c.token.is_empty() {
        let Some(a) = c.application.clone() else { return Ok(HubStatus::off(server, None)) };
        let s = server.clone();
        let res = blocking(move || hub::check(&s, &a)).await;
        let waiting = |error| HubStatus { applying: c.application.as_ref().map(|a| a.name.clone()), ..HubStatus::off(server.clone(), error) };
        return Ok(match res {
            Ok(hub::Check::Pending) => waiting(None),
            // Offline: keep waiting.
            Err(e) => waiting(Some(e)),
            Ok(hub::Check::Approved(token)) => {
                set_hub(&state, HubConfig { token: token.clone(), application: None, ..c })?;
                let (s, t) = (server.clone(), token);
                let me = blocking(move || hub::me(&s, &t).map_err(|(_, e)| e)).await.ok();
                HubStatus { server, connected: true, tester: me.map(|m| m.0), error: None, admin: me.is_some_and(|m| m.1), applying: None }
            }
            Ok(hub::Check::Rejected) => {
                set_hub(&state, HubConfig { application: None, ..c })?;
                HubStatus::off(server, Some("테스터 신청이 승인되지 않았습니다. 초대 코드를 받았다면 코드로 연결하세요".into()))
            }
            Ok(hub::Check::Gone) => {
                set_hub(&state, HubConfig { application: None, ..c })?;
                HubStatus::off(server, Some("테스터 신청을 찾지 못했습니다. 다시 신청해 주세요".into()))
            }
        });
    }
    let (s, t) = (server.clone(), c.token.clone());
    let res = tauri::async_runtime::spawn_blocking(move || hub::me(&s, &t)).await.map_err(|e| e.to_string())?;
    Ok(match res {
        Ok((id, admin)) => HubStatus { server, connected: true, tester: Some(id), error: None, admin, applying: None },
        Err((true, e)) => {
            set_hub(&state, HubConfig { token: String::new(), ..c })?;
            HubStatus::off(server, Some(e))
        }
        // Offline: keep the token, show it as connected but unchecked.
        Err((false, e)) => HubStatus { connected: true, ..HubStatus::off(server, Some(e)) },
    })
}

#[tauri::command]
pub async fn hub_connect(state: State<'_, AppState>, server: String, code: String) -> Result<HubStatus, String> {
    let server = hub::normalize_server(&server)?;
    let s = server.clone();
    let (token, me) = tauri::async_runtime::spawn_blocking(move || {
        let token = hub::redeem(&s, &code)?;
        let me = hub::me(&s, &token).ok();
        Ok::<_, String>((token, me))
    })
    .await
    .map_err(|e| e.to_string())??;
    let saved = if server == hub::DEFAULT_SERVER { String::new() } else { server.clone() };
    // A code wins over a waiting request.
    set_hub(&state, HubConfig { server: saved, token, application: None })?;
    Ok(HubStatus { server, connected: true, tester: me.map(|m| m.0), error: None, admin: me.is_some_and(|m| m.1), applying: None })
}

#[tauri::command]
pub fn hub_disconnect(state: State<'_, AppState>) -> Result<HubStatus, String> {
    let c = hub_config(&state)?;
    let server = c.server_or_default();
    set_hub(&state, HubConfig { server: c.server, token: String::new(), application: None })?;
    Ok(HubStatus::off(server, None))
}

/// Sends a join request (no invite code). Craft checks on it in `hub_status`.
#[tauri::command]
pub async fn hub_apply(state: State<'_, AppState>, server: String, name: String, note: String) -> Result<HubStatus, String> {
    let server = hub::normalize_server(&server)?;
    let body = hub::application_body(&name, &note)?;
    let s = server.clone();
    let (id, secret) = blocking(move || hub::apply(&s, body)).await?;
    let saved = if server == hub::DEFAULT_SERVER { String::new() } else { server.clone() };
    let sent = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    let name = name.trim().to_string();
    set_hub(&state, HubConfig { server: saved, token: String::new(), application: Some(hub::Application { id, secret, name: name.clone(), sent }) })?;
    Ok(HubStatus { applying: Some(name), ..HubStatus::off(server, None) })
}

/// Forgets a waiting join request on this PC (the admin still sees it until they decide).
#[tauri::command]
pub fn hub_cancel_apply(state: State<'_, AppState>) -> Result<HubStatus, String> {
    let c = hub_config(&state)?;
    let server = c.server_or_default();
    set_hub(&state, HubConfig { application: None, ..c })?;
    Ok(HubStatus::off(server, None))
}

/// Admin card: applications | testers | approve/reject (id) | revoke (id) | invite (name) | feedback | delete-feedback (id).
#[tauri::command]
pub async fn hub_admin(state: State<'_, AppState>, action: String, id: Option<i64>, name: Option<String>) -> Result<serde_json::Value, String> {
    let (server, token) = hub_token(&state)?;
    blocking(move || hub::admin(&server, &token, &action, id, name.as_deref().unwrap_or_default())).await
}

#[tauri::command]
pub async fn hub_feedback(app: AppHandle, state: State<'_, AppState>, feedback: Feedback) -> Result<i64, String> {
    let c = hub_config(&state)?;
    if c.token.is_empty() {
        return Err("먼저 초대 코드로 Hub에 연결하세요".into());
    }
    let body = hub::feedback_body(&feedback, &app.package_info().version.to_string(), std::env::consts::OS)?;
    let server = c.server_or_default();
    tauri::async_runtime::spawn_blocking(move || hub::send_feedback(&server, &c.token, body)).await.map_err(|e| e.to_string())?
}

// ----- UI packs (app UI override folders + AxNox Hub sharing) -------------------------------------

use axnox_craft::packs::{self, LocalUi};

/// Server and token, or the "join first" error.
fn hub_token(state: &AppState) -> Result<(String, String), String> {
    let c = hub_config(state)?;
    if c.token.is_empty() {
        return Err("먼저 초대 코드로 Hub에 연결하세요".into());
    }
    Ok((c.server_or_default(), c.token))
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn ui_local(app: String) -> Result<LocalUi, String> {
    let dir = packs::ui_dir(&app)?;
    Ok(packs::local(&app, &dir))
}

#[tauri::command]
pub fn ui_reset(app: String) -> Result<LocalUi, String> {
    let dir = packs::ui_dir(&app)?;
    packs::reset(&dir)?;
    Ok(packs::local(&app, &dir))
}

/// Opens the override folder in the file manager, creating it first.
#[tauri::command]
pub fn ui_open_folder(handle: AppHandle, app: String) -> Result<(), String> {
    let dir = packs::ui_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("폴더를 만들지 못했습니다: {e}"))?;
    handle.opener().open_path(dir.display().to_string(), None::<&str>).map_err(|e| format!("폴더를 열지 못했습니다: {e}"))
}

#[tauri::command]
pub async fn ui_packs(state: State<'_, AppState>, app: String) -> Result<serde_json::Value, String> {
    let (server, token) = hub_token(&state)?;
    blocking(move || packs::list(&server, &token, &app)).await
}

/// Downloads a pack and puts it in its app's folder. Returns the folder's new state.
#[tauri::command]
pub async fn ui_install(state: State<'_, AppState>, id: i64) -> Result<LocalUi, String> {
    let (server, token) = hub_token(&state)?;
    blocking(move || {
        let (info, files) = packs::fetch(&server, &token, id)?;
        let app = info["app"].as_str().unwrap_or_default().to_string();
        let dir = packs::ui_dir(&app)?;
        packs::install(&dir, &files)?;
        Ok(packs::local(&app, &dir))
    })
    .await
}

#[tauri::command]
pub async fn ui_upload(state: State<'_, AppState>, app: String, name: String, description: String) -> Result<i64, String> {
    let (server, token) = hub_token(&state)?;
    blocking(move || {
        let body = packs::pack_body(&app, &packs::ui_dir(&app)?, &name, &description)?;
        packs::upload(&server, &token, &body)
    })
    .await
}

#[tauri::command]
pub async fn ui_delete_pack(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let (server, token) = hub_token(&state)?;
    blocking(move || packs::delete(&server, &token, id)).await
}
