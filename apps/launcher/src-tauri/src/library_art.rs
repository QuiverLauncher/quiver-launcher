//! Local copies of library artwork, kept so the library, app pages, TV mode and
//! shortcuts keep their pictures while offline (and without competing for
//! WebView2's HTTP disk cache).
//!
//! Each picture is stored under `<data>/library-art/lib-<sha256_prefix>.<ext>`
//! keyed by its source URL. There is no separate index file to corrupt: disk
//! state is the source of truth, writes are atomic (`.part` + `sync_all` +
//! `rename`), and pictures no longer referenced by any library entry are pruned
//! once the library's catalog entries are loaded.
use futures_util::stream::{self, StreamExt};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tokio::sync::Semaphore;

const FOLDER: &str = "library-art";
/// Filename prefix that separates cached library artwork from the player's own
/// `custom-art/` files on the shared `quiverart` protocol (no `/` needed, so
/// Tauri's `convertFileSrc` never percent-encodes a path separator).
pub const PREFIX: &str = "lib-";
/// Most bytes kept for a single artwork image (20 MiB).
const MAX_BYTES: usize = 20 * 1024 * 1024;
/// Concurrent artwork downloads across all in-flight syncs.
const MAX_CONCURRENT: usize = 4;

static SYNC_GEN: AtomicU64 = AtomicU64::new(0);
static IN_FLIGHT: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
static PERMITS: Semaphore = Semaphore::const_new(MAX_CONCURRENT);
static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn in_flight() -> &'static Mutex<HashSet<String>> {
    IN_FLIGHT.get_or_init(|| Mutex::new(HashSet::new()))
}

struct InFlightGuard(String);

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        if let Ok(mut set) = in_flight().lock() {
            set.remove(&self.0);
        }
    }
}

pub fn folder(data: &Path) -> PathBuf {
    data.join(FOLDER)
}

/// Deterministic filename stem (`lib-<32 hex>`) for an artwork URL.
pub fn stem_of(url: &str) -> String {
    let hex = hex::encode(Sha256::digest(url.as_bytes()));
    format!("{PREFIX}{}", &hex[..32])
}

/// MIME type for a validated cached artwork extension.
pub fn mime_of(ext: &str) -> Option<&'static str> {
    match ext {
        "webp" => Some("image/webp"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "ico" => Some("image/x-icon"),
        "svg" => Some("image/svg+xml"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

/// Whether `name` is a safe cached library artwork filename created by this module.
pub fn is_cached_name(name: &str) -> bool {
    if !name.starts_with(PREFIX) || name.starts_with('.') {
        return false;
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.') {
        return false;
    }
    let Some((stem, ext)) = name.rsplit_once('.') else { return false };
    let Some(hex) = stem.strip_prefix(PREFIX) else { return false };
    hex.len() == 32 && hex.bytes().all(|b| b.is_ascii_hexdigit()) && mime_of(ext).is_some()
}

/// The cached file on disk named by a `quiverart` path segment, if valid.
pub fn file_at(data: &Path, name: &str) -> Option<PathBuf> {
    let name = name.trim_start_matches('/');
    is_cached_name(name).then(|| folder(data).join(name))
}

/// Serves a cached library artwork file over the `quiverart` protocol.
/// `Cache-Control: no-store` prevents WebView2 from duplicating local files in
/// its HTTP disk cache; `Access-Control-Allow-Origin: *` lets TV mode read icon
/// colours on canvas.
pub fn respond(data: &Path, name: &str) -> tauri::http::Response<Vec<u8>> {
    let file = file_at(data, name);
    let mime = file.as_ref().and_then(|f| f.extension()).and_then(|e| e.to_str()).and_then(mime_of);
    let bytes = file.as_ref().and_then(|f| fs::read(f).ok());
    let builder = tauri::http::Response::builder();
    match (mime, bytes) {
        (Some(mime), Some(bytes)) if !bytes.is_empty() => {
            builder.header("Content-Type", mime).header("Cache-Control", "no-store").header("Access-Control-Allow-Origin", "*").body(bytes)
        }
        _ => builder.status(404).body(Vec::new()),
    }
    .expect("headers this module wrote are valid")
}

/// Detects an image's file extension and MIME type from its magic bytes (and
/// `Content-Type` for SVG). Rejects HTML error pages and unknown payloads so a
/// captive portal or 200-OK error body is never cached as artwork.
pub fn detect_image(bytes: &[u8], content_type: Option<&str>) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(("png", "image/png"));
    }
    if bytes.starts_with(b"\xFF\xD8\xFF") {
        return Some(("jpg", "image/jpeg"));
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(("webp", "image/webp"));
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some(("gif", "image/gif"));
    }
    if bytes.starts_with(b"\x00\x00\x01\x00") {
        return Some(("ico", "image/x-icon"));
    }
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let head = &bytes[8..bytes.len().min(64)];
        if head.windows(4).any(|w| w == b"avif" || w == b"avis") {
            return Some(("avif", "image/avif"));
        }
    }
    if content_type.is_some_and(|ct| ct.to_ascii_lowercase().starts_with("image/svg+xml")) {
        let sample = &bytes[..bytes.len().min(4096)];
        if let Ok(text) = std::str::from_utf8(sample) {
            let trimmed = text.trim_start_matches('\u{feff}').trim_start();
            let lower = trimmed.to_ascii_lowercase();
            if (lower.starts_with("<svg") || lower.starts_with("<?xml")) && lower.contains("<svg") {
                return Some(("svg", "image/svg+xml"));
            }
        }
    }
    None
}

/// Scans `<data>/library-art/` and maps each cached stem (`lib-<hex>`) to its filename.
fn scan(data: &Path) -> HashMap<String, String> {
    let mut found = HashMap::new();
    let Ok(entries) = fs::read_dir(folder(data)) else { return found };
    for entry in entries.flatten() {
        let Some(name) = entry.file_name().to_str().map(str::to_string) else { continue };
        if !is_cached_name(&name) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() || meta.len() == 0 {
            continue;
        }
        if let Some((stem, _)) = name.rsplit_once('.') {
            found.insert(stem.to_string(), name);
        }
    }
    found
}

/// Maps each of `urls` already cached on disk to its local filename. Pure disk
/// lookup with no network I/O, called during startup so offline artwork shows
/// on the first paint.
pub fn cached(data: &Path, urls: &[String]) -> HashMap<String, String> {
    let on_disk = scan(data);
    if on_disk.is_empty() {
        return HashMap::new();
    }
    let mut map = HashMap::new();
    for url in urls {
        if !url.starts_with("https://") {
            continue;
        }
        if let Some(name) = on_disk.get(&stem_of(url)) {
            map.insert(url.clone(), name.clone());
        }
    }
    map
}

fn http_client() -> Result<&'static reqwest::Client, String> {
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let client = crate::net::client_builder()
        .user_agent("QuiverLauncher/4")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    Ok(CLIENT.get_or_init(|| client))
}

/// Atomically writes validated image bytes to `<dir>/<stem>.<ext>`.
fn write_atomic(dir: &Path, stem: &str, ext: &str, gen: u64, bytes: &[u8]) -> std::io::Result<String> {
    fs::create_dir_all(dir)?;
    let name = format!("{stem}.{ext}");
    let target = dir.join(&name);
    let part = dir.join(format!("{stem}.{ext}.{gen}.part"));
    let write_res = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&part)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(())
    })();
    if let Err(err) = write_res {
        let _ = fs::remove_file(&part);
        return Err(err);
    }
    if let Err(err) = fs::rename(&part, &target) {
        let _ = fs::remove_file(&part);
        return Err(err);
    }
    Ok(name)
}

/// Deletes cached files whose stems are no longer in `wanted` (and aren't
/// actively being downloaded), plus any stale `.part` files left by an earlier run.
fn prune_unused(data: &Path, wanted: &HashSet<String>) {
    let dir = folder(data);
    let Ok(entries) = fs::read_dir(&dir) else { return };
    let active: HashSet<String> = in_flight().lock().map(|s| s.clone()).unwrap_or_default();
    for entry in entries.flatten() {
        let Some(name) = entry.file_name().to_str().map(str::to_string) else { continue };
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if name.ends_with(".part") {
            let stem = name.split('.').next().unwrap_or("");
            if !active.contains(stem) {
                let _ = fs::remove_file(&path);
            }
            continue;
        }
        if is_cached_name(&name) {
            if let Some((stem, _)) = name.rsplit_once('.') {
                if !wanted.contains(stem) && !active.contains(stem) {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

async fn fetch_one(client: &reqwest::Client, dir: PathBuf, url: String, stem: String, gen: u64) -> Option<String> {
    let _permit = PERMITS.acquire().await.ok()?;
    let response = client.get(&url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    if response.content_length().is_some_and(|len| len > MAX_BYTES as u64) {
        return None;
    }
    let content_type = response.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).map(str::to_string);
    let mut bytes = Vec::new();
    let mut chunks = response.bytes_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.ok()?;
        if bytes.len().saturating_add(chunk.len()) > MAX_BYTES {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    let (ext, _) = detect_image(&bytes, content_type.as_deref())?;
    tokio::task::spawn_blocking(move || write_atomic(&dir, &stem, ext, gen, &bytes).ok()).await.ok().flatten()
}

/// Ensures every `https://` artwork URL in `urls` has a local copy in
/// `<data>/library-art/`, prunes unreferenced files when `prune` is true and no
/// newer sync superseded this one, and returns the resulting `url -> filename` map.
pub async fn sync(data: PathBuf, urls: Vec<String>, prune: bool) -> HashMap<String, String> {
    sync_inner(data, urls, prune, false).await
}

async fn sync_inner(data: PathBuf, urls: Vec<String>, prune: bool, allow_loopback_http: bool) -> HashMap<String, String> {
    let my_gen = SYNC_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let allowed = |u: &str| u.starts_with("https://") || (allow_loopback_http && u.starts_with("http://127.0.0.1:"));

    let mut unique: Vec<(String, String)> = Vec::new();
    let mut wanted = HashSet::new();
    for url in urls {
        if !allowed(&url) {
            continue;
        }
        let stem = stem_of(&url);
        if wanted.insert(stem.clone()) {
            unique.push((url, stem));
        }
    }

    let data_scan = data.clone();
    let on_disk = tokio::task::spawn_blocking(move || scan(&data_scan)).await.unwrap_or_default();

    let missing: Vec<(String, String)> = unique.iter().filter(|(_, stem)| !on_disk.contains_key(stem)).cloned().collect();

    if !missing.is_empty() {
        if let Ok(client) = http_client() {
            let dir = folder(&data);
            stream::iter(missing)
                .for_each_concurrent(MAX_CONCURRENT, |(url, stem)| {
                    let dir = dir.clone();
                    async move {
                        let claimed = in_flight().lock().map(|mut set| set.insert(stem.clone())).unwrap_or(false);
                        if !claimed {
                            return;
                        }
                        let _guard = InFlightGuard(stem.clone());
                        let _ = fetch_one(client, dir, url, stem, my_gen).await;
                    }
                })
                .await;
        }
    }

    if prune && SYNC_GEN.load(Ordering::SeqCst) == my_gen {
        let data_prune = data.clone();
        let wanted_prune = wanted.clone();
        let _ = tokio::task::spawn_blocking(move || prune_unused(&data_prune, &wanted_prune)).await;
    }

    let data_final = data.clone();
    let final_disk = tokio::task::spawn_blocking(move || scan(&data_final)).await.unwrap_or_default();
    unique.into_iter().filter_map(|(url, stem)| final_disk.get(&stem).map(|name| (url, name.clone()))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const PNG_1X1: &[u8] = &[
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08,
        0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x60, 0x00, 0x02, 0x00, 0x00, 0x05,
        0x00, 0x01, 0xE2, 0x26, 0x05, 0x9B, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
    ];
    const WEBP_MIN: &[u8] = b"RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x00\x00\x00\x00\x00";

    #[test]
    fn detects_real_image_formats_and_rejects_html() {
        assert_eq!(detect_image(PNG_1X1, None), Some(("png", "image/png")));
        assert_eq!(detect_image(WEBP_MIN, None), Some(("webp", "image/webp")));
        assert_eq!(detect_image(b"\xFF\xD8\xFF\xE0jpeg", None), Some(("jpg", "image/jpeg")));
        assert_eq!(detect_image(b"GIF89a...", None), Some(("gif", "image/gif")));
        assert_eq!(detect_image(b"\x00\x00\x01\x00ico", None), Some(("ico", "image/x-icon")));
        assert_eq!(detect_image(b"\x00\x00\x00\x1cftypavif\x00\x00\x00\x00", None), Some(("avif", "image/avif")));
        assert_eq!(detect_image(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", Some("image/svg+xml; charset=utf-8")), Some(("svg", "image/svg+xml")));
        // Captive portal / error pages are never cached.
        assert_eq!(detect_image(b"<!doctype html><html>Login</html>", Some("text/html")), None);
        assert_eq!(detect_image(b"<html>not svg</html>", Some("image/svg+xml")), None);
        assert_eq!(detect_image(b"", Some("image/png")), None);
    }

    #[test]
    fn validates_filenames_and_blocks_traversal() {
        let good = format!("{}.webp", stem_of("https://cdn.quiverlauncher.com/art/v1/abc-capsule.webp"));
        assert!(is_cached_name(&good));
        for bad in [
            "../secret.png",
            "lib-../secret.png",
            "box-123.png",
            "lib-short.png",
            "lib-0123456789abcdef0123456789abcdef.part",
            "lib-0123456789abcdef0123456789abcdef.exe",
            ".hidden.png",
            "",
        ] {
            assert!(!is_cached_name(bad), "should reject {bad}");
        }
    }

    #[test]
    fn respond_serves_cached_file_with_headers_and_404_for_missing() {
        let root = tempfile::tempdir().unwrap();
        let stem = stem_of("https://cdn.quiverlauncher.com/art/v1/a.webp");
        let name = write_atomic(&folder(root.path()), &stem, "webp", 1, WEBP_MIN).unwrap();
        let res = respond(root.path(), &format!("/{name}"));
        assert_eq!(res.status(), 200);
        assert_eq!(res.headers().get("Content-Type").unwrap(), "image/webp");
        assert_eq!(res.headers().get("Cache-Control").unwrap(), "no-store");
        assert_eq!(res.headers().get("Access-Control-Allow-Origin").unwrap(), "*");
        assert_eq!(res.body(), WEBP_MIN);
        assert_eq!(respond(root.path(), "/lib-0123456789abcdef0123456789abcdef.webp").status(), 404);
        assert_eq!(respond(root.path(), "/../escape.webp").status(), 404);
    }

    async fn serve_once(routes: HashMap<&'static str, (&'static str, &'static [u8])>) -> (String, tokio::task::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else { break };
                let routes = routes.clone();
                tokio::spawn(async move {
                    let mut buf = [0u8; 2048];
                    let n = sock.read(&mut buf).await.unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let path = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("/");
                    let (status, ct, body) = match routes.get(path) {
                        Some((ct, body)) => ("200 OK", *ct, *body),
                        None => ("404 Not Found", "text/plain", b"not found".as_slice()),
                    };
                    let head = format!("HTTP/1.1 {status}\r\nContent-Type: {ct}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                    let _ = sock.write_all(head.as_bytes()).await;
                    let _ = sock.write_all(body).await;
                });
            }
        });
        (format!("http://{addr}"), handle)
    }

    #[test]
    fn sync_downloads_deduplicates_rejects_html_and_prunes_orphans() {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        rt.block_on(async {
            let root = tempfile::tempdir().unwrap();
            let routes = HashMap::from([
                ("/box.webp", ("image/webp", WEBP_MIN)),
                ("/icon.png", ("image/png", PNG_1X1)),
                ("/portal.png", ("text/html", b"<html>captive portal</html>".as_slice())),
            ]);
            let (base, server) = serve_once(routes).await;
            let box_url = format!("{base}/box.webp");
            let icon_url = format!("{base}/icon.png");
            let portal_url = format!("{base}/portal.png");
            let missing_url = format!("{base}/404.png");

            // Initial sync downloads valid images, skips HTML and 404.
            let first = sync_inner(
                root.path().to_path_buf(),
                vec![box_url.clone(), icon_url.clone(), box_url.clone(), portal_url.clone(), missing_url.clone()],
                true,
                true,
            )
            .await;
            assert_eq!(first.len(), 2);
            assert!(first[&box_url].ends_with(".webp"));
            assert!(first[&icon_url].ends_with(".png"));
            assert!(!first.contains_key(&portal_url));
            assert!(!first.contains_key(&missing_url));

            // Shut down server (now offline): cached() and sync_inner() still find the local files.
            server.abort();
            let offline = sync_inner(root.path().to_path_buf(), vec![box_url.clone(), icon_url.clone()], true, true).await;
            assert_eq!(offline, first);
            assert_eq!(fs::read(folder(root.path()).join(&offline[&box_url])).unwrap(), WEBP_MIN);

            // Removing icon_url with prune=false keeps it on disk; prune=true deletes the orphan.
            let kept_without_prune = sync_inner(root.path().to_path_buf(), vec![box_url.clone()], false, true).await;
            assert_eq!(kept_without_prune.len(), 1);
            assert!(folder(root.path()).join(&first[&icon_url]).is_file());

            let after_prune = sync_inner(root.path().to_path_buf(), vec![box_url.clone()], true, true).await;
            assert_eq!(after_prune.len(), 1);
            assert!(!folder(root.path()).join(&first[&icon_url]).exists());
            assert!(folder(root.path()).join(&first[&box_url]).is_file());
        });
    }
}
