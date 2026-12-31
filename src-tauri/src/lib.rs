use tauri::Manager;

mod twitter;
mod note_clipboard;
mod influx;
mod deploy_status;
mod integrations;
mod pocketbase_auth;
mod note_image_http;

/// The window's icons on Windows, from the multi-size icon the build embeds in
/// the exe (tauri-build's resource 32512), each at the size its slot expects.
/// Tauri's `set_icon` would put the 512px PNG in the small slot alone — past
/// the 256px a Windows icon is built for — and leave the big slot empty, and
/// the taskbar then drew an unpinned window as a blank page.
#[cfg(windows)]
fn set_window_icons(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetSystemMetrics, LoadImageW, SendMessageW, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_SHARED,
        SM_CXICON, SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
    };
    let hwnd = window.hwnd()?;
    unsafe {
        let module = GetModuleHandleW(std::ptr::null());
        for (slot, width, height) in [
            (ICON_SMALL, SM_CXSMICON, SM_CYSMICON),
            (ICON_BIG, SM_CXICON, SM_CYICON),
        ] {
            let icon = LoadImageW(
                module,
                32512usize as *const u16,
                IMAGE_ICON,
                GetSystemMetrics(width),
                GetSystemMetrics(height),
                LR_SHARED,
            );
            if !icon.is_null() {
                SendMessageW(hwnd.0 as _, WM_SETICON, slot as usize, icon as isize);
            }
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    // `antimonkey.exe --twitter-sync` runs one headless sync and exits: the hook
    // for a nightly Windows Scheduled Task. No window, no webview.
    if let Some(pos) = args.iter().position(|a| a == twitter::HEADLESS_FLAG) {
        let account = args.get(pos + 1).filter(|value| !value.starts_with('-')).map(String::as_str);
        std::process::exit(twitter::run_headless(account));
    }
    // `antimonkey.exe --twitter-repair <start> <end> [timeline|search]`: one
    // targeted window re-read, for gaps found in the local store.
    if let Some(pos) = args.iter().position(|a| a == twitter::REPAIR_FLAG) {
        std::process::exit(twitter::run_repair(&args[pos + 1..]));
    }
    if args.iter().any(|a| a == twitter::RECLASSIFY_FLAG) {
        std::process::exit(twitter::run_reclassify());
    }
    if args.iter().any(|a| a == twitter::IMPORT_FLAG) {
        std::process::exit(twitter::run_import());
    }
    if let Some(pos) = args.iter().position(|a| a == twitter::FOLLOWER_HISTORY_FLAG) {
        let account = args.get(pos + 1).filter(|value| !value.starts_with('-')).map(String::as_str);
        std::process::exit(twitter::run_follower_history(account));
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            influx::query_influx_csv,
            integrations::desktop_integrations,
            deploy_status::get_deploy_status,
            pocketbase_auth::pocketbase_token,
            note_clipboard::copy_note_image,
            note_image_http::download_note_image,
            twitter::commands::twitter_get_status,
            twitter::commands::twitter_list_posts,
            twitter::commands::twitter_sync,
            twitter::commands::twitter_fetch_new_posts,
            twitter::commands::twitter_list_snapshots,
            twitter::commands::twitter_auto_sync,
            twitter::commands::twitter_import_deltas,
            twitter::commands::twitter_collect_now,
            twitter::commands::twitter_refresh_post,
            twitter::commands::twitter_set_media_cache,
            twitter::commands::twitter_open_url,
        ])
        .setup(|app| {
            integrations::allow_pocket_base(app)?;
            let window = app.get_webview_window("main").unwrap();
            #[cfg(windows)]
            set_window_icons(&window)?;
            #[cfg(not(windows))]
            window.set_icon(tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?)?;

            let state = twitter::init_for_app(app.handle());
            if let Some(err) = &state.init_error {
                eprintln!("[twitter] store unavailable: {err}");
            }
            let cores = state.all_cores();
            app.manage(state);
            for core in cores {
                twitter::spawn_startup_sync(core);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Ready runs once, with the native event loop available. Headless
            // Twitter commands exit above and never enter this window lifecycle.
            if matches!(event, tauri::RunEvent::Ready) {
                if let Some(window) = app.get_webview_window("main") {
                    for (action, result) in [
                        ("show", window.show()),
                        ("unminimize", window.unminimize()),
                        ("maximize", window.maximize()),
                    ] {
                        if let Err(error) = result {
                            eprintln!("[window] {action} failed: {error}");
                        }
                    }
                    // Tao's Windows set_focus fallback synthesizes an Alt key.
                    // Use the documented OS request directly and respect denial.
                    #[cfg(windows)]
                    if let Ok(hwnd) = window.hwnd() {
                        unsafe {
                            use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};
                            if GetForegroundWindow() != hwnd.0 as _ && SetForegroundWindow(hwnd.0 as _) == 0 {
                                eprintln!("[window] Windows kept foreground focus elsewhere; activate Antimonkey from the taskbar or launch it from a foreground terminal.");
                            }
                        }
                    }
                    #[cfg(not(windows))]
                    if let Err(error) = window.set_focus() {
                        eprintln!("[window] focus failed: {error}");
                    }
                }
            }
        });
}
