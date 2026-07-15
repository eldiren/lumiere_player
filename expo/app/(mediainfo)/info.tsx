import { useAppProvider } from "@/components/AppProvider";
import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import { MediaType, NotificationOperationType } from "@/interfaces/types";
import { View, Text, TouchableHighlight, ScrollView, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import StarRating from "@/components/StarRating";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import AppSlider from "@/components/AppSlider";
import { useStore } from "@/components/AppStore";
import { useAuthStore } from "@/hooks/useAuthStore";
import { objectId } from "@/utils";
import Separator from "@/components/Separator";

const MediaInfoMenu: React.FC = () => {
  const [rating, setRating] = useState(0);
  const { editMedia } = useAppProvider();
  const { changeRating, deleteMedia } = useStore();
  const { user } = useAuthStore();

  // Albums/playlists/collections own other media, so deleting one asks whether to
  // also delete its contents; leaves delete straight away.
  const handleDelete = () => {
    const media = editMedia[0];
    const isContainer = (
      [MediaType.ALBUM, MediaType.PLAYLIST, MediaType.COLLECTION] as number[]
    ).includes(media.mediaType);

    if (!isContainer) {
      deleteMedia({ mediaID: [media._id] });
      router.back();
      return;
    }

    Alert.alert(`Delete ${media.name}`, "Also delete everything inside it?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete it only",
        onPress: () => {
          deleteMedia({ mediaID: [media._id], deleteChildren: false });
          router.back();
        }
      },
      {
        text: "Delete contents too",
        style: "destructive",
        onPress: () => {
          deleteMedia({ mediaID: [media._id], deleteChildren: true });
          router.back();
        }
      }
    ]);
  };
  const insets = useSafeAreaInsets();
  const {
    notificationManager: { addNotification }
  } = useAppProvider();

  const handleRatingChange = (newRating: number) => {
    changeRating({ mediaID: editMedia[0]._id, rating: (newRating * 100) / 5 });
    setRating(newRating);
  };

  const handleDownloadMedia = () => {
    const mediaUri = editMedia[0].metadata.find((e: any) => e.name === "location")?.value;

    if (mediaUri) {
      addNotification({
        id: objectId(),
        file: null,
        note: `Downloading ${editMedia[0].name}`,
        operation: NotificationOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: editMedia[0]._id
        },
        completed: false,
        loaded: 0,
        total: 0,
        failed: false
      });
    }
  };

  useEffect(() => {
    editMedia.length && setRating((editMedia[0].rating / 100) * 5);
  }, [editMedia]);

  if (editMedia.length && editMedia[0]._id) {
    return (
      <View
        className="flex flex-1 bg-neutral-200 dark:bg-neutral-900"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <DismissPlayerSymbol />
        <View className="mt-8">
          <View className="flex w-full justify-center">
            <StarRating className="mx-auto my-4" value={rating} onChange={handleRatingChange} />
          </View>
          <TouchableHighlight
            onPress={
              () => null
              //database.addQuickPlay({ mediaID: [context.editMedia[0]._id] })
            }>
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Add To Quick Play</Text>
            </View>
          </TouchableHighlight>
          <Separator />

          <TouchableHighlight
            onPress={() => {
              router.navigate("/editinfo");
            }}>
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Info</Text>
            </View>
          </TouchableHighlight>
          <Separator />

          <TouchableHighlight onPress={handleDownloadMedia}>
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Download</Text>
            </View>
          </TouchableHighlight>
          <Separator />

          <TouchableHighlight
            disabled={
              editMedia[0].parents.filter((p) => p.parent.mediaType === MediaType.ALBUM).length < 1
            }
            onPress={() => {
              const albumData = editMedia[0].parents.find(
                (p) => p.parent.mediaType === MediaType.ALBUM
              );

              // Close the info modal, then open the album's playlist screen. The /playlist
              // route fetches the album and its contents from the server via getPlaylistMedia
              // when they aren't cached locally, so this works for albums not available offline.
              router.back();

              if (albumData) {
                router.push({
                  pathname: "/playlist",
                  params: {
                    name: albumData.parent.name,
                    playlistId: albumData.parent._id,
                    mediaType: MediaType.ALBUM
                  }
                });
              }
            }}>
            <View className="flex gap-2 p-4">
              <Text className="text-zinc-800 dark:text-zinc-200">Go to Album</Text>
            </View>
          </TouchableHighlight>
          <Separator />

          {user?.isAdmin && (
            <>
              <TouchableHighlight onPress={handleDelete}>
                <View className="flex gap-2 p-4">
                  <Text className="text-red-500">Delete</Text>
                </View>
              </TouchableHighlight>
              <Separator />
            </>
          )}
        </View>
        <View className="flex flex-1 p-4">
          <AppSlider className="mt-4 flex items-center" data={editMedia[0].artwork} />
          <Text className="mt-8 text-lg font-semibold text-zinc-800 dark:text-zinc-200">
            Description
          </Text>
          <ScrollView className="grow">
            <Text className="text-zinc-800 dark:text-zinc-200">
              {editMedia[0].description || "No description"}
            </Text>
          </ScrollView>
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
