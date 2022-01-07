import React from "react";
import ReactDOM from "react-dom";
import App from "./App";
import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
import reportWebVitals from "./reportWebVitals";

import { Theme, ThemeProvider, createTheme } from "@mui/material/styles";
import { grey, orange } from "@mui/material/colors";
import { AppStateProvider } from "./components/AppStateContext";
import { AppPlaylistProvider } from "./components/AppPlaylistContext";
import { UserStateProvider } from "./components/UserStateContext";

declare module "@mui/styles/defaultTheme" {
  interface DefaultTheme extends Theme {}
}

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: grey,
    secondary: orange,
  },
  components: {
    MuiTextField: {
      defaultProps: {
        variant: 'standard',
      },
    },
  },
});

ReactDOM.render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <UserStateProvider>
        <AppPlaylistProvider>
          <AppStateProvider>
            <App />
          </AppStateProvider>
        </AppPlaylistProvider>
      </UserStateProvider>
    </ThemeProvider>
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
