//! The window's root view (`App.svelte` + `AppMain.svelte`): picks between sign-in,
//! sign-up and the main layout, and turns store events into toasts.

use gpui_kit::component::notification::Notification;
use gpui_kit::component::{WindowExt as _, h_flex, v_flex};
use gpui_kit::{
    AppContext as _, Context, Entity, FocusHandle, InteractiveElement as _, IntoElement,
    KeyDownEvent, ParentElement as _, Render, Styled as _, Subscription, Window, div, relative,
};

use super::controls::Controls;
use super::login::{LoginView, SignUpView};
use super::media_list::MediaList;
use super::nav::NavBar;
use super::palette;
use super::player_view::PlayerView;
use super::recommendations::RecommendationsView;
use super::sidebar::Sidebar;
use crate::store::{ActiveView, Store, StoreEvent, ToastKind};

pub struct Shell {
    store: Entity<Store>,
    login: Entity<LoginView>,
    signup: Entity<SignUpView>,
    nav: Entity<NavBar>,
    sidebar: Entity<Sidebar>,
    list: Entity<MediaList>,
    recommendations: Entity<RecommendationsView>,
    controls: Entity<Controls>,
    player: Entity<PlayerView>,
    focus: FocusHandle,
    // The File/Utilities/… menus, drawn in the window where there is no system menu bar.
    #[cfg(not(target_os = "macos"))]
    menu_bar: Entity<gpui_kit::component::menu::AppMenuBar>,
    _subscriptions: Vec<Subscription>,
}

impl Shell {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let controls = cx.new(|cx| Controls::new(store.clone(), window, cx));

        let _subscriptions = vec![
            cx.observe(&store, |_, _, cx| cx.notify()),
            cx.subscribe_in(&store, window, |_, _, event, window, cx| {
                if let StoreEvent::Toast(kind, message) = event {
                    let notification = match kind {
                        ToastKind::Success => Notification::success(message.clone()),
                        ToastKind::Error => Notification::error(message.clone()),
                    };

                    window.push_notification(notification, cx);
                }
            }),
            // The window coming back to the front is a good moment to find out whether the
            // API is reachable again, instead of waiting out the backoff.
            cx.observe_window_activation(window, |this, window, cx| {
                if window.is_window_active() {
                    this.store
                        .update(cx, |store, cx| store.check_connection(cx));
                }
            }),
        ];

        let focus = cx.focus_handle();
        focus.focus(window, cx);

        Self {
            login: cx.new(|cx| LoginView::new(store.clone(), window, cx)),
            signup: cx.new(|cx| SignUpView::new(store.clone(), window, cx)),
            nav: cx.new(|cx| NavBar::new(store.clone(), window, cx)),
            sidebar: cx.new(|_| Sidebar::new(store.clone())),
            list: cx.new(|cx| MediaList::new(store.clone(), window, cx)),
            recommendations: cx.new(|_| RecommendationsView::new(store.clone())),
            player: cx.new(|_| PlayerView::new(store.clone(), controls.clone())),
            controls,
            store,
            focus,
            #[cfg(not(target_os = "macos"))]
            menu_bar: gpui_kit::component::menu::AppMenuBar::new(cx),
            _subscriptions,
        }
    }

    // Space toggles playback and the arrows seek five seconds — unless something is being
    // typed, in which case the keys belong to the text field.
    fn key_down(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        if window.has_focused_input(cx) || event.keystroke.modifiers.modified() {
            return;
        }

        let handled = self.store.update(cx, |store, cx| {
            let time = store.player_state.current_time;

            match event.keystroke.key.as_str() {
                "space" => store.toggle_play(cx),
                "left" => store.seek(time - 5., cx),
                "right" => store.seek(time + 5., cx),
                "escape" if window.is_fullscreen() => window.toggle_fullscreen(),
                _ => return false,
            }

            true
        });

        if handled {
            cx.stop_propagation();
        }
    }
}

impl Render for Shell {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let (signed_in, signup, active_view) = {
            let state = self.store.read(cx);
            (!state.user.id.is_empty(), state.signup, state.active_view)
        };

        let root = div()
            .id("shell")
            .size_full()
            .bg(colors.background)
            .text_color(colors.text)
            .track_focus(&self.focus)
            .on_key_down(cx.listener(Self::key_down));

        // Fullscreen is the video and nothing else; its controls ride on top of it.
        if signed_in && window.is_fullscreen() {
            return root.child(self.player.clone());
        }

        let page = v_flex().size_full();
        #[cfg(not(target_os = "macos"))]
        let page = page.child(
            div()
                .flex_none()
                .border_b_1()
                .border_color(colors.separator)
                .child(self.menu_bar.clone()),
        );

        if !signed_in {
            let form = div().flex_1().min_h_0();

            return root.child(page.child(if signup {
                form.child(self.signup.clone())
            } else {
                form.child(self.login.clone())
            }));
        }

        root.child(
            page.child(self.nav.clone())
                .child(
                    h_flex()
                        .flex_1()
                        .min_h_0()
                        .items_start()
                        .child(
                            v_flex()
                                .w(relative(0.25))
                                .h_full()
                                .flex_none()
                                .child(div().flex_1().min_h_0().child(self.sidebar.clone()))
                                .child(self.player.clone()),
                        )
                        .child(
                            v_flex()
                                .flex_1()
                                .min_w_0()
                                .h_full()
                                .child(div().flex_1().min_h_0().map_view(active_view, self))
                                .child(self.controls.clone()),
                        ),
                ),
        )
    }
}

trait MapView {
    fn map_view(self, active: ActiveView, shell: &Shell) -> Self;
}

impl MapView for gpui_kit::Div {
    fn map_view(self, active: ActiveView, shell: &Shell) -> Self {
        match active {
            ActiveView::Recommendations => self.child(shell.recommendations.clone()),
            ActiveView::Media => self.child(shell.list.clone()),
        }
    }
}
