import { useAppProvider } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { MediaType } from "@/interfaces/types";
import { View, Image, Text, TouchableHighlight } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import StarRating from "@/components/StarRating";
import Carousel from "react-native-reanimated-carousel";
import { router } from "expo-router";
import { useEffect, useState } from "react";

const MediaInfoMenu: React.FC = () => {
  const context = useAppProvider();
  const insets = useSafeAreaInsets();

  const handleRatingChange = () => {};
  const handleDownloadMedia = () => {};

  const [rating, setRating] = useState(0);
  useEffect(() => {
    context.editMedia.length && setRating((context.editMedia[0].rating / 100) * 5);
  }, [context.editMedia]);

  if (context.editMedia.length && context.editMedia[0]._id) {
    return (
      <View
        className="flex flex-1 bg-neutral-200 dark:bg-neutral-800"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <DismissPlayerSymbol />
        <View className="mt-8">
          <View className="flex w-full justify-center">
            <StarRating className="mx-auto my-4" value={rating} onChange={handleRatingChange} />
          </View>
          <TouchableHighlight
            onPress={
              () => null
              //database.addQuickPlay({ mediaID: [context.editMedia[0]._id] })
            }
          >
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Add To Quick Play</Text>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
            </View>
          </TouchableHighlight>
          <TouchableHighlight
            onPress={() => {
              router.navigate("/editinfo");
            }}
          >
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Info</Text>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
            </View>
          </TouchableHighlight>
          <TouchableHighlight onPress={handleDownloadMedia}>
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Download</Text>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
            </View>
          </TouchableHighlight>
          <TouchableHighlight
            disabled={
              context.editMedia[0].parents.filter((p) => p.parent.mediaType === MediaType.ALBUM)
                .length < 1
            }
            onPress={() => {
              /*
              const albumData = context.editMedia[0].parents.find(
                (p) => p.parent.mediaType === MediaType.ALBUM
              );
              if (albumData) {
                playlist.set({
                  id: albumData.parent._id,
                  name: albumData.parent.name,
                  mediaType: MediaType.Album,
                  offsetID: "",
                });
              }*/
              router.back();
            }}
          >
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Go to Album</Text>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
            </View>
          </TouchableHighlight>
          <TouchableHighlight
            onPress={() => {
              //database.deleteMedia(client, { mediaID: [$editMedia[0]._id] });
              router.back();
            }}
          >
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Delete</Text>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
            </View>
          </TouchableHighlight>
        </View>
        <View className="p-4">
          <Carousel
            style={{ marginTop: 16, marginHorizontal: "auto" }}
            width={200}
            height={200}
            data={context.editMedia[0].artwork}
            renderItem={({ item }) => (
              <Image
                source={{
                  uri: `${context.storageUrl}/media${item}`
                }}
                className="h-full w-full"
                resizeMode="contain"
              />
            )}
          />
          <Text className="mt-8 text-lg font-semibold text-zinc-800 dark:text-zinc-200">
            Description
          </Text>
          <Text className="text-zinc-800 dark:text-zinc-200">
            {context.editMedia[0].description || "No description"}
          </Text>
        </View>
      </View>
    );
  } else {
    return (
      <View className="flex flex-1 items-center justify-center">
        <DismissPlayerSymbol />

        <Text>No media selected</Text>
      </View>
    );
  }
};

export default MediaInfoMenu;
