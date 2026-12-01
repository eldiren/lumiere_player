import { MMKV, useMMKVObject } from "react-native-mmkv";
import { useFetchGraphQL } from "./useFetchGraphQL";
import { useState } from "react";
import { loginMutation, logoutMutation, registerMutation } from "@/gql";

import {
  AuthInput,
  AuthMutationData,
  AuthMutationVars,
  RegisterInput,
  RegisterMutationData,
  RegisterMutationVars,
  UserType
} from "@/interfaces/types";

const storage = new MMKV({ id: "player-preferences" });

export const useAuthStore = () => {
  const { fetchGraphQL } = useFetchGraphQL();
  const [user, setUser] = useMMKVObject<UserType>("user", storage);
  const [loading, setLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  return {
    user,
    setUser,
    loading,
    dataError,
    signIn: async (authInput: AuthInput) => {
      setLoading(true);
      try {
        let res = await fetchGraphQL<AuthMutationData, AuthMutationVars>(loginMutation, {
          authInput
        });

        setUser(res.auth);
        setLoading(false);
      } catch (err) {
        setLoading(false);
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
    signUp: async (registerInput: RegisterInput) => {
      try {
        let res = await fetchGraphQL<RegisterMutationData, RegisterMutationVars>(registerMutation, {
          registerInput
        });

        setUser(res.register);
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    },
    logout: async () => {
      try {
        await fetchGraphQL(logoutMutation);
      } catch (err) {
        // Best effort: even if the server call fails (offline / expired
        // session) we still clear local auth below so the user is logged out.
        console.error("Error logging out:", err);
      }

      // Deleting (not writing "") avoids leaving an invalid value that
      // useMMKVObject would try to JSON.parse and crash on. Removing "user"
      // flips the navigation guard back to the auth stack. The local LokiJS
      // store is cleared by the logged-out effect in the root layout.
      storage.delete("user");
      storage.delete("cookie");
    }
  };
};
