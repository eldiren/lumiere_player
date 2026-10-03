//! Remote-play control server: mobile clients connect over the LAN and send playback
//! commands; the store acts on them and playback status is broadcast back. The port matches
//! the mDNS advertisement the mobile app browses for (`_lumiereplayer._tcp`).

use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use tungstenite::{Message, WebSocket};

use crate::model::RemoteCommand;

const DEFAULT_PORT: u16 = 4555;

// The mobile app expects 4555. `LUMIERE_PLAYER_REMOTE_PORT` exists for running a second
// copy of the app beside one that already holds that port.
fn remote_port() -> u16 {
    std::env::var("LUMIERE_PLAYER_REMOTE_PORT")
        .ok()
        .and_then(|port| port.parse().ok())
        .unwrap_or(DEFAULT_PORT)
}

type Clients = Arc<Mutex<Vec<Arc<Mutex<WebSocket<TcpStream>>>>>>;

pub struct Remote {
    clients: Clients,
    last_status: Arc<Mutex<String>>,
    port: u16,
    // Dropping the daemon withdraws the advertisement.
    _mdns: Option<mdns_sd::ServiceDaemon>,
}

fn host_name() -> String {
    std::process::Command::new("hostname")
        .output()
        .ok()
        .and_then(|out| String::from_utf8(out.stdout).ok())
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "localhost".to_string())
}

// The LAN address the routing table would use to reach the outside; no packet is sent.
fn lan_ip() -> Option<std::net::IpAddr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:9").ok()?;
    socket.local_addr().ok().map(|addr| addr.ip())
}

impl Remote {
    /// Returns `None` when the port is taken (another copy of the app is running), in which
    /// case remote play is simply unavailable from this instance.
    pub fn start(commands: async_channel::Sender<RemoteCommand>) -> Option<Self> {
        let port = remote_port();
        let listener = TcpListener::bind(("0.0.0.0", port)).ok()?;
        let clients: Clients = Arc::new(Mutex::new(Vec::new()));
        let last_status = Arc::new(Mutex::new(String::new()));

        {
            let clients = clients.clone();
            let last_status = last_status.clone();

            thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    let clients = clients.clone();
                    let commands = commands.clone();
                    let last_status = last_status.clone();

                    thread::spawn(move || serve(stream, clients, commands, last_status));
                }
            });
        }

        Some(Self {
            clients,
            last_status,
            port,
            _mdns: advertise(port),
        })
    }

    /// The address mobile devices use to connect.
    pub fn address(&self) -> String {
        match lan_ip() {
            Some(ip) if !ip.is_loopback() => format!("{ip}:{}", self.port),
            _ => format!("{}:{}", host_name(), self.port),
        }
    }

    pub fn broadcast(&self, status: &str) {
        if let Ok(mut last) = self.last_status.lock() {
            *last = status.to_string();
        }

        let Ok(mut clients) = self.clients.lock() else {
            return;
        };

        clients.retain(|client| {
            client
                .lock()
                .map(|mut socket| socket.send(Message::text(status)).is_ok())
                .unwrap_or(false)
        });
    }
}

fn advertise(port: u16) -> Option<mdns_sd::ServiceDaemon> {
    let daemon = mdns_sd::ServiceDaemon::new().ok()?;
    let host = host_name();
    let host_label = host.trim_end_matches(".local").to_string();

    let service = mdns_sd::ServiceInfo::new(
        "_lumiereplayer._tcp.local.",
        &format!("{host} Lumiere Player"),
        &format!("{host_label}.local."),
        "",
        port,
        None,
    )
    .ok()?
    .enable_addr_auto();

    daemon.register(service).ok()?;
    Some(daemon)
}

fn serve(
    stream: TcpStream,
    clients: Clients,
    commands: async_channel::Sender<RemoteCommand>,
    last_status: Arc<Mutex<String>>,
) {
    let Ok(mut socket) = tungstenite::accept(stream) else {
        return;
    };

    // Reads time out so the writer side (status broadcasts) gets its turn at the socket.
    let _ = socket
        .get_ref()
        .set_read_timeout(Some(Duration::from_millis(100)));

    // Bring a freshly connected remote up to date, then ask the store to re-emit so it
    // captures anything that changed since the last push.
    let status = last_status.lock().map(|s| s.clone()).unwrap_or_default();
    if !status.is_empty() {
        let _ = socket.send(Message::text(status));
    }
    let _ = commands.send_blocking(RemoteCommand::GetStatus);

    let socket = Arc::new(Mutex::new(socket));
    if let Ok(mut clients) = clients.lock() {
        clients.push(socket.clone());
    }

    loop {
        let message = match socket.lock() {
            Ok(mut socket) => socket.read(),
            Err(_) => break,
        };

        match message {
            Ok(Message::Text(text)) => {
                if let Ok(command) = serde_json::from_str::<RemoteCommand>(text.as_str())
                    && commands.send_blocking(command).is_err()
                {
                    break;
                }
            }
            Ok(Message::Close(_)) => break,
            Ok(_) => {}
            Err(tungstenite::Error::Io(err))
                if matches!(
                    err.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                // Let a pending broadcast take the lock.
                thread::sleep(Duration::from_millis(20));
            }
            Err(_) => break,
        }
    }

    if let Ok(mut clients) = clients.lock() {
        clients.retain(|client| !Arc::ptr_eq(client, &socket));
    }
}
