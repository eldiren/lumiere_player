import { useAppProvider, volume } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { MediaType } from "@/interfaces/types";
import { VideoView } from "expo-video";
import { View, Image, Text, TouchableOpacity } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MovingText } from "@/components/MovingText";
import { Slider } from "react-native-awesome-slider";
import { useSharedValue } from "react-native-reanimated";
import { useEventListener } from "expo";
import { useEffect, useState } from "react";

const millisecondsToTime = (time: number) => {
  if (!time) return "00:00:00";
  return new Date(1000 * time).toISOString().substr(11, 8);
};

const Player: React.FC = () => {
  const { displayedMedia, player, isPlaying, play } = useAppProvider();
  const isSliding = useSharedValue(false);
  const progress = useSharedValue(0);
  const sliderVolume = useSharedValue(volume.value);
  const min = useSharedValue(0);
  const max = useSharedValue(1);
  const insets = useSafeAreaInsets();
  const artist = displayedMedia?.metadata.find((m) => m.name === "artist")?.value;
  const album = displayedMedia?.metadata.find((m) => m.name === "album")?.value;
  const [currentTime, setCurrentTime] = useState(0);

  useEventListener(player, "timeUpdate", ({ currentTime: ct }) => {
    if (!isSliding.value) {
      progress.set(player.duration > 0 ? player.currentTime / player.duration : 0);
      setCurrentTime(ct);
    }
  });

  volume.value = player.volume;

  const updateVolume = (value: number) => {
    player.volume = value;
    volume.value = value;
  };

  return (
    <View
      className="flex flex-1 bg-neutral-200 dark:bg-neutral-800"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <DismissPlayerSymbol />

      <View
        className="mt-8 h-2/5 w-full p-4"
        style={{
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.44,
          shadowRadius: 11,
          elevation: 10
        }}
      >
        {displayedMedia?.mediaType === MediaType.VIDEO ? (
          <VideoView
            player={player}
            style={{
              width: "100%",
              aspectRatio: 16 / 9
            }}
            allowsPictureInPicture
            allowsFullscreen
            startsPictureInPictureAutomatically
          />
        ) : displayedMedia?.artwork.length ? (
          <Image
            className="h-full w-full rounded"
            style={{
              resizeMode: "contain"
            }}
            source={{
              uri: `${displayedMedia.artwork[0]}`
            }}
          />
        ) : (
          <MaterialIcons name="help" size={64} color="#71717a" />
        )}
      </View>
      <View className="flex flex-1 flex-col gap-8 p-4">
        <View className="ml-2 overflow-hidden">
          <MovingText
            className="text-xl text-zinc-800 dark:text-zinc-200"
            text={displayedMedia?.name ?? ""}
            animationThreshold={25}
          />
          <Text numberOfLines={1} className="text-sm text-zinc-800 dark:text-zinc-200">
            {artist}
            {artist && album && " • "}
            {album}
          </Text>
        </View>

        <View className="flex gap-4">
          <Slider
            progress={progress}
            minimumValue={min}
            maximumValue={max}
            containerStyle={{ height: 8, borderRadius: 16 }}
            theme={{ maximumTrackTintColor: "#3f3f46", minimumTrackTintColor: "#e5e5e5" }}
            thumbWidth={0}
            renderBubble={() => null}
            onSlidingStart={() => isSliding.set(true)}
            onSlidingComplete={(value) => {
              if (!isSliding.value) return;
              isSliding.set(false);
              player.currentTime = value * player.duration;
            }}
            onValueChange={(value) => {
              player.currentTime = value * player.duration;
            }}
          />
          <View className="flex flex-row items-center justify-between">
            <Text className="text-sm text-zinc-800 dark:text-zinc-200">
              {millisecondsToTime(currentTime)}
            </Text>
            <Text className="text-sm text-zinc-800 dark:text-zinc-200">
              {millisecondsToTime(player.duration)}
            </Text>
          </View>
        </View>
        <View className="flex w-full flex-row items-center justify-evenly gap-4">
          <TouchableOpacity onPress={() => null}>
            <MaterialIcons name="skip-previous" size={32} color="#71717a" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => play()}>
            {isPlaying ? (
              <MaterialIcons name="pause" size={56} color="#71717a" />
            ) : (
              <MaterialIcons name="play-arrow" size={56} color="#71717a" />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => null}>
            <MaterialIcons name="skip-next" size={32} color="#71717a" />
          </TouchableOpacity>
        </View>
        <View className="flex flex-row items-center gap-2">
          <MaterialIcons name="volume-up" size={32} color="#71717a" />
          <Slider
            progress={sliderVolume}
            minimumValue={min}
            maximumValue={max}
            containerStyle={{ height: 8, borderRadius: 16 }}
            theme={{ maximumTrackTintColor: "#3f3f46", minimumTrackTintColor: "#e5e5e5" }}
            thumbWidth={0}
            renderBubble={() => null}
            onSlidingComplete={updateVolume}
            onValueChange={updateVolume}
          />
        </View>
      </View>
    </View>
  );
};

export default Player;
