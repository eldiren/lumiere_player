import { useEffect, useRef } from "react";
import { useEventListener } from "expo";
import { useAppProvider } from "@/components/AppProvider";
import { useStore } from "@/components/AppStore";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";

/**
 * Counts a play (and scrobbles it to ListenBrainz) once the current media has been listened to for
 * over 60 seconds or 40% of its duration.
 *
 * Call this exactly once, from a component that is mounted once. It used to live in
 * `FloatingPlayer`, but on iOS 26 that component is rendered inside `NativeTabs.BottomAccessory`,
 * which mounts two copies of its child (inline and regular), so every play would be counted twice.
 * It can't live in `AppProvider` itself because `useStore` reads `useAppProvider()`.
 */
export const usePlayCounter = () => {
  const { displayedMedia, player, repeatMode } = useAppProvider();
  const { addPlay } = useStore();
  const { listenBrainzToken } = useFetchGraphQL();
  const accumulatedTime = useRef(0);
  const addedPlay = useRef(false);

  useEffect(() => {
    if (displayedMedia) {
      accumulatedTime.current = 0;
      addedPlay.current = false;
    }
  }, [displayedMedia]);

  // Repeat-one replays the same track without changing `displayedMedia`, so the
  // effect above never fires. Reset the play-counter here so each repeated play
  // is scrobbled again instead of being counted only once.
  useEventListener(player, "playToEnd", () => {
    if (repeatMode === 2) {
      accumulatedTime.current = 0;
      addedPlay.current = false;
    }
  });

  useEventListener(player, "timeUpdate", () => {
    if (!addedPlay.current && displayedMedia) {
      accumulatedTime.current = accumulatedTime.current + 1;
      if (accumulatedTime.current > 60 || accumulatedTime.current > player.duration * 0.4) {
        addedPlay.current = true;
        accumulatedTime.current = 0;
        addPlay({ mediaID: displayedMedia._id, listenBrainzToken });
      }
    }
  });
};
