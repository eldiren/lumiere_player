import { Image as ExpoImage } from "expo-image";
import { cssInterop } from "nativewind";

// NativeWind v4 only auto-maps `className` -> `style` on core React Native
// components. expo-image is a third-party component, so without this its
// className is ignored and the image renders at 0x0 (invisible). Registering
// here once applies to every usage that imports from this module.
cssInterop(ExpoImage, { className: "style" });

export const Image = ExpoImage;
export default Image;
