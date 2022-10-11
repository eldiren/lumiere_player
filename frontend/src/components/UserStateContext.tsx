import React, { useContext } from "react";
import { offlineExchange } from "@urql/exchange-graphcache";
import { makeDefaultStorage } from "@urql/exchange-graphcache/default-storage";
import { Playlist } from "../interfaces/media";
import { useDatabaseState } from "./DatabaseStateContext";
import { getUserInfoQuery } from "../graphql";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { Capacitor } from "@capacitor/core";

import {
  emptyUser,
  GetUserInfoData,
  GetUserInfoVars,
  User,
} from "../interfaces/user";

import {
  createClient,
  dedupExchange,
  errorExchange,
  fetchExchange,
  gql,
  Provider,
  stringifyVariables,
} from "urql";

const UserStateContext = React.createContext<{
  currentUser: User;
  fetchingUser: boolean;
  setCurrentUser: (u: User) => void;
}>({
  currentUser: emptyUser,
  fetchingUser: true,
  setCurrentUser: (u: User) => {},
});

export const useUserState = () => {
  return useContext(UserStateContext);
};

export const UserStateProvider: React.FC = ({ children }) => {
  const { isLocal } = useDatabaseState();

  const [currentUser, setCurrentUser] = React.useState<User>(emptyUser);
  const [fetchingUser, setFetchingUser] = React.useState(true);

  const cache = offlineExchange({
    keys: {
      Metadata: () => null,
      Parent: () => null,
      Bookmark: () => null,
    },
    resolvers: {
      Media: {
        local: (parent, args, cache, info) => {
          const id = cache.resolve(info.parentKey, "_id") as string;

          return isLocal(id);
        },
      },
      Query: {
        getMedia(parent, args, cache, info) {
          return { __typename: "Media", _id: args.mediaID };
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
        search(parent, args, cache, info) {
          const { parentKey: entityKey, fieldName } = info;

          const allFields = cache.inspectFields(entityKey);
          const fieldInfos = allFields.filter(
            (info) => info.fieldName === fieldName
          );
          const size = fieldInfos.length;

          if (size === 0) return undefined;

          const searchArg = args.query as string;

          const keyFieldInfos = fieldInfos.filter(
            (info) => (info.arguments?.query as string) === searchArg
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
        _id: variables.mediaID,
        rating: variables.rating,
      }),
      addPlay: (variables, cache) => {
        const mItem = cache.readFragment(
          gql`
            fragment _ on Media {
              _id
              metadata {
                name
                value
              }
            }
          `,
          { _id: variables.mediaID }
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
          _id: variables.mediaID,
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
    exchanges: [
      dedupExchange,
      cache,
      errorExchange({
        onError(err) {
          console.log(err);
          setFetchingUser(false);
          if (err.graphQLErrors[0].extensions.code === "UNAUTHENTICATED")
            setCurrentUser(emptyUser);
        },
      }),
      fetchExchange,
    ],
    requestPolicy: "cache-and-network",
    fetchOptions: {
      credentials: "include",
      headers: {
        authorization: currentUser.token,
      },
    },
  });

  React.useEffect(() => {
    (async () => {
      let token = "";

      if (["ios", "android"].includes(Capacitor.getPlatform())) {
        try {
          const res = await SecureStoragePlugin.get({ key: "sessionID" });
          token = res.value;
        } catch (err) {
          console.log(err);
        }
      }

      try {
        const res = await client
          .query<GetUserInfoData, GetUserInfoVars>(
            getUserInfoQuery,
            undefined,
            token
              ? {
                  fetchOptions: { headers: { authorization: token } },
                }
              : undefined
          )
          .toPromise();

        if (res.data) {
          setCurrentUser(res.data.getUserInfo);
        }

        setFetchingUser(false);
      } catch (err) {
        console.log(err);
      }
    })();
  }, []);

  return (
    <Provider value={client}>
      <UserStateContext.Provider
        value={{ currentUser, fetchingUser, setCurrentUser }}
      >
        {children}
      </UserStateContext.Provider>
    </Provider>
  );
};
