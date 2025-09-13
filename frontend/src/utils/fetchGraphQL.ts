import axios, { AxiosError, type AxiosResponse } from "axios";
import { get } from "svelte/store";
import { apiUrl, currentUser, fetchingUser } from "../components/AppStore.svelte";
import { print, type DocumentNode } from "graphql";
import { emptyUser } from "../interfaces/user";

export const fetchGraphQL = async <TData, TVars>(
  query: DocumentNode,
  variables?: TVars
): Promise<TData> => {
  const dataUrl = get(apiUrl);
  const api = axios.create({
    baseURL: `${dataUrl}/api/v1/graphql`,
    withCredentials: true
  });

  let res:
    | AxiosResponse<
        {
          data: TData;
          errors?: any[];
        },
        any
      >
    | undefined;

  try {
    res = await api.post<{ data: TData; errors?: any[] }>("", {
      query: print(query),
      variables
    });
  } catch (err) {
    if (err instanceof AxiosError && err.message === "Network Error") {
      const user = JSON.parse(localStorage.getItem("user") as any);
      user ? currentUser.set(user) : currentUser.set(emptyUser);

      throw new Error(JSON.stringify({ general: "Offline or network error" }, null, 2));
    }
  }

  if (!res) throw new Error(JSON.stringify({ general: "Unknown" }, null, 2));

  if (res.data.errors) {
    if (res.data.errors[0].extensions?.code === "UNAUTHENTICATED") {
      currentUser.set(emptyUser);
      localStorage.removeItem("user");

      throw new Error(JSON.stringify({ general: "Unauthenticated" }, null, 2));
    }

    if (res.data.errors[0].extensions?.validationErrors) {
      throw new Error(
        JSON.stringify(
          res.data.errors[0].extensions?.validationErrors?.reduce(
            (acc: { [x: string]: string }, v: { path: string; message: string }) => {
              acc[v.path] = v.message;
              return acc;
            },
            {}
          ),
          null,
          2
        )
      );
    } else {
      throw new Error(JSON.stringify({ general: res.data.errors[0].message }, null, 2));
    }
  }

  return res.data.data;
};
