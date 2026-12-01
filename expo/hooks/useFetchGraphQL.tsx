import { MMKV, useMMKVString, useMMKVObject, useMMKVBoolean } from "react-native-mmkv";
import { print, type DocumentNode } from "graphql";
import axios, { AxiosError, AxiosResponse } from "axios";

const RCTNetworking = require("react-native/Libraries/Network/RCTNetworking").default;
const storage = new MMKV({ id: "player-preferences" });

export const useFetchGraphQL = () => {
  const [apiUrl, setApiUrl] = useMMKVString("apiUrl", storage);
  const [cookie, setCookie] = useMMKVObject<{ data: string[] }>("cookie", storage);
  const [listenBrainzToken, setListenBrainzToken] = useMMKVString("listenBrainzToken", storage);
  // Whether search results include media flagged `adult: true` in its metadata.
  const [showAdultContent, setShowAdultContent] = useMMKVBoolean("showAdultContent", storage);

  const api = axios.create({
    baseURL: `${apiUrl}/api/v1/graphql`,
    withCredentials: true
  });

  api.interceptors.response.use(
    async (response) => {
      const setCookieHeader = response.headers["set-cookie"] || response.headers["Set-Cookie"];
      if (setCookieHeader?.[0]) {
        const parts: string[] = setCookieHeader[0].split(";").map((part: string) => part.trim());

        setCookie({ data: parts });
      }

      return response;
    },
    (error) => {
      return Promise.reject(error);
    }
  );

  api.interceptors.request.use(async (config) => {
    RCTNetworking.clearCookies(() => {});
    if (cookie) config.headers.Cookie = cookie.data[0];

    return config;
  });

  return {
    apiUrl,
    setApiUrl,
    listenBrainzToken,
    setListenBrainzToken,
    showAdultContent: showAdultContent ?? false,
    setShowAdultContent,
    fetchGraphQL: async <TData, TVars>(query: DocumentNode, variables?: TVars): Promise<TData> => {
      if (!apiUrl) throw new Error(JSON.stringify({ general: "API URL not set" }, null, 2));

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
        res = await api.post<{ data: TData; errors?: any[] }>(
          "",
          {
            query: print(query),
            variables
          },
          {
            withCredentials: true,
            headers: {
              "Content-Type": "application/json"
            }
          }
        );
      } catch (err) {
        if (err instanceof AxiosError && err.message === "Network Error")
          throw new Error(JSON.stringify({ general: "Offline or network error" }, null, 2));

        // GraphQL Yoga answers malformed requests (e.g. a missing required variable) with HTTP 400
        // and a normal `{ errors }` body. Hand that body to the shared error handling below so it
        // reports the server's message (and treats UNAUTHENTICATED the same as on a 200).
        if (err instanceof AxiosError && err.response?.data?.errors?.length) {
          res = err.response;
        } else {
          const status = err instanceof AxiosError ? err.response?.status : undefined;
          const message = err instanceof Error ? err.message : String(err);
          throw new Error(
            JSON.stringify(
              { general: status ? `Request failed (HTTP ${status}): ${message}` : message },
              null,
              2
            )
          );
        }
      }

      if (!res) throw new Error(JSON.stringify({ general: "No response from server" }, null, 2));

      if (res.data.errors) {
        if (res.data.errors[0].extensions?.code === "UNAUTHENTICATED") {
          storage.delete("user");
          storage.delete("cookie");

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
    }
  };
};
