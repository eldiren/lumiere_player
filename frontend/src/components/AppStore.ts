import Loki from "lokijs";
import { writable } from "svelte/store";
import { MediaType, type PlaylistClient } from "../interfaces/media";
import type { User } from "../interfaces/user";
import { emptyMedia } from "../interfaces/media";
import type { Client } from "urql";
import { getCollectionsQuery, getMediaQuery } from "../graphql";
import type { NavNotification } from "../interfaces/navnotification";

import type {
  Media,
  GetCollectionsQueryData,
  GetCollectionsQueryVars,
  GetMediaQueryData,
} from "../interfaces/media";

export const signup = writable(false);
export const forgot = writable(false);
export const fetchingUser = writable(false);
export const currentMedia = writable<Media>(emptyMedia);
export const togglePrevMedia = writable(false);
export const toggleNextMedia = writable(false);
export const openInfo = writable(false);
export const editMedia = writable<Media[]>([emptyMedia]);
export const collections = writable<Media[]>([emptyMedia]);

export const playing = writable(false);
export const vol = writable(0.3);
export const currentTime = writable(0);
export const toggleFullscreen = writable(false);
export const togglePip = writable(false);
export const duration = writable(0);
export const togglePlay = writable(false);
export const appDrawerOpen = writable(false);
export const notificationDrawerOpen = writable(false);

export const navNotifications = (() => {
  const { update, subscribe } = writable<NavNotification[]>([]);

  return {
    subscribe,
    addNavNotification: (n: NavNotification) => {
      update((val) => [...val, n]);
    },

    removeNavNotification: (nId: string) => {
      update((val) => val.filter((n) => n.id !== nId));
    },

    editNotification: (activeID: string, edits: any) => {
      update((val) => {
        let editItm = val.filter((n) => n.id === activeID);
        let nVal = val.filter((n) => n.id !== activeID);
        nVal = [...nVal, { ...editItm[0], ...edits }];

        return nVal;
      });
    },
  };
})();

export const playlist = writable<PlaylistClient>({
  id: "000000000000000000000000",
  name: "Library",
  mediaType: MediaType.Playlist,
  offsetID: "",
  reset: false,
});

export const currentUser = writable<User>({
  _id: "",
} as User);

export const getMedia = (client: Client, mediaID: string) => {
  client
    .query<GetMediaQueryData>(getMediaQuery, {
      mediaID,
    })
    .toPromise()
    .then((res) => {
      if (res.data) currentMedia.set(res.data.getMedia);
    });
};

export const getCollections = (client: Client) => {
  client
    .query<GetCollectionsQueryData, GetCollectionsQueryVars>(
      getCollectionsQuery,
      {}
    )
    .toPromise()
    .then((res) => {
      if (res.data) {
        collections.set(res.data.getCollections);
      }
    });
};

const createDatabase = () => {
  let dbInitialized = false;

  const { set, subscribe } = writable<Loki | null>(null);

  const lokidb = new Loki("db.json", {
    autosave: true,
    autosaveInterval: 5000,
  });

  lokidb.loadDatabase({}, (err) => {
    if (err) {
      console.log(err);
    } else {
      if (lokidb.getCollection("media") === null) lokidb.addCollection("media");
      if (lokidb.getCollection("local") === null) lokidb.addCollection("local");

      set(lokidb);
      dbInitialized = true;
    }
  });

  return {
    subscribe,
    dbInitialized,
    addStorageMedia: (mid: string, loc: string) => {
      const media = lokidb?.getCollection("media");

      if (media) {
        if (loc) media.insert({ id: mid, location: loc });
        lokidb.saveDatabase();
      }
    },
    getLocalMedia: (lID: string): Media | null => {
      if (lokidb) {
        const local = lokidb.getCollection("local");

        const mItem = local.find({ _id: lID });
        if (mItem.length > 0) return mItem[0];
      }

      return null;
    },
    addLocalMedia: (lMedia: Media) => {
      const local = lokidb?.getCollection("local");

      if (local) {
        const mItem = local.find({ _id: lMedia._id });
        
        if (mItem.length < 1) {
          local.insert(lMedia);
          lokidb.saveDatabase();
        }
      }
    },
    isLocal: (mid: string) => {
      if (lokidb) {
        const media = lokidb.getCollection("media");

        const mItem = media.find({ id: mid });

        if (mItem.length > 0) return true;
      }

      return false;
    },
    getLocalFilename: (mid: string) => {
      if (lokidb) {
        const media = lokidb.getCollection("media");

        const mItem = media.find({ id: mid });
        if (mItem.length > 0) return mItem[0].location;
      }

      return "";
    },
  };
};

export const database = createDatabase();
