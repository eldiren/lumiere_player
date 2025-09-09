<script lang="ts">
  import { registerMutation } from "../graphql";
  import LumiereLogo from "../assets/icon/icon.png";
  import { currentUser, signup } from "./AppStore.svelte";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import { getContextClient, mutationStore, type OperationResultStore } from "@urql/svelte";

  import type {
    RegisterInput,
    RegisterMutationData,
    RegisterMutationVars
  } from "../interfaces/user";

  const client = getContextClient();
  let formValues: RegisterInput = $state({
    username: "",
    email: "",
    password: "",
    confirmPassword: ""
  });
  let validationErrors = $state({} as RegisterInput);
  let registerResult = $state<OperationResultStore<RegisterMutationData, RegisterMutationVars>>();

  const signupUserSubmit = () => {
    registerResult = mutationStore<RegisterMutationData, RegisterMutationVars>({
      client,
      query: registerMutation,
      variables: { registerInput: formValues }
    });
  };

  $effect(() => {
    if ($registerResult && !$registerResult.fetching && $registerResult.data) {
      currentUser.set($registerResult.data.register);
      localStorage.setItem("user", JSON.stringify({ ...$registerResult.data.register }));
      signup.set(false);
    }
  });

  $effect(() => {
    if ($registerResult && !$registerResult.fetching && $registerResult.error) {
      let errs: RegisterInput = {} as RegisterInput;

      $registerResult.error.graphQLErrors[0].extensions.exception.validationErrors.forEach(
        (e: { property: string; constraints: any }) => {
          errs[e.property as keyof RegisterInput] = e.constraints[Object.keys(e.constraints)[0]];
        }
      );

      validationErrors = errs;
    }
  });
</script>

<div class="h-screen overflow-y-scroll">
  <div class="mt-24 flex flex-col items-center justify-center p-5">
    <div>
      <img src={LumiereLogo} class="h-full w-[170px]" alt="Lumiere Player Logo" />
    </div>
    <FormInput
      error={validationErrors.username ? true : false}
      errorMsg={validationErrors.username}
      name="username"
      label="Username"
      bind:value={formValues.username}
    />

    <FormInput
      error={validationErrors.email ? true : false}
      errorMsg={validationErrors.email}
      name="email"
      label="Email"
      bind:value={formValues.email}
    />

    <FormInput
      error={validationErrors.password ? true : false}
      errorMsg={validationErrors.password}
      name="password"
      label="Password"
      bind:value={formValues.password}
      type="password"
    />
    <FormInput
      error={validationErrors.confirmPassword ? true : false}
      errorMsg={validationErrors.confirmPassword}
      name="confirmPassword"
      label="Confirm Password"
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
