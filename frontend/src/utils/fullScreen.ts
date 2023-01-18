import { Capacitor } from "@capacitor/core";

export const isFullscreen = () => {
  return (document as any)[getBrowserFullscreenElementProp()] != null;
};

export const setFullscreen = (elRef: any) => {
  if (elRef === null) return;

  if ((document as any)[getBrowserFullscreenElementProp()]) {
    document.exitFullscreen();

    return;
  }

  if (Capacitor.getPlatform() === "ios") {
    elRef.webkitEnterFullscreen();
  } else {
    elRef.requestFullscreen();
  }
};

function getBrowserFullscreenElementProp() {
  if (typeof document.fullscreenElement !== "undefined") {
    return "fullscreenElement";
  } else if (typeof (document as any).mozFullScreenElement !== "undefined") {
    return "mozFullScreenElement";
  } else if (typeof (document as any).msFullscreenElement !== "undefined") {
    return "msFullscreenElement";
  } else if (typeof (document as any).webkitFullscreenElement !== "undefined") {
    return "webkitFullscreenElement";
  } else {
    return "";
  }
}
