use crate::influx::{config_files, lookup};
use serde_json::Value;
use std::{collections::HashMap, sync::Mutex, time::{Duration, Instant}};
use tauri::Manager;

// The owner's PocketBase session for the desktop's editable pages. The editorial
// collections only answer the owner's signed-in account, so an anonymous desktop
// lists nothing and every save fails. Credentials come from the process
// environment or an ignored `.env` (see `.env.example`), never from the bundle:
// either a ready token (ANTIMONKEY_PB_TOKEN) or the owner's email and password,
// which only this backend sends, and only to the configured PocketBase. The main
// window gets the resulting token so its requests carry the owner's identity.
const URL_KEYS: [&str; 1] = ["ANTIMONKEY_PB_URL"];
const TOKEN_KEYS: [&str; 1] = ["ANTIMONKEY_PB_TOKEN"];
const EMAIL_KEYS: [&str; 1] = ["ANTIMONKEY_PB_EMAIL"];
const PASSWORD_KEYS: [&str; 1] = ["ANTIMONKEY_PB_PASSWORD"];
/// PocketBase's default user session lasts 14 days; sign in again well before.
const REUSE_FOR: Duration = Duration::from_secs(12 * 60 * 60);

static SESSION: Mutex<Option<(String, Instant)>> = Mutex::new(None);

#[derive(Debug, PartialEq)]
enum Credentials {
    Token(String),
    Password { base: reqwest::Url, email: String, password: String },
}

fn credentials(process: &HashMap<String, String>, files: &[HashMap<String, String>]) -> Option<Credentials> {
    if let Some(token) = lookup(&TOKEN_KEYS, process, files) {
        return Some(Credentials::Token(token));
    }
    let base = reqwest::Url::parse(lookup(&URL_KEYS, process, files)?.trim_end_matches('/')).ok()?;
    if !matches!(base.scheme(), "http" | "https") {
        return None;
    }
    Some(Credentials::Password {
        base,
        email: lookup(&EMAIL_KEYS, process, files)?,
        password: lookup(&PASSWORD_KEYS, process, files)?,
    })
}

fn auth_url(base: &reqwest::Url) -> reqwest::Url {
    let mut url = base.clone();
    url.set_path(&format!("{}/api/collections/users/auth-with-password", base.path().trim_end_matches('/')));
    url
}

async fn sign_in(base: &reqwest::Url, email: &str, password: &str) -> Result<String, String> {
    let client = reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15)).build().map_err(|_| "Could not initialize HTTP client")?;
    let response = client.post(auth_url(base))
        .json(&serde_json::json!({ "identity": email, "password": password }))
        .send().await.map_err(|_| "PocketBase could not be reached to sign in")?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("PocketBase refused the desktop sign-in (HTTP {}). Check ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD.", status.as_u16()));
    }
    let body: Value = response.json().await.map_err(|_| "PocketBase sent an unreadable sign-in answer")?;
    body.get("token").and_then(Value::as_str).map(String::from).ok_or_else(|| "PocketBase sign-in returned no token".into())
}

/// The owner's token, or `None` when this desktop has no PocketBase credentials.
/// `refresh` drops a cached session, after PocketBase rejected it.
#[tauri::command]
pub async fn pocketbase_token(window: tauri::WebviewWindow, refresh: Option<bool>) -> Result<Option<String>, String> {
    if window.label() != "main" {
        return Err("Invalid PocketBase session request".into());
    }
    let app_data = window.path().app_data_dir().map_err(|_| "PocketBase configuration unavailable")?;
    let process: HashMap<String, String> = std::env::vars().collect();
    let (base, email, password) = match credentials(&process, &config_files(app_data)) {
        None => return Ok(None),
        Some(Credentials::Token(token)) => return Ok(Some(token)),
        Some(Credentials::Password { base, email, password }) => (base, email, password),
    };
    {
        let mut session = SESSION.lock().map_err(|_| "PocketBase session unavailable")?;
        if refresh == Some(true) {
            *session = None;
        }
        if let Some((token, at)) = session.as_ref() {
            if at.elapsed() < REUSE_FOR {
                return Ok(Some(token.clone()));
            }
        }
    }
    let token = sign_in(&base, &email, &password).await?;
    *SESSION.lock().map_err(|_| "PocketBase session unavailable")? = Some((token.clone(), Instant::now()));
    Ok(Some(token))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::influx::config_values as values;

    #[test]
    fn no_credentials_means_an_anonymous_desktop() {
        assert_eq!(credentials(&HashMap::new(), &[]), None);
        let url_only = values(&[("ANTIMONKEY_PB_URL", "https://pb.example.test/pb")]);
        assert_eq!(credentials(&HashMap::new(), &[url_only]), None);
    }

    #[test]
    fn a_ready_token_wins_over_a_password() {
        let file = values(&[("ANTIMONKEY_PB_TOKEN", " t "), ("ANTIMONKEY_PB_EMAIL", "a@b.c"), ("ANTIMONKEY_PB_PASSWORD", "p")]);
        assert_eq!(credentials(&HashMap::new(), &[file]), Some(Credentials::Token("t".into())));
    }

    #[test]
    fn signs_in_through_the_users_collection_of_the_configured_base() {
        let file = values(&[("ANTIMONKEY_PB_URL", "https://pb.example.test/pb/"), ("ANTIMONKEY_PB_EMAIL", "a@b.c"), ("ANTIMONKEY_PB_PASSWORD", "p")]);
        let Some(Credentials::Password { base, email, .. }) = credentials(&HashMap::new(), &[file]) else { panic!("expected password credentials") };
        assert_eq!(email, "a@b.c");
        assert_eq!(auth_url(&base).as_str(), "https://pb.example.test/pb/api/collections/users/auth-with-password");
        let bad = values(&[("ANTIMONKEY_PB_URL", "file:///x"), ("ANTIMONKEY_PB_EMAIL", "a@b.c"), ("ANTIMONKEY_PB_PASSWORD", "p")]);
        assert_eq!(credentials(&HashMap::new(), &[bad]), None);
    }
}
