export {};

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      MONGODB: string;
      SECRET_KEY: string;
      ELASTIC_URL: string;
      ELASTIC_PASSWORD: string;
      S3_ENDPOINT: string;
      S3_ACCESS_KEY_ID: string;
      S3_ACCESS_SECRET_KEY: string;
      ORIGIN: string;
      LAMBDA: string;
    }
  }
}
