use std::path::Path;
use tauri_utils::config::FrontendDist;

pub fn validate(dist: Option<&FrontendDist>, config_root: &Path) -> Result<(), String> {
    let Some(FrontendDist::Directory(path)) = dist else {
        return Err("frontendDist must be a relative asset directory, such as ../dist. URLs and Windows drive-letter strings do not embed the app; use a relative path instead.".into());
    };
    if path.is_absolute() {
        return Err("frontendDist must be relative to src-tauri, such as ../dist.".into());
    }
    let index = config_root.join(path).join("index.html");
    if !index.is_file() {
        return Err(format!(
            "{} is missing; run the desktop frontend build before packaging.",
            index.display()
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn parse(value: &str) -> FrontendDist {
        serde_json::from_value(serde_json::json!(value)).unwrap()
    }

    #[test]
    fn rejects_the_windows_override_that_opened_a_directory_listing() {
        let dist = parse("C:/workspace/app/.tmp/frontend-dist");
        assert!(matches!(dist, FrontendDist::Url(_)));
        assert!(validate(Some(&dist), Path::new("."))
            .unwrap_err()
            .contains("relative"));
    }

    #[test]
    fn rejects_external_and_file_urls() {
        for value in [
            "https://example.com",
            "http://localhost:1420",
            "file:///C:/dist",
        ] {
            assert!(validate(Some(&parse(value)), Path::new(".")).is_err());
        }
    }

    #[test]
    fn rejects_missing_frontend_and_file_lists() {
        assert!(validate(None, Path::new(".")).is_err());
        let files = FrontendDist::Files(vec![PathBuf::from("index.html")]);
        assert!(validate(Some(&files), Path::new(".")).is_err());
    }

    #[test]
    fn requires_an_index_in_the_relative_directory() {
        let root = std::env::temp_dir().join(format!("antimonkey-frontend-{}", std::process::id()));
        std::fs::create_dir(&root).unwrap();
        let dist = parse(".");
        let missing = validate(Some(&dist), &root);
        std::fs::write(root.join("index.html"), "<div id=\"root\"></div>").unwrap();
        let present = validate(Some(&dist), &root);
        std::fs::remove_file(root.join("index.html")).unwrap();
        std::fs::remove_dir(root).unwrap();
        assert!(missing.unwrap_err().contains("index.html"));
        assert!(present.is_ok());
    }
}
