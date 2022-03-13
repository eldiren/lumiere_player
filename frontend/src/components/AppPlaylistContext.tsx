import React, { useContext } from "react";
const PlaylistStateContext = React.createContext({
  playlist: { id: "", name: "Library", mediaType: 2, offset: 0 },
  setPlaylist: (p: { id: string; name: string; mediaType: number; offset: number }) => {},
});

export const usePlaylistState = () => {
  return useContext(PlaylistStateContext);
};

export const AppPlaylistProvider = ({ children }: any) => {
  const [playlist, setPlaylist] = React.useState({
    id: "",
    name: "Library",
    mediaType: 2,
    offset: 0
  });

  return (
    <PlaylistStateContext.Provider value={{ playlist, setPlaylist }}>
      {children}
    </PlaylistStateContext.Provider>
  );
};
