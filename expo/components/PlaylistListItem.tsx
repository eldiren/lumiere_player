import { MediaType, PlaylistItemType } from "@/interfaces/types";
import { colors } from "@/utils";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { TouchableHighlight, View, Text } from "react-native";

const mediaIcon = (mediaType: number) =>
  ({
    [MediaType.TRACK]: "audiotrack",
    [MediaType.VIDEO]: "movie",
    [MediaType.PLAYLIST]: "perm-media",
    [MediaType.COLLECTION]: "perm-media",
    [MediaType.ALBUM]: "album"
  })[mediaType];

const PlaylistListItem: React.FC<{
  playlist: PlaylistItemType;
  onPlaylistPress?: () => void;
}> = ({ playlist, onPlaylistPress }) => {
  return (
    <TouchableHighlight onPress={onPlaylistPress}>
      <View>
        <View className="flex w-4/5 flex-row items-center gap-2 px-4 py-8">
          <MaterialIcons
            name={mediaIcon(playlist.mediaType)}
            size={16}
            color={colors.iconsZinc500}
          />
          <Text className="text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
            {playlist.name}
          </Text>
        </View>
        <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-800" />
      </View>
    </TouchableHighlight>
  );
};

export default PlaylistListItem;
