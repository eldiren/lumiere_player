import { MediaItemType, MediaType } from "@/interfaces/types";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useAppProvider } from "@/components/AppProvider";
import { router } from "expo-router";
import { TouchableHighlight, View, Image, TouchableOpacity, Text } from "react-native";

const mediaIcon = (mediaType: number) =>
  ({
    [MediaType.TRACK]: "audiotrack",
    [MediaType.VIDEO]: "movie",
    [MediaType.PLAYLIST]: "perm-media",
    [MediaType.COLLECTION]: "perm-media",
    [MediaType.ALBUM]: "album"
  })[mediaType];

const MediaListItem: React.FC<{
  media: MediaItemType;
  onMediaPress?: () => void;
}> = ({ media, onMediaPress }) => {
  const context = useAppProvider();

  return (
    <TouchableHighlight onPress={onMediaPress}>
      <View>
        <View className="flex flex-row items-center gap-4 p-2">
          {media.artwork.length ? (
            <Image
              className="h-16 w-16 object-contain"
              source={{
                uri: `${media.artwork[0]}`
              }}
            />
          ) : (
            <MaterialIcons name="help" size={64} color="#71717a" />
          )}
          <View className="flex w-3/5 gap-2">
            <View className="flex flex-row items-center gap-2">
              <MaterialIcons name={mediaIcon(media.mediaType)} size={16} color="#71717a" />
              <Text className="text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                {media.name}
              </Text>
            </View>
            <Text className="text-sm text-zinc-800 dark:text-zinc-400" numberOfLines={1}>
              {media.metadata.find((e) => e.name === "artist")?.value || ""}
            </Text>
          </View>
          <TouchableOpacity
            className="ml-auto pr-2"
            onPress={() => {
              context.setEditMedia([media]);
              router.navigate("/info");
            }}
          >
            <MaterialIcons name="menu" size={24} color="#71717a" />
          </TouchableOpacity>
        </View>
        <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-800" />
      </View>
    </TouchableHighlight>
  );
};

export default MediaListItem;
