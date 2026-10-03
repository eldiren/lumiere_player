//! Sign-in and sign-up screens (`AppLogin.svelte`, `AppSignUp.svelte`).

use std::collections::BTreeMap;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::component::{h_flex, v_flex};
use gpui_kit::{
    AppContext as _, Context, Entity, InteractiveElement as _, IntoElement, ParentElement as _,
    Render, Styled as _, Subscription, Window, div, img, px,
};
use serde_json::json;

use super::{dialogs, field, icon_button, palette};
use crate::assets;
use crate::store::{Store, ToastKind};

pub struct LoginView {
    store: Entity<Store>,
    username: Entity<InputState>,
    password: Entity<InputState>,
    errors: BTreeMap<String, String>,
    submitting: bool,
    _subscriptions: Vec<Subscription>,
}

impl LoginView {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let username = cx.new(|cx| InputState::new(window, cx));
        let password = cx.new(|cx| InputState::new(window, cx).masked(true));

        let submit_on_enter = |this: &mut Self,
                               _: &Entity<InputState>,
                               event: &InputEvent,
                               _: &mut Window,
                               cx: &mut Context<Self>| {
            if matches!(event, InputEvent::PressEnter { .. }) {
                this.submit(cx);
            }
        };

        let _subscriptions = vec![
            cx.subscribe_in(&username, window, submit_on_enter),
            cx.subscribe_in(&password, window, submit_on_enter),
        ];

        Self {
            store,
            username,
            password,
            errors: BTreeMap::new(),
            submitting: false,
            _subscriptions,
        }
    }

    fn submit(&mut self, cx: &mut Context<Self>) {
        if self.submitting {
            return;
        }

        let username = self.username.read(cx).value().to_string();
        let password = self.password.read(cx).value().to_string();
        let view = cx.entity().downgrade();

        self.submitting = true;
        self.errors.clear();
        cx.notify();

        self.store.update(cx, |store, cx| {
            store.login(username, password, cx, move |store, result, cx| {
                let errors = result.err().map(|err| err.fields()).unwrap_or_default();

                if let Some(general) = errors.get("general") {
                    store.toast(ToastKind::Error, general.clone(), cx);
                }

                view.update(cx, |view, cx| {
                    view.submitting = false;
                    view.errors = errors;
                    cx.notify();
                })
                .ok();
            });
        });
    }
}

impl Render for LoginView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        v_flex()
            .size_full()
            .child(
                h_flex().justify_end().p_4().child(
                    icon_button("login-preferences", IconName::Settings).on_click({
                        let store = store.clone();
                        move |_, window, cx| dialogs::open_preferences(&store, window, cx)
                    }),
                ),
            )
            .child(
                v_flex()
                    .flex_1()
                    .items_center()
                    .justify_center()
                    .gap_4()
                    .child(img(assets::LOGO).size(px(170.)))
                    .child(div().w(px(208.)).child(field(
                        "Username, or Email",
                        &self.username,
                        self.errors.get("username").or(self.errors.get("email")),
                        cx,
                    )))
                    .child(div().w(px(208.)).child(field(
                        "Password",
                        &self.password,
                        self.errors.get("password"),
                        cx,
                    )))
                    .child(
                        div().pt_5().child(
                            Button::new("login")
                                .label("Log In")
                                .loading(self.submitting)
                                .on_click(cx.listener(|this, _, _, cx| this.submit(cx))),
                        ),
                    )
                    .child(
                        h_flex()
                            .items_center()
                            .gap_1()
                            .child(
                                div()
                                    .text_color(colors.text)
                                    .child("Don't have an account?"),
                            )
                            .child(Button::new("go-signup").ghost().label("Sign up").on_click(
                                move |_, _, cx| {
                                    store.update(cx, |store, cx| {
                                        store.signup = true;
                                        cx.notify();
                                    })
                                },
                            )),
                    ),
            )
    }
}

pub struct SignUpView {
    store: Entity<Store>,
    username: Entity<InputState>,
    email: Entity<InputState>,
    password: Entity<InputState>,
    confirm: Entity<InputState>,
    errors: BTreeMap<String, String>,
    submitting: bool,
}

impl SignUpView {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            store,
            username: cx.new(|cx| InputState::new(window, cx)),
            email: cx.new(|cx| InputState::new(window, cx)),
            password: cx.new(|cx| InputState::new(window, cx).masked(true)),
            confirm: cx.new(|cx| InputState::new(window, cx).masked(true)),
            errors: BTreeMap::new(),
            submitting: false,
        }
    }

    fn submit(&mut self, cx: &mut Context<Self>) {
        if self.submitting {
            return;
        }

        let value = |state: &Entity<InputState>| state.read(cx).value().to_string();

        let input = json!({
            "username": value(&self.username),
            "email": value(&self.email),
            "password": value(&self.password),
            "confirmPassword": value(&self.confirm)
        });

        let view = cx.entity().downgrade();

        self.submitting = true;
        self.errors.clear();
        cx.notify();

        self.store.update(cx, |store, cx| {
            store.register(input, cx, move |store, result, cx| {
                let errors = result.err().map(|err| err.fields()).unwrap_or_default();

                if let Some(general) = errors.get("general") {
                    store.toast(ToastKind::Error, general.clone(), cx);
                }

                view.update(cx, |view, cx| {
                    view.submitting = false;
                    view.errors = errors;
                    cx.notify();
                })
                .ok();
            });
        });
    }
}

impl Render for SignUpView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        let row = |label: &'static str, state: &Entity<InputState>, key: &str| {
            div()
                .w(px(208.))
                .child(field(label, state, self.errors.get(key), cx))
        };

        v_flex()
            .id("signup")
            .size_full()
            .items_center()
            .justify_center()
            .gap_4()
            .p_5()
            .child(img(assets::LOGO).size(px(170.)))
            .child(row("Username *", &self.username, "username"))
            .child(row("Email *", &self.email, "email"))
            .child(row("Password *", &self.password, "password"))
            .child(row("Confirm Password *", &self.confirm, "confirmPassword"))
            .child(
                div().pt_5().child(
                    Button::new("signup-submit")
                        .label("Create Account")
                        .loading(self.submitting)
                        .on_click(cx.listener(|this, _, _, cx| this.submit(cx))),
                ),
            )
            .child(
                h_flex()
                    .items_center()
                    .gap_1()
                    .child(
                        div()
                            .text_color(colors.text)
                            .child("Already got an account?"),
                    )
                    .child(
                        Button::new("go-login")
                            .ghost()
                            .label("Login here")
                            .on_click(move |_, _, cx| {
                                store.update(cx, |store, cx| {
                                    store.signup = false;
                                    cx.notify();
                                })
                            }),
                    ),
            )
    }
}
