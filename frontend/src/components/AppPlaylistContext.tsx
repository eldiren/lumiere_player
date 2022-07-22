import React, { useContext } from "react";
import { PlaylistClient } from "../interfaces/media";
const PlaylistStateContext = React.createContext({
  playlist: {
    id: "000000000000000000000000",
    name: "Library",
    mediaType: 2,
    offsetID: "",
    reset: false
  },
  setPlaylist: (p: PlaylistClient) => {},
});

export const usePlaylistState = () => {
  return useContext(PlaylistStateContext);
};

export const AppPlaylistProvider = ({ children }: any) => {
  const [playlist, setPlaylist] = React.useState<PlaylistClient>({
    id: "000000000000000000000000",
    name: "Library",
    mediaType: 2,
    offsetID: "",
    reset: false,
  });

  return (
    <PlaylistStateContext.Provider value={{ playlist, setPlaylist }}>
      {children}
    </PlaylistStateContext.Provider>
  );
};
