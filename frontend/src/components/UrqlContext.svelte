<script lang="ts">
  import { fetchingUser, currentUser } from "./AppStore";
  import { setContextClient } from "@urql/svelte";
  import { authExchange } from "@urql/exchange-auth";
  import { emptyUser, type GetAuthInput } from "../interfaces/user";
  import { cacheExchange } from "@urql/exchange-graphcache";

  import {
    createClient,
    dedupExchange,
    errorExchange,
    fetchExchange,
    makeOperation,
  } from "urql";

  const client = createClient({
    url: import.meta.env.VITE_APP_API_URL,
    exchanges: [
      dedupExchange,
      cacheExchange({
        keys: {
          Metadata: () => null,
          Parent: () => null,
          Bookmark: (data) => data.time.toString(),
          Media: () => null,
        },
        resolvers: {
          Query: {
            getMedia(_parent, args) {
              return { __typename: "Media", _id: args.mediaID };
            },
          },
        },
      }),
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
        getAuth: async ({ authState }: GetAuthInput) => {
          if (!authState) {
            fetchingUser.set(true);

            const user = JSON.parse(localStorage.getItem("user") as any);
            user ? currentUser.set(user) : currentUser.set(emptyUser);
            fetchingUser.set(false);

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
