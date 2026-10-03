<script lang="ts">
  import { loginMutation } from "$lib/client/graphql";
  import { FormInput } from "$lib/components/lumiere-ui";
  import { Button } from "bits-ui";
  import LumiereLogo from "$lib/assets/logo.png";
  import { goto } from "$app/navigation";
  import { currentUser, forgot, openPreferences } from "$lib/stores/app.svelte";
  import { writeStorage } from "$lib/client/storage";
  import type { AuthInput, AuthMutationData, AuthMutationVars } from "$lib/interfaces/user";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";
  import toast from "svelte-french-toast";

  let username = $state("");
  let password = $state("");
  let validationErrors = $state({} as AuthInput & { general: string });

  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const handleLoginUser = () => {
    let inputValues: AuthInput = {} as AuthInput;

    emailregx.test(username)
      ? (inputValues["email"] = username)
      : (inputValues["username"] = username);
    inputValues["password"] = password;

    fetchGraphQL<AuthMutationData, AuthMutationVars>(loginMutation, { authInput: inputValues })
      .then((res) => {
        currentUser.set(res.auth);
        writeStorage("user", { ...res.auth });
        goto("/", { replaceState: true });
      })
      .catch((err) => {
        validationErrors = JSON.parse(err.message);
        validationErrors["general"] && toast.error(validationErrors["general"]);
      });
  };
</script>

<svelte:head>
  <title>Log In · Lumiere Player</title>
</svelte:head>

<section class="h-full overflow-hidden pt-safe">
  <Button.Root
    class="m-4 ml-auto flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
    onclick={() => openPreferences.set(true)}>
    <i class="material-icons text-zinc-800 dark:text-zinc-200">settings</i>
  </Button.Root>
  <div class="flex h-full flex-col items-center justify-center gap-4 overflow-hidden">
    <img src={LumiereLogo} class="w-42.5" alt="Lumiere Player Logo" />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.username}
      errorMsg={validationErrors.username}
      label="Username, or Email"
      name="username"
      bind:value={username} />
    <FormInput
      class="w-8/10 max-w-52"
      error={!!validationErrors.password}
      errorMsg={validationErrors.password}
      label="Password"
      name="password"
      type="password"
      bind:value={password} />
    <div class="grid items-center justify-center pt-5">
      <Button.Root
        class="rounded-sm bg-zinc-500 px-4 py-1 text-black hover:bg-zinc-500/85"
        onclick={handleLoginUser}>Log In</Button.Root>
    </div>
    <div class="mt-2">
      <Button.Root
        class="rounded-sm px-4 py-1 hover:bg-orange-500/15"
        onclick={() => {
          forgot.set(true);
        }}>
        <p class="text-amber-500">Forgot your email or password?</p></Button.Root>
    </div>
    <div class="flex flex-row items-center">
      <p class="text-zinc-800 dark:text-zinc-200">Don't have an account?</p>
      <a class="rounded-sm px-4 py-1 hover:bg-zinc-500/15 dark:text-gray-400" href="/signup">
        <p class="text-zinc-400">Sign up</p>
      </a>
    </div>
  </div>
</section>
