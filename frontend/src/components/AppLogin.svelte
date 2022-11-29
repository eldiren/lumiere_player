import React from "react";
import { useMutation, useQuery } from "urql";
import { loginMutation } from "../graphql";
import { TextField, Button, styled } from "@mui/material";
import { useUserState } from "./UserStateContext";
import { Link } from "react-router-dom";
import LumiereLogo from "../assets/icon/icon.png";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { Capacitor } from "@capacitor/core";

import {
  AuthInput,
  AuthMutationData,
  AuthMutationVars,
} from "../interfaces/user";


const Main = styled("div")(() => ({
  display: "flex",
  flexDirection: "column",
  height: "100%",
  alignItems: "center",
  marginTop: "150px",
  padding: "20px",
  overflow: "hidden",
}));

const BtnContainer = styled("div")(() => ({
  display: "grid",
  justifyContent: "center",
  alignItems: "center",
  paddingTop: "20px",
}));

const NoAccountContainer = styled("div")(() => ({
  display: "flex",
  flexDirection: "row",
  alignContent: "center",
}));

const Login: React.FC = () => {
  const { setCurrentUser } = useUserState();

  const [formValues, setFormValues] = React.useState({
    username: "",
    password: "",
  });

  const [inputValues, setInputValues] = React.useState<AuthInput>({
    password: "",
  });

  const [validationErrors, setValidationErrors] = React.useState<AuthInput>(
    {} as AuthInput
  );

  const [, authUser] = useMutation<AuthMutationData, AuthMutationVars>(
    loginMutation
  );

  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const formInputChange = (e: any) => {
    const { name, value } = e.target;
    setFormValues({
      ...formValues,
      [name]: value,
    });
  };

  const handleLoginUser = () => {
    if (emailregx.test(formValues.username)) {
      setInputValues({
        password: formValues.password,
        email: formValues.username,
      });
    } else {
      setInputValues({
        password: formValues.password,
        username: formValues.username,
      });
    }

    authUser({ authInput: inputValues }).then((res) => {
      if (res.error) {
        let errs: AuthInput = {} as AuthInput;

        res.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
          (e: { property: string; constraints: any }) => {
            errs[e.property as keyof AuthInput] =
              e.constraints[Object.keys(e.constraints)[0]];
          }
        );

        setValidationErrors(errs);
      } else {
        if (res.data) {
          if (["ios", "android"].includes(Capacitor.getPlatform())) {
            SecureStoragePlugin.set({
              key: "sessionID",
              value: res.data.auth.token,
            }).then((res) => console.log(res));
          }

          setCurrentUser(res.data.auth);
        }
      }
    });
  };

  return (
    <Main>
      <div>
        <img
          src={LumiereLogo}
          style={{ width: "170px", height: "100%" }}
          alt="Lumiere Player Logo"
        />
      </div>
      <div>
        <TextField
          autoFocus
          fullWidth
          error={validationErrors.username ? true : false}
          label="Username, or Email"
          helperText={validationErrors.username}
          name="username"
          value={formValues.username}
          onChange={formInputChange}
        />
      </div>
      <div>
        <TextField
          error={validationErrors.password ? true : false}
          fullWidth
          label="Password"
          helperText={validationErrors.password}
          name="password"
          type="password"
          value={formValues.password}
          onChange={formInputChange}
        />
      </div>
      <BtnContainer>
        <Button variant="contained" color="primary" onClick={handleLoginUser}>
          Log In
        </Button>
      </BtnContainer>

      <div style={{ marginTop: "10px" }}>
        <Button color="secondary" component={Link} to="forgot">
          Forgot your email or password?
        </Button>
      </div>
      <NoAccountContainer>
        <p>Don't have an account?</p>
        <Button color="primary" component={Link} to="/sign-up">
          Sign up
        </Button>
      </NoAccountContainer>
    </Main>
  );
};

export default Login;
