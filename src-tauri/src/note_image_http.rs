use reqwest::{header, redirect::Policy, Client, Url};
use std::{net::IpAddr, time::Duration};

const MAX_BYTES: usize = 64 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(30);

fn public_address(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !(ip.is_private() || ip.is_loopback() || ip.is_link_local()
                || a == 0 || a >= 224 || (a == 100 && (64..128).contains(&b))
                || matches!((a, b, c), (192, 0, 0 | 2) | (192, 88, 99) | (198, 51, 100) | (203, 0, 113))
                || (a == 198 && matches!(b, 18 | 19)))
        }
        IpAddr::V6(ip) => {
            let [a, b, c, ..] = ip.segments();
            a & 0xe000 == 0x2000
                && !(a == 0x2001 && (b < 0x200 || b == 0xdb8))
                && a != 0x2002
                && a != 0x3fff
                && (a, b, c) != (0x2620, 0x004f, 0x8000)
        }
    }
}

async fn public_client(url: &Url) -> Result<Client, &'static str> {
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some() {
        return Err("Unsupported image URL");
    }
    let host = url.host_str().ok_or("Missing image host")?.trim_matches(['[', ']']);
    let port = url.port_or_known_default().ok_or("Missing image port")?;
    let addresses: Vec<_> = tokio::net::lookup_host((host, port)).await
        .map_err(|_| "Could not resolve image host")?.collect();
    if addresses.is_empty() || addresses.iter().any(|address| !public_address(address.ip())) {
        return Err("External note images require a public address");
    }
    let mut builder = Client::builder().no_proxy().redirect(Policy::none()).timeout(TIMEOUT);
    if let Some(domain) = url.domain() {
        // Pin the addresses we just checked. The HTTP client must not look up the name again.
        builder = builder.resolve_to_addrs(domain, &addresses);
    }
    builder.build().map_err(|_| "Could not initialize image download")
}

async fn download(mut url: Url) -> Result<Vec<u8>, &'static str> {
    for _ in 0..=5 {
        let mut response = public_client(&url).await?.get(url.clone()).send().await
            .map_err(|_| "Could not download this image")?;
        if matches!(response.status().as_u16(), 301 | 302 | 303 | 307 | 308) {
            let location = response.headers().get(header::LOCATION).and_then(|value| value.to_str().ok())
                .ok_or("Invalid image redirect")?;
            url = url.join(location).map_err(|_| "Invalid image redirect")?;
            continue;
        }
        if !response.status().is_success() {
            return Err("Image server returned an error");
        }
        if response.content_length().is_some_and(|length| length > MAX_BYTES as u64) {
            return Err("This image is too large to copy");
        }
        let mime = response.headers().get(header::CONTENT_TYPE).and_then(|value| value.to_str().ok())
            .and_then(|value| value.split(';').next()).unwrap_or("").trim().to_ascii_lowercase();
        if mime.len() > 127 || !(mime.starts_with("image/") || mime == "application/octet-stream" || mime.is_empty()) {
            return Err("The image URL did not return an image");
        }
        // Send MIME and bytes as a single binary IPC response to avoid serializing every byte as JSON.
        let mut result = mime.into_bytes();
        result.push(b'\n');
        let header_len = result.len();
        while let Some(chunk) = response.chunk().await.map_err(|_| "Image download was interrupted")? {
            if result.len() - header_len + chunk.len() > MAX_BYTES {
                return Err("This image is too large to copy");
            }
            result.extend_from_slice(&chunk);
        }
        return Ok(result);
    }
    Err("Too many image redirects")
}

#[tauri::command]
pub async fn download_note_image(window: tauri::WebviewWindow, url: String) -> Result<tauri::ipc::Response, &'static str> {
    if window.label() != "main" || url.len() > 16 * 1024 {
        return Err("Invalid image request");
    }
    let url = Url::parse(&url).map_err(|_| "Invalid image URL")?;
    tokio::time::timeout(TIMEOUT, download(url)).await
        .map_err(|_| "Image request timed out")?
        .map(tauri::ipc::Response::new)
}

#[cfg(test)]
mod tests {
    use super::public_address;

    #[test]
    fn rejects_local_and_ipv4_transition_addresses() {
        for address in ["127.0.0.1", "10.0.0.1", "100.64.1.2", "169.254.169.254", "192.0.2.2",
            "::1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "fc00::1", "fe80::1", "2002:7f00:1::"] {
            assert!(!public_address(address.parse().unwrap()), "{address}");
        }
        for address in ["8.8.8.8", "2606:4700::1111"] {
            assert!(public_address(address.parse().unwrap()), "{address}");
        }
    }
}
