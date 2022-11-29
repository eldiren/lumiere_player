import React from "react";
import ReactDOM from "react-dom";
import App from "./App";

import { ThemeProvider, createTheme } from "@mui/material/styles";
import { grey, orange } from "@mui/material/colors";
import { AppStateProvider } from "./components/AppStateContext";
import { AppPlaylistProvider } from "./components/AppPlaylistContext";
import { UserStateProvider } from "./components/UserStateContext";
import { BrowserRouter } from "react-router-dom";
import { DatabaseStateProvider } from "./components/DatabaseStateContext";

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: grey,
    secondary: orange,
  },
  components: {
    MuiTextField: {
      defaultProps: {
        variant: "standard",
      },
    },
  },
});

ReactDOM.render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <DatabaseStateProvider>
        <BrowserRouter>
            <UserStateProvider>
              <AppPlaylistProvider>
                <AppStateProvider>
                  <App />
                </AppStateProvider>
              </AppPlaylistProvider>
            </UserStateProvider>
        </BrowserRouter>
      </DatabaseStateProvider>
    </ThemeProvider>
  </React.StrictMode>,
  document.getElementById("root")
);
