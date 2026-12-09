//! Talks to a real AxNox Hub server. Skipped by default; run against a local test server:
//!   axnox-hub invite live            (prints a code; AXNOX_HUB_DB pointing at a throwaway db)
//!   axnox-hub serve
//!   $env:HUB_TEST_SERVER='http://127.0.0.1:8787'; $env:HUB_TEST_CODE='<code>'
//!   cargo test --test hub_live -- --ignored
use axnox_craft::hub;

#[test]
#[ignore]
fn redeem_check_and_send_feedback() {
    let server = hub::normalize_server(&std::env::var("HUB_TEST_SERVER").expect("HUB_TEST_SERVER")).unwrap();
    let code = std::env::var("HUB_TEST_CODE").expect("HUB_TEST_CODE");

    let token = hub::redeem(&server, &code).unwrap();
    // The same code cannot be used twice.
    assert!(hub::redeem(&server, &code).unwrap_err().contains("초대 코드"));

    let (tester, _admin) = hub::me(&server, &token).unwrap();
    assert!(tester > 0);
    assert_eq!(hub::me(&server, "not-a-token").unwrap_err().0, true, "unknown token reads as revoked");

    let f = hub::Feedback { app: "local:AxNox Switch".into(), app_name: "AxNox Switch".into(), version: "0.1.0".into(), kind: "idea".into(), text: "live test".into() };
    let id = hub::send_feedback(&server, &token, hub::feedback_body(&f, "0.2.0", "windows").unwrap()).unwrap();
    assert!(id > 0);
    assert!(hub::send_feedback(&server, "not-a-token", hub::feedback_body(&f, "0.2.0", "windows").unwrap()).unwrap_err().contains("취소"));
}

/// UI packs only (no feedback): upload a folder, list, install it elsewhere, delete.
///   $env:HUB_TEST_SERVER=...; $env:HUB_TEST_CODE='<unused code>'; cargo test --test hub_live packs -- --ignored
#[test]
#[ignore]
fn packs_round_trip() {
    use axnox_craft::packs;
    let server = hub::normalize_server(&std::env::var("HUB_TEST_SERVER").expect("HUB_TEST_SERVER")).unwrap();
    let token = hub::redeem(&server, &std::env::var("HUB_TEST_CODE").expect("HUB_TEST_CODE")).unwrap();

    let root = tempfile::tempdir().unwrap();
    let src = root.path().join("craft");
    std::fs::create_dir_all(src.join("img")).unwrap();
    std::fs::write(src.join("app.css"), ":root{--brand:#7c5cff}").unwrap();
    std::fs::write(src.join("img/a.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"/>").unwrap();
    let body = packs::pack_body("craft", &src, "live test", "지워질 팩").unwrap();
    let id = packs::upload(&server, &token, &body).unwrap();
    assert!(id > 0);

    let list = packs::list(&server, &token, "craft").unwrap();
    let mine = list.as_array().unwrap().iter().find(|p| p["id"] == id).expect("listed");
    assert_eq!((mine["mine"].as_bool(), mine["has_script"].as_bool(), mine["name"].as_str()), (Some(true), Some(false), Some("live test")));

    let (info, files) = packs::fetch(&server, &token, id).unwrap();
    assert_eq!(info["downloads"], 1);
    let dst = root.path().join("out");
    assert_eq!(packs::install(&dst, &files).unwrap(), 2);
    assert_eq!(std::fs::read_to_string(dst.join("app.css")).unwrap(), ":root{--brand:#7c5cff}");

    packs::delete(&server, &token, id).unwrap();
    assert!(packs::fetch(&server, &token, id).unwrap_err().contains("팩이 없습니다"));
    assert!(packs::list(&server, "not-a-token", "craft").unwrap_err().contains("취소"));
}

/// Join request -> admin approves -> the requester's Craft gets a token; plus invite and revoke.
/// Needs an admin's invite code: `axnox-hub invite admin`, `axnox-hub admin <id>`,
/// then `$env:HUB_TEST_ADMIN_CODE='<code>'`.
#[test]
#[ignore]
fn apply_approve_invite_and_revoke() {
    let server = hub::normalize_server(&std::env::var("HUB_TEST_SERVER").expect("HUB_TEST_SERVER")).unwrap();
    let admin_token = hub::redeem(&server, &std::env::var("HUB_TEST_ADMIN_CODE").expect("HUB_TEST_ADMIN_CODE")).unwrap();
    let (admin_id, is_admin) = hub::me(&server, &admin_token).unwrap();
    assert!(is_admin, "tester #{admin_id} is not an admin");

    let (id, secret) = hub::apply(&server, hub::application_body("live 신청", "테스트입니다").unwrap()).unwrap();
    let a = hub::Application { id, secret, name: "live 신청".into(), sent: 0 };
    assert_eq!(hub::check(&server, &a).unwrap(), hub::Check::Pending);
    let apps = hub::admin(&server, &admin_token, "applications", None, "").unwrap();
    assert!(apps["applications"].as_array().unwrap().iter().any(|x| x["id"] == id && x["note"] == "테스트입니다"));
    hub::admin(&server, &admin_token, "approve", Some(id), "").unwrap();
    assert!(hub::admin(&server, &admin_token, "approve", Some(id), "").unwrap_err().contains("이미 처리"));
    let hub::Check::Approved(token) = hub::check(&server, &a).unwrap() else { panic!("not approved") };
    assert_eq!(hub::check(&server, &a).unwrap(), hub::Check::Gone, "token goes out once");
    let (tester, admin) = hub::me(&server, &token).unwrap();
    assert!(!admin);
    assert!(hub::admin(&server, &token, "testers", None, "").unwrap_err().contains("관리자만"));

    let inv = hub::admin(&server, &admin_token, "invite", None, "live 초대").unwrap();
    let code = inv["code"].as_str().unwrap();
    assert!(hub::me(&server, &hub::redeem(&server, code).unwrap()).is_ok(), "the new code works");

    assert!(hub::admin(&server, &admin_token, "revoke", Some(admin_id), "").unwrap_err().contains("자기 자신"));
    for t in [tester, inv["id"].as_i64().unwrap()] {
        hub::admin(&server, &admin_token, "revoke", Some(t), "").unwrap();
    }
    assert!(hub::me(&server, &token).unwrap_err().0, "revoked");

    let (id2, s2) = hub::apply(&server, hub::application_body("live 거절", "").unwrap()).unwrap();
    hub::admin(&server, &admin_token, "reject", Some(id2), "").unwrap();
    assert_eq!(hub::check(&server, &hub::Application { id: id2, secret: s2, name: String::new(), sent: 0 }).unwrap(), hub::Check::Rejected);
}
