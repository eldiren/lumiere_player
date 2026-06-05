import { env } from "$env/dynamic/private";
import { Media, MediaModel } from "$lib/server/models/Media";
import { parseFromTokenizer, type IAudioMetadata } from "music-metadata";
import https from "https";
import { type IncomingHttpHeaders } from "http";
import { S3Client } from "@aws-sdk/client-s3";
import { makeTokenizer, type IS3Options } from "@tokenizer/s3";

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

export type ListenBrainzTrackDictType = {
  track_name: string;
  media_player?: string;
  media_player_version?: string;
  artist_name?: string;
  release_name?: string;
}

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
    m.artwork = m.artwork.map((v: string) => `${env.STORAGE_URL}/media${v}`);

    for (let i = 0; i < m.metadata.length; i++) {
      if (m.metadata[i].name === "location")
        m.metadata[i].value = `${env.STORAGE_URL}/media${m.metadata[i].value}`;
    }

    return m;
  });

  return media;
};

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
        const nAlbumID = await MediaModel.collection.insertOne({
          dateModified: new Date(),
          dateAdded: new Date(),
          mediaType: MediaType.ALBUM,
          rating: 0,
          name: album.value,
          metadata: media[i].metadata?.filter((m) =>
            ["artist", "artworkCount", "year"].includes(m.name)
          ),
          tags: [],
          parents: [],
          bookmarks: [],
          acl: [],
          artwork: [],
          description: ""
        });

        const nAlbum = await MediaModel.findById(nAlbumID.insertedId);

        if (nAlbum) {
          await MediaModel.findByIdAndUpdate(media[i]._id, {
            $push: {
              parents: {
                parent: nAlbum._id,
                ancestors: [nAlbum._id],
                order: ""
              }
            }
          });
        }
      } else {
        await MediaModel.findByIdAndUpdate(media[i]._id, {
          $push: {
            parents: {
              parent: albumMedia._id,
              ancestors: [albumMedia._id, ...albumMedia.parents.map((p) => p.parent)],
              order: ""
            }
          }
        });
      }
    }
  }
};

export const generateOrder = (prev: string, next: string) => {
  let p: number = 0,
    n: number = 0,
    pos: number,
    str: string;

  for (pos = 0; p == n; pos++) {
    // find leftmost non-matching character
    p = pos < prev.length ? prev.charCodeAt(pos) : 96;
    n = pos < next.length ? next.charCodeAt(pos) : 123;
  }

  str = prev.slice(0, pos - 1); // copy identical part of string

  if (p == 96) {
    // prev string equals beginning of next
    while (n == 97) {
      // next character is 'a'
      n = pos < next.length ? next.charCodeAt(pos++) : 123; // get char from next
      str += "a"; // insert an 'a' to match the 'a'
    }
    if (n == 98) {
      // next character is 'b'
      str += "a"; // insert an 'a' to match the 'b'
      n = 123; // set to end of alphabet
    }
  } else if (p + 1 == n) {
    // found consecutive characters
    str += String.fromCharCode(p); // insert character from prev
    n = 123; // set to end of alphabet
    while ((p = pos < prev.length ? prev.charCodeAt(pos++) : 96) == 122) {
      // p='z'
      str += "z"; // insert 'z' to match 'z'
    }
  }

  return str + String.fromCharCode(Math.ceil((p + n) / 2)); // append middle character
};

const makeS3TestDataTokenizer = async (key: string, options: IS3Options) => {
  const s3 = new S3Client({
    endpoint: env.S3_ENDPOINT!,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_ACCESS_SECRET_KEY!
    }
  });

  return await makeTokenizer(
    s3,
    {
      Bucket: "media",
      Key: key
    },
    options
  );
};

export const addMediaPost = async (req: Request, _res?: Response) => {
  const mediaUrl = `${env.S3_ENDPOINT!}/${req.body.Key}`;
  const location = req.body.Key.split("/").slice(1).join("/");
  const fileName = location.split("/").slice(-1)[0];
  let headers: IncomingHttpHeaders;
  let metadata: IAudioMetadata;

  try {
    headers = await new Promise((resolve) => {
      https.get(mediaUrl, (res) => {
        resolve({
          contentType: res.headers["Content-Type"],
          contentLength: res.headers["Content-Length"]
        });
      });
    });
    const s3Tokenizer = await makeS3TestDataTokenizer(mediaUrl, { disableChunked: false });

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
    value: parseInt(headers.contentLength as string)
  });
  metadataInput.push({
    name: "location",
    value: `/${location}`
  });

  metadataInput.push({
    name: "kind",
    value: (() => {
      if (req.body.Key.endsWith("mp4")) return "MPEG-4 video file";
      if (req.body.Key.endsWith("mp3")) return "MPEG audio file";
      return "";
    })()
  });

  const insertRes = await MediaModel.collection.insertOne({
    dateModified: new Date(),
    dateAdded: new Date(),
    mediaType: req.body.Key.endsWith("mp3") ? MediaType.TRACK : MediaType.VIDEO,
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
