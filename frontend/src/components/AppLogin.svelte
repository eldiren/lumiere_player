<script lang="ts">
  import { loginMutation } from "../graphql";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import LumiereLogo from "../assets/icon/icon.png";
  import { currentUser, signup, forgot } from "./AppStore.svelte";
  import { mutationStore, getContextClient, type OperationResultStore } from "@urql/svelte";
  import type { AuthInput, AuthMutationData, AuthMutationVars } from "../interfaces/user";

  let client = getContextClient();
  let username = $state("");
  let password = $state("");
  let authResult = $state<OperationResultStore<AuthMutationData, AuthMutationVars>>();

  let validationErrors = $state({} as AuthInput);

  $effect(() => {
    if ($authResult && !$authResult.fetching && $authResult.error) {
      let errs: AuthInput = {} as AuthInput;

      console.log($authResult.error);
      $authResult.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
        (e: { property: string; constraints: any }) => {
          errs[e.property as keyof AuthInput] = e.constraints[Object.keys(e.constraints)[0]];
        }
      );
      validationErrors = errs;
    }
  });

  $effect(() => {
    if ($authResult && !$authResult.fetching && $authResult.data) {
      currentUser.set($authResult.data.auth);
      localStorage.setItem("user", JSON.stringify({ ...$authResult.data.auth }));
    }
  });

  const emailregx: RegExp = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

  const handleLoginUser = () => {
    let inputValues: AuthInput = {} as AuthInput;

    emailregx.test(username)
      ? (inputValues["email"] = username)
      : (inputValues["username"] = username);
    inputValues["password"] = password;

    authResult = mutationStore<AuthMutationData, AuthMutationVars>({
      client,
      query: loginMutation,
      variables: { authInput: inputValues }
    });
  };
</script>

<section class="flex h-full flex-col items-center justify-center overflow-hidden">
  <div>
    <img src={LumiereLogo} class="h-full w-[170px]" alt="Lumiere Player Logo" />
  </div>
  <div>
    <FormInput
      error={validationErrors.username ? true : false}
      errorMsg={validationErrors.username}
      label="Username, or Email"
      name="username"
      bind:value={username}
    />
  </div>
  <div>
    <FormInput
      error={validationErrors.password ? true : false}
      errorMsg={validationErrors.password}
      label="Password"
      name="password"
      type="password"
      bind:value={password}
    />
  </div>
  <div class="grid items-center justify-center pt-5">
    <Button.Root
      class="rounded-sm bg-zinc-500 px-4 py-1 text-black hover:bg-zinc-500/85"
      onclick={handleLoginUser}>Log In</Button.Root
    >
  </div>

  <div class="mt-2">
    <Button.Root
      class="rounded-sm px-4 py-1 hover:bg-orange-500/15"
      onclick={() => {
        forgot.set(true);
      }}
    >
      <p class="text-amber-500">Forgot your email or password?</p></Button.Root
    >
  </div>
  <div class="flex flex-row items-center">
    <p class="text-zinc-800 dark:text-zinc-200">Don't have an account?</p>
    <Button.Root
      class="rounded-sm px-4 py-1 hover:bg-zinc-500/15 dark:text-gray-400"
      onclick={() => {
        signup.set(true);
      }}
    >
      <p class="text-zinc-400">Sign up</p>
    </Button.Root>
  </div>
</section>
