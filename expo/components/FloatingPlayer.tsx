import { TouchableOpacity, View } from "react-native";
import { Image } from "@/components/Image";
import { MovingText } from "./MovingText";
import { useAppProvider } from "./AppProvider";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { useEventListener } from "expo";
import { useStore } from "./AppStore";
import { colors } from "@/utils";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";

const FloatingPlayer: React.FC<{ className?: string }> = ({ className }) => {
  const { displayedMedia, play, isPlaying, player, loadNextMedia } = useAppProvider();
  const { addPlay } = useStore();
  const { listenBrainzToken } = useFetchGraphQL();
  const accumulatedTime = useRef(0);
  const addedPlay = useRef(false);
  // The track plays to its end, so `isPlaying` flips to false before the next source
  // loads. Capture the intent to keep playing so statusChange resumes the next track.
  const shouldAutoPlay = useRef(false);

  useEffect(() => {
    if (displayedMedia) {
      accumulatedTime.current = 0;
      addedPlay.current = false;
    }
  }, [displayedMedia]);

  useEventListener(player, "playToEnd", () => {
    shouldAutoPlay.current = true;
    loadNextMedia();
  });

  useEventListener(player, "statusChange", () => {
    if (player.status === "readyToPlay" && (isPlaying || shouldAutoPlay.current)) {
      shouldAutoPlay.current = false;
      player.play();
    }
  });

  useEventListener(player, "timeUpdate", () => {
    if (!addedPlay.current && displayedMedia) {
      accumulatedTime.current = accumulatedTime.current + 1;
      if (accumulatedTime.current > 60 || accumulatedTime.current > player.duration * 0.4) {
        addedPlay.current = true;
        accumulatedTime.current = 0;
        addPlay({ mediaID: displayedMedia._id, listenBrainzToken });
      }
    }
  });

  const handlePress = () => {
    router.navigate("/player");
  };

  if (!displayedMedia) return null;

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.9}
      className={`flex-row items-center rounded-sm bg-neutral-100 p-4 py-2 dark:bg-neutral-800 ${className}`}>
      <>
        {displayedMedia?.artwork.length ? (
          <Image
            source={{ uri: `${displayedMedia.artwork[0]}` }}
            className="h-10 w-10"
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={displayedMedia._id}
          />
        ) : (
          <MaterialIcons name="help" size={64} color={colors.iconsZinc500} />
        )}

        <View className="ml-2 flex-1 overflow-hidden">
          <MovingText
            className="text-zinc-800 dark:text-zinc-200"
            text={displayedMedia?.name ?? ""}
            animationThreshold={25}
          />
        </View>

        <View className="flex-row items-center gap-5">
          <TouchableOpacity onPress={play}>
            {isPlaying ? (
              <MaterialIcons name="pause" size={24} color={colors.iconsZinc500} />
            ) : (
              <MaterialIcons name="play-arrow" size={24} color={colors.iconsZinc500} />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={loadNextMedia}>
            <MaterialIcons name="skip-next" size={24} color={colors.iconsZinc500} />
          </TouchableOpacity>
        </View>
      </>
    </TouchableOpacity>
  );
};

export default FloatingPlayer;
