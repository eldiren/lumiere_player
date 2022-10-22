import React from "react";
import { Capacitor } from "@capacitor/core";

export default function useFullscreenStatus(elRef: any) {
  const [isFullscreen, setIsFullscreen] = React.useState(
    (document as any)[getBrowserFullscreenElementProp()] != null
  );

  const setFullscreen = () => {
    if (elRef.current == null) return;

    if((document as any)[getBrowserFullscreenElementProp()]) {
      document.exitFullscreen()
      setIsFullscreen(false)
      
      return;
    }

    if (Capacitor.getPlatform() === "ios") {
      elRef.current.webkitEnterFullscreen();
      setIsFullscreen(true);
    } else {
      elRef.current
        .requestFullscreen()
        .then(() => {
          setIsFullscreen(
            (document as any)[getBrowserFullscreenElementProp()] != null
          );
        })
        .catch(() => {
          setIsFullscreen(false);
        });
    }
  };

  React.useLayoutEffect(() => {
    document.onfullscreenchange = () =>
      setIsFullscreen(
        (document as any)[getBrowserFullscreenElementProp()] != null
      );

    return () => ((document as any).onfullscreenchange = undefined);
  });

  return [isFullscreen, setFullscreen] as const;
}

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
