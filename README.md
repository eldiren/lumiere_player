Lumiere Player
===========================

Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

Supported Platforms
-------------------

Lumiere player uses Electron and the web, and supports Windows, macOS, and Linux.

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

To test

```
export DISPLAY=localip:0
npm start
```

To test just web

```
npm run ng:serve
```


To build final app for Windows
```
electron-packager . --platform=win32
```

To build final app for macOS
```
electron-packager . --platform=darwin
```