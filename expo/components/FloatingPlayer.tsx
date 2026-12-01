import { TouchableOpacity, View } from "react-native";
import { NativeTabs } from "expo-router/native-tabs";
import { Image } from "@/components/Image";
import { MovingText } from "./MovingText";
import { useAppProvider } from "./AppProvider";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { router } from "expo-router";
import { colors } from "@/utils";

/**
 * - `card`: a free-floating card the caller positions over the tab bar (Android, iOS < 26).
 * - `accessory`: fills the iOS 26 tab bar bottom accessory, which supplies the glass background.
 * - `inline`: the compact accessory shown beside a minimised iOS 26 tab bar.
 *
 * This component only displays and controls playback. Play counting lives in `usePlayCounter`,
 * because the bottom accessory mounts more than one copy of its content.
 */
type Variant = "card" | "accessory" | "inline";

const FloatingPlayer: React.FC<{ className?: string; variant?: Variant }> = ({
  className = "",
  variant = "card"
}) => {
  const { displayedMedia, play, isPlaying, loadNextMedia } = useAppProvider();

  if (!displayedMedia) return null;

  const isInline = variant === "inline";
  const iconSize = isInline ? 22 : 24;
  const containerClass =
    variant === "card"
      ? "rounded-sm bg-neutral-100 p-4 py-2 dark:bg-neutral-800"
      : isInline
        ? "h-full px-3"
        : "h-full px-4";

  return (
    <TouchableOpacity
      onPress={() => router.navigate("/player")}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={`Now playing: ${displayedMedia.name}. Open player`}
      className={`flex-row items-center ${containerClass} ${className}`}>
      {displayedMedia.artwork.length ? (
        <Image
          source={{ uri: `${displayedMedia.artwork[0]}` }}
          className={isInline ? "h-7 w-7 rounded" : "h-10 w-10 rounded"}
          contentFit="contain"
          cachePolicy="memory-disk"
          recyclingKey={displayedMedia._id}
        />
      ) : (
        <MaterialIcons name="help" size={isInline ? 28 : 40} color={colors.iconsZinc500} />
      )}

      <View className="ml-2 flex-1 overflow-hidden">
        <MovingText
          className="text-zinc-800 dark:text-zinc-200"
          text={displayedMedia.name ?? ""}
          animationThreshold={isInline ? 15 : 25}
        />
      </View>

      <View className={`flex-row items-center ${isInline ? "gap-3" : "gap-5"}`}>
        <TouchableOpacity onPress={play} accessibilityLabel={isPlaying ? "Pause" : "Play"}>
          <MaterialIcons
            name={isPlaying ? "pause" : "play-arrow"}
            size={iconSize}
            color={colors.iconsZinc500}
          />
        </TouchableOpacity>
        {!isInline && (
          <TouchableOpacity onPress={loadNextMedia} accessibilityLabel="Next">
            <MaterialIcons name="skip-next" size={iconSize} color={colors.iconsZinc500} />
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
};

/** Content for `NativeTabs.BottomAccessory`; picks the layout for where iOS is showing it. */
export const FloatingPlayerAccessory: React.FC = () => {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  return <FloatingPlayer variant={placement === "inline" ? "inline" : "accessory"} />;
};

export default FloatingPlayer;
