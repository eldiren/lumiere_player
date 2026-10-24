//! A scripted driver for smoke-testing the UI, compiled only with `--features ui-driver`.
//! It reads one command per line from stdin and performs the same store/dialog calls the
//! corresponding click would, so a script can walk the app and screenshot each state
//! without needing input-injection permissions.
//!
//! ```text
//! view media|recommendations      goto <id> <type> <name>     push <id> <type> <name>
//! back                            play <id>                    toggle
//! seek <seconds>                  search <query>               fullscreen
//! menu <id>   edit <id>           smart <playlist id>          sync <dir>
//! prefs   transfers   failed      youtube [url]   close        quickplay <id>
//! ytdownload                      login <user> <password>
//! rate <id> <0-100>               download <id>                bookmark <id> <time> <note>
//! screenshot <file.png>          open <path>                  hover <0-1>
//! preview <seconds> <file.png>    status
//! reveal <collection id> <type> <name>|<item id>               offline   logout
//! ```

use std::io::BufRead;

use gpui_kit::component::WindowExt as _;
use gpui_kit::{AnyWindowHandle, App, Entity};

use crate::model::PlaylistClient;
use crate::store::{ActiveView, Store};
use crate::ui::{dialogs, media_menu};

pub fn start(store: Entity<Store>, window: AnyWindowHandle, cx: &mut App) {
    let (lines, commands) = async_channel::unbounded::<String>();

    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if lines.send_blocking(line).is_err() {
                break;
            }
        }
    });

    cx.spawn(async move |cx| {
        while let Ok(line) = commands.recv().await {
            let store = store.clone();

            cx.update(|cx| {
                let _ = window.update(cx, |_, window, cx| run(&store, &line, window, cx));
            });
        }
    })
    .detach();
}

fn playlist(args: &str) -> Option<PlaylistClient> {
    let mut parts = args.splitn(3, ' ');
    let id = parts.next()?;
    let kind = parts.next()?.parse().ok()?;

    Some(PlaylistClient::new(id, parts.next().unwrap_or(""), kind))
}

fn run(store: &Entity<Store>, line: &str, window: &mut gpui_kit::Window, cx: &mut App) {
    let (command, args) = line.trim().split_once(' ').unwrap_or((line.trim(), ""));
    let media = |cx: &App| store.read(cx).db.get(args).cloned();

    match command {
        "view" => store.update(cx, |store, cx| {
            if args == "media" {
                store.active_view = ActiveView::Media;
                cx.notify();
            } else {
                store.show_recommendations(cx);
            }
        }),
        "goto" => {
            if let Some(playlist) = playlist(args) {
                store.update(cx, |store, cx| store.go_to_playlist(playlist, cx));
            }
        }
        "push" => {
            if let Some(playlist) = playlist(args) {
                store.update(cx, |store, cx| store.nav_add(playlist, cx));
            }
        }
        "reveal" => {
            if let Some((target, item)) = args.split_once('|')
                && let Some(mut playlist) = playlist(target)
            {
                playlist.offset_id = item.to_string();
                store.update(cx, |store, cx| {
                    store.active_view = ActiveView::Media;
                    store.nav_add(playlist, cx);
                });
            }
        }
        "back" => store.update(cx, |store, cx| store.nav_prev(cx)),
        "play" => store.update(cx, |store, cx| store.play_media(args, cx)),
        "toggle" => store.update(cx, |store, cx| store.toggle_play(cx)),
        "seek" => {
            if let Ok(time) = args.parse() {
                store.update(cx, |store, cx| store.seek(time, cx));
            }
        }
        "search" => store.update(cx, |store, cx| store.search_media(args.to_string(), 0, cx)),
        "fullscreen" => window.toggle_fullscreen(),
        "menu" => {
            if let Some(media) = media(cx) {
                media_menu::open(store, vec![media], window, cx);
            }
        }
        "edit" => {
            if let Some(media) = media(cx) {
                dialogs::edit::open(store, vec![media], window, cx);
            }
        }
        "smart" => dialogs::smart::open_for_playlist(store, args, window, cx),
        "sync" => {
            let mut files: Vec<String> = std::fs::read_dir(args)
                .map(|entries| {
                    entries
                        .flatten()
                        .map(|e| e.file_name().to_string_lossy().into_owned())
                        .collect()
                })
                .unwrap_or_default();
            files.sort();

            dialogs::sync::open(store, args.to_string(), files, window, cx);
        }
        "shortcuts" => dialogs::open_shortcuts(window, cx),
        "prefs" => dialogs::open_preferences(store, window, cx),
        "transfers" => dialogs::open_transfers(store, window, cx),
        "failed" => dialogs::open_failed_changes(store, window, cx),
        "youtube" => {
            dialogs::youtube::open(store, window, cx);
            dialogs::youtube::drive(args, window, cx);
        }
        "ytdownload" => dialogs::youtube::drive("", window, cx),
        "login" => {
            if let Some((username, password)) = args.split_once(' ') {
                store.update(cx, |store, cx| {
                    store.login(
                        username.to_string(),
                        password.to_string(),
                        cx,
                        |_, result, _| {
                            if let Err(error) = result {
                                eprintln!("ui-driver: login failed: {error:?}");
                            }
                        },
                    )
                });
            }
        }
        "close" => {
            window.close_all_dialogs(cx);
            window.close_sheet(cx);
        }
        "quickplay" => store.update(cx, |store, cx| {
            store.add_quick_play(vec![args.to_string()], cx)
        }),
        "rate" => {
            if let Some((id, rating)) = args.split_once(' ')
                && let Ok(rating) = rating.parse()
            {
                store.update(cx, |store, cx| store.change_rating(id, rating, cx));
            }
        }
        "download" => store.update(cx, |store, cx| store.add_download(args, cx)),
        "bookmark" => {
            let mut parts = args.splitn(3, ' ');

            if let (Some(id), Some(Ok(time)), Some(note)) = (
                parts.next(),
                parts.next().map(str::parse::<f64>),
                parts.next(),
            ) {
                store.update(cx, |store, cx| {
                    store.add_bookmark(id, note, time, false, cx)
                });
            }
        }
        // Writes the current video frame straight to a file, skipping the save dialog.
        "screenshot" => {
            if let Some(frame) = store.update(cx, |store, _| store.video_snapshot()) {
                let _ = frame.save_with_format(args, image::ImageFormat::Png);
            }
        }
        // Hover the seek bar at a ratio of its length, showing its preview.
        "hover" => {
            if let Ok(ratio) = args.parse::<f32>() {
                store.update(cx, |store, cx| {
                    store.driver_hover = Some(ratio.clamp(0., 1.));
                    cx.notify();
                });
            }
        }
        // Write the seek-bar preview for a time to a file. The first ask only starts the
        // decode (and writes the nearest still, if any); ask again once it has landed.
        "preview" => {
            if let Some((time, path)) = args.split_once(' ')
                && let Ok(time) = time.parse::<f64>()
            {
                let scale = window.scale_factor();
                let preview =
                    store.update(cx, |store, cx| store.scrub_preview(time, 240., scale, cx));

                match preview {
                    crate::store::ScrubPreview::Frame(image) => {
                        let size = image.size(0);
                        let rgba = image.as_bytes(0).map(|bgra| {
                            bgra.chunks_exact(4)
                                .flat_map(|p| [p[2], p[1], p[0], p[3]])
                                .collect::<Vec<_>>()
                        });

                        if let Some(still) = rgba.and_then(|rgba| {
                            image::RgbaImage::from_raw(
                                size.width.0 as u32,
                                size.height.0 as u32,
                                rgba,
                            )
                        }) {
                            let _ = still.save_with_format(path, image::ImageFormat::Png);
                        }
                    }
                    crate::store::ScrubPreview::Pending => eprintln!("ui-driver: preview pending"),
                    crate::store::ScrubPreview::Unavailable => {
                        eprintln!("ui-driver: no preview for this media")
                    }
                }
            }
        }
        // File > Open without the dialog: play a file from disk.
        "open" => {
            let media = crate::local_media::parse_media_file(std::path::Path::new(args));
            store.update(cx, |store, cx| store.open_local_file(media, cx));
        }
        // What the seek bar shows, to stdout.
        "status" => {
            let state = &store.read(cx).player_state;
            println!(
                "ui-driver: time={:.3} duration={:.3} playing={}",
                state.current_time, state.duration, state.playing
            );
        }
        "offline" => store.update(cx, |store, cx| store.check_connection(cx)),
        "logout" => store.update(cx, |store, cx| store.logout(cx)),
        other => eprintln!("ui-driver: unknown command {other:?}"),
    }
}
