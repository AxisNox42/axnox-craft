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

    let tester = hub::me(&server, &token).unwrap();
    assert!(tester > 0);
    assert_eq!(hub::me(&server, "not-a-token").unwrap_err().0, true, "unknown token reads as revoked");

    let f = hub::Feedback { app: "local:AxNox Switch".into(), app_name: "AxNox Switch".into(), version: "0.1.0".into(), kind: "idea".into(), text: "live test".into() };
    let id = hub::send_feedback(&server, &token, hub::feedback_body(&f, "0.2.0", "windows").unwrap()).unwrap();
    assert!(id > 0);
    assert!(hub::send_feedback(&server, "not-a-token", hub::feedback_body(&f, "0.2.0", "windows").unwrap()).unwrap_err().contains("취소"));
}
