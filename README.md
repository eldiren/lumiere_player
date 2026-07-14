# Lumiere Player

Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

## Supported Platforms

Lumiere Player uses Svelte, React Native, Expo, and Electron. It supports Windows, macOS, Linux, iOS, and Android.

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

To make development build for mobile use expo doctor to check and make sure package are on the correct versions

```bash
pnpx expo-doctor
pnpx expo install --check
```

To test mobile

```bash
cd expo
pnpm start
```

Then to build you can run iOS, Android or both on EAS with commands below

```bash
cd expo
eas build --platform ios --profile development
eas build --platform android --profile development
eas build --profile development
```

To build final mobile app on EAS you can run iOS, Android or both with commands below

```bash
cd expo
eas build --platform ios --profile production
eas build --platform android --profile production
eas build --profile production
```

To run/build the app locally for Android or iOS you'll need Android Studio/XCode and you can run:

```bash
pnpm exec expo run:android
pnpm exec expo run:ios
```

Or you can use EAS local with Android Studio/XCode, with variant for a production/dev build similar to above:

```bash
eas build --local --platform ios --profile development
eas build --local --platform android --profile development
eas build --local --profile development
```

Simulator dev versions can be built with EAS too, remove --local to build with the cloud:

```bash
eas build --local --platform ios --profile ios-simulator
```

For Android you then need to convert the aab to apk and deploy (Use wireless debugging on device to get IP:port to connect):

```bash
adb connect IP:port
java -jar $ANDROID_HOME/bundletool.jar build-apks --bundle=/path/to/NameofEASaab.aab --output=lumiere_player.apks --connected-device
java -jar $ANDROID_HOME/bundletool.jar install-apks --apks=lumiere_player.apks
```

If you environment is not set on Windows then you may need to add to the Android line like so:

```powershell
$env:JAVA_HOME="C:\Program Files\Microsoft\jdk-17.0.15.6-hotspot"; $env:ANDROID_HOME="C:\Users\youruser\AppData\Local\Android\Sdk"; pnpm exec expo run:android
```

This will set the JAVA_HOME and ANDROID_HOME inline. Replace with your JDK location and Android SDK location.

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
