import React from "react";
import AppMediaEditDialog from "./components/AppMediaEditDialog";
import { collections, openInfo } from "./utils/state";
import AppMain from "./components/AppMain";
import AppLogin from "./components/AppLogin";
import { Redirect, Route, Switch } from "react-router-dom";
import { useUserState } from "./components/UserStateContext";
import { CircularProgress, Paper } from "@mui/material";
import AppSignUp from "./components/AppSignUp";

const App: React.FC = () => {
  const { currentUser, fetchingUser } = useUserState();

  return (
    <Paper style={{ height: "100vh", overflow: "hidden" }}>
      <AppMediaEditDialog
        collections={collections.value}
        open={openInfo.value}
        close={() => openInfo.value = false}
      />
      {fetchingUser ? (
        <div
          style={{
            display: "flex",
            marginTop: "50%",
            justifyContent: "center",
            justifyItems: "center",
          }}
        >
          <CircularProgress />
        </div>
      ) : (
        <Switch>
          <Route exact path="/">
            {!currentUser._id ? <AppLogin /> : <AppMain />}
          </Route>
          <Route exact path="/sign-up">
            {!currentUser._id ? <AppSignUp /> : <Redirect to="/" />}
          </Route>
        </Switch>
      )}
    </Paper>
  );
};

export default App;
