#[path = "build_support/frontend.rs"]
mod frontend;

fn main() {
    println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
    if !tauri_build::is_dev() {
        // Read the same platform config and CLI merge patch as tauri-build.
        // A Windows path like C:/dist deserializes as a URL, embedding no UI.
        let root = std::env::current_dir().expect("Tauri configuration directory");
        let target = tauri_utils::platform::Target::from_triple(
            &std::env::var("TARGET").expect("Cargo target"),
        );
        let (mut config, paths) = tauri_utils::config::parse::read_from(target, &root)
            .expect("Read Tauri configuration");
        for path in paths {
            println!("cargo:rerun-if-changed={}", path.display());
        }
        if let Ok(overrides) = std::env::var("TAURI_CONFIG") {
            json_patch::merge(
                &mut config,
                &serde_json::from_str(&overrides).expect("Parse Tauri CLI configuration"),
            );
        }
        let config: tauri_utils::config::Config =
            serde_json::from_value(config).expect("Parse effective Tauri configuration");
        frontend::validate(config.build.frontend_dist.as_ref(), &root)
            .unwrap_or_else(|error| panic!("Desktop frontend packaging failed: {error}"));
    }
    tauri_build::build()
}
