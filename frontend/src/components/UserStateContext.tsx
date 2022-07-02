import React, { useContext } from "react";
import { emptyUser } from "../interfaces/user";
import { offlineExchange } from "@urql/exchange-graphcache";
import { makeDefaultStorage } from "@urql/exchange-graphcache/default-storage";
import { Playlist } from "../interfaces/media";

import {
  createClient,
  dedupExchange,
  fetchExchange,
  Provider,
  stringifyVariables,
} from "urql";

const UserStateContext = React.createContext<{
  currentUser: any;
  loggedIn: boolean;
  setCurrentUser: (v: any) => void;
}>({
  currentUser: "",
  loggedIn: false,
  setCurrentUser: (v: any) => {},
});

export const useUserState = () => {
  return useContext(UserStateContext);
};

export const UserStateProvider: React.FC = ({ children }) => {
  const [loggedIn, setLoggedIn] = React.useState(false);

  const [currentUser, setCurrentUser] = React.useState(() => {
    const user = JSON.parse(localStorage.getItem("user") as any);
    if (user) {
      setLoggedIn(true);

      return user;
    }
    setLoggedIn(false);
    return emptyUser;
  });

  React.useEffect(() => {}, []);

  const cache = offlineExchange({
    resolvers: {
      Query: {
        getMedia(parent, args, cache, info) {
          return { __typename: "Media", id: args.mediaID };
        },
        getPlaylistMedia(parent, args, cache, info) {
          const { parentKey: entityKey, fieldName } = info;

          const allFields = cache.inspectFields(entityKey);
          const fieldInfos = allFields.filter(
            (info) => info.fieldName === fieldName
          );
          const size = fieldInfos.length;

          if (size === 0) return undefined;

          const playlistArg = args.playlist as Playlist;
          const keyFieldInfos = fieldInfos.filter(
            (info) =>
              (info.arguments?.playlist as Playlist).id === playlistArg.id
          );

          const results: string[] = [];

          // partial allows Urql to make a query if the data is not in the cache
          const fieldKey = `${fieldName}(${stringifyVariables(args)})`;
          const inCache = cache.resolve(entityKey, fieldKey);
          info.partial = !inCache;

          if (keyFieldInfos.length > 0) {
            keyFieldInfos.forEach((fInfo) => {
              const data = cache.resolve(entityKey, fInfo.fieldKey) as string[];
              results.push(...data);
            });

            return results;
          }

          return undefined;
        },
      },
    },
    storage: makeDefaultStorage({
      idbName: "loplayer-cache",
      maxAge: 7,
    }),
  });

  const client = createClient({
    url: import.meta.env.VITE_APP_API_URL,
    exchanges: [dedupExchange, cache, fetchExchange],
    requestPolicy: "cache-and-network",
  });

  React.useEffect(() => {
    if (currentUser.token) {
      localStorage.setItem("user", JSON.stringify(currentUser));
      setLoggedIn(true);
    } else {
      localStorage.removeItem("user");
      setLoggedIn(false);
    }
  }, [currentUser]);

  return (
    <Provider value={client}>
      <UserStateContext.Provider
        value={{ currentUser, loggedIn, setCurrentUser }}
      >
        {children}
      </UserStateContext.Provider>
    </Provider>
  );
};
