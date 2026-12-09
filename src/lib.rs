//! AxNox Craft core: reads the app catalog, finds which AxNox apps are installed on this PC, and
//! downloads / installs / removes / launches them. The Tauri shell only forwards calls here.
pub mod catalog;
pub mod download;
pub mod github;
pub mod hub;
pub mod installed;
pub mod mac;
pub mod model;
pub mod ops;
pub mod packs;
pub mod settings;
pub mod version;

use model::{AppView, Catalog, Installed, Status};

/// Craft's own product name (its key in the uninstall list and in the catalog).
pub const SELF_NAME: &str = "AxNox Craft";

/// Private apps: personal-use only, never distributed or shown by Craft — not even when the
/// catalog lists them or they are installed on this PC. `tools/publish.ps1` refuses them too.
pub const PRIVATE_APPS: &[&str] = &["AxNox Sounds", "AxNox Video"];

/// Whether `name` (a product name) is one of [`PRIVATE_APPS`].
pub fn is_private(name: &str) -> bool {
    PRIVATE_APPS.iter().any(|p| p.eq_ignore_ascii_case(name.trim()))
}

/// Joins the catalog with what is installed. Installed AxNox apps that the catalog does not list
/// (or every installed app, when the catalog could not be read) still show up so they can be
/// launched and removed. [`PRIVATE_APPS`] are left out either way.
pub fn merge(catalog: &Catalog, installed: &[Installed]) -> Vec<AppView> {
    let mut out = Vec::new();
    for app in catalog.apps.iter().filter(|a| !is_private(&a.name)) {
        let inst = installed.iter().find(|i| i.name.eq_ignore_ascii_case(&app.name));
        let status = match inst {
            None => Status::NotInstalled,
            Some(i) if version::newer(&app.version, &i.version) => Status::Update,
            Some(_) => Status::Installed,
        };
        out.push(AppView {
            id: app.id.clone(),
            name: app.name.clone(),
            tagline: app.tagline.clone(),
            description: app.description.clone(),
            icon: app.icon.clone(),
            latest: Some(app.version.clone()),
            installed: inst.map(|i| i.version.clone()),
            size: app.size,
            status,
            in_catalog: true,
            is_self: false,
            available: !app.url.trim().is_empty(),
        });
    }
    for i in installed.iter().filter(|i| !is_private(&i.name)) {
        if catalog.apps.iter().any(|a| a.name.eq_ignore_ascii_case(&i.name)) {
            continue;
        }
        out.push(AppView {
            id: local_id(&i.name),
            name: i.name.clone(),
            tagline: String::new(),
            description: String::new(),
            icon: None,
            latest: None,
            installed: Some(i.version.clone()),
            size: None,
            status: Status::Installed,
            in_catalog: false,
            is_self: false,
            available: true,
        });
    }
    out
}

/// Id for an installed app the catalog does not know: `local:<product name>`.
pub fn local_id(name: &str) -> String {
    format!("local:{name}")
}

/// Marks Craft's own card and judges it against the running build rather than the uninstall
/// list: the running version is what an update replaces, and a dev or portable run has no entry.
pub fn mark_self(apps: &mut [AppView], running_version: &str) {
    let Some(a) = apps.iter_mut().find(|a| a.name.eq_ignore_ascii_case(SELF_NAME)) else { return };
    a.is_self = true;
    a.installed = Some(running_version.to_string());
    a.status = match &a.latest {
        Some(l) if version::newer(l, running_version) => Status::Update,
        _ => Status::Installed,
    };
}
