import React, { useContext } from "react";
const PlaylistStateContext = React.createContext({} as any);

export function usePlaylistState() {
  return useContext(PlaylistStateContext);
}

export function AppPlaylistProvider({ children }: any) {
  const [playlist, setPlaylist] = React.useState("Library");

  return (
    <PlaylistStateContext.Provider value={{ playlist, setPlaylist }}>
      {children}
    </PlaylistStateContext.Provider>
  );
}
