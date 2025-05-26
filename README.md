# Lumiere Player

Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

## Supported Platforms

Lumiere Player uses Svelte, Apollo via Express, Capacitor and Electron. It supports Windows, macOS, Linux, iOS, and Android.

## Dependencies

The dependencies are documented in the package.json

## Building and running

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

or to run against production api

```bash
cd frontend
pnpm run start:prod
```

To build final app

```bash
cd frontend
pnpm run build
npx cap copy
```

To run use any of the three commands depending on your platform

```bash
npx cap open @capacitor-community/electron
npx cap open ios
npx cap open android
```

For the server config serverless and deploy
```
cd api
sls config credentials --provider aws --key yourkey --secret yoursecret
sls deploy
```


To do server testing offline via Serverless
```
cd api
npm run backend
```

or via Serverless
```
cd api
sls offline start --httpPort 3001
```
