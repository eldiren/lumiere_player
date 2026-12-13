/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "lumiere-player",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "aws",
      providers: {
        aws: {
          region: "us-east-1",
          profile: "production"
        }
      }
    };
  },
  async run() {
    new sst.aws.SvelteKit("LumierePlayer", {
      // Custom domain is optional; without DOMAIN the app is served on the default AWS URL.
      domain: process.env.DOMAIN
        ? {
            name: process.env.DOMAIN,
            dns: false,
            cert: process.env.CERT_ARN
          }
        : undefined,
      transform: {
        server(args) {
          args.url = {
            cors: {
              allowOrigins: ["*"],
              allowMethods: ["GET", "POST", "PUT", "DELETE"],
              allowHeaders: [
                "Authorization",
                "Content-Type",
                "Content-Length",
                "x-client-ip",
                "content-type"
              ],
              allowCredentials: true
            }
          };
        }
      },
      environment: {
        MONGODB: process.env.MONGODB!,
        SECRET_KEY: process.env.SECRET_KEY!,
        S3_ENDPOINT: process.env.S3_ENDPOINT!,
        S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID!,
        S3_ACCESS_SECRET_KEY: process.env.S3_ACCESS_SECRET_KEY!,
        STORAGE_URL: process.env.STORAGE_URL!,
        S3_BUCKET: process.env.S3_BUCKET ?? "media",
        S3_PUBLIC_READ: process.env.S3_PUBLIC_READ ?? "true",
        ORIGIN: process.env.ORIGIN!,
        YOUTUBE_API: process.env.YOUTUBE_API!,
        SMTP_HOST: process.env.SMTP_HOST!,
        SMTP_PORT: process.env.SMTP_PORT!,
        SMTP_USER: process.env.SMTP_USER!,
        SMTP_PASS: process.env.SMTP_PASS!,
        SMTP_SENDER: process.env.SMTP_SENDER!,
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
        BETTER_AUTH_URL: process.env.BETTER_AUTH_URL!,
        COOKIE_LOCATION: process.env.COOKIE_LOCATION!,
        YT_PROXY_URL: process.env.YT_PROXY_URL!,
        CERT_ARN: process.env.CERT_ARN!
      }
    });
  }
});
