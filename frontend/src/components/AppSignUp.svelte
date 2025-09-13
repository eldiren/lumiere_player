<script lang="ts">
  import { registerMutation } from "../graphql";
  import LumiereLogo from "../assets/icon/icon.png";
  import { currentUser, signup } from "./AppStore.svelte";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import { fetchGraphQL } from "../utils/fetchGraphQL";
  import toast from "svelte-french-toast";

  import type {
    RegisterInput,
    RegisterMutationData,
    RegisterMutationVars
  } from "../interfaces/user";

  let formValues: RegisterInput = $state({
    username: "",
    email: "",
    password: "",
    confirmPassword: ""
  });

  let validationErrors = $state({} as RegisterInput & { general: string });

  const signupUserSubmit = () => {
    fetchGraphQL<RegisterMutationData, RegisterMutationVars>(registerMutation, {
      registerInput: formValues
    })
      .then((res) => {
        currentUser.set(res.register);
        localStorage.setItem("user", JSON.stringify({ ...res.register }));
        signup.set(false);
      })
      .catch((err) => {
        validationErrors = JSON.parse(err.message);
      });
  };
</script>

<div class="h-screen overflow-y-scroll">
  <div class="mt-24 flex flex-col items-center justify-center gap-4 p-5">
    <img src={LumiereLogo} class="w-[170px]" alt="Lumiere Player Logo" />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.username}
      errorMsg={validationErrors.username}
      name="username"
      label="Username *"
      bind:value={formValues.username}
    />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.email}
      errorMsg={validationErrors.email}
      name="email"
      label="Email *"
      bind:value={formValues.email}
    />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.password}
      errorMsg={validationErrors.password}
      name="password"
      label="Password *"
      bind:value={formValues.password}
      type="password"
    />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.confirmPassword}
      errorMsg={validationErrors.confirmPassword}
      name="confirmPassword"
      label="Confirm Password *"
      bind:value={formValues.confirmPassword}
      type="password"
    />

    <div class="items-center justify-center pt-5">
      <Button.Root
        class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
        onclick={signupUserSubmit}>Create Account</Button.Root
      >
    </div>
    <div class="mt-2.5 flex flex-row items-center justify-center">
      <p class="text-zinc-800 dark:text-zinc-200">Already got an account?</p>
      <Button.Root
        class="rounded-sm px-4 py-1 hover:bg-zinc-500/15"
        onclick={() => signup.set(false)}
      >
        <p class="text-zinc-400">Login here</p>
      </Button.Root>
    </div>
  </div>
</div>
