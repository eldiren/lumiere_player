<script lang="ts">
  import { loginMutation } from "../graphql";
  import TextField from "@smui/textfield";
  import HelperText from "@smui/textfield/helper-text";
  import Button from "@smui/button";
  import LumiereLogo from "../assets/icon/icon.png";
  import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
  import { Capacitor } from "@capacitor/core";
  import { currentUser, signup, forgot } from "./AppStore";
  import { mutationStore, getContextClient } from "@urql/svelte";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";

  import type {
    AuthInput,
    AuthMutationData,
    AuthMutationVars,
  } from "../interfaces/user";


  let client = getContextClient();
  let username = "";
  let password = "";
  let authResult: OperationResultStore<AuthMutationData, AuthMutationVars>;

  let validationErrors = {} as AuthInput;

  $: if ($authResult && !$authResult.fetching && $authResult.error) {
    let errs: AuthInput = {} as AuthInput;

    console.log($authResult.error);
    $authResult.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
      (e: { property: string; constraints: any }) => {
        errs[e.property as keyof AuthInput] =
          e.constraints[Object.keys(e.constraints)[0]];
      }
    );
    validationErrors = errs;
  }

  $: if ($authResult && !$authResult.fetching && $authResult.data) {
    if (["ios", "android"].includes(Capacitor.getPlatform())) {
      SecureStoragePlugin.set({
        key: "sessionID",
        value: $authResult.data.auth.token,
      }).then((res) => console.log(res));
    }
    currentUser.set($authResult.data.auth);
    localStorage.setItem("user", JSON.stringify({...$authResult.data.auth, token: undefined}));
  }

  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const handleLoginUser = () => {
    let inputValues: AuthInput = {} as AuthInput;

    emailregx.test(username)
      ? (inputValues["email"] = username)
      : (inputValues["username"] = username);
    inputValues["password"] = password;

    authResult = mutationStore<any, AuthMutationData, AuthMutationVars>({
      client,
      query: loginMutation,
      variables: { authInput: inputValues },
    });
  };
</script>

<div class="main">
  <div>
    <img
      src={LumiereLogo}
      style="width: 170px; height: 100%"
      alt="Lumiere Player Logo"
    />
  </div>
  <div>
    <TextField
      invalid={validationErrors.username ? true : false}
      label="Username, or Email"
      name="username"
      bind:value={username}
    >
      <HelperText>{validationErrors.username || ""}</HelperText>
    </TextField>
  </div>
  <div>
    <TextField
      invalid={validationErrors.password ? true : false}
      label="Password"
      name="password"
      type="password"
      bind:value={password}
    >
      <HelperText>{validationErrors.password || ""}</HelperText>
    </TextField>
  </div>
  <div class="btnContainer">
    <Button variant="raised" color="primary" on:click={handleLoginUser}>
      Log In
    </Button>
  </div>

  <div style="margin-top: 10px">
    <Button
      color="secondary"
      on:click={() => {
        forgot.set(true);
      }}
    >
      Forgot your email or password?
    </Button>
  </div>
  <div class="noAccountContainer">
    <p>Don't have an account?</p>
    <Button
      color="primary"
      on:click={() => {
        signup.set(true);
      }}
    >
      Sign up
    </Button>
  </div>
</div>

<style>
  .main {
    display: flex;
    flex-direction: column;
    height: 100%;
    align-items: center;
    overflow: hidden;
    justify-content: center;
  }

  .btnContainer {
    display: grid;
    justify-content: center;
    align-items: center;
    padding-top: 20px;
  }

  .noAccountContainer {
    display: flex;
    flex-direction: row;
    align-items: center;
  }
</style>
