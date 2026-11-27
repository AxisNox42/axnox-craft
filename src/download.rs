//! Fetches an installer (URL or local path) into a file, reporting progress, then checks SHA-256.
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::Path;

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(path).map_err(|e| format!("파일을 열지 못했습니다: {e}"))?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| format!("파일을 읽지 못했습니다: {e}"))?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// Copies `source` to `dest`. `progress(done, total)` is called as bytes arrive (`total` may be 0
/// when unknown). `expected_size` is used when the server sends no length.
pub fn fetch(source: &str, dest: &Path, expected_size: Option<u64>, mut progress: impl FnMut(u64, u64)) -> Result<(), String> {
    let (mut reader, total): (Box<dyn Read>, u64) = if crate::catalog::is_remote(source) {
        let resp = match crate::github::get(source) {
            Ok(r) => r,
            Err(ureq::Error::Status(404, _)) => return Err(format!("설치 파일을 찾지 못했습니다 (404).{}", crate::github::not_found_hint(source))),
            Err(ureq::Error::Status(401 | 403, _)) => return Err("GitHub 로그인이 만료됐거나 저장소 권한이 없습니다. gh auth login 으로 다시 로그인하세요".into()),
            Err(ureq::Error::Status(code, _)) => return Err(format!("설치 파일 서버가 오류를 돌려줬습니다 ({code})")),
            Err(e) => return Err(format!("설치 파일을 받지 못했습니다: {e}")),
        };
        let len = resp.header("Content-Length").and_then(|v| v.parse::<u64>().ok());
        (Box::new(resp.into_reader()), len.or(expected_size).unwrap_or(0))
    } else {
        let f = std::fs::File::open(source.trim()).map_err(|e| format!("설치 파일을 열지 못했습니다 ({source}): {e}"))?;
        let len = f.metadata().map(|m| m.len()).ok();
        (Box::new(f), len.or(expected_size).unwrap_or(0))
    };

    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("임시 폴더를 만들지 못했습니다: {e}"))?;
    }
    let mut out = std::fs::File::create(dest).map_err(|e| format!("임시 파일을 만들지 못했습니다: {e}"))?;
    let mut buf = vec![0u8; 64 * 1024];
    let mut done = 0u64;
    progress(0, total);
    loop {
        let n = reader.read(&mut buf).map_err(|e| format!("내려받는 중 연결이 끊겼습니다: {e}"))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n]).map_err(|e| format!("임시 파일에 쓰지 못했습니다: {e}"))?;
        done += n as u64;
        progress(done, total);
    }
    out.flush().map_err(|e| format!("임시 파일에 쓰지 못했습니다: {e}"))?;
    Ok(())
}

/// Ok when `expected` is absent (nothing to check) or matches.
pub fn verify(path: &Path, expected: Option<&str>) -> Result<(), String> {
    let Some(want) = expected.map(|s| s.trim().to_ascii_lowercase()).filter(|s| !s.is_empty()) else {
        return Ok(());
    };
    let got = sha256_file(path)?;
    if got != want {
        return Err("받은 설치 파일이 앱 목록의 것과 다릅니다(SHA-256 불일치). 설치를 멈췄습니다".into());
    }
    Ok(())
}
