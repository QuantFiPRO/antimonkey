use crate::influx::{config_files, lookup};
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashMap, time::Duration};
use tauri::Manager;

// Admin-only: the owner's desktop shows whether the last antimonkey.app deploy
// passed. Every value comes from the process environment or an ignored `.env`
// (see `.env.example`); with the flag off nothing is requested and the webview
// is told only `enabled: false`. The deploy key never crosses IPC.
const FLAG_KEYS: [&str; 1] = ["ANTIMONKEY_ADMIN"];
const URL_KEYS: [&str; 1] = ["ANTIMONKEY_PB_URL"];
const KEY_KEYS: [&str; 1] = ["ANTIMONKEY_DEPLOY_KEY"];
const COLLECTION: &str = "web_deploys";

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeployStatus {
    enabled: bool,
    /// The newest record of any result, and the newest `OK` one (they may be the same).
    latest: Option<Value>,
    last_ok: Option<Value>,
    /// Why the status could not be read, shown on hover instead of a guess.
    error: Option<String>,
}

#[derive(Debug, PartialEq)]
struct Config {
    base: reqwest::Url,
    key: String,
}

fn is_enabled(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> bool {
    lookup(&FLAG_KEYS, process, files)
        .is_some_and(|value| matches!(value.to_ascii_lowercase().as_str(), "1" | "true" | "yes" | "on"))
}

fn resolve_config(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> Result<Config, String> {
    let base = lookup(&URL_KEYS, process, files).ok_or("ANTIMONKEY_PB_URL is missing from desktop configuration")?;
    let key = lookup(&KEY_KEYS, process, files).ok_or("ANTIMONKEY_DEPLOY_KEY is missing from desktop configuration")?;
    let base = reqwest::Url::parse(base.trim_end_matches('/')).map_err(|_| "ANTIMONKEY_PB_URL is invalid")?;
    if !matches!(base.scheme(), "http" | "https") {
        return Err("ANTIMONKEY_PB_URL must use http or https".into());
    }
    Ok(Config { base, key })
}

fn records_url(base: &reqwest::Url, only_ok: bool) -> reqwest::Url {
    let mut url = base.clone();
    let path = format!("{}/api/collections/{COLLECTION}/records", base.path().trim_end_matches('/'));
    url.set_path(&path);
    {
        let mut query = url.query_pairs_mut();
        query.clear().append_pair("sort", "-ran_at").append_pair("perPage", "1").append_pair("skipTotal", "1");
        if only_ok {
            query.append_pair("filter", "result = 'OK'");
        }
    }
    url
}

async fn newest(client: &reqwest::Client, config: &Config, only_ok: bool) -> Result<Option<Value>, String> {
    let response = client.get(records_url(&config.base, only_ok))
        .header("X-Deploy-Key", &config.key)
        .send().await.map_err(|_| "PocketBase could not be reached")?;
    if !response.status().is_success() {
        return Err(format!("PocketBase answered {}", response.status()));
    }
    let body: Value = response.json().await.map_err(|_| "PocketBase sent an unreadable answer")?;
    Ok(body.get("items").and_then(|items| items.get(0)).cloned())
}

#[tauri::command]
pub async fn get_deploy_status(window: tauri::WebviewWindow) -> Result<DeployStatus, String> {
    if window.label() != "main" {
        return Err("Invalid deploy status request".into());
    }
    let app_data = window.path().app_data_dir().map_err(|_| "Deploy status configuration unavailable")?;
    let process: HashMap<String, String> = std::env::vars().collect();
    let files = config_files(app_data);
    if !is_enabled(&process, &files) {
        return Ok(DeployStatus::default());
    }
    let mut status = DeployStatus { enabled: true, ..Default::default() };
    let read = async {
        let config = resolve_config(&process, &files)?;
        let client = reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(15)).build().map_err(|_| "Could not initialize HTTP client")?;
        let latest = newest(&client, &config, false).await?;
        let last_ok = match latest.as_ref().and_then(|record| record.get("result")).and_then(Value::as_str) {
            Some("OK") => latest.clone(),
            _ => newest(&client, &config, true).await?,
        };
        Ok::<_, String>((latest, last_ok))
    };
    match read.await {
        Ok((latest, last_ok)) => { status.latest = latest; status.last_ok = last_ok; }
        Err(error) => status.error = Some(error),
    }
    Ok(status)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::influx::config_values as values;

    #[test]
    fn stays_off_unless_the_local_flag_is_switched_on() {
        assert!(!is_enabled(&HashMap::new(), &[]));
        assert!(!is_enabled(&HashMap::new(), &[values(&[("ANTIMONKEY_ADMIN", "0")])]));
        assert!(is_enabled(&HashMap::new(), &[values(&[("ANTIMONKEY_ADMIN", "1")])]));
        assert!(is_enabled(&values(&[("ANTIMONKEY_ADMIN", "TRUE")]), &[]));
    }

    #[test]
    fn needs_an_address_and_a_key_from_local_configuration() {
        let file = values(&[("ANTIMONKEY_PB_URL", "https://pb.example.test/pb/"), ("ANTIMONKEY_DEPLOY_KEY", " k ")]);
        let config = resolve_config(&HashMap::new(), &[file]).unwrap();
        assert_eq!(config.key, "k");
        assert_eq!(resolve_config(&HashMap::new(), &[values(&[("ANTIMONKEY_DEPLOY_KEY", "k")])]).unwrap_err(),
            "ANTIMONKEY_PB_URL is missing from desktop configuration");
        let bad = values(&[("ANTIMONKEY_PB_URL", "file:///x"), ("ANTIMONKEY_DEPLOY_KEY", "k")]);
        assert!(resolve_config(&HashMap::new(), &[bad]).is_err());
    }

    #[test]
    fn asks_for_the_newest_record_and_optionally_the_newest_ok() {
        let base = reqwest::Url::parse("https://pb.example.test/pb").unwrap();
        assert_eq!(records_url(&base, false).as_str(),
            "https://pb.example.test/pb/api/collections/web_deploys/records?sort=-ran_at&perPage=1&skipTotal=1");
        assert!(records_url(&base, true).as_str().ends_with("&filter=result+%3D+%27OK%27"));
    }
}
