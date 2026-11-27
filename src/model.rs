use serde::{Deserialize, Serialize};

/// `catalog.json`: every app Craft can install.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Catalog {
    #[serde(default)]
    pub apps: Vec<CatalogApp>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogApp {
    pub id: String,
    /// Product name. Also the installer's key under `...\CurrentVersion\Uninstall`.
    pub name: String,
    #[serde(default)]
    pub tagline: String,
    #[serde(default)]
    pub description: String,
    /// Main executable inside the install folder, e.g. `axnox-mail.exe`.
    pub exe: String,
    pub version: String,
    /// Installer (NSIS setup .exe): an http(s) URL or a local file path.
    pub url: String,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
    #[serde(default)]
    pub icon: Option<String>,
    /// macOS build (`.app.tar.gz`). Absent: the app has no Mac version yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mac: Option<Asset>,
}

/// One platform's installer: an http(s) URL or a local file path, with its hash and size.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Asset {
    pub url: String,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub size: Option<u64>,
}

/// An app found in the Windows uninstall list.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Installed {
    pub name: String,
    pub version: String,
    pub location: String,
    pub uninstaller: String,
    /// Usually the main exe (`DisplayIcon`).
    pub icon_exe: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    NotInstalled,
    Installed,
    Update,
}

/// One card in the UI.
#[derive(Debug, Clone, Serialize)]
pub struct AppView {
    pub id: String,
    pub name: String,
    pub tagline: String,
    pub description: String,
    pub icon: Option<String>,
    pub latest: Option<String>,
    pub installed: Option<String>,
    pub size: Option<u64>,
    pub status: Status,
    pub in_catalog: bool,
    /// Craft itself: it can only update (by restarting), not launch or remove itself.
    pub is_self: bool,
    /// False when the catalog has no installer for this platform (e.g. no Mac build yet).
    pub available: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppList {
    pub apps: Vec<AppView>,
    pub source: String,
    /// Set when the catalog could not be read; installed apps are still listed.
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Settings {
    /// Where `catalog.json` comes from: an http(s) URL or a local file path.
    pub catalog: String,
    /// Folder new apps go into (`<folder>\<product name>`). Empty: the installer's default.
    pub install_root: String,
}

pub const DEFAULT_CATALOG: &str = "https://raw.githubusercontent.com/AxisNox42/axnox-releases/main/catalog.json";

impl Default for Settings {
    fn default() -> Self {
        Settings { catalog: DEFAULT_CATALOG.to_string(), install_root: String::new() }
    }
}
