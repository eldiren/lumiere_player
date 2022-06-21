const Media = require("../models/Media");
const mm = require("music-metadata");
const { makeTokenizer } = require("@tokenizer/http");
const https = require("https");

require("dotenv").config();

const MediaType = {
  TRACK: 0,
  VIDEO: 1,
  PLAYLIST: 2,
  ALBUM: 3,
  COLLECTION: 4,
};

const MediaUpdateType = {
  ADD: 0,
  EDIT: 1,
  DELETE: 2,
};

const flattenMetadataQuery = [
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
                    v: "$$this.value",
                  },
                ],
              ],
            },
          },
        },
      },
    },
  },
  {
    $replaceRoot: {
      newRoot: {
        $mergeObjects: ["$$ROOT", "$metadataflat"],
      },
    },
  },
];

const addLocation = (mediaList) => {
  const media = mediaList.map((m) => {
    for (let i = 0; i < m.metadata.length; i++) {
      if (m.metadata[i].name === "location")
        m.metadata[
          i
        ].value = `${process.env.S3_ENDPOINT}/media${m.metadata[i].value}`;
    }
    return m;
  });

  return media;
};

const addAlbum = async (media) => {
  for (let i = 0; i < media.length; i++) {
    const album = media[i].metadata.filter((m) => m.name === "album").pop();

    if (album) {
      const albumMedia = await Media.findOne({
        name: album.value,
        mediaType: MediaType.ALBUM,
      });

      if (!albumMedia) {
        await Media.collection.insertOne({
          dateModified: new Date(),
          dateAdded: new Date(),
          mediaType: MediaType.ALBUM,
          rating: 0,
          name: album.value,
          metadata: media[i].metadata.filter((m) =>
            ["artist", "artworkCount", "year"].includes(m.name)
          ),
          tags: [],
          parents: [],
          bookmarks: [],
        });
      }
    }
  }
};

const addMediaPost = async (req, res) => {
  const mediaUrl = `${process.env.S3_ENDPOINT}/${req.body.Key}`;
  const location = req.body.Key.split("/").slice(1).join("/");
  const fileName = location.split("/").slice(-1)[0];
  let headers = undefined;
  let httpTokenizer = undefined;
  let metadata = undefined;

  try {
    headers = await new Promise((resolve) => {
      https.get(mediaUrl, (res) => {
        resolve({
          contentType: res.headers["content-type"],
          contentLength: res.headers["content-length"],
        });
      });
    });
    httpTokenizer = await makeTokenizer(mediaUrl);
    metadata = await mm.parseFromTokenizer(httpTokenizer);
  } catch (err) {
    console.log(err);
    return;
  }

  let metadataInput = [];

  if (metadata.format.duration)
    metadataInput.push({
      name: "totalTime",
      value: Math.floor(metadata.format.duration * 1000),
    });
  if (metadata.format.bitrate)
    metadataInput.push({
      name: "bitrate",
      value: Math.floor(metadata.format.bitrate / 1000),
    });
  if (metadata.format.sampleRate)
    metadataInput.push({
      name: "sampleRate",
      value: metadata.format.sampleRate,
    });
  if (metadata.common.artist)
    metadataInput.push({
      name: "artist",
      value: metadata.common.artist,
    });
  if (metadata.common.albumartist)
    metadataInput.push({
      name: "albumArtist",
      value: metadata.common.albumartist,
    });
  if (metadata.common.album)
    metadataInput.push({
      name: "album",
      value: metadata.common.album,
    });
  if (metadata.common.genre)
    metadataInput.push({
      name: "genre",
      value: metadata.common.genre[0],
    });
  if (metadata.common.year)
    metadataInput.push({ name: "year", value: metadata.common.year });
  if (metadata.common.track.no)
    metadataInput.push({
      name: "mediaNumber",
      value: metadata.common.track.no,
    });
  if (metadata.common.track.of)
    metadataInput.push({
      name: "mediaCount",
      value: metadata.common.track.of,
    });
  if (metadata.common.disk.no)
    metadataInput.push({
      name: "diskNumber",
      value: metadata.common.disk.no,
    });
  if (metadata.common.disk.of)
    metadataInput.push({
      name: "diskCount",
      value: metadata.common.disk.of,
    });
  if (metadata.common.picture)
    metadataInput.push({
      name: "artworkCount",
      value: metadata.common.picture.length,
    });
  metadataInput.push({
    name: "mediatype",
    value: headers.contentType,
  });
  metadataInput.push({
    name: "size",
    value: parseInt(headers.contentLength),
  });
  metadataInput.push({
    name: "location",
    value: `/${location}`,
  });

  metadataInput.push({
    name: "kind",
    value: (() => {
      if (req.body.Key.endsWith("mp4")) return "MPEG-4 video file";
      if (req.body.Key.endsWith("mp3")) return "MPEG audio file";
      return "";
    })(),
  });

  const insertRes = await Media.collection.insertOne({
    dateModified: new Date(),
    dateAdded: new Date(),
    mediaType: req.body.Key.endsWith("mp3") ? MediaType.TRACK : MediaType.VIDEO,
    rating: 0,
    name: metadata.common.title
      ? metadata.common.title
      : fileName.split(".")[0],
    metadata: metadataInput,
    tags: [],
    parents: [],
    bookmarks: [],
  });

  if (insertRes.ops[0]) {
    addAlbum([insertRes.ops[0]]);
  }
};

module.exports = {
  MediaType,
  MediaUpdateType,
  addLocation,
  addAlbum,
  addMediaPost,
  flattenMetadataQuery,
};
