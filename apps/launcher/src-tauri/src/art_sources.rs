//! Artwork lookup backends for the Customize Artwork modal:
//! - SteamGridDB v2 API (user's own free API key, kept locally on this computer).
//! - LaunchBox GamesDB public game search & categorized media gallery (no key required).
//! - Safe remote image loader (`fetch_artwork_data_url`) so remote images can be framed and
//!   cropped cleanly on an HTML canvas without cross-origin tainting.
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::ImageFormat;
use serde::Serialize;
use std::collections::HashSet;
use std::net::IpAddr;
use std::time::Duration;

const USER_AGENT: &str = concat!("QuiverLauncher/", env!("CARGO_PKG_VERSION"));
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_REMOTE_IMAGE_BYTES: usize = 25 * 1024 * 1024;
const SGDB_BASE: &str = "https://www.steamgriddb.com/api/v2";
const LAUNCHBOX_BASE: &str = "https://gamesdb.launchbox-app.com";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArtGameMatch {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumb: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ArtCandidate {
    pub id: String,
    pub url: String,
    pub thumb: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
}

fn http_client() -> Result<reqwest::Client, String> {
    crate::net::client_builder()
        .user_agent(USER_AGENT)
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|e| format!("Couldn't start network client: {e}"))
}

fn encode_path_segment(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        let unreserved = b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~');
        if unreserved {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn decode_html_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp + 1..];
        if let Some(semi) = after.find(';') {
            let entity = &after[..semi];
            let decoded = match entity {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" | "#39" | "#x27" | "#X27" => Some('\''),
                "nbsp" => Some(' '),
                _ if entity.starts_with("#x") || entity.starts_with("#X") => {
                    u32::from_str_radix(&entity[2..], 16).ok().and_then(char::from_u32)
                }
                _ if entity.starts_with('#') => entity[1..].parse::<u32>().ok().and_then(char::from_u32),
                _ => None,
            };
            if let Some(ch) = decoded {
                out.push(ch);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after;
    }
    out.push_str(rest);
    out
}

/// Validates a remote image URL: `https://` only, and never localhost or private/link-local IPs.
pub fn validate_remote_image_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|_| "Use an https:// image address.".to_string())?;
    if url.scheme() != "https" {
        return Err("Use an https:// image address.".into());
    }
    let host = url.host_str().ok_or_else(|| "Use an https:// image address.".to_string())?;
    let host_lower = host.to_ascii_lowercase();
    if host_lower == "localhost" || host_lower.ends_with(".localhost") || host_lower.ends_with(".local") {
        return Err("That image address isn't allowed.".into());
    }
    let bare = host_lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare.parse::<IpAddr>() {
        let blocked = match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_broadcast()
                    || v4.is_unspecified()
                    || (v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64)
            }
            IpAddr::V6(v6) => {
                v6.is_loopback()
                    || v6.is_unspecified()
                    || (v6.segments()[0] & 0xfe00) == 0xfc00
                    || (v6.segments()[0] & 0xffc0) == 0xfe80
            }
        };
        if blocked {
            return Err("That image address isn't allowed.".into());
        }
    }
    Ok(url)
}

/// Downloads a remote image from Rust and returns a `data:image/...;base64,...` URL so the framing
/// canvas can edit and crop it without cross-origin tainting.
pub async fn fetch_artwork_data_url(raw_url: &str) -> Result<String, String> {
    let url = validate_remote_image_url(raw_url)?;
    let client = http_client()?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Couldn't load that picture: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Couldn't load that picture (HTTP {}).", resp.status().as_u16()));
    }
    // Check final URL after any redirects too.
    validate_remote_image_url(resp.url().as_str())?;
    if resp.content_length().is_some_and(|len| len > MAX_REMOTE_IMAGE_BYTES as u64) {
        return Err("That picture is too large to use.".into());
    }
    let bytes = resp.bytes().await.map_err(|e| format!("Couldn't read that picture: {e}"))?;
    if bytes.len() > MAX_REMOTE_IMAGE_BYTES {
        return Err("That picture is too large to use.".into());
    }
    let format = image::guess_format(&bytes).map_err(|_| "That address didn't return a supported picture.".to_string())?;
    let mime = match format {
        ImageFormat::Png => "image/png",
        ImageFormat::Jpeg => "image/jpeg",
        ImageFormat::WebP => "image/webp",
        ImageFormat::Gif => "image/gif",
        ImageFormat::Ico => "image/x-icon",
        _ => return Err("That picture format isn't supported.".into()),
    };
    Ok(format!("data:{mime};base64,{}", BASE64.encode(&bytes)))
}

// ---------------------------------------------------------------------------
// SteamGridDB v2 (BYOK)
// ---------------------------------------------------------------------------

pub async fn sgdb_search(key: &str, query: &str) -> Result<Vec<ArtGameMatch>, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Add a SteamGridDB API key first.".into());
    }
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let client = http_client()?;
    let url = format!("{SGDB_BASE}/search/autocomplete/{}", encode_path_segment(q));
    let resp = client
        .get(&url)
        .bearer_auth(key)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach SteamGridDB: {e}"))?;
    if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 {
        return Err("SteamGridDB didn't accept that API key. Check that you copied all of it.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("SteamGridDB returned HTTP {}.", resp.status().as_u16()));
    }
    let text = resp.text().await.map_err(|_| "Unexpected response from SteamGridDB.".to_string())?;
    let body: serde_json::Value = serde_json::from_str(&text).map_err(|_| "Unexpected response from SteamGridDB.".to_string())?;
    let items = body.get("data").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut out = Vec::with_capacity(items.len());
    for item in items {
        let Some(id) = item.get("id").and_then(|v| v.as_u64()) else { continue };
        let Some(name) = item.get("name").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let year = item
            .get("release_date")
            .and_then(|v| v.as_i64())
            .filter(|&ts| ts > 0)
            .map(unix_year);
        out.push(ArtGameMatch {
            id: id.to_string(),
            name: name.to_string(),
            subtitle: year.map(|y| y.to_string()),
            thumb: None,
        });
    }
    Ok(out)
}

fn unix_year(secs: i64) -> i64 {
    // Civil year from Unix timestamp (Howard Hinnant's algorithm).
    let days = secs.div_euclid(86_400) + 719_468;
    let era = days.div_euclid(146_097);
    let doe = days.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 { y + 1 } else { y }
}

async fn sgdb_fetch_assets(client: &reqwest::Client, key: &str, path: &str) -> Result<Vec<ArtCandidate>, String> {
    let url = format!("{SGDB_BASE}{path}");
    let resp = client
        .get(&url)
        .bearer_auth(key)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach SteamGridDB: {e}"))?;
    if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 {
        return Err("SteamGridDB didn't accept that API key. Check that you copied all of it.".into());
    }
    if !resp.status().is_success() {
        return Err(format!("SteamGridDB returned HTTP {}.", resp.status().as_u16()));
    }
    let text = resp.text().await.map_err(|_| "Unexpected response from SteamGridDB.".to_string())?;
    let body: serde_json::Value = serde_json::from_str(&text).map_err(|_| "Unexpected response from SteamGridDB.".to_string())?;
    let items = body.get("data").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut out = Vec::with_capacity(items.len());
    for item in items {
        let Some(id) = item.get("id").and_then(|v| v.as_u64()) else { continue };
        let Some(img_url) = item.get("url").and_then(|v| v.as_str()).filter(|u| u.starts_with("https://")) else {
            continue;
        };
        let thumb = item
            .get("thumb")
            .and_then(|v| v.as_str())
            .filter(|u| u.starts_with("https://"))
            .unwrap_or(img_url);
        let width = item.get("width").and_then(|v| v.as_u64()).and_then(|n| u32::try_from(n).ok());
        let height = item.get("height").and_then(|v| v.as_u64()).and_then(|n| u32::try_from(n).ok());
        let style = item.get("style").and_then(|v| v.as_str()).map(str::to_string);
        let author = item.get("author").and_then(|a| a.get("name")).and_then(|v| v.as_str()).map(str::to_string);
        out.push(ArtCandidate {
            id: id.to_string(),
            url: img_url.to_string(),
            thumb: thumb.to_string(),
            width,
            height,
            category: style,
            region: None,
            author,
        });
    }
    Ok(out)
}

pub async fn sgdb_artwork(key: &str, game_id: &str, slot: &str) -> Result<Vec<ArtCandidate>, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Add a SteamGridDB API key first.".into());
    }
    let gid = game_id.trim();
    if gid.is_empty() || !gid.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid SteamGridDB game ID.".into());
    }
    let client = http_client()?;
    let (primary, fallback): (String, Option<String>) = match slot {
        "box" => (
            format!("/grids/game/{gid}?dimensions=600x900,342x482,660x930&types=static&limit=48"),
            Some(format!("/grids/game/{gid}?types=static&limit=48")),
        ),
        "cover" => (
            format!("/grids/game/{gid}?dimensions=920x430,460x215&types=static&limit=48"),
            Some(format!("/heroes/game/{gid}?types=static&limit=48")),
        ),
        "banner" => (format!("/heroes/game/{gid}?types=static&limit=48"), None),
        "logo" => (format!("/logos/game/{gid}?types=static&limit=48"), None),
        "icon" => (format!("/icons/game/{gid}?types=static&limit=48"), None),
        _ => return Err("That isn't a kind of artwork.".into()),
    };
    let mut results = sgdb_fetch_assets(&client, key, &primary).await?;
    if results.is_empty() {
        if let Some(fb) = fallback {
            results = sgdb_fetch_assets(&client, key, &fb).await?;
        }
    }
    results.truncate(48);
    Ok(results)
}

// ---------------------------------------------------------------------------
// LaunchBox GamesDB (no API key required)
// ---------------------------------------------------------------------------

pub async fn launchbox_search(query: &str) -> Result<Vec<ArtGameMatch>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let client = http_client()?;
    let url = format!("{LAUNCHBOX_BASE}/games/results/{}", encode_path_segment(q));
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach LaunchBox GamesDB: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("LaunchBox GamesDB returned HTTP {}.", resp.status().as_u16()));
    }
    let html = resp.text().await.map_err(|e| format!("Couldn't read LaunchBox response: {e}"))?;
    Ok(parse_launchbox_search_html(&html))
}

pub async fn launchbox_artwork(game_id: &str, slot: &str) -> Result<Vec<ArtCandidate>, String> {
    let gid = game_id.trim();
    if gid.is_empty() || !gid.bytes().all(|b| b.is_ascii_digit()) {
        return Err("Invalid LaunchBox game ID.".into());
    }
    let client = http_client()?;
    let url = format!("{LAUNCHBOX_BASE}/games/images/{gid}");
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Couldn't reach LaunchBox GamesDB: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("LaunchBox GamesDB returned HTTP {}.", resp.status().as_u16()));
    }
    let html = resp.text().await.map_err(|e| format!("Couldn't read LaunchBox images: {e}"))?;
    Ok(parse_launchbox_images_html(&html, slot))
}

fn extract_attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let needle_dq = format!("{name}=\"");
    if let Some(start) = tag.find(&needle_dq) {
        let rest = &tag[start + needle_dq.len()..];
        if let Some(end) = rest.find('"') {
            return Some(&rest[..end]);
        }
    }
    let needle_sq = format!("{name}='");
    if let Some(start) = tag.find(&needle_sq) {
        let rest = &tag[start + needle_sq.len()..];
        if let Some(end) = rest.find('\'') {
            return Some(&rest[..end]);
        }
    }
    None
}

fn extract_tag_text(html: &str, open_prefix: &str, close_tag: &str) -> Option<String> {
    let start = html.find(open_prefix)?;
    let after_open = &html[start + open_prefix.len()..];
    let gt = after_open.find('>')?;
    let content = &after_open[gt + 1..];
    let end = content.find(close_tag)?;
    let text = decode_html_entities(content[..end].trim());
    let cleaned = text.trim();
    (!cleaned.is_empty()).then(|| cleaned.to_string())
}

/// Parses LaunchBox GamesDB `/games/results/{query}` search result cards.
pub fn parse_launchbox_search_html(html: &str) -> Vec<ArtGameMatch> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let marker = "href=\"/games/details/";
    let mut rest = html;
    while let Some(pos) = rest.find(marker) {
        let after_href = &rest[pos + marker.len()..];
        let Some(quote_end) = after_href.find('"') else { break };
        let path_rest = &after_href[..quote_end];
        let id: String = path_rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        let card_slice = &after_href[quote_end..];
        let card_end = card_slice.find("</a>").unwrap_or_else(|| card_slice.len().min(2048));
        let card = &card_slice[..card_end];
        rest = &card_slice[card_end..];

        if id.is_empty() || !seen.insert(id.clone()) {
            continue;
        }
        let Some(name) = extract_tag_text(card, "<h3", "</h3>") else { continue };
        let subtitle = extract_tag_text(card, "<p", "</p>");
        // Prefer the foreground box thumbnail inside `.imgOver`, else the first LaunchBox image in the card.
        let thumb_zone = card.find("imgOver").map(|i| &card[i..]).unwrap_or(card);
        let thumb = extract_launchbox_img_src(thumb_zone).or_else(|| extract_launchbox_img_src(card));
        out.push(ArtGameMatch { id, name, subtitle, thumb });
        if out.len() >= 30 {
            break;
        }
    }
    out
}

fn extract_launchbox_img_src(html: &str) -> Option<String> {
    let needle = "https://images.launchbox-app.com/";
    let start = html.find(needle)?;
    let rest = &html[start..];
    let end = rest.find(['"', '\'', ')', ' ', '<', '>']).unwrap_or(rest.len());
    let url = decode_html_entities(&rest[..end]);
    url.starts_with(needle).then_some(url)
}

fn parse_dimensions_from_footer(footer: &str) -> (Option<u32>, Option<u32>) {
    let mut parts = footer.split_whitespace();
    let w = parts.next().and_then(|s| s.parse::<u32>().ok());
    let x = parts.next();
    let h = parts.next().and_then(|s| s.parse::<u32>().ok());
    if matches!(x, Some("x" | "X" | "×")) { (w, h) } else { (None, None) }
}

fn parse_launchbox_title_meta(raw_title: &str) -> (Option<String>, Option<String>) {
    let decoded = decode_html_entities(raw_title);
    // Typical format: "Star Fox 64 - Box - Front Image (North America)"
    let after_game = decoded.split_once(" - ").map(|(_, r)| r).unwrap_or(&decoded);
    let (before_region, region) = if let Some(lp) = after_game.rfind('(') {
        if let Some(rp) = after_game[lp..].find(')') {
            let r = after_game[lp + 1..lp + rp].trim();
            (&after_game[..lp], (!r.is_empty()).then(|| r.to_string()))
        } else {
            (after_game, None)
        }
    } else {
        (after_game, None)
    };
    let cat = before_region.trim().trim_end_matches(" Image").trim();
    let category = (!cat.is_empty()).then(|| cat.to_string());
    (category, region)
}

fn launchbox_slot_rank(category: Option<&str>, slot: &str) -> u8 {
    let c = category.unwrap_or("").to_ascii_lowercase();
    match slot {
        "box" => {
            if c == "box - front" { 0 }
            else if c.contains("box - front") { 1 }
            else if c == "box - 3d" { 2 }
            else if c.contains("flyer") || c.contains("poster") { 3 }
            else if c.contains("box") { 4 }
            else { 9 }
        }
        "cover" => {
            if c == "banner" || c.contains("steam banner") { 0 }
            else if c.contains("fanart - background") { 1 }
            else if c.contains("screenshot - game title") { 2 }
            else if c.contains("screenshot - gameplay") { 3 }
            else if c == "box - front" { 4 }
            else { 9 }
        }
        "banner" => {
            if c.contains("fanart - background") { 0 }
            else if c == "banner" || c.contains("steam banner") { 1 }
            else if c.contains("screenshot - gameplay") { 2 }
            else if c.contains("screenshot - game title") { 3 }
            else { 9 }
        }
        "logo" => {
            if c == "clear logo" { 0 }
            else if c.contains("logo") { 1 }
            else { 9 }
        }
        "icon" => {
            if c == "clear logo" { 0 }
            else if c == "box - front" { 1 }
            else if c.contains("cart - front") || c.contains("disc") { 2 }
            else if c.contains("box") { 3 }
            else { 9 }
        }
        _ => 5,
    }
}

/// Parses LaunchBox GamesDB `/games/images/{id}` media tiles and ranks them for `slot`.
pub fn parse_launchbox_images_html(html: &str, slot: &str) -> Vec<ArtCandidate> {
    let mut ranked: Vec<(u8, usize, ArtCandidate)> = Vec::new();
    let mut seen = HashSet::new();
    let mut rest = html;
    let mut order = 0usize;
    while let Some(pos) = rest.find("data-gameimageid=") {
        // Walk back to the opening `<a` of this lightbox anchor.
        let head = &rest[..pos];
        let a_start = head.rfind("<a ").or_else(|| head.rfind("<a\n")).unwrap_or(pos);
        let anchor_area = &rest[a_start..];
        let Some(tag_end) = anchor_area.find('>') else { break };
        let open_tag = &anchor_area[..tag_end + 1];
        let after_tag = &anchor_area[tag_end + 1..];
        let close_a = after_tag.find("</a>").unwrap_or_else(|| after_tag.len().min(1024));
        let inner = &after_tag[..close_a];
        rest = &after_tag[close_a..];

        let Some(id) = extract_attr(open_tag, "data-gameimageid") else { continue };
        let Some(raw_url) = extract_attr(open_tag, "href") else { continue };
        let url = decode_html_entities(raw_url);
        if !url.starts_with("https://images.launchbox-app.com/") || !seen.insert(url.clone()) {
            continue;
        }
        let thumb = extract_launchbox_img_src(inner).unwrap_or_else(|| url.clone());
        let (category, region) = extract_attr(open_tag, "data-title")
            .map(parse_launchbox_title_meta)
            .unwrap_or((None, None));
        let (width, height) = extract_attr(open_tag, "data-footer")
            .map(parse_dimensions_from_footer)
            .unwrap_or((None, None));
        let rank = launchbox_slot_rank(category.as_deref(), slot);
        ranked.push((
            rank,
            order,
            ArtCandidate {
                id: id.to_string(),
                url,
                thumb,
                width,
                height,
                category,
                region,
                author: None,
            },
        ));
        order += 1;
    }
    ranked.sort_by_key(|(rank, idx, _)| (*rank, *idx));
    ranked.into_iter().take(60).map(|(_, _, c)| c).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_remote_image_urls_safely() {
        assert!(validate_remote_image_url("https://cdn2.steamgriddb.com/grid/abc.png").is_ok());
        assert!(validate_remote_image_url("https://images.launchbox-app.com/a.jpg").is_ok());
        for bad in [
            "http://example.com/a.png",
            "file:///etc/passwd",
            "https://localhost/a.png",
            "https://127.0.0.1/a.png",
            "https://192.168.1.5/a.png",
            "https://10.0.0.1/a.png",
            "https://169.254.169.254/latest/meta-data",
            "https://[::1]/a.png",
            "not a url",
        ] {
            assert!(validate_remote_image_url(bad).is_err(), "expected rejection for {bad}");
        }
    }

    #[test]
    fn parses_launchbox_search_cards() {
        let html = r#"
          <a class="list-item" href="/games/details/3-star-fox-64">
            <div class="gameCard">
              <div class="cardImgPart">
                <img src="https://images.launchbox-app.com/bg.jpg" alt="Star Fox 64" />
                <div class="imgOver">
                  <img src="https://images.launchbox-app.com/front.jpg" alt="Star Fox 64" />
                </div>
              </div>
              <div class="cardTitle">
                <h3>Star Fox 64 &amp; Lylat Wars</h3>
                <p>Nintendo 64</p>
              </div>
            </div>
          </a>
        "#;
        let matches = parse_launchbox_search_html(html);
        assert_eq!(matches.len(), 1);
        assert_eq!(matches[0].id, "3");
        assert_eq!(matches[0].name, "Star Fox 64 & Lylat Wars");
        assert_eq!(matches[0].subtitle.as_deref(), Some("Nintendo 64"));
        assert_eq!(matches[0].thumb.as_deref(), Some("https://images.launchbox-app.com/front.jpg"));
    }

    #[test]
    fn parses_and_ranks_launchbox_images_by_slot() {
        let html = r#"
          <a href="https://images.launchbox-app.com/fanart.jpg"
             data-gameimageid="10"
             data-title="Star Fox 64 - Fanart - Background Image (North America)"
             data-footer="1920 x 1080 JPEG, 0.5 MB">
            <img src="https://images.launchbox-app.com/fanart-thumb.jpg" />
          </a>
          <a href="https://images.launchbox-app.com/logo.png"
             data-gameimageid="11"
             data-title="Star Fox 64 - Clear Logo Image (World)"
             data-footer="800 x 310 PNG, 0.2 MB">
            <img src="https://images.launchbox-app.com/logo-thumb.png" />
          </a>
          <a href="https://images.launchbox-app.com/box.jpg"
             data-gameimageid="12"
             data-title="Star Fox 64 - Box - Front Image (North America)"
             data-footer="1400 x 2100 JPEG, 0.7 MB">
            <img src="https://images.launchbox-app.com/box-thumb.jpg" />
          </a>
        "#;
        let box_items = parse_launchbox_images_html(html, "box");
        assert_eq!(box_items.len(), 3);
        assert_eq!(box_items[0].id, "12");
        assert_eq!(box_items[0].category.as_deref(), Some("Box - Front"));
        assert_eq!(box_items[0].region.as_deref(), Some("North America"));
        assert_eq!(box_items[0].width, Some(1400));
        assert_eq!(box_items[0].height, Some(2100));

        let banner_items = parse_launchbox_images_html(html, "banner");
        assert_eq!(banner_items[0].id, "10");

        let logo_items = parse_launchbox_images_html(html, "logo");
        assert_eq!(logo_items[0].id, "11");
    }

    #[test]
    fn encodes_path_segments_and_computes_unix_year() {
        assert_eq!(encode_path_segment("Star Fox 64"), "Star%20Fox%2064");
        assert_eq!(unix_year(862_358_400), 1997);
    }
}
