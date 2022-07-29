import React, { useContext } from "react";
import { emptyUser } from "../interfaces/user";
import { offlineExchange } from "@urql/exchange-graphcache";
import { makeDefaultStorage } from "@urql/exchange-graphcache/default-storage";
import { Playlist } from "../interfaces/media";
import { useDatabaseState } from "./DatabaseStateContext";

import {
  createClient,
  dedupExchange,
  fetchExchange,
  gql,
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
  const { isLocal } = useDatabaseState();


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
    keys: {
      Metadata: () => null,
      MediaParent: () => null,
    },
    resolvers: {
      Media: {
        local: (parent, args, cache, info) => {
          const id = cache.resolve(info.parentKey, "id") as string;

          return isLocal(id);
        },
      },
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

          if (info.variables.reset) {
            keyFieldInfos.forEach((fInfo) => {
              cache.invalidate(entityKey, fInfo.fieldName, fInfo.arguments);
            });

            return undefined;
          }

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
    optimistic: {
      changeRating: (variables) => ({
        __typename: "Media",
        id: variables.mediaID,
        rating: variables.rating,
      }),
      addPlay: (variables, cache) => {
        const mItem = cache.readFragment(
          gql`
            fragment _ on Media {
              id
              metadata {
                name
                value
              }
            }
          `,
          { id: variables.mediaID }
        );
        let nMetadata: { name: string; value: any }[] = [
          { name: "playCount", value: 1 },
          { name: "playDate", value: new Date().toDateString() },
        ];

        if (mItem) {
          nMetadata = mItem.metadata.slice();
          const cntIdx = nMetadata.findIndex(
            (d: any) => d.name === "playCount"
          );
          if (cntIdx > -1) {
            nMetadata[cntIdx].value = nMetadata[cntIdx].value + 1;
          } else {
            nMetadata.push({ name: "playCount", value: 1 });
          }

          const dateIdx = nMetadata.findIndex(
            (d: any) => d.name === "playDate"
          );
          if (dateIdx > -1) {
            nMetadata[dateIdx].value = new Date().toDateString();
          } else {
            nMetadata.push({
              name: "playDate",
              value: new Date().toDateString(),
            });
          }
        }

        return {
          __typename: "Media",
          id: variables.mediaID,
          metadata: nMetadata,
        };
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
