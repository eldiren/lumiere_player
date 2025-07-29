# Lumiere Player

Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

## Supported Platforms

Lumiere Player uses Svelte, Capacitor and Electron. It supports Windows, macOS, Linux, iOS, and Android.

## Dependencies

The dependencies are documented in the package.json

## Building and running

You need your MongoDB server url, and SMTP information. The youtube proxy can be any valid proxy on the web or something you setup since in a VPS(Goole, Microsoft, AWS) they IP might be blocked or difficult. The cookies will allow you to get age restricted videos and videos that are private; they can be obtained via EditThisCookie in a Chromium based browser. The required environment variables can be seen in the docker-compose.yml. You can use this command line to get a base64 encryption key for the auth

```bash
openssl rand -base64 32
```

For the dev Docker

```bash
sudo COMPOSE_DOCKER_CLI_BUILD=1 DOCKER_BUILDKIT=1 docker-compose up -d --build lumiere_player_dev
```

You can then console into the docker to do builds

```bash
docker exec -it lumiere_player_dev /bin/bash
```

To build the production API Docker

```bash
sudo COMPOSE_DOCKER_CLI_BUILD=1 DOCKER_BUILDKIT=1 docker-compose up --build -d lumiere_player_api
```

To test just web

```bash
cd frontend
pnpm start
```

To test desktop

```bash
cd frontend
pnpm run start:electron
```

To build final desktop app

```bash
cd frontend
pnpm run make:electron
```

To build final mobile app

```bash
cd frontend
pnpm run build
pnpx cap copy
```

To run use any of the three commands depending on your platform

```bash
pnpx cap open ios
pnpx cap open android
```

### To deploy API to AWS with SST

Create a ~/.aws/credentials file

```bash
nano ~/.aws/credentials
```

Add credentials

```
[production]
aws_access_key_id = the-access-key-id
aws_secret_access_key = the-secret-key
```

In this case we added a profile to the stage production, but you could easily add more for different testing purposes

Use SST to deploy to AWS

```bash
cd api
pnpx sst deploy --stage production
```

Install SST providers if you get an error and the console says the Pulumi SDK has not been installed

```bash
pnpx sst install
```

### To remove AWS resources

```bash
cd api
sst remove --stage production
```
