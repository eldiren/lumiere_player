FROM ubuntu:bionic as dev

RUN mkdir /mnt/dev

RUN apt update &&\
apt install -y curl &&\
curl -sL https://deb.nodesource.com/setup_16.x | bash - &&\
apt install -y nodejs git

RUN npm i electron --unsafe-perm=true --allow-root -g &&\
npm i electron-packager -g &&\
npm i electron-builder -g &&\
npm i -g asar

RUN apt install -y gconf-service libasound2 libatk1.0-0 libc6 \
libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgcc1 \
libgconf-2-4 libgdk-pixbuf2.0-0 libglib2.0-0 libgtk-3-0 libnspr4 \
libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 \
libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 \
libxi6 libxrandr2 libxrender1 libxss1 libxtst6 ca-certificates \
fonts-liberation libappindicator1 libnss3 lsb-release xdg-utils \
libgtk2.0-0 libsm6 libgbm1

WORKDIR /mnt/dev

CMD tail -f /dev/null

FROM node:16 as api

WORKDIR /mnt/app

COPY ./api /mnt/app

RUN npm i

CMD npx ts-node src/index.ts
