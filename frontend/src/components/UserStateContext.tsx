import React, { useContext } from "react";
import { emptyUser, User } from "../interfaces/user";
import {
  ApolloClient,
  InMemoryCache,
  ApolloProvider,
  HttpLink,
  from,
} from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { setContext } from "@apollo/client/link/context";
import { emptyMedia, Media } from "../interfaces/media";

const UserStateContext = React.createContext({} as any);

export function useUserState() {
  return useContext(UserStateContext);
}

export function UserStateProvider({ children }: any) {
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

  const authLink = setContext((_, { headers }) => {
    let user = JSON.parse(localStorage.getItem("user") as any);

    if (user)
      return {
        headers: {
          ...headers,
          authorization: `Bearer ${user.token}`,
        },
      };
  });

  const errorLink = onError(({ graphQLErrors, networkError }) => {
    if (graphQLErrors) {
      for (let err of graphQLErrors) {
        if (err.extensions) {
          switch (err.extensions.code) {
            case "UNAUTHENTICATED":
              setCurrentUser(emptyUser);
          }
        }
      }
    }

    if (networkError) {
      console.log(`[Network error]: ${networkError}`);

      if (typeof window !== "undefined" && !window.navigator.onLine) {
        console.log("No internet connection");
      }
    }
  });

  const client = new ApolloClient({
    cache: new InMemoryCache({
      typePolicies: {
        Media: {
          fields: {
            bookmarks: {
              merge(_existing = [], incoming) {
                return incoming;
              },
            },
            parents: {
              merge(_existing = [], incoming) {
                return incoming;
              },
            },
          },
        },
        Query: {
          fields: {
            getPlaylistMedia: {
              keyArgs: ["playlist"],
              merge(existing = [], incoming: Media[]) {
                return [...existing, ...incoming];
              },
            },
          },
        },
      },
    }),
    link: from([
      errorLink,
      authLink,
      new HttpLink({ uri: import.meta.env.VITE_APP_API_URL }),
    ]),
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
    <ApolloProvider client={client}>
      <UserStateContext.Provider
        value={{ currentUser, loggedIn, setCurrentUser }}
      >
        {children}
      </UserStateContext.Provider>
    </ApolloProvider>
  );
};
