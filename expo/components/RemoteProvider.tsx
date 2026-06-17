import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";

// Bonjour service advertised by the desktop (Electron) player.
const SERVICE_TYPE = "lumiereplayer";
const SERVICE_PROTOCOL = "tcp";
const SERVICE_DOMAIN = "local.";
const DEFAULT_PORT = 4555;

// react-native-zeroconf is a native module; lazy-require it so the app keeps
// working (with manual connection only) on web or before a native rebuild.
let Zeroconf: any = null;
try {
  Zeroconf = require("react-native-zeroconf").default;
} catch {
  Zeroconf = null;
}

export type RemoteDevice = {
  id: string;
  name: string;
  host: string;
  port: number;
};

export type RemoteStatus = {
  media: { _id: string; name: string; artist: string; album: string; artwork: string } | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
};

type RemoteCommand =
  | { type: "playMedia"; mediaID: string }
  | { type: "playPause" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; time: number }
  | { type: "setVolume"; value: number }
  | { type: "getStatus" };

type ConnectionState = "disconnected" | "connecting" | "connected";

type RemoteContextType = {
  zeroconfAvailable: boolean;
  devices: RemoteDevice[];
  scanning: boolean;
  startScan: () => void;
  stopScan: () => void;
  connectionState: ConnectionState;
  connectedDevice: RemoteDevice | null;
  isRemoteActive: boolean;
  status: RemoteStatus | null;
  connect: (device: RemoteDevice) => void;
  connectManual: (host: string, port?: number) => void;
  disconnect: () => void;
  playOnRemote: (mediaID: string) => void;
  sendCommand: (command: RemoteCommand) => void;
};

const RemoteContext = createContext<RemoteContextType | null>(null);

const pickAddress = (service: any): string => {
  const addresses: string[] = service?.addresses ?? [];
  const ipv4 = addresses.find((a) => a.includes(".") && !a.includes(":"));
  return ipv4 || addresses[0] || service?.host || "";
};

export const RemoteProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [devices, setDevices] = useState<RemoteDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected");
  const [connectedDevice, setConnectedDevice] = useState<RemoteDevice | null>(null);
  const [status, setStatus] = useState<RemoteStatus | null>(null);

  const zeroconfRef = useRef<any>(null);
  const socketRef = useRef<WebSocket | null>(null);

  // Set up zeroconf discovery listeners once.
  useEffect(() => {
    if (!Zeroconf) return;

    const zeroconf = new Zeroconf();
    zeroconfRef.current = zeroconf;

    zeroconf.on("start", () => setScanning(true));
    zeroconf.on("stop", () => setScanning(false));
    zeroconf.on("error", () => setScanning(false));

    zeroconf.on("resolved", (service: any) => {
      const host = pickAddress(service);
      if (!host) return;
      const device: RemoteDevice = {
        id: service.name,
        name: service.name,
        host,
        port: service.port || DEFAULT_PORT
      };
      setDevices((prev) => {
        const others = prev.filter((d) => d.id !== device.id);
        return [...others, device];
      });
    });

    zeroconf.on("remove", (name: string) => {
      setDevices((prev) => prev.filter((d) => d.id !== name));
    });

    return () => {
      try {
        zeroconf.stop();
        zeroconf.removeDeviceListeners();
      } catch {
        // ignore teardown errors
      }
    };
  }, []);

  const startScan = useCallback(() => {
    const zeroconf = zeroconfRef.current;
    if (!zeroconf) return;
    setDevices([]);
    try {
      zeroconf.scan(SERVICE_TYPE, SERVICE_PROTOCOL, SERVICE_DOMAIN);
    } catch {
      setScanning(false);
    }
  }, []);

  const stopScan = useCallback(() => {
    try {
      zeroconfRef.current?.stop();
    } catch {
      // ignore
    }
    setScanning(false);
  }, []);

  const disconnect = useCallback(() => {
    const socket = socketRef.current;
    socketRef.current = null;
    try {
      socket?.close();
    } catch {
      // ignore
    }
    setConnectionState("disconnected");
    setConnectedDevice(null);
    setStatus(null);
  }, []);

  const openSocket = useCallback((device: RemoteDevice) => {
    // Tear down any previous connection first.
    if (socketRef.current) {
      try {
        socketRef.current.close();
      } catch {
        // ignore
      }
      socketRef.current = null;
    }

    setConnectionState("connecting");
    setConnectedDevice(device);
    setStatus(null);

    const socket = new WebSocket(`ws://${device.host}:${device.port}`);
    socketRef.current = socket;

    socket.onopen = () => {
      setConnectionState("connected");
      socket.send(JSON.stringify({ type: "getStatus" }));
    };

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message?.type === "status") setStatus(message as RemoteStatus);
      } catch {
        // ignore malformed messages
      }
    };

    socket.onclose = () => {
      if (socketRef.current === socket) {
        socketRef.current = null;
        setConnectionState("disconnected");
        setConnectedDevice(null);
        setStatus(null);
      }
    };

    socket.onerror = () => {
      if (socketRef.current === socket) {
        socketRef.current = null;
        setConnectionState("disconnected");
        setConnectedDevice(null);
        setStatus(null);
      }
    };
  }, []);

  const connect = useCallback(
    (device: RemoteDevice) => {
      stopScan();
      openSocket(device);
    },
    [openSocket, stopScan]
  );

  const connectManual = useCallback(
    (host: string, port = DEFAULT_PORT) => {
      const trimmed = host.trim();
      if (!trimmed) return;
      stopScan();
      openSocket({ id: `${trimmed}:${port}`, name: trimmed, host: trimmed, port });
    },
    [openSocket, stopScan]
  );

  const sendCommand = useCallback((command: RemoteCommand) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(command));
    }
  }, []);

  const playOnRemote = useCallback(
    (mediaID: string) => sendCommand({ type: "playMedia", mediaID }),
    [sendCommand]
  );

  useEffect(() => {
    return () => {
      try {
        socketRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, []);

  return (
    <RemoteContext.Provider
      value={{
        zeroconfAvailable: !!Zeroconf,
        devices,
        scanning,
        startScan,
        stopScan,
        connectionState,
        connectedDevice,
        isRemoteActive: connectionState === "connected",
        status,
        connect,
        connectManual,
        disconnect,
        playOnRemote,
        sendCommand
      }}>
      {children}
    </RemoteContext.Provider>
  );
};

export const useRemote = () => {
  const context = useContext(RemoteContext);
  if (!context) throw new Error("useRemote must be used within a RemoteProvider");

  return context;
};
