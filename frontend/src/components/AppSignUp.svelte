<script lang="ts">
  import { getContextClient, mutationStore } from "@urql/svelte";
  import { registerMutation } from "../graphql";
  import LumiereLogo from "../assets/icon/icon.png";
  import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
  import { Capacitor } from "@capacitor/core";
  import { currentUser, signup } from "./AppStore";
  import TextField from "@smui/textfield";
  import HelperText from "@smui/textfield/helper-text";
  import Button from "@smui/button";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";

  import type {
    RegisterInput,
    RegisterMutationData,
    RegisterMutationVars,
  } from "../interfaces/user";

  const client = getContextClient();
  let formValues: RegisterInput = {
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
  };
  let validationErrors = {} as RegisterInput;
  let registerResult: OperationResultStore<RegisterMutationData>;

  const signupUserSubmit = () => {
    registerResult = mutationStore<
      any,
      RegisterMutationData,
      RegisterMutationVars
    >({
      client,
      query: registerMutation,
      variables: { registerInput: formValues },
    });
  };

  $: if ($registerResult && !$registerResult.fetching && $registerResult.data) {
    if (["ios", "android"].includes(Capacitor.getPlatform())) {
      SecureStoragePlugin.set({
        key: "sessionID",
        value: $registerResult.data.register.token,
      }).then((res) => console.log(res));
    }

    currentUser.set($registerResult.data.register);
    localStorage.setItem("user", JSON.stringify({...$registerResult.data.register, token: undefined}));
  }

  $: if (
    $registerResult &&
    !$registerResult.fetching &&
    $registerResult.error
  ) {
    let errs: RegisterInput = {} as RegisterInput;

    $registerResult.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
      (e: { property: string; constraints: any }) => {
        errs[e.property as keyof RegisterInput] =
          e.constraints[Object.keys(e.constraints)[0]];
      }
    );

    validationErrors = errs;
  }
</script>

<div class="main">
  <div class="signupContent">
    <div>
      <img
        src={LumiereLogo}
        style="width: 170px; height: 100%"
        alt="Lumiere Player Logo"
      />
    </div>
    <TextField
      invalid={validationErrors.username ? true : false}
      name="username"
      label="Username"
      bind:value={formValues.username}
    >
      <HelperText>{validationErrors.username || ""}</HelperText>
    </TextField>
    <TextField
      invalid={validationErrors.email ? true : false}
      name="email"
      label="Email"
      bind:value={formValues.email}
    >
      <HelperText>
        {validationErrors.email || ""}
      </HelperText>
    </TextField>
    <TextField
      invalid={validationErrors.password ? true : false}
      name="password"
      label="Password"
      bind:value={formValues.password}
      type="password"
    >
      <HelperText>={validationErrors.password || ""}</HelperText>
    </TextField>
    <TextField
      invalid={validationErrors.confirmPassword ? true : false}
      name="confirmPassword"
      label="Confirm Password"
      bind:value={formValues.confirmPassword}
      type="password"
    >
      <HelperText>{validationErrors.confirmPassword || ""}</HelperText>
    </TextField>
    <div class="createAccount">
      <Button variant="raised" color="primary" on:click={signupUserSubmit}>
        Create Account
      </Button>
    </div>
    <div class="account">
      <p>Already got an account?</p>
      <Button color="primary" on:click={() => signup.set(false)}>
        <p>Login here</p>
      </Button>
    </div>
  </div>
</div>

<style>
  .main {
    height: 100vh;
    overflow-y: scroll;
  }

  .signupContent {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    margin-top: 100px;
    padding: 20px;
  }

  .account {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    margin-top: 10px;
  }

  .createAccount {
    padding-top: 20px;
    align-items: center;
    justify-content: center;
  }
</style>
