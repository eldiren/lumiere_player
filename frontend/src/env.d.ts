/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_APP_STRIPE_PUBKEY: string
    readonly VITE_APP_API_URL: string
    readonly VITE_APP_MEDIA_URL: string
    // more env variables...
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
