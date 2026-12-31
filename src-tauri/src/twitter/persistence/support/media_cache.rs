//! Optional local copy of post media (photos and video posters) in the Tauri app
//! cache dir. SQLite stays the source of truth: a missing file is simply
//! re-downloaded on the next sync and the UI falls back to the remote URL.
//! These are CDN fetches from pbs.twimg.com, not X API calls, so they cost nothing.

use super::{db, Core};
use std::time::Duration;

/// `https://pbs.twimg.com/media/ID.jpg` -> `https://pbs.twimg.com/media/ID?format=jpg&name=large`.
/// X serves several renditions; `large` is the biggest one that is always present
/// (`orig` can be refused for some uploads). Non-media URLs pass through untouched.
pub fn photo_variant(url: &str, name: &str) -> String {
    if !url.contains("pbs.twimg.com/media/") || url.contains('?') {
        return url.to_string();
    }
    let (base, ext) = match url.rsplit_once('.') {
        Some((b, e)) if matches!(e, "jpg" | "jpeg" | "png" | "webp") => (b, e),
        _ => return url.to_string(),
    };
    let format = if ext == "jpeg" { "jpg" } else { ext };
    format!("{base}?format={format}&name={name}")
}

fn ext_for(url: &str, content_type: Option<&str>) -> &'static str {
    let ct = content_type.unwrap_or("").to_lowercase();
    if ct.contains("png") {
        return "png";
    }
    if ct.contains("webp") {
        return "webp";
    }
    if ct.contains("gif") {
        return "gif";
    }
    if ct.contains("jpeg") || ct.contains("jpg") {
        return "jpg";
    }
    let lower = url.to_lowercase();
    if lower.contains("format=png") || lower.ends_with(".png") {
        "png"
    } else if lower.contains("format=webp") || lower.ends_with(".webp") {
        "webp"
    } else if lower.ends_with(".gif") {
        "gif"
    } else {
        "jpg"
    }
}

fn safe_name(media_key: &str) -> String {
    media_key
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect()
}

/// Downloads up to `limit` uncached media files. Returns (stored, failed).
pub async fn cache_pending(core: &Core, limit: i64) -> (i64, i64) {
    let pending = match core.with_db(|c| db::uncached_media(c, limit)) {
        Ok(p) => p,
        Err(e) => {
            core.log(&format!("media cache: could not list pending media: {e}"));
            return (0, 0);
        }
    };
    if pending.is_empty() {
        return (0, 0);
    }
    if let Err(e) = std::fs::create_dir_all(&core.cache_dir) {
        core.log(&format!("media cache: cannot create {}: {e}", core.cache_dir.display()));
        return (0, pending.len() as i64);
    }
    let http = match reqwest::Client::builder()
        .user_agent("Antimonkey/0.1 (+local desktop; twitter calendar)")
        .timeout(Duration::from_secs(25))
        .build()
    {
        Ok(h) => h,
        Err(e) => {
            core.log(&format!("media cache: http client failed: {e}"));
            return (0, pending.len() as i64);
        }
    };
    let total = pending.len();
    let mut ok = 0i64;
    let mut failed = 0i64;
    for (i, (key, url)) in pending.iter().enumerate() {
        core.set_progress(|p| p.message = format!("Caching media ({} of {total})", i + 1));
        let dl = photo_variant(url, "large");
        let result = async {
            let res = http.get(&dl).send().await.map_err(|e| e.to_string())?;
            if !res.status().is_success() {
                // Some uploads refuse the `large` rendition; fall back to the URL X gave us.
                let res2 = http.get(url).send().await.map_err(|e| e.to_string())?;
                if !res2.status().is_success() {
                    return Err(format!("HTTP {}", res2.status().as_u16()));
                }
                let ct = res2.headers().get("content-type").and_then(|v| v.to_str().ok()).map(|s| s.to_string());
                let bytes = res2.bytes().await.map_err(|e| e.to_string())?;
                return Ok((bytes, ct));
            }
            let ct = res.headers().get("content-type").and_then(|v| v.to_str().ok()).map(|s| s.to_string());
            let bytes = res.bytes().await.map_err(|e| e.to_string())?;
            Ok((bytes, ct))
        }
        .await;
        match result {
            Ok((bytes, ct)) if !bytes.is_empty() => {
                let file = format!("{}.{}", safe_name(key), ext_for(&dl, ct.as_deref()));
                let path = core.cache_dir.join(&file);
                match std::fs::write(&path, &bytes) {
                    Ok(()) => {
                        let _ = core.with_db(|c| db::set_media_cached(c, key, Some(&file)));
                        ok += 1;
                    }
                    Err(e) => {
                        core.log(&format!("media cache: write {} failed: {e}", path.display()));
                        failed += 1;
                    }
                }
            }
            Ok(_) => {
                failed += 1;
            }
            Err(e) => {
                core.log(&format!("media cache: {key} failed: {e}"));
                failed += 1;
            }
        }
    }
    (ok, failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_large_variant_for_pbs_media_only() {
        assert_eq!(
            photo_variant("https://pbs.twimg.com/media/GxYz123.jpg", "large"),
            "https://pbs.twimg.com/media/GxYz123?format=jpg&name=large"
        );
        assert_eq!(
            photo_variant("https://pbs.twimg.com/media/abc.png", "orig"),
            "https://pbs.twimg.com/media/abc?format=png&name=orig"
        );
        // Video posters and already-parameterised URLs pass through.
        let poster = "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/x.jpg";
        assert_eq!(photo_variant(poster, "large"), poster);
        let param = "https://pbs.twimg.com/media/abc?format=jpg&name=small";
        assert_eq!(photo_variant(param, "large"), param);
    }

    #[test]
    fn extension_prefers_content_type() {
        assert_eq!(ext_for("https://x/y?format=jpg", Some("image/png")), "png");
        assert_eq!(ext_for("https://x/y.webp", None), "webp");
        assert_eq!(ext_for("https://x/y", None), "jpg");
        assert_eq!(safe_name("3_1700000000000000001"), "3_1700000000000000001");
        assert_eq!(safe_name("weird/key"), "weird_key");
    }
}
