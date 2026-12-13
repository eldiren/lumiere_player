import mongoose from "mongoose";
import { Media, MediaModel } from "$lib/server/models/Media";
import { parseFromTokenizer, type IAudioMetadata } from "music-metadata";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { makeTokenizer, type IS3Options } from "@tokenizer/s3";
import { makeS3Client, storageBucket, storagePrefix } from "./storage";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";

export enum MediaType {
  TRACK = 0,
  VIDEO,
  PLAYLIST,
  ALBUM,
  COLLECTION,
  YOUTUBE
}

export const MediaUpdateType = {
  ADD: 0,
  EDIT: 1,
  DELETE: 2
};

export const CollectionPositionType = {
  FRONT: 0,
  BACK: 1
};

// A stored path is handed to clients as a bare URL (`addLocation()` only prefixes
// STORAGE_URL, it never encodes), so any character with a meaning in a URL or a
// filesystem breaks the file: `?`/`#` truncate the URL, `%` starts an escape, `/`
// and `\` invent folder levels, and `: * " < > |` are illegal on Windows. Spaces
// are deliberately kept — they survive both fine and the layout depends on them.
//
// Separators become "-" so the words either side stay apart; the rest are
// dropped. Keep this in sync with `scripts/fix-media-paths.mjs`, which repairs
// paths written before this existed.
export const safePathSegment = (value: unknown) =>
  String(value ?? "")
    .replace(/\s*[/\\:]+\s*/g, "-")
    .replace(/[?#%*"<>|\u0000-\u001f]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 150)
    .trim();

export type ListenBrainzTrackDictType = {
  track_name: string;
  media_player?: string;
  media_player_version?: string;
  artist_name?: string;
  release_name?: string;
};

export const flattenMetadataQuery = [
  {
    $addFields: {
      metadataflat: {
        $arrayToObject: {
          $reduce: {
            input: "$metadata",
            initialValue: [],
            in: {
              $concatArrays: [
                "$$value",
                [
                  {
                    k: "$$this.name",
                    v: "$$this.value"
                  }
                ]
              ]
            }
          }
        }
      }
    }
  },
  {
    $replaceRoot: {
      newRoot: {
        $mergeObjects: ["$$ROOT", "$metadataflat"]
      }
    }
  }
];

export const addLocation = (mediaList: Media[]) => {
  const media = mediaList.map((m) => {
    m.artwork = m.artwork.map((v: string) => `${storagePrefix()}${v}`);

    for (let i = 0; i < m.metadata.length; i++) {
      if (m.metadata[i].name === "location")
        m.metadata[i].value = `${storagePrefix()}${m.metadata[i].value}`;
      // Subtitles uploaded through the app are stored bucket-relative ("/subtitles/x_en.vtt").
      // Entries typed in by hand may already be a full URL, so only prefix the relative form.
      else if (
        m.metadata[i].name === "subtitle" &&
        typeof m.metadata[i].value === "string" &&
        m.metadata[i].value.startsWith("/")
      )
        m.metadata[i].value = `${storagePrefix()}${m.metadata[i].value}`;
    }

    return m;
  });

  return media;
};

// Add `parentID` to a media item's parents, once. The `$ne` guard is the condition of the
// write itself rather than a read-then-write, so re-running ingest over a track that is
// already filed under the album is a no-op instead of a second, identical parent entry.
// A duplicate would also break reordering: `parents.$` only updates the first match.
const linkParent = async (
  mediaID: mongoose.Types.ObjectId,
  parentID: mongoose.Types.ObjectId,
  order = ""
) =>
  MediaModel.updateOne(
    { _id: mediaID, "parents.parent": { $ne: parentID } },
    { $push: { parents: { parent: parentID, order } } }
  );

export const addAlbum = async (media: Media[]) => {
  for (let i = 0; i < media.length; i++) {
    const album = media[i].metadata?.filter((m) => m.name === "album").pop();

    if (album) {
      const albumData = media[i].parents.find(
        (p) => (p.parent as Media)?.mediaType === MediaType.ALBUM
      );

      if (albumData) {
        if ((albumData.parent as Media)?.name === album.value) continue;
        else {
          await MediaModel.findByIdAndUpdate(media[i]._id, {
            $pull: { parents: { parent: albumData.parent?._id } }
          });
        }
      }

      const albumMedia = await MediaModel.findOne({
        name: album.value,
        mediaType: MediaType.ALBUM
      });

      if (!albumMedia) {
        // Tracks downloaded from a YouTube playlist carry its ID; the album made for the
        // playlist records it as its own youtubeID.
        const playlistID = media[i].metadata?.find((m) => m.name === "youtubePlaylistID")?.value;

        const nAlbumID = await MediaModel.collection.insertOne({
          dateModified: new Date(),
          dateAdded: new Date(),
          mediaType: MediaType.ALBUM,
          rating: 0,
          name: album.value,
          metadata: [
            ...(media[i].metadata?.filter((m) =>
              ["artist", "artworkCount", "year"].includes(m.name)
            ) ?? []),
            ...(playlistID ? [{ name: "youtubeID", value: playlistID }] : [])
          ],
          tags: [],
          parents: [],
          bookmarks: [],
          acl: [],
          artwork: [],
          description: ""
        });

        const nAlbum = await MediaModel.findById(nAlbumID.insertedId);

        if (nAlbum) await linkParent(media[i]._id, nAlbum._id);
      } else {
        await linkParent(media[i]._id, albumMedia._id);
      }
    }
  }
};

// `parents[].order` is a fractional index (https://www.npmjs.com/package/fractional-indexing):
// a sortable key placed strictly between two neighbours so an insert or reorder only ever
// writes a single document. "" denotes an open boundary (start or end of the list).
//
// Keys can only grow when items are repeatedly inserted into the same gap; when one crosses
// ORDER_KEY_MAX_LEN the collection is rebalanced (see rebalanceCollection in playlists.ts).
export const ORDER_KEY_MAX_LEN = 12;

export const generateOrder = (prev: string, next: string) =>
  generateKeyBetween(prev || null, next || null);

// `count` ascending keys strictly between `prev` and `next` — places a block of items in one gap.
export const generateOrders = (prev: string, next: string, count: number) =>
  generateNKeysBetween(prev || null, next || null, count);

// `count` evenly spaced keys spanning the whole range — used to recompact a collection.
export const generateOrderKeys = (count: number) => generateNKeysBetween(null, null, count);

// Pre-fractional-indexing keys were bare a–z strings and aren't valid library keys, so they
// make generateKeyBetween throw. Detect them so the collection can be migrated on first write.
export const isValidOrderKey = (key: string) => {
  try {
    generateKeyBetween(key || null, null);
    return true;
  } catch {
    return false;
  }
};

const makeS3TestDataTokenizer = async (key: string, options: IS3Options) =>
  await makeTokenizer(makeS3Client(), { Bucket: storageBucket(), Key: key }, options);

// Called from the bucket's object-created webhook (`POST /upload`). `eventKey` is the
// event's `Key`, which is `<bucket>/<object key>`. Everything is read through the
// authenticated S3 client, so this works whether or not the bucket is public.
export const addMediaPost = async (eventKey: string) => {
  const location = eventKey.split("/").slice(1).join("/");
  const fileName = location.split("/").slice(-1)[0];
  let headers: { contentType?: string; contentLength?: number };
  let metadata: IAudioMetadata;

  try {
    const head = await makeS3Client().send(
      new HeadObjectCommand({ Bucket: storageBucket(), Key: location })
    );
    headers = { contentType: head.ContentType, contentLength: head.ContentLength };
    const s3Tokenizer = await makeS3TestDataTokenizer(location, { disableChunked: false });

    metadata = await parseFromTokenizer(s3Tokenizer);
  } catch (err) {
    console.log(err);
    return;
  }

  let metadataInput: { name: string; value: any }[] = [];

  if (metadata?.format.duration)
    metadataInput.push({
      name: "totalTime",
      value: Math.floor(metadata?.format.duration * 1000)
    });
  if (metadata?.format.bitrate)
    metadataInput.push({
      name: "bitrate",
      value: Math.floor(metadata?.format.bitrate / 1000)
    });
  if (metadata?.format.sampleRate)
    metadataInput.push({
      name: "sampleRate",
      value: metadata?.format.sampleRate
    });
  if (metadata?.common.artist)
    metadataInput.push({
      name: "artist",
      value: metadata?.common.artist
    });
  if (metadata?.common.albumartist)
    metadataInput.push({
      name: "albumArtist",
      value: metadata?.common.albumartist
    });
  if (metadata?.common.album)
    metadataInput.push({
      name: "album",
      value: metadata?.common.album
    });
  if (metadata?.common.genre)
    metadataInput.push({
      name: "genre",
      value: metadata?.common.genre[0]
    });
  if (metadata?.common.year) metadataInput.push({ name: "year", value: metadata?.common.year });
  if (metadata?.common.track.no)
    metadataInput.push({
      name: "mediaNumber",
      value: metadata?.common.track.no
    });
  if (metadata?.common.track.of)
    metadataInput.push({
      name: "mediaCount",
      value: metadata?.common.track.of
    });
  if (metadata?.common.disk.no)
    metadataInput.push({
      name: "diskNumber",
      value: metadata?.common.disk.no
    });
  if (metadata?.common.disk.of)
    metadataInput.push({
      name: "diskCount",
      value: metadata?.common.disk.of
    });
  if (metadata?.common.picture)
    metadataInput.push({
      name: "artworkCount",
      value: metadata?.common.picture.length
    });
  metadataInput.push({
    name: "mediatype",
    value: headers.contentType
  });
  metadataInput.push({
    name: "size",
    value: headers.contentLength
  });
  metadataInput.push({
    name: "location",
    value: `/${location}`
  });

  metadataInput.push({
    name: "kind",
    value: (() => {
      if (location.endsWith("mp4")) return "MPEG-4 video file";
      if (location.endsWith("mp3")) return "MPEG audio file";
      return "";
    })()
  });

  const insertRes = await MediaModel.collection.insertOne({
    dateModified: new Date(),
    dateAdded: new Date(),
    mediaType: location.endsWith("mp3") ? MediaType.TRACK : MediaType.VIDEO,
    rating: 0,
    name: metadata?.common.title ? metadata?.common.title : fileName.split(".")[0],
    metadata: metadataInput,
    tags: [],
    parents: [],
    bookmarks: [],
    acl: []
  });

  const nMedia = await MediaModel.findById(insertRes.insertedId).populate({
    path: "parents.parent",
    model: "Media"
  });

  if (nMedia) {
    addAlbum([nMedia]);
  }
};
