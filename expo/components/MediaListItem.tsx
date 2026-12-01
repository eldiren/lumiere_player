import type { ComponentProps } from "react";
import { MediaItemType, MediaType } from "@/interfaces/types";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useAppProvider } from "@/components/AppProvider";
import { router } from "expo-router";
import { TouchableHighlight, View, TouchableOpacity, Text } from "react-native";
import { Image } from "@/components/Image";
import { colors, getCoverArt } from "@/utils";
import Separator from "@/components/Separator";

// Typed as a full Record so a new MediaType fails to compile here instead of rendering no icon.
const MEDIA_ICONS: Record<MediaType, ComponentProps<typeof MaterialIcons>["name"]> = {
  [MediaType.TRACK]: "audiotrack",
  [MediaType.VIDEO]: "movie",
  [MediaType.PLAYLIST]: "perm-media",
  [MediaType.COLLECTION]: "perm-media",
  [MediaType.ALBUM]: "album",
  [MediaType.YOUTUBE]: "smart-display"
};
const mediaIcon = (mediaType: MediaType) => MEDIA_ICONS[mediaType] ?? "help";

const MediaListItem: React.FC<{
  media: MediaItemType;
  onMediaPress?: () => void;
  inAlbum?: boolean;
  highlighted?: boolean;
}> = ({ media, onMediaPress, inAlbum = false, highlighted = false }) => {
  const context = useAppProvider();

  // Track number, shown only while viewing an album.
  const trackNumber = inAlbum
    ? media.metadata.find((e) => e.name === "mediaNumber")?.value
    : undefined;

  return (
    <TouchableHighlight onPress={onMediaPress}>
      <View>
        <View
          className={`flex flex-row items-center gap-4 p-2 ${highlighted ? "bg-blue-500/30" : ""}`}>
          <Image
            className="h-16 w-16"
            source={{ uri: getCoverArt(media) }}
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={media._id}
          />
          <View className="flex w-3/5 gap-2">
            <View className="flex flex-row items-center gap-2">
              <MaterialIcons
                name={mediaIcon(media.mediaType)}
                size={16}
                color={colors.iconsZinc500}
              />
              {trackNumber != null && (
                <Text className="text-sm text-zinc-400 dark:text-zinc-400">{trackNumber}</Text>
              )}
              <Text className="text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                {media.name}
              </Text>
            </View>
            <Text className="text-sm text-zinc-800 dark:text-zinc-400" numberOfLines={1}>
              {media.metadata.find((e) => e.name === "artist")?.value || ""}
            </Text>
          </View>
          <View className="ml-auto flex flex-row items-center gap-2 pr-2">
            {media.localLocation && (
              <MaterialIcons name="storage" size={24} color={colors.iconsZinc500} />
            )}
            <TouchableOpacity
              onPress={() => {
                context.setEditMedia([media]);
                router.navigate("/info");
              }}>
              <MaterialIcons name="menu" size={24} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        </View>
        <Separator />
      </View>
    </TouchableHighlight>
  );
};

export default MediaListItem;
