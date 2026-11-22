import { forwardRef, type ComponentProps } from "react";
import { Image as ExpoImage } from "expo-image";
import { cssInterop } from "nativewind";
import { authSource } from "@/utils/storageAuth";

// NativeWind v4 only auto-maps `className` -> `style` on core React Native
// components. expo-image is a third-party component, so without this its
// className is ignored and the image renders at 0x0 (invisible). Registering
// here once applies to every usage that imports from this module.
cssInterop(ExpoImage, { className: "style" });

type Props = ComponentProps<typeof ExpoImage>;

// Artwork may come from the API's authenticated `/files` route, so a remote `{ uri }`
// (or bare string) source gets the session cookie attached for the API's origin.
const withAuth = (source: Props["source"]): Props["source"] => {
  if (typeof source === "string") return /^https?:/.test(source) ? authSource(source) : source;
  if (
    source &&
    typeof source === "object" &&
    !Array.isArray(source) &&
    "uri" in source &&
    typeof source.uri === "string" &&
    !("headers" in source && source.headers)
  )
    return { ...source, ...authSource(source.uri) };
  return source;
};

export const Image = forwardRef<ExpoImage, Props>(({ source, ...props }, ref) => (
  <ExpoImage ref={ref} source={withAuth(source)} {...props} />
));
Image.displayName = "Image";

export default Image;
