import React, { useContext } from "react";
const PlaylistStateContext = React.createContext({
  playlist: { id: "", name: "Library", mediaType: 2, offsetID: "" },
  setPlaylist: (p: { id: string; name: string; mediaType: number; offsetID: string }) => {},
});

export const usePlaylistState = () => {
  return useContext(PlaylistStateContext);
};

export const AppPlaylistProvider = ({ children }: any) => {
  const [playlist, setPlaylist] = React.useState({
    id: "",
    name: "Library",
    mediaType: 2,
    offsetID: ""
  });

  return (
    <PlaylistStateContext.Provider value={{ playlist, setPlaylist }}>
      {children}
    </PlaylistStateContext.Provider>
  );
};
