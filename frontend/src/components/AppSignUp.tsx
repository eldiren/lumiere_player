import React from "react";
import { useHistory } from "react-router";
import { Link } from "react-router-dom";
import { useMutation } from "urql";
import { registerMutation } from "../graphql";
import { Button, styled, TextField, Typography } from "@mui/material";
import { useUserState } from "./UserStateContext";
import LumiereLogo from "../assets/icon/icon.png";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { Capacitor } from "@capacitor/core";

import {
  RegisterInput,
  RegisterMutationData,
  RegisterMutationVars,
} from "../interfaces/user";


const Main = styled("div")(() => ({
  height: "100vh",
  overflowY: "scroll",
}));

const SignupContent = styled("div")(() => ({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  marginTop: "100px",
  padding: "20px",
}));

const Account = styled("div")(() => ({
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  marginTop: "10px",
}));

const CreateAccount = styled("div")(() => ({
  alignItems: "center",
  justifyContent: "center",
}));

const SignUp: React.FC = () => {
  const { setCurrentUser } = useUserState();

  const history = useHistory();
  const [, registerUser] = useMutation<
    RegisterMutationData,
    RegisterMutationVars
  >(registerMutation);

  const [formValues, setFormValues] = React.useState<RegisterInput>(
    {} as RegisterInput
  );

  const [validationErrors, setValidationErrors] = React.useState<RegisterInput>(
    {} as RegisterInput
  );

  const handleInputChange = (e: any) => {
    const { name, value } = e.target;
    setFormValues({
      ...formValues,
      [name]: value,
    });
  };

  const signupUserSubmit = () => {
    registerUser({ registerInput: formValues }).then((res) => {
      if (res.error) {
        let errs: RegisterInput = {} as RegisterInput;

        res.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
          (e: { property: string; constraints: any }) => {
            errs[e.property as keyof RegisterInput] =
              e.constraints[Object.keys(e.constraints)[0]];
          }
        );

        setValidationErrors(errs);
      } else {
        if (res.data) {
          if (["ios", "android"].includes(Capacitor.getPlatform())) {
            SecureStoragePlugin.set({
              key: "sessionID",
              value: res.data.register.token,
            }).then((res) => console.log(res));
          }

          setCurrentUser(res.data.register);
        }
        history.push("/");
      }
    });
  };

  return (
    <Main>
      <SignupContent>
        <div>
          <img
            src={LumiereLogo}
            style={{ width: "170px", height: "100%" }}
            alt="Lumiere Player Logo"
          />
        </div>
        <TextField
          error={validationErrors.username ? true : false}
          fullWidth
          name="username"
          label="Username"
          helperText={validationErrors.username}
          value={formValues.username}
          onChange={handleInputChange}
        />
        <TextField
          error={validationErrors.email ? true : false}
          fullWidth
          name="email"
          label="Email"
          helperText={validationErrors.email}
          value={formValues.email}
          onChange={handleInputChange}
        />
        <TextField
          error={validationErrors.password ? true : false}
          fullWidth
          name="password"
          label="Password"
          helperText={validationErrors.password}
          value={formValues.password}
          type="password"
          onChange={handleInputChange}
        />
        <TextField
          error={validationErrors.confirmPassword ? true : false}
          fullWidth
          name="confirmPassword"
          label="Confirm Password"
          helperText={validationErrors.confirmPassword}
          value={formValues.confirmPassword}
          type="password"
          onChange={handleInputChange}
        />
        <CreateAccount>
          <Button
            variant="contained"
            color="primary"
            onClick={signupUserSubmit}
          >
            Create Account
          </Button>
        </CreateAccount>
        <Account>
          <Typography>Already got an account?</Typography>
          <Button color="primary" component={Link} to="/">
            <Typography>Login here</Typography>
          </Button>
        </Account>
      </SignupContent>
    </Main>
  );
};

export default SignUp;
