import React from "react";
import ReactDOM from "react-dom";
import App from "./App";
import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
import reportWebVitals from "./reportWebVitals";
import { AppConfig } from "./environments/environment";

import {
  ApolloClient,
  InMemoryCache,
  ApolloProvider,
  HttpLink,
  from,
} from "@apollo/client";
import { onError } from "@apollo/client/link/error";

import { ThemeProvider, createMuiTheme } from "@material-ui/core";
import { grey, orange, purple } from "@material-ui/core/colors";
import { Media } from "./interfaces/media";

const errorLink = onError(({ graphQLErrors, networkError }) => {
  if (graphQLErrors) {
    graphQLErrors.map(({ message, locations, path }) => {
      console.log(`Graphql error ${message}`);
    });
  }
});

const link = from([errorLink, new HttpLink({ uri: AppConfig.apiUrl })]);

const client = new ApolloClient({
  cache: new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          getMedia: {
            keyArgs: false,
            merge(existing = [], incoming: Media[]) {
              return [...existing, ...incoming];
            },
          },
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
  link: link,
});

const theme = createMuiTheme({
  palette: {
    type: "dark",
    primary: grey,
    secondary: orange,
  },
});

ReactDOM.render(
  <React.StrictMode>
    <ApolloProvider client={client}>
      <ThemeProvider theme={theme}>
        <App />
      </ThemeProvider>
    </ApolloProvider>
  </React.StrictMode>,
  document.getElementById("root")
);

// If you want your app to work offline and load faster, you can change
// unregister() to register() below. Note this comes with some pitfalls.
// Learn more about service workers: https://cra.link/PWA
serviceWorkerRegistration.unregister();

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
