<script lang="ts">
  import { offlineExchange } from "@urql/exchange-graphcache";
  import { makeDefaultStorage } from "@urql/exchange-graphcache/default-storage";
  import type { Playlist } from "../interfaces/media";
  import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
  import { Capacitor } from "@capacitor/core";
  import { fetchingUser, currentUser, database } from "./AppStore";
  import { setContextClient } from "@urql/svelte";
  import { authExchange } from "@urql/exchange-auth";
  import { emptyUser, type GetAuthInput } from "../interfaces/user";

  import {
    createClient,
    dedupExchange,
    errorExchange,
    fetchExchange,
    gql,
    makeOperation,
    stringifyVariables,
  } from "urql";

  const cache = offlineExchange({
    keys: {
      Metadata: () => null,
      Parent: () => null,
      Bookmark: (data) => data.time.toString(),
      Media: () => null,
    },
    resolvers: {
      Media: {
        local: (_parent, _args, cache, info) => {
          const id = cache.resolve(info.parentKey, "_id") as string;

          return database.isLocal(id);
        },
      },
      Query: {
        getMedia(_parent, args) {
          return { __typename: "Media", _id: args.mediaID };
        },
        getPlaylistMedia(_parent, args, cache, info) {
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
        search(_parent, args, cache, info) {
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
          fetchingUser.set(false);
          if (err.networkError) {
            const user = JSON.parse(localStorage.getItem("user") as any);
            user ? currentUser.set(user) : currentUser.set(emptyUser);
          } else if (
            err.graphQLErrors[0].extensions.code === "UNAUTHENTICATED"
          ) {
            currentUser.set(emptyUser);
            localStorage.removeItem("user");
          }
        },
      }),
      authExchange({
        addAuthToOperation: ({ authState, operation }) => {
          if (!authState || !authState.token) {
            return operation;
          }

          // fetchOptions can be a function (See Client API) but you can simplify this based on usage
          const fetchOptions =
            typeof operation.context.fetchOptions === "function"
              ? operation.context.fetchOptions()
              : operation.context.fetchOptions || {};

          return makeOperation(operation.kind, operation, {
            ...operation.context,
            fetchOptions: {
              ...fetchOptions,
              headers: {
                ...fetchOptions.headers,
                Authorization: authState.token,
              },
            },
          });
        },
        getAuth: async ({ authState, mutate }: GetAuthInput) => {
          if (!authState) {
            let sToken = "";

            fetchingUser.set(true);

            if (["ios", "android"].includes(Capacitor.getPlatform())) {
              const res = await SecureStoragePlugin.get({ key: "sessionID" });
              sToken = res.value;
            }

            const user = JSON.parse(localStorage.getItem("user") as any);
            user ? currentUser.set(user) : currentUser.set(emptyUser);
            fetchingUser.set(false);

            if (sToken) return { token: sToken };

            return null;
          }

          return null;
        },
      }),
      fetchExchange,
    ],
    requestPolicy: "cache-and-network",
    fetchOptions: {
      credentials: "include",
    },
  });

  setContextClient(client);
</script>

<slot />
