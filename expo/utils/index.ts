import { MediaItemType, MediaType } from "@/interfaces/types";
import UnknownMusic from "@/assets/images/unknown_music.png";
import UnknownVideo from "@/assets/images/unknown_video.png";
import UnknownCollection from "@/assets/images/unknown_collection.png";
import { Image } from "react-native";

export { default as largeHeader } from "./largeHeader";
export { default as objectId } from "./objectId";
export { default as colors } from "./tokens";
export { default as headerIconColor } from "./headerIconColor";
export * from "./localMedia";

export const getCoverArt = (media: MediaItemType) => {
  if (media.artwork.length) return media.artwork[0];
  else if (media.mediaType === MediaType.TRACK) return Image.resolveAssetSource(UnknownMusic)?.uri;
  else if (media.mediaType === MediaType.VIDEO) return Image.resolveAssetSource(UnknownVideo)?.uri;
  else return Image.resolveAssetSource(UnknownCollection)?.uri;
};
export * from "./storageAuth";
