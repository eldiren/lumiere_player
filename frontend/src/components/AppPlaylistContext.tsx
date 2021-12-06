import React, { useContext } from "react";
const PlaylistStateContext = React.createContext({
  playlist: { name: "Library", type: 2 },
  setPlaylist: (p: { name: string; type: number }) => {},
});

export function usePlaylistState() {
  return useContext(PlaylistStateContext);
}

export function AppPlaylistProvider({ children }: any) {
  const [playlist, setPlaylist] = React.useState({ name: "Library", type: 2 });

  return (
    <PlaylistStateContext.Provider value={{ playlist, setPlaylist }}>
      {children}
    </PlaylistStateContext.Provider>
  );
}
