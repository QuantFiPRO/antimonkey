use crate::influx::{config_files, is_configured as influx_configured, lookup};
use serde::Serialize;
use std::collections::HashMap;
use tauri::Manager;

// Bring-your-own integrations. Every value comes from the process environment or
// an ignored `.env` (see `.env.example`), so a clone of the repository carries no
// private host. With nothing configured the app runs on its bundled data.
const PB_URL_KEYS: [&str; 1] = ["ANTIMONKEY_PB_URL"];

/// What the webview may know about the optional integrations: the PocketBase
/// address (it already fetches from it directly) and two yes/no flags. No token
/// or key crosses IPC here; the owner's PocketBase session is the one exception,
/// handed to the main window by `pocketbase_auth::pocketbase_token`.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Integrations {
    pocket_base_url: Option<String>,
    influx: bool,
    twitter: bool,
}

/// `ANTIMONKEY_PB_URL` as an http(s) origin plus path, without a trailing slash.
/// Embedded credentials, queries and fragments are refused: the URL reaches the
/// webview and becomes an HTTP scope, so it must carry nothing but a location.
fn pocket_base_url(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> Option<String> {
    let raw = lookup(&PB_URL_KEYS, process, files)?;
    let url = reqwest::Url::parse(raw.trim_end_matches('/')).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return None;
    }
    Some(url.as_str().trim_end_matches('/').to_string())
}

fn resolve(process: &HashMap<String, String>, files: &[HashMap<String, String>], twitter: bool) -> Integrations {
    Integrations {
        pocket_base_url: pocket_base_url(process, files),
        influx: influx_configured(process, files),
        twitter,
    }
}

fn current(app: &tauri::AppHandle) -> Integrations {
    let Ok(app_data) = app.path().app_data_dir() else { return Integrations::default() };
    let process: HashMap<String, String> = std::env::vars().collect();
    let credentials = crate::twitter::env::load_credentials(&app_data);
    let twitter = credentials.usable() || credentials.collector_ssh.is_some() || credentials.collector_local_dir.is_some();
    resolve(&process, &config_files(app_data), twitter)
}

/// Lets the main window's HTTP client reach the configured PocketBase. The
/// static capability file names only Yahoo, so without `ANTIMONKEY_PB_URL` the
/// webview cannot fetch any PocketBase at all.
pub fn allow_pocket_base(app: &tauri::App) -> tauri::Result<()> {
    let Some(base) = current(app.handle()).pocket_base_url else { return Ok(()) };
    let scope = vec![serde_json::json!({ "url": format!("{base}/*") })];
    app.add_capability(
        tauri::ipc::CapabilityBuilder::new("pocketbase-runtime")
            .window("main")
            .permission_scoped("http:default", scope, Vec::<serde_json::Value>::new()),
    )
}

#[tauri::command]
pub fn desktop_integrations(window: tauri::WebviewWindow) -> Integrations {
    if window.label() != "main" {
        return Integrations::default();
    }
    current(window.app_handle())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::influx::config_values as values;

    #[test]
    fn nothing_configured_means_everything_off() {
        assert_eq!(resolve(&HashMap::new(), &[], false), Integrations::default());
    }

    #[test]
    fn pocket_base_url_is_normalized_and_validated() {
        let file = values(&[("ANTIMONKEY_PB_URL", " https://pb.example.test/pb/ ")]);
        assert_eq!(pocket_base_url(&HashMap::new(), &[file]).as_deref(), Some("https://pb.example.test/pb"));
        for bad in [
            "file:///x",
            "not a url",
            "https://pb.example.test/pb?x=1",
            "https://pb.example.test/pb#x",
            "https://admin@pb.example.test/pb",
            "",
        ] {
            assert_eq!(pocket_base_url(&values(&[("ANTIMONKEY_PB_URL", bad)]), &[]), None, "{bad}");
        }
        let mut with_password = reqwest::Url::parse("https://pb.example.test/pb").unwrap();
        with_password.set_password(Some("pw")).unwrap();
        assert_eq!(pocket_base_url(&values(&[("ANTIMONKEY_PB_URL", with_password.as_str())]), &[]), None);
    }

    #[test]
    fn influx_needs_all_three_values() {
        let partial = values(&[("ANTIMONKEY_INFLUX_URL", "http://localhost:8086"), ("ANTIMONKEY_INFLUX_ORG", "o")]);
        assert!(!resolve(&partial, &[], false).influx);
        let full = values(&[("ANTIMONKEY_INFLUX_URL", "http://localhost:8086"), ("ANTIMONKEY_INFLUX_ORG", "o"), ("ANTIMONKEY_INFLUX_TOKEN", "t")]);
        assert!(resolve(&full, &[], true).influx);
        // The legacy token name the Influx client still accepts counts too.
        let legacy = values(&[("ANTIMONKEY_INFLUX_URL", "http://localhost:8086"), ("ANTIMONKEY_INFLUX_ORG", "o"), (crate::influx::TOKEN_KEYS[1], "t")]);
        assert!(resolve(&HashMap::new(), &[legacy], false).influx);
    }
}
