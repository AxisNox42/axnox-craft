use axnox_craft::model::{Catalog, CatalogApp, Installed, Settings, Status};
use axnox_craft::{SELF_NAME, catalog, download, installed, mark_self, merge, ops, settings, version};

fn app(id: &str, name: &str, ver: &str) -> CatalogApp {
    CatalogApp {
        id: id.into(),
        name: name.into(),
        tagline: String::new(),
        description: String::new(),
        exe: format!("axnox-{id}.exe"),
        version: ver.into(),
        url: format!("https://example.com/{id}.exe"),
        sha256: None,
        size: None,
        icon: None,
        mac: None,
    }
}

fn inst(name: &str, ver: &str) -> Installed {
    Installed {
        name: name.into(),
        version: ver.into(),
        location: format!("C:\\Apps\\{name}"),
        uninstaller: format!("C:\\Apps\\{name}\\uninstall.exe"),
        icon_exe: String::new(),
    }
}

#[test]
fn versions_compare_numerically() {
    assert!(version::newer("0.10.0", "0.9.9"));
    assert!(version::newer("v1.0.1", "1.0"));
    assert!(!version::newer("1.0.0", "1.0"));
    assert!(!version::newer("0.7.1", "0.7.1"));
    assert!(!version::newer("0.7.0", "0.7.1"));
    assert!(version::newer("1.0.0", ""));
}

#[test]
fn merge_marks_install_state_and_keeps_unlisted_installed_apps() {
    let cat = Catalog { apps: vec![app("mail", "AxNox Mail", "0.2.0"), app("focus", "AxNox Focus", "0.7.1"), app("switch", "AxNox Switch", "0.1.0")] };
    let views = merge(&cat, &[inst("AxNox Mail", "0.1.0"), inst("axnox focus", "0.7.1"), inst("AxNox Memo Lite", "0.3.0")]);
    let st = |id: &str| views.iter().find(|v| v.id == id).unwrap().status;
    assert_eq!(st("mail"), Status::Update);
    assert_eq!(st("focus"), Status::Installed);
    assert_eq!(st("switch"), Status::NotInstalled);
    let lite = views.iter().find(|v| v.name == "AxNox Memo Lite").expect("installed but unlisted app still shown");
    assert_eq!(lite.id, "local:AxNox Memo Lite");
    assert!(!lite.in_catalog && lite.latest.is_none());
    assert_eq!(views.len(), 4);
}

#[test]
fn private_apps_are_hidden_even_when_listed_or_installed() {
    let cat = Catalog { apps: vec![app("mail", "AxNox Mail", "0.2.0"), app("sounds", "AxNox Sounds", "0.3.6")] };
    let views = merge(&cat, &[inst("axnox sounds", "0.3.6"), inst("AxNox Mail", "0.2.0")]);
    assert!(axnox_craft::is_private("AxNox Sounds"));
    assert!(axnox_craft::is_private("AxNox Video"), "Video is personal again since Craft 0.5.5");
    assert!(views.iter().all(|v| !v.name.eq_ignore_ascii_case("AxNox Sounds")));
    assert_eq!(views.len(), 1);
}

#[test]
fn catalog_parses_and_rejects_bad_entries() {
    let ok = r#"{"apps":[{"id":"mail","name":"AxNox Mail","exe":"axnox-mail.exe","version":"0.1.0","url":"x.exe","size":10}]}"#;
    let c = catalog::parse(ok).unwrap();
    assert_eq!(c.apps[0].size, Some(10));
    assert!(catalog::parse(r#"{"apps":[{"id":"","name":"A","exe":"a","version":"1","url":"u"}]}"#).is_err());
    assert!(catalog::parse("not json").unwrap_err().contains("형식"));
}

#[test]
fn catalog_loads_from_local_file_with_bom() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("catalog.json");
    std::fs::write(&p, "\u{feff}{\"apps\":[]}").unwrap();
    assert!(catalog::load(p.to_str().unwrap()).unwrap().apps.is_empty());
    assert!(catalog::load(dir.path().join("none.json").to_str().unwrap()).is_err());
    assert!(catalog::load("  ").is_err());
}

#[test]
fn fetch_copies_local_file_reports_progress_and_verifies_hash() {
    let dir = tempfile::tempdir().unwrap();
    let src = dir.path().join("setup.exe");
    std::fs::write(&src, vec![7u8; 200_000]).unwrap();
    let dest = dir.path().join("out/setup.exe");
    let mut last = (0, 0);
    download::fetch(src.to_str().unwrap(), &dest, None, |d, t| last = (d, t)).unwrap();
    assert_eq!(last, (200_000, 200_000));
    let hash = download::sha256_file(&dest).unwrap();
    assert_eq!(hash.len(), 64);
    download::verify(&dest, Some(&hash.to_uppercase())).unwrap();
    download::verify(&dest, None).unwrap();
    assert!(download::verify(&dest, Some("00")).unwrap_err().contains("SHA-256"));
}

#[test]
fn installer_target_folder_and_args() {
    let a = app("mail", "AxNox Mail", "0.2.0");
    let existing = inst("AxNox Mail", "0.1.0");
    assert_eq!(ops::target_dir(&a, Some(&existing), "D:\\X").as_deref(), Some("C:\\Apps\\AxNox Mail"));
    assert_eq!(ops::target_dir(&a, None, "D:\\Build").as_deref(), Some("D:\\Build\\AxNox Mail"));
    assert_eq!(ops::target_dir(&a, None, ""), None);
    assert_eq!(ops::installer_args(Some("D:\\Build\\AxNox Mail")), "/S /D=D:\\Build\\AxNox Mail");
    assert_eq!(ops::installer_args(None), "/S");
}

#[test]
fn craft_lists_itself_and_sees_its_own_update() {
    let cat = Catalog { apps: vec![app("craft", "AxNox Craft", "0.2.0"), app("mail", "AxNox Mail", "0.1.0")] };
    let mut views = merge(&cat, &[inst("AxNox Craft", "0.1.0"), inst("AxNox Mail", "0.1.0")]);
    mark_self(&mut views, "0.1.0");
    let craft = views.iter().find(|v| v.name == SELF_NAME).expect("Craft must be listed so it can update itself");
    assert!(craft.is_self && craft.status == Status::Update);
    assert!(!views.iter().find(|v| v.id == "mail").unwrap().is_self);

    // The running build is the truth: already on the latest (registry not refreshed yet) → no update.
    let mut views = merge(&cat, &[inst("AxNox Craft", "0.1.0")]);
    mark_self(&mut views, "0.2.0");
    let craft = views.iter().find(|v| v.is_self).unwrap();
    assert_eq!((craft.status, craft.installed.as_deref()), (Status::Installed, Some("0.2.0")));

    // Running Craft that is not in the uninstall list (portable / dev run) still counts as installed.
    let mut views = merge(&cat, &[]);
    mark_self(&mut views, "0.1.0");
    assert_eq!(views.iter().find(|v| v.is_self).unwrap().status, Status::Update);
}

#[test]
fn self_update_runs_installer_silently_and_restarts_craft() {
    // /R: the NSIS installer starts Craft again after it closes and replaces the running one.
    assert_eq!(ops::self_update_args(Some("D:\\Build\\AxNox Craft")), "/S /UPDATE /R /D=D:\\Build\\AxNox Craft");
    assert_eq!(ops::self_update_args(None), "/S /UPDATE /R");
}

#[test]
fn download_installer_keeps_verified_file_and_drops_bad_one() {
    let dir = tempfile::tempdir().unwrap();
    let src = dir.path().join("craft-setup.exe");
    std::fs::write(&src, b"setup").unwrap();
    let mut a = app("craft", "AxNox Craft", "0.2.0");
    a.url = src.to_str().unwrap().into();
    a.sha256 = Some(download::sha256_file(&src).unwrap());
    let temp = dir.path().join("tmp");
    let got = ops::download_installer(&a, &temp, &mut |_, _, _| {}).unwrap();
    assert_eq!(std::fs::read(&got).unwrap(), b"setup");

    a.sha256 = Some("00".into());
    assert!(ops::download_installer(&a, &temp, &mut |_, _, _| {}).is_err());
    assert!(!got.exists(), "a file that failed the hash check is not left behind");
}

#[test]
fn registry_helpers() {
    assert_eq!(installed::unquote("\"C:\\A B\\x.exe\""), "C:\\A B\\x.exe");
    assert!(installed::is_axnox("AxNox Mail", ""));
    assert!(installed::is_axnox("Some Tool", "axnox"));
    assert!(!installed::is_axnox("Steam", "Valve"));
}

#[test]
fn settings_round_trip_and_normalize() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(settings::load(dir.path()), Settings::default());
    let s = settings::normalize(Settings { catalog: "  ".into(), install_root: " \"D:\\Build\\\" ".into() });
    assert_eq!(s.catalog, Settings::default().catalog);
    assert_eq!(s.install_root, "D:\\Build");
    settings::save(dir.path(), &s).unwrap();
    assert_eq!(settings::load(dir.path()), s);
}

#[cfg(windows)]
#[test]
fn scan_reads_real_uninstall_list() {
    // Only checks that scanning works and returns AxNox entries in the expected shape.
    for i in installed::scan() {
        assert!(installed::is_axnox(&i.name, "axnox") || i.name.to_lowercase().starts_with("axnox"));
        assert!(!i.location.starts_with('"'));
    }
}

#[test]
fn github_hosts_get_auth_only_on_github() {
    use axnox_craft::github::{is_asset_api, is_github_host};
    assert!(is_github_host("https://raw.githubusercontent.com/a/b/main/catalog.json"));
    assert!(is_github_host("https://api.github.com/repos/a/b/releases/assets/1"));
    assert!(!is_github_host("https://evil.com/github.com"));
    assert!(!is_github_host("https://github.com.evil.com/x"));
    assert!(!is_github_host(r"D:\catalog.json"));
    assert!(is_asset_api("https://api.github.com/repos/a/b/releases/assets/123"));
    assert!(!is_asset_api("https://github.com/a/b/releases/download/t/x.exe"));
    use axnox_craft::github::raw_to_api;
    assert_eq!(
        raw_to_api("https://raw.githubusercontent.com/o/r/main/catalog.json?t=5").as_deref(),
        Some("https://api.github.com/repos/o/r/contents/catalog.json?ref=main")
    );
    assert_eq!(raw_to_api("https://raw.githubusercontent.com/o/r/main").as_deref(), None);
    assert_eq!(raw_to_api("https://example.com/o/r/main/c.json"), None);
}

/// Live check against the real (private) releases repo. Needs `gh auth login`.
/// cargo test -p axnox_craft live_ -- --ignored --nocapture
#[test]
#[ignore]
fn live_private_catalog_and_installer() {
    let cat = axnox_craft::catalog::load(axnox_craft::model::DEFAULT_CATALOG).expect("catalog");
    let app = cat.apps.first().expect("at least one app");
    println!("{} {} ← {}", app.name, app.version, app.url);
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("setup.exe");
    axnox_craft::download::fetch(&app.url, &dest, app.size, |_, _| {}).expect("download");
    axnox_craft::download::verify(&dest, app.sha256.as_deref()).expect("sha256");
    println!("ok: {} bytes, sha256 matches", std::fs::metadata(&dest).unwrap().len());
}

/// Real self-update: with installed Craft running, starts the installer named by the catalog in
/// `AXNOX_SELF_UPDATE_CATALOG` exactly as the update button does. Craft must close and come back
/// as the catalog's version. `cargo test --test core live_self_update -- --ignored`
#[test]
#[ignore]
fn live_self_update() {
    let source = std::env::var("AXNOX_SELF_UPDATE_CATALOG").expect("set AXNOX_SELF_UPDATE_CATALOG");
    let cat = catalog::load(&source).unwrap();
    let craft = cat.apps.iter().find(|a| a.name == SELF_NAME).expect("Craft in catalog");
    let temp = tempfile::tempdir().unwrap().keep();
    ops::start_self_update(craft, "", &temp, &mut |p, _, m| println!("{p}: {m}")).unwrap();
}

#[test]
fn catalog_mac_asset_is_optional_and_swapped_in_on_mac() {
    let text = r#"{"apps":[
      {"id":"craft","name":"AxNox Craft","exe":"axnox-craft.exe","version":"0.2.0","url":"https://x/c.exe","sha256":"aa","size":1,
       "mac":{"url":"https://x/c.app.tar.gz","sha256":"bb","size":2}},
      {"id":"mail","name":"AxNox Mail","exe":"axnox-mail.exe","version":"0.1.0","url":"https://x/m.exe"}]}"#;
    let cat = catalog::parse(text).unwrap();
    assert_eq!(cat.apps[0].mac.as_ref().unwrap().url, "https://x/c.app.tar.gz");
    assert!(cat.apps[1].mac.is_none());

    let win = catalog::for_platform(cat.clone(), false);
    assert_eq!(win.apps[0].url, "https://x/c.exe");
    assert_eq!(win.apps[1].url, "https://x/m.exe");

    let mac = catalog::for_platform(cat, true);
    assert_eq!(mac.apps[0].url, "https://x/c.app.tar.gz");
    assert_eq!(mac.apps[0].sha256.as_deref(), Some("bb"));
    assert_eq!(mac.apps[0].size, Some(2));
}

#[test]
fn for_platform_mac_blanks_apps_without_mac() {
    let mut craft = app("craft", "AxNox Craft", "0.2.0");
    craft.mac = Some(axnox_craft::model::Asset { url: "https://x/c.tar.gz".into(), sha256: None, size: None });
    let cat = catalog::for_platform(Catalog { apps: vec![craft, app("mail", "AxNox Mail", "0.1.0")] }, true);
    assert_eq!(cat.apps[1].url, "");
    assert_eq!(cat.apps[1].sha256, None);
    let views = merge(&cat, &[]);
    assert!(views[0].available);
    assert!(!views[1].available);
    let views = merge(&Catalog { apps: vec![app("mail", "AxNox Mail", "0.1.0")] }, &[]);
    assert!(views[0].available);
}

#[test]
fn plist_string_reads_short_version() {
    let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleName</key>
  <string>AxNox R&amp;D</string>
  <key>CFBundleShortVersionString</key>
  <string> 0.2.0 </string>
</dict></plist>"#;
    use axnox_craft::mac;
    assert_eq!(mac::plist_string(xml, "CFBundleShortVersionString").as_deref(), Some("0.2.0"));
    assert_eq!(mac::plist_string(xml, "CFBundleName").as_deref(), Some("AxNox R&D"));
    assert_eq!(mac::plist_string(xml, "CFBundleVersion"), None);
}

#[test]
fn bundle_of_finds_the_app_folder() {
    use axnox_craft::mac;
    use std::path::{Path, PathBuf};
    assert_eq!(
        mac::bundle_of(Path::new("/Users/a/Applications/AxNox Craft.app/Contents/MacOS/axnox-craft")),
        Some(PathBuf::from("/Users/a/Applications/AxNox Craft.app"))
    );
    assert_eq!(mac::bundle_of(Path::new("/usr/local/bin/axnox-craft")), None);
}

#[test]
fn self_bundle_refuses_volumes() {
    use axnox_craft::mac;
    use std::path::Path;
    assert!(mac::self_update_blocked(Path::new("/Volumes/AxNox Craft/AxNox Craft.app")).unwrap().contains("응용 프로그램 폴더로 옮긴 뒤"));
    assert!(mac::self_update_blocked(Path::new("/private/var/folders/x/AppTranslocation/ABC/d/AxNox Craft.app")).is_some());
    assert!(mac::self_update_blocked(Path::new("/Applications/AxNox Craft.app")).is_none());
}

#[test]
fn installer_error_explains_running_app() {
    let m = ops::installer_error("AxNox Focus", Some(2));
    assert!(m.contains("AxNox Focus") && m.contains("실행 중") && m.contains("종료"), "{m}");
    assert_eq!(ops::installer_error("AxNox Mail", Some(5)), "설치가 실패했습니다 (종료 코드 5)");
    assert_eq!(ops::installer_error("AxNox Mail", None), "설치 파일을 실행하지 못했습니다");
}
