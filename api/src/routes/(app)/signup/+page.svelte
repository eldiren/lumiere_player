<script lang="ts">
  import { registerMutation } from "$lib/client/graphql";
  import LumiereLogo from "$lib/assets/logo.png";
  import { goto } from "$app/navigation";
  import { currentUser } from "$lib/stores/app.svelte";
  import { writeStorage } from "$lib/client/storage";
  import { FormInput } from "$lib/components/lumiere-ui";
  import { Button } from "bits-ui";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";

  import type {
    RegisterInput,
    RegisterMutationData,
    RegisterMutationVars
  } from "$lib/interfaces/user";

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
        writeStorage("user", { ...res.register });
        goto("/", { replaceState: true });
      })
      .catch((err) => {
        validationErrors = JSON.parse(err.message);
      });
  };
</script>

<svelte:head>
  <title>Sign Up · Lumiere Player</title>
</svelte:head>

<div class="h-screen overflow-y-scroll pt-safe">
  <div class="mt-24 flex flex-col items-center justify-center gap-4 p-5">
    <img src={LumiereLogo} class="w-[170px]" alt="Lumiere Player Logo" />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.username}
      errorMsg={validationErrors.username}
      name="username"
      label="Username *"
      bind:value={formValues.username} />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.email}
      errorMsg={validationErrors.email}
      name="email"
      label="Email *"
      bind:value={formValues.email} />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.password}
      errorMsg={validationErrors.password}
      name="password"
      label="Password *"
      bind:value={formValues.password}
      type="password" />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.confirmPassword}
      errorMsg={validationErrors.confirmPassword}
      name="confirmPassword"
      label="Confirm Password *"
      bind:value={formValues.confirmPassword}
      type="password" />

    <div class="items-center justify-center pt-5">
      <Button.Root
        class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
        onclick={signupUserSubmit}>Create Account</Button.Root>
    </div>
    <div class="mt-2.5 flex flex-row items-center justify-center">
      <p class="text-zinc-800 dark:text-zinc-200">Already got an account?</p>
      <a class="rounded-sm px-4 py-1 hover:bg-zinc-500/15" href="/login">
        <p class="text-zinc-400">Login here</p>
      </a>
    </div>
  </div>
</div>
