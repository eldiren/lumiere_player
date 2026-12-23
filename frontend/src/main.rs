//! Lumiere Player desktop — the native (GPUI) counterpart of `frontend/`'s Electron app.

mod api;
mod assets;
mod db;
#[cfg(feature = "ui-driver")]
mod driver;
mod gql;
mod local_media;
mod model;
mod now_playing;
mod player;
mod remote;
mod settings;
mod store;
mod transcribe;
mod ui;
mod updater;
mod util;
mod wake_lock;
mod ytdlp;

use gpui_kit::component::{Theme, WindowExt as _};
use gpui_kit::{
    AnyWindowHandle, App, AppContext as _, Bounds, Entity, KeyBinding, Menu, MenuItem, NoAction,
    ParentElement as _, PathPromptOptions, TitlebarOptions, WindowBounds, WindowOptions, actions,
    px, size,
};

use crate::store::{Store, ToastKind};
use crate::ui::dialogs;
use crate::ui::shell::Shell;

actions!(
    lumiere,
    [
        Quit,
        About,
        OpenFile,
        Preferences,
        SyncFile,
        SyncFolder,
        AddYoutube,
        ToggleFullscreen,
        KeyboardShortcuts
    ]
);

fn menus() -> Vec<Menu> {
    vec![
        Menu::new("Lumiere Player").items([
            MenuItem::action("About Lumiere Player", About),
            MenuItem::separator(),
            MenuItem::action("Open…", OpenFile),
            MenuItem::separator(),
            MenuItem::action("Preferences…", Preferences),
            MenuItem::separator(),
            MenuItem::action("Quit Lumiere Player", Quit),
        ]),
        Menu::new("Utilities").items([
            MenuItem::action("Sync Media File to DB", SyncFile),
            MenuItem::action("Sync Media Folder to DB", SyncFolder),
            MenuItem::action("Add Youtube Video or Playlist", AddYoutube),
        ]),
        Menu::new("View").items([MenuItem::action("Toggle Full Screen", ToggleFullscreen)]),
        Menu::new("Help").items([MenuItem::action("Keyboard Shortcuts", KeyboardShortcuts)]),
    ]
}

/// Run `action` against the main window from a menu item. Deferred, because the in-window
/// menu bar (Linux, Windows) dispatches while that window is already being updated, and
/// updating it again from inside would fail.
fn in_window(
    cx: &mut App,
    window: AnyWindowHandle,
    action: impl FnOnce(&mut gpui_kit::Window, &mut App) + 'static,
) {
    cx.defer(move |cx| {
        let _ = window.update(cx, |_, window, cx| action(window, cx));
    });
}

fn pick(
    cx: &mut App,
    directories: bool,
    done: impl FnOnce(std::path::PathBuf, &mut App) + 'static,
) {
    let picked = cx.prompt_for_paths(PathPromptOptions {
        files: !directories,
        directories,
        multiple: false,
        prompt: None,
    });

    cx.spawn(async move |cx| {
        if let Ok(Ok(Some(paths))) = picked.await
            && let Some(path) = paths.into_iter().next()
        {
            cx.update(|cx| done(path, cx));
        }
    })
    .detach();
}

// "Sync Media … to DB" needs somewhere for stored locations to be relative to.
fn media_dir_or_complain(store: &Entity<Store>, cx: &mut App) -> bool {
    if !store.read(cx).settings.media_dir.is_empty() {
        return true;
    }

    store.update(cx, |store, cx| {
        store.toast(
            ToastKind::Error,
            "You must set local media directory in preferences",
            cx,
        )
    });

    false
}

fn register_actions(store: Entity<Store>, window: AnyWindowHandle, cx: &mut App) {
    cx.on_action(|_: &Quit, cx| cx.quit());

    cx.on_action(move |_: &ToggleFullscreen, cx| {
        in_window(cx, window, |window, _| window.toggle_fullscreen());
    });

    cx.on_action(move |_: &KeyboardShortcuts, cx| {
        in_window(cx, window, dialogs::open_shortcuts);
    });

    cx.on_action(move |_: &About, cx| {
        in_window(cx, window, |window, cx| {
            window.open_dialog(cx, |dialog, _, _| {
                dialog.title("Lumiere Player").w(px(360.)).child(format!(
                    "Version {}\nCopyright © 2026 Logiciel Lumiere\nhttps://github.com/eldiren/lumiere_player",
                    env!("CARGO_PKG_VERSION")
                ))
            });
        });
    });

    cx.on_action({
        let store = store.clone();
        move |_: &Preferences, cx| {
            let store = store.clone();
            in_window(cx, window, move |window, cx| {
                dialogs::open_preferences(&store, window, cx)
            });
        }
    });

    cx.on_action({
        let store = store.clone();
        move |_: &AddYoutube, cx| {
            let store = store.clone();
            in_window(cx, window, move |window, cx| {
                dialogs::youtube::open(&store, window, cx)
            });
        }
    });

    cx.on_action({
        let store = store.clone();
        move |_: &OpenFile, cx| {
            let store = store.clone();
            pick(cx, false, move |path, cx| {
                let media = local_media::parse_media_file(&path);
                store.update(cx, |store, cx| store.open_local_file(media, cx));
            });
        }
    });

    cx.on_action({
        let store = store.clone();
        move |_: &SyncFile, cx| {
            if !media_dir_or_complain(&store, cx) {
                return;
            }

            let store = store.clone();
            pick(cx, false, move |path, cx| {
                let directory = path
                    .parent()
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let file = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();

                in_window(cx, window, move |window, cx| {
                    dialogs::sync::open(&store, directory, vec![file], window, cx)
                });
            });
        }
    });

    cx.on_action({
        let store = store.clone();
        move |_: &SyncFolder, cx| {
            if !media_dir_or_complain(&store, cx) {
                return;
            }

            let store = store.clone();
            pick(cx, true, move |path, cx| {
                let mut files: Vec<String> = std::fs::read_dir(&path)
                    .map(|entries| {
                        entries
                            .flatten()
                            .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
                            .map(|e| e.file_name().to_string_lossy().into_owned())
                            .filter(|name| !name.starts_with('.'))
                            .collect()
                    })
                    .unwrap_or_default();
                files.sort();

                if files.is_empty() {
                    store.update(cx, |store, cx| {
                        store.toast(
                            ToastKind::Error,
                            "No files to process in this directory",
                            cx,
                        )
                    });
                    return;
                }

                let directory = path.to_string_lossy().into_owned();
                in_window(cx, window, move |window, cx| {
                    dialogs::sync::open(&store, directory, files, window, cx)
                });
            });
        }
    });
}

/// The icon X11 taskbars show. An AppImage usually has no installed launcher entry to take one
/// from, so the window carries its own. Wayland only looks at the launcher entry.
#[cfg(target_os = "linux")]
fn window_icon() -> Option<std::sync::Arc<image::RgbaImage>> {
    let icon = image::load_from_memory(include_bytes!("../assets/appIcon.png")).ok()?;
    let icon = icon.resize(256, 256, image::imageops::FilterType::Lanczos3);
    Some(std::sync::Arc::new(icon.into_rgba8()))
}

fn main() {
    gpui_kit::application()
        .with_assets(assets::AppAssets)
        .run(|cx| {
            gpui_kit::init(cx);

            cx.bind_keys([
                // `secondary` is cmd on macOS and ctrl everywhere else.
                KeyBinding::new("secondary-q", Quit, None),
                KeyBinding::new("secondary-,", Preferences, None),
                KeyBinding::new("secondary-o", OpenFile, None),
                KeyBinding::new("ctrl-cmd-f", ToggleFullscreen, None),
                #[cfg(not(target_os = "macos"))]
                KeyBinding::new("f11", ToggleFullscreen, None),
                KeyBinding::new("secondary-/", KeyboardShortcuts, None),
                // A popover toggles on space; typing one into a field inside it must not.
                KeyBinding::new("space", NoAction, Some("Popover > Input")),
            ]);
            cx.set_menus(menus());

            // Only macOS has a system menu bar; elsewhere the shell draws these itself.
            #[cfg(not(target_os = "macos"))]
            gpui_kit::base::GlobalState::global_mut(cx)
                .set_app_menus(menus().into_iter().map(|menu| menu.owned()).collect());

            let store = cx.new(Store::new);

            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(Bounds::centered(
                    None,
                    size(px(1000.), px(800.)),
                    cx,
                ))),
                window_min_size: Some(size(px(720.), px(480.))),
                titlebar: Some(TitlebarOptions {
                    title: Some("Lumiere Player".into()),
                    ..Default::default()
                }),
                // Ties the window to its launcher entry: StartupWMClass in script/bundle-linux.sh.
                #[cfg(target_os = "linux")]
                app_id: Some("lumiere-player".into()),
                #[cfg(target_os = "linux")]
                icon: window_icon(),
                ..Default::default()
            };

            let (window, _) = gpui_kit::open_window(options, cx, {
                let store = store.clone();
                move |window, cx| {
                    // Follow the system's light/dark setting, like the web client did.
                    Theme::sync_system_appearance(Some(window), cx);
                    // And keep following it: on Linux the setting only arrives from the desktop
                    // portal after the window is up.
                    window
                        .observe_window_appearance(|window, cx| {
                            Theme::sync_system_appearance(Some(window), cx)
                        })
                        .detach();
                    cx.new(|cx| Shell::new(store, window, cx))
                }
            })
            .expect("failed to open the main window");

            register_actions(store.clone(), window, cx);
            ytdlp::YtDlp::init(store.clone(), cx);
            transcribe::init();
            updater::Updater::init(store.clone(), cx);

            #[cfg(feature = "ui-driver")]
            driver::start(store.clone(), window, cx);

            // Closing the window quits, and quitting flushes the mirror to disk.
            cx.on_window_closed(|cx, _| {
                if cx.windows().is_empty() {
                    cx.quit();
                }
            })
            .detach();

            cx.on_app_quit(move |cx| {
                store.update(cx, |store, _| store.shutdown());
                updater::Updater::finish(cx);
                async {}
            })
            .detach();

            cx.activate(true);
        });
}
