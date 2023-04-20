<script lang="ts">
  import { fetchingUser, currentUser } from "./AppStore";
  import { setContextClient } from "@urql/svelte";
  import { emptyUser } from "../interfaces/user";
  import { cacheExchange } from "@urql/exchange-graphcache";

  import {
    createClient,
    dedupExchange,
    mapExchange,
    fetchExchange,
  } from "@urql/core";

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
      mapExchange({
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
