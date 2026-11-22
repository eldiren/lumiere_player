import { useEffect, useState } from "react";
import { Slider } from "react-native-awesome-slider";
import { useSharedValue } from "react-native-reanimated";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MovingText } from "@/components/MovingText";
import { useRemote } from "@/components/RemoteProvider";
import { useIndicatorColor } from "@/hooks/useIndicatorColor";
import { authSource, colors } from "@/utils";

import {
  ActivityIndicator,
  Image,
  Text,
  TextInput,
  TouchableOpacity,
  useColorScheme,
  View,
  ScrollView
} from "react-native";

const secondsToTime = (time: number) => {
  if (!time || time < 0) return "00:00:00";
  return new Date(1000 * time).toISOString().substr(11, 8);
};

const RemoteScreen: React.FC = () => {
  const scheme = useColorScheme();
  const indicatorColor = useIndicatorColor();
  const {
    zeroconfAvailable,
    devices,
    scanning,
    startScan,
    stopScan,
    connectionState,
    connectedDevice,
    status,
    connect,
    connectManual,
    disconnect,
    sendCommand
  } = useRemote();

  const [manualHost, setManualHost] = useState("");

  const progress = useSharedValue(0);
  const sliderVolume = useSharedValue(0);
  const isSliding = useSharedValue(false);
  const min = useSharedValue(0);
  const max = useSharedValue(1);

  // Discover devices while sitting on the remote screen (when disconnected).
  useEffect(() => {
    if (zeroconfAvailable && connectionState === "disconnected") startScan();
    return () => stopScan();
  }, [zeroconfAvailable, connectionState, startScan, stopScan]);

  // Keep the scrubber / volume slider in sync with the desktop's status.
  useEffect(() => {
    if (!status) return;
    if (!isSliding.value) {
      progress.set(status.duration > 0 ? status.currentTime / status.duration : 0);
    }
    sliderVolume.set(status.volume ?? 0);
  }, [status, isSliding, progress, sliderVolume]);

  const sliderTheme = {
    maximumTrackTintColor: colors.sliderBackgroundZinc700,
    minimumTrackTintColor:
      scheme === "light"
        ? colors.sliderForegroundLightZinc400
        : colors.sliderForegroundDarkNeutral200
  };

  // --- Connected: now-playing + transport controls ---
  if (connectionState === "connected") {
    const media = status?.media ?? null;
    const duration = status?.duration ?? 0;

    return (
      <ScrollView
        className="bg-neutral-200 dark:bg-neutral-900"
        contentInsetAdjustmentBehavior="automatic">
        <View className="flex flex-1 bg-neutral-200 dark:bg-neutral-900">
          <View className="flex-row items-center justify-between p-4">
            <View className="flex-row items-center gap-2">
              <MaterialIcons name="cast-connected" size={24} color={colors.iconsZinc500} />
              <Text className="text-lg text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                {connectedDevice?.name ?? "Remote"}
              </Text>
            </View>
            <TouchableOpacity
              onPress={disconnect}
              className="flex-row items-center gap-1 rounded bg-neutral-300 px-3 py-1.5 dark:bg-neutral-800">
              <MaterialIcons name="cast" size={20} color={colors.iconsZinc500} />
              <Text className="text-zinc-800 dark:text-zinc-200">Disconnect</Text>
            </TouchableOpacity>
          </View>

          <View className="flex flex-1 flex-col gap-6 p-4">
            <View className="h-2/5 w-full items-center justify-center">
              {media?.artwork ? (
                <Image
                  className="h-full w-full rounded"
                  style={{ resizeMode: "contain" }}
                  source={authSource(media.artwork)}
                />
              ) : (
                <MaterialIcons name="music-note" size={96} color={colors.iconsZinc500} />
              )}
            </View>

            <View className="overflow-hidden">
              <MovingText
                className="text-xl text-zinc-800 dark:text-zinc-200"
                text={media?.name ?? "Nothing playing"}
                animationThreshold={25}
              />
              <Text numberOfLines={1} className="text-sm text-zinc-800 dark:text-zinc-200">
                {media?.artist}
                {media?.artist && media?.album && " • "}
                {media?.album}
              </Text>
            </View>

            <View className="flex gap-4">
              <Slider
                progress={progress}
                minimumValue={min}
                maximumValue={max}
                containerStyle={{ height: 8, borderRadius: 16 }}
                theme={sliderTheme}
                thumbWidth={0}
                renderBubble={() => null}
                onSlidingStart={() => isSliding.set(true)}
                onSlidingComplete={(value) => {
                  isSliding.set(false);
                  sendCommand({ type: "seek", time: value * duration });
                }}
              />
              <View className="flex flex-row items-center justify-between">
                <Text className="text-sm text-zinc-800 dark:text-zinc-200">
                  {secondsToTime(status?.currentTime ?? 0)}
                </Text>
                <Text className="text-sm text-zinc-800 dark:text-zinc-200">
                  {secondsToTime(duration)}
                </Text>
              </View>
            </View>

            <View className="flex w-full flex-row items-center justify-evenly gap-4">
              <TouchableOpacity onPress={() => sendCommand({ type: "prev" })}>
                <MaterialIcons name="skip-previous" size={32} color={colors.iconsZinc500} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => sendCommand({ type: "playPause" })}>
                {status?.isPlaying ? (
                  <MaterialIcons name="pause" size={56} color={colors.iconsZinc500} />
                ) : (
                  <MaterialIcons name="play-arrow" size={56} color={colors.iconsZinc500} />
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => sendCommand({ type: "next" })}>
                <MaterialIcons name="skip-next" size={32} color={colors.iconsZinc500} />
              </TouchableOpacity>
            </View>

            <View className="flex flex-row items-center gap-2">
              <MaterialIcons name="volume-up" size={32} color={colors.iconsZinc500} />
              <Slider
                progress={sliderVolume}
                minimumValue={min}
                maximumValue={max}
                containerStyle={{ height: 8, borderRadius: 16 }}
                theme={sliderTheme}
                thumbWidth={0}
                renderBubble={() => null}
                onValueChange={(value) => sendCommand({ type: "setVolume", value })}
              />
            </View>

            <Text className="text-center text-sm text-zinc-500 dark:text-zinc-400">
              Browse the Media or Playlist tab and tap a track to play it here.
            </Text>
          </View>
        </View>
      </ScrollView>
    );
  }

  // --- Connecting ---
  if (connectionState === "connecting") {
    return (
      <ScrollView
        className="bg-neutral-200 dark:bg-neutral-900"
        contentInsetAdjustmentBehavior="automatic">
        <View className="flex flex-1 items-center justify-center gap-4 bg-neutral-200 dark:bg-neutral-900">
          <ActivityIndicator size="large" color={indicatorColor} />
          <Text className="text-lg text-zinc-800 dark:text-zinc-200">
            Connecting to {connectedDevice?.name ?? "device"}…
          </Text>
          <TouchableOpacity onPress={disconnect}>
            <Text className="text-zinc-500 dark:text-zinc-400">Cancel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  // --- Disconnected: discovery + manual connection ---
  return (
    <ScrollView
      className="bg-neutral-200 dark:bg-neutral-900"
      contentInsetAdjustmentBehavior="automatic">
      <View className="flex flex-1 bg-neutral-200 dark:bg-neutral-900">
        <View className="flex-row items-center justify-between p-4">
          <Text className="text-lg text-zinc-800 dark:text-zinc-200">Desktop Players</Text>
          {zeroconfAvailable &&
            (scanning ? (
              <ActivityIndicator color={indicatorColor} />
            ) : (
              <TouchableOpacity onPress={startScan}>
                <MaterialIcons name="refresh" size={24} color={colors.iconsZinc500} />
              </TouchableOpacity>
            ))}
        </View>

        {!zeroconfAvailable && (
          <Text className="px-4 pb-2 text-sm text-zinc-500 dark:text-zinc-400">
            Automatic discovery is unavailable. Enter the desktop player's address below.
          </Text>
        )}

        <View className="px-4">
          {devices.length === 0 ? (
            <Text className="py-4 text-zinc-500 dark:text-zinc-400">
              {scanning ? "Searching for players…" : "No players found."}
            </Text>
          ) : (
            devices.map((device) => (
              <TouchableOpacity
                key={device.id}
                onPress={() => connect(device)}
                className="flex-row items-center gap-3 border-b border-zinc-300 py-3 dark:border-zinc-800">
                <MaterialIcons name="computer" size={28} color={colors.iconsZinc500} />
                <View className="flex-1">
                  <Text className="text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                    {device.name}
                  </Text>
                  <Text className="text-sm text-zinc-500 dark:text-zinc-400">
                    {device.host}:{device.port}
                  </Text>
                </View>
                <MaterialIcons name="cast" size={24} color={colors.iconsZinc500} />
              </TouchableOpacity>
            ))
          )}
        </View>

        <View className="mt-6 gap-3 px-4">
          <Text className="text-lg text-zinc-800 dark:text-zinc-200">Connect manually</Text>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={manualHost}
              onChangeText={setManualHost}
              placeholder="192.168.1.10"
              placeholderTextColor={colors.iconsZinc500}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              className="flex-1 rounded bg-neutral-100 px-3 py-2 text-zinc-800 dark:bg-neutral-800 dark:text-zinc-200"
            />
            <TouchableOpacity
              onPress={() => connectManual(manualHost)}
              className="rounded bg-neutral-300 px-4 py-2.5 dark:bg-neutral-800">
              <Text className="text-zinc-800 dark:text-zinc-200">Connect</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

export default RemoteScreen;
