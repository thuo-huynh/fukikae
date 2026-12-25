//! The app outside its window: the tray, starting with Windows and the daily reminder. All three are
//! off until the learner turns them on.
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use fukikae_api::ApiError;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Window, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

use crate::{log, with_api, Res};

/// Given to the app when Windows starts it.
pub const HIDDEN: &str = "--hidden";
const TRAY: &str = "main";

/// Whether closing the window leaves the app in the tray.
static IN_TRAY: AtomicBool = AtomicBool::new(false);

fn on(handle: &AppHandle, key: &str) -> bool {
    with_api(handle, |a| a.setting(key)).is_ok_and(|v| v == "on")
}

/// Brings the window to the front, from the tray or from behind other windows.
pub fn open(handle: &AppHandle) {
    let Some(window) = handle.get_webview_window("main") else { return };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

fn open_review(handle: &AppHandle) {
    open(handle);
    let _ = handle.emit("open-review", ());
}

fn add_tray(handle: &AppHandle) -> tauri::Result<()> {
    if handle.tray_by_id(TRAY).is_some() {
        return Ok(());
    }
    let item = |id: &str, text: &str| MenuItem::with_id(handle, id, text, true, None::<&str>);
    let menu = Menu::with_items(handle, &[&item("open", "Mở Torii")?, &item("review", "Ôn tập")?, &item("quit", "Thoát")?])?;
    let mut tray = TrayIconBuilder::with_id(TRAY)
        .tooltip("Torii")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|handle, event| match event.id.as_ref() {
            "open" => open(handle),
            "review" => open_review(handle),
            _ => handle.exit(0),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open(tray.app_handle());
            }
        });
    if let Some(icon) = handle.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(handle)?;
    Ok(())
}

/// Makes the tray match the learner's choice. Must run on the main thread.
fn follow_tray(handle: &AppHandle) -> Res<()> {
    let wanted = on(handle, "tray");
    if wanted {
        add_tray(handle).map_err(|e| ApiError::Windows(format!("biểu tượng ở khay hệ thống: {e}")))?;
    } else {
        // Nothing would be left to click if the window is hidden now.
        if handle.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true)) {
            open(handle);
        }
        handle.remove_tray_by_id(TRAY);
    }
    IN_TRAY.store(wanted, Ordering::SeqCst);
    Ok(())
}

fn follow_autostart(handle: &AppHandle) -> Res<()> {
    let auto = handle.autolaunch();
    let refused = |e: tauri_plugin_autostart::Error| ApiError::Windows(format!("mở cùng Windows: {e}"));
    if on(handle, "autostart") {
        // Also when it is there already: the app may have moved.
        auto.enable().map_err(refused)
    } else if auto.is_enabled().map_err(refused)? {
        auto.disable().map_err(refused)
    } else {
        Ok(())
    }
}

/// Makes Windows match what the learner chose. The choice itself is already saved.
#[tauri::command(async)]
pub fn follow_windows(handle: AppHandle) -> Res<()> {
    let (say, said) = std::sync::mpsc::channel();
    let main = handle.clone();
    handle.run_on_main_thread(move || drop(say.send(follow_tray(&main)))).map_err(|e| ApiError::Windows(e.to_string()))?;
    let tray = said.recv().unwrap_or(Ok(()));
    follow_autostart(&handle)?;
    tray
}

/// On start: the tray, then the window unless Windows started the app to wait in the tray.
pub fn start(handle: &AppHandle) {
    if let Err(e) = follow_tray(handle) {
        log::error(&e.to_string());
    }
    #[cfg(windows)]
    forget_old_name();
    // Written again only when wanted: without it there is nothing to repair.
    if on(handle, "autostart")
        && let Err(e) = follow_autostart(handle)
    {
        log::error(&e.to_string());
    }
    let wait = std::env::args().any(|a| a == HIDDEN) && IN_TRAY.load(Ordering::SeqCst);
    if !wait && let Some(window) = handle.get_webview_window("main") {
        let _ = window.show();
    }
    let handle = handle.clone();
    std::thread::spawn(move || remind(handle));
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && IN_TRAY.load(Ordering::SeqCst)
    {
        api.prevent_close();
        // YouTube must not play where nobody can see it, and the learner expects silence.
        let _ = window.emit("window-hidden", ());
        let _ = window.hide();
    }
}

/// Up to 0.8 the app was called Fukikae, and started with Windows under that name. Under both it
/// would be started twice.
#[cfg(windows)]
fn forget_old_name() {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_SET_VALUE};
    // For the whole computer when an administrator ran the app; only one can take that away.
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for key in ["Run", "Explorer\\StartupApproved\\Run"] {
            if let Ok(key) = winreg::RegKey::predef(root)
                .open_subkey_with_flags(format!("Software\\Microsoft\\Windows\\CurrentVersion\\{key}"), KEY_SET_VALUE)
            {
                let _ = key.delete_value("Fukikae");
            }
        }
    }
}

/// Looks twice a minute whether it is time.
fn remind(handle: AppHandle) {
    loop {
        std::thread::sleep(Duration::from_secs(30));
        match with_api(&handle, |a| a.reminder(chrono::Local::now().fixed_offset())) {
            Ok(Some(due)) => {
                if let Err(e) = notify(&handle, due) {
                    let e = ApiError::Windows(format!("thông báo nhắc ôn: {e}"));
                    log::error(&e.to_string());
                    let _ = handle.emit("windows-refused", e.to_string());
                }
            }
            Ok(None) => {}
            Err(e) => log::error(&format!("reminder: {e}")),
        }
    }
}

#[cfg(windows)]
fn notify(handle: &AppHandle, due: usize) -> Result<(), String> {
    use tauri_winrt_notification::Toast;
    let id = handle.config().identifier.clone();
    // Windows shows nothing for a program it does not know. The installer's shortcut makes the app
    // known; the portable copy has none, so it says its name here.
    let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .create_subkey(format!("Software\\Classes\\AppUserModelId\\{id}"))
        .map_err(|e| e.to_string())?;
    key.set_value("DisplayName", &"Torii").map_err(|e| e.to_string())?;
    let opened = handle.clone();
    Toast::new(&id)
        .title("Đến giờ ôn tập")
        .text1(&format!("Có {due} thẻ đến hạn. Bấm để ôn."))
        .on_activated(move |_| {
            open_review(&opened);
            Ok(())
        })
        .show()
        .map_err(|e| e.to_string())
}

/// The app is made for Windows; elsewhere it only runs for development.
#[cfg(not(windows))]
fn notify(handle: &AppHandle, due: usize) -> Result<(), String> {
    log::error(&format!("reminder: {due} due"));
    let _ = (handle, open_review as fn(&AppHandle));
    Ok(())
}
