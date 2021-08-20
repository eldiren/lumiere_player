Lumiere Player
===========================

Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

Supported Platforms
-------------------

Lumiere Player uses Ionic and React, and supports Windows, macOS, and Linux.

Dependencies
------------

The dependencies are documented in the package.json

Building and running
------------

```
sudo docker-compose up -d --build lumiere_player_dev
```

You can then console into the docker to do builds

```
docker exec -it lumiere_player_dev /bin/bash
```

To test just web

```
npm start
```
or to run against production api
```
npm run start:prod
```


To build final app

```
npm run build
npx cap copy
```

To run use any of the three commands depending on your platform
```
npx cap open @capacitor-community/electron
npx cap open ios
npx cap open android
```

For the server config serverless and deploy

```
sls config credentials --provider aws --key yourkey --secret yoursecret
sls deploy
```

To do server testing offline

```
sls offline start --httpPort 3001
```
