<script lang="ts">
  import { fetchingUser, currentUser } from "./AppStore.svelte";
  import { setContextClient } from "@urql/svelte";
  import { emptyUser } from "../interfaces/user";
  import { cacheExchange } from "@urql/exchange-graphcache";
  import { apiUrl } from "./AppStore.svelte";
  import { createClient, mapExchange, fetchExchange } from "@urql/core";

  interface Props {
    children?: import("svelte").Snippet;
  }

  let { children }: Props = $props();
  console.log($apiUrl);
  const client = createClient({
    url: `${$apiUrl}/api/v1/graphql`,
    exchanges: [
      cacheExchange({
        keys: {
          Metadata: () => null,
          Parent: () => null,
          Bookmark: (data) => data.time.toString(),
          Media: () => null
        },
        resolvers: {
          Query: {
            getMedia(_parent, args) {
              return { __typename: "Media", _id: args.mediaID };
            }
          }
        }
      }),
      mapExchange({
        onError(err) {
          fetchingUser.set(false);
          if (err.networkError) {
            const user = JSON.parse(localStorage.getItem("user") as any);
            user ? currentUser.set(user) : currentUser.set(emptyUser);
          } else if (err.graphQLErrors[0].extensions.code === "UNAUTHENTICATED") {
            currentUser.set(emptyUser);
            localStorage.removeItem("user");
          }
        }
      }),
      fetchExchange
    ],
    requestPolicy: "cache-and-network",
    fetchOptions: {
      credentials: "include"
    }
  });

  setContextClient(client);
</script>

{@render children?.()}
