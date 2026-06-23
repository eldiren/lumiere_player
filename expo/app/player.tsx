import { useAppProvider, volume } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { MediaType } from "@/interfaces/types";
import { VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MovingText } from "@/components/MovingText";
import { Slider } from "react-native-awesome-slider";
import { useSharedValue } from "react-native-reanimated";
import { useEventListener } from "expo";
import { useMemo, useState, useRef } from "react";
import BottomSheet, { BottomSheetFlatList } from "@expo/ui/community/bottom-sheet";
import { Image } from "@/components/Image";
import { colors } from "@/utils";

import { View, Text, TouchableOpacity, useColorScheme, TouchableHighlight } from "react-native";

const millisecondsToTime = (time: number) => {
  if (!time) return "00:00:00";
  return new Date(1000 * time).toISOString().substr(11, 8);
};

const Player: React.FC = () => {
  const { displayedMedia, player, isPlaying, play, loadPrevMedia, loadNextMedia } =
    useAppProvider();
  const scheme = useColorScheme();
  const isSliding = useSharedValue(false);
  const progress = useSharedValue(0);
  const sliderVolume = useSharedValue(volume.value);
  const min = useSharedValue(0);
  const max = useSharedValue(1);
  const insets = useSafeAreaInsets();
  const artist = displayedMedia?.metadata.find((m) => m.name === "artist")?.value;
  const album = displayedMedia?.metadata.find((m) => m.name === "album")?.value;
  const [currentTime, setCurrentTime] = useState(0);
  const bookmarkSheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ["25%", "50%"], []);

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
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <DismissPlayerSymbol />

      <View
        className="mt-8 h-2/5 w-full p-4"
        style={{
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.44,
          shadowRadius: 11,
          elevation: 10
        }}>
        {displayedMedia?.mediaType === MediaType.VIDEO ? (
          <VideoView
            player={player}
            style={{
              width: "100%",
              aspectRatio: 16 / 9
            }}
            allowsPictureInPicture
            fullscreenOptions={{
              enable: true
            }}
            startsPictureInPictureAutomatically
          />
        ) : displayedMedia?.artwork.length ? (
          <Image
            className="h-full w-full rounded"
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={displayedMedia._id}
            source={{ uri: `${displayedMedia.artwork[0]}` }}
          />
        ) : (
          <MaterialIcons name="help" size={64} color={colors.iconsZinc500} />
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
            theme={{
              maximumTrackTintColor: colors.sliderBackgroundZinc700,
              minimumTrackTintColor:
                scheme === "light"
                  ? colors.sliderForegroundLightZinc400
                  : colors.sliderForegroundDarkNeutral200
            }}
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
          <TouchableOpacity onPress={loadPrevMedia}>
            <MaterialIcons name="skip-previous" size={32} color={colors.iconsZinc500} />
          </TouchableOpacity>
          <TouchableOpacity onPress={play}>
            {isPlaying ? (
              <MaterialIcons name="pause" size={56} color={colors.iconsZinc500} />
            ) : (
              <MaterialIcons name="play-arrow" size={56} color={colors.iconsZinc500} />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={loadNextMedia}>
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
            theme={{
              maximumTrackTintColor: colors.sliderBackgroundZinc700,
              minimumTrackTintColor:
                scheme === "light"
                  ? colors.sliderForegroundLightZinc400
                  : colors.sliderForegroundDarkNeutral200
            }}
            thumbWidth={0}
            renderBubble={() => null}
            onSlidingComplete={updateVolume}
            onValueChange={updateVolume}
          />
        </View>
        <View className="flex flex-row items-center justify-around gap-2">
          <TouchableOpacity
            onPress={() => {
              bookmarkSheetRef.current?.expand();
            }}>
            <MaterialIcons name="bookmark" size={32} color={colors.iconsZinc500} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => null}>
            <MaterialIcons name="shuffle" size={32} color={colors.iconsZinc500} />
          </TouchableOpacity>
        </View>
      </View>
      <BottomSheet
        ref={bookmarkSheetRef}
        index={-1}
        snapPoints={snapPoints}
        enablePanDownToClose
        handleIndicatorStyle={{
          backgroundColor:
            scheme === "light" ? colors.handleLightNeutral900 : colors.handleDarkNeutral200
        }}
        backgroundStyle={{
          backgroundColor:
            scheme === "light" ? colors.drawerLightNeutral300 : colors.drawerDarkNeutral900
        }}>
        <BottomSheetFlatList
          contentContainerClassName={"flex flex-1"}
          contentInsetAdjustmentBehavior="automatic"
          data={displayedMedia?.bookmarks}
          initialNumToRender={10}
          renderItem={({ item }) => (
            <TouchableHighlight
              onPress={() => {
                player.currentTime = item.time;
              }}>
              <View>
                <View className="flex flex-row items-center gap-2">
                  <Text className="px-2 text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                    {millisecondsToTime(item.time)}
                  </Text>
                  <Text className="flex-1 p-4 text-zinc-800 dark:text-zinc-200">{item.note}</Text>
                  <TouchableOpacity className="ml-auto pr-2" onPress={() => null}>
                    <MaterialIcons name="delete" size={32} color={colors.iconsRed800} />
                  </TouchableOpacity>
                </View>
                <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-800" />
              </View>
            </TouchableHighlight>
          )}
          ListEmptyComponent={
            <View className="flex items-center p-4">
              <Text className="text-2xl text-zinc-800 dark:text-zinc-200">No Bookmarks</Text>
            </View>
          }
        />
      </BottomSheet>
    </View>
  );
};

export default Player;
