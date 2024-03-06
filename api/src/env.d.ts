export {};

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      MONGODB: string;
      SECRET_KEY: string;
      MEILISEARCH_HOST: string;
      MEILISEARCH_API_KEY: string;
      S3_ENDPOINT: string;
      S3_ACCESS_KEY_ID: string;
      S3_ACCESS_SECRET_KEY: string;
      ORIGIN: string;
      LAMBDA: string;
    }
  }
}
