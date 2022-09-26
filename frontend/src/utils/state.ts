import { signal } from "@preact/signals-react";
import { Client } from "urql";
import { getCollectionsQuery, getMediaQuery } from "../graphql";

import {
  emptyMedia,
  GetCollectionsQueryData,
  GetCollectionsQueryVars,
  GetMediaQueryData,
} from "../interfaces/media";

export const playing = signal(false);
export const vol = signal(0.3);
export const currentTime = signal(0);
export const currentPos = signal(0);
export const toggleFullscreen = signal(false);
export const togglePip = signal(false);
export const duration = signal(0);
export const togglePlayPosition = signal(false);
export const currentMedia = signal(emptyMedia);
export const togglePrevMedia = signal(false);
export const toggleNextMedia = signal(false);
export const openInfo = signal(false);
export const editMedia = signal([emptyMedia]);
export const collections = signal([emptyMedia]);

export const getMedia = (client: Client, mediaID: string) => {
  client
    .query<GetMediaQueryData>(getMediaQuery, {
      mediaID,
    })
    .toPromise()
    .then((res) => {
      if (res.data) currentMedia.value = res.data.getMedia;
    });
};

export const getCollections = (client: Client) => {
  client
    .query<GetCollectionsQueryData, GetCollectionsQueryVars>(
      getCollectionsQuery
    )
    .toPromise()
    .then((res) => {
      if (res.data) {
        collections.value = res.data.getCollections;
      }
    });
};
