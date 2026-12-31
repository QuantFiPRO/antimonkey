use crate::twitter::env::parse_dotenv;
use std::{collections::HashMap, path::PathBuf, time::Duration};
use tauri::Manager;

// Bring-your-own InfluxDB: every value comes from the local environment or an
// ignored `.env`, never from source, so a clone of the repository carries no
// private host, organisation or credential. See `.env.example`.
pub(crate) const TOKEN_KEYS: [&str; 2] = ["ANTIMONKEY_INFLUX_TOKEN", "VITE_INFLUX_TOKEN"];
const URL_KEYS: [&str; 1] = ["ANTIMONKEY_INFLUX_URL"];
const ORG_KEYS: [&str; 1] = ["ANTIMONKEY_INFLUX_ORG"];
const MAX_RESPONSE_BYTES: usize = 128 * 1024 * 1024;

#[derive(Debug, PartialEq)]
struct InfluxConfig {
    query_url: String,
    token: String,
}

pub(crate) fn config_files(app_data: PathBuf) -> Vec<HashMap<String, String>> {
    let mut paths = vec![app_data.join(".env")];
    #[cfg(not(debug_assertions))]
    if let Ok(exe) = std::env::current_exe() {
        paths.push(exe.with_file_name(".env"));
    }
    // A desktop built and run from this checkout also uses the existing local
    // configuration, without placing any value in the frontend bundle.
    paths.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.env"));
    paths.into_iter().filter_map(|path| std::fs::read_to_string(path).ok())
        .map(|text| parse_dotenv(&text)).collect()
}

/// The process environment wins, then each configuration file in order.
pub(crate) fn lookup(keys: &[&str], process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> Option<String> {
    std::iter::once(process).chain(files.iter())
        .find_map(|values| keys.iter().filter_map(|key| values.get(*key))
            .map(|value| value.trim()).find(|value| !value.is_empty()).map(String::from))
}

/// Test fixture: a configuration map from literal key/value pairs.
#[cfg(test)]
pub(crate) fn config_values(pairs: &[(&str, &str)]) -> HashMap<String, String> {
    pairs.iter().map(|(key, value)| (key.to_string(), value.to_string())).collect()
}

/// Whether a complete, valid Influx configuration is present (no value leaves Rust).
pub(crate) fn is_configured(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> bool {
    resolve_config(process, files).is_ok()
}

fn resolve_config(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> Result<InfluxConfig, String> {
    let token = lookup(&TOKEN_KEYS, process, files).ok_or("Influx token is missing from desktop configuration")?;
    let base = lookup(&URL_KEYS, process, files).ok_or("Influx URL is missing from desktop configuration")?;
    let org = lookup(&ORG_KEYS, process, files).ok_or("Influx organisation is missing from desktop configuration")?;
    let mut url = reqwest::Url::parse(base.trim_end_matches('/')).map_err(|_| "Influx URL is invalid")?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Influx URL must use http or https".into());
    }
    url.set_path("/api/v2/query");
    url.query_pairs_mut().clear().append_pair("org", &org);
    Ok(InfluxConfig { query_url: url.into(), token })
}

#[tauri::command]
pub async fn query_influx_csv(window: tauri::WebviewWindow, query: String) -> Result<String, String> {
    if window.label() != "main" || query.trim().is_empty() || query.len() > 64 * 1024 {
        return Err("Invalid Influx query request".into());
    }
    let app_data = window.path().app_data_dir().map_err(|_| "Influx configuration unavailable")?;
    let process: HashMap<String, String> = std::env::vars().collect();
    let InfluxConfig { query_url, token } = resolve_config(&process, &config_files(app_data))?;
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|_| "Could not initialize Influx HTTP client")?;
    let mut response = client.post(query_url)
        .header("Authorization", format!("Token {token}"))
        .header("Content-Type", "application/vnd.flux")
        .header("Accept", "application/csv")
        .body(query)
        .send()
        .await
        .map_err(|_| "Influx request failed")?;
    if !response.status().is_success() {
        return Err(format!("Influx request failed ({})", response.status()));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Influx response download failed")? {
        if body.len() + chunk.len() > MAX_RESPONSE_BYTES {
            return Err("Influx response exceeded the download limit".into());
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).map_err(|_| "Influx response was not UTF-8 CSV".into())
}

#[cfg(test)]
mod tests {
    use super::{config_values as values, *};

    #[test]
    fn builds_the_query_url_from_local_configuration() {
        let file = values(&[("ANTIMONKEY_INFLUX_URL", "https://influx.example.test:8086/"),
            ("ANTIMONKEY_INFLUX_ORG", "my org"), ("VITE_INFLUX_TOKEN", " legacy ")]);
        let config = resolve_config(&HashMap::new(), &[file]).unwrap();
        assert_eq!(config.query_url, "https://influx.example.test:8086/api/v2/query?org=my+org");
        assert_eq!(config.token, "legacy");
    }

    #[test]
    fn process_environment_wins_and_missing_values_are_reported() {
        let process = values(&[("ANTIMONKEY_INFLUX_TOKEN", "env")]);
        let file = values(&[("ANTIMONKEY_INFLUX_TOKEN", "file"), ("ANTIMONKEY_INFLUX_URL", "http://localhost:8086"),
            ("ANTIMONKEY_INFLUX_ORG", "o")]);
        assert_eq!(resolve_config(&process, &[file]).unwrap().token, "env");
        let missing = resolve_config(&HashMap::new(), &[values(&[("ANTIMONKEY_INFLUX_TOKEN", "t")])]);
        assert_eq!(missing.unwrap_err(), "Influx URL is missing from desktop configuration");
        let bad = values(&[("ANTIMONKEY_INFLUX_TOKEN", "t"), ("ANTIMONKEY_INFLUX_URL", "file:///x"), ("ANTIMONKEY_INFLUX_ORG", "o")]);
        assert!(resolve_config(&HashMap::new(), &[bad]).is_err());
    }
}
