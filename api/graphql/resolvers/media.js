const Media = require("../../models/Media");
const AWS = require("aws-sdk");
const { Client } = require("@elastic/elasticsearch");
const {
  addLocation,
  addAlbum,
  MediaUpdateType,
  addMediaPost,
} = require("../../util/media");

require("dotenv").config();

const client = new Client({
  node: process.env.ELASTIC_URL,
  auth: {
    username: "elastic",
    password: process.env.ELASTIC_PASSWORD,
  },
});

const parseVal = (val) => {
  if (val === "") val = val;
  else if (!isNaN(val)) val = parseInt(val);
  else if (Date.parse(val)) val = new Date(val);

  return val;
};

module.exports = {
  Query: {
    async getMedia(_, { mediaID }) {
      try {
        const media = await Media.findById(mediaID).populate("parents.parent");

        return addLocation([media])[0];
      } catch (err) {
        throw new Error(err);
      }
    },
    async search(_, { query, limit }) {
      const { body } = await client.search({
        index: "lumiereplayer",
        body: {
          query: {
            simple_query_string: {
              query: query,
              fields: [],
            },
          },
        },
      });

      res = body.hits.hits.map((hit) => {
        return hit._id;
      });

      const media = await Media.find({ _id: { $in: res } }).populate(
        "parents.parent"
      );

      return addLocation(media);
    },
  },
  Mutation: {
    async createMediaUrls(_, { fileNames }, context) {
      let pUrls = [];
      const s3bucket = new AWS.S3({
        endpoint: process.env.S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_ACCESS_SECRET_KEY,
        },
        s3ForcePathStyle: true,
        signatureVersion: "v4",
        params: {
          Bucket: "media",
          ACL: "public-read",
        },
      });

      for (const f of fileNames) {
        pUrls.push(
          s3bucket.getSignedUrl("putObject", {
            Bucket: "media",
            Key: "newfiles/" + f,
            ContentType: f.endsWith("mp3") ? "audio/mpeg" : "video/mp4",
            Expires: 180,
          })
        );
      }

      return pUrls;
    },
    async addPlay(_, { mediaID }) {
      let media = await Media.findOneAndUpdate(
        {
          _id: mediaID,
          "metadata.name": "playCount",
        },
        { $inc: { "metadata.$.value": 1 } },
        { new: true }
      );
      if (!media) {
        await Media.findByIdAndUpdate(
          mediaID,
          { $push: { metadata: { name: "playCount", value: 1 } } },
          { new: true }
        );
      }
      media = await Media.findOneAndUpdate(
        {
          _id: mediaID,
          "metadata.name": "playDate",
        },
        { "metadata.$.value": new Date() },
        { new: true }
      );
      if (!media) {
        await Media.findByIdAndUpdate(
          mediaID,
          {
            $push: {
              metadata: { name: "playDate", value: new Date() },
            },
          },
          { new: true }
        );
      }
      return addLocation([media])[0];
    },
    async changeRating(_, { mediaID, rating }) {
      const nMedia = await Media.findByIdAndUpdate(
        mediaID,
        { $set: { rating } },
        { new: true }
      );

      if (nMedia) return nMedia;

      throw new Error("Media doesn't exist.");
    },
    async addBookmark(_, { mediaID, note, time }) {
      const nMedia = await Media.findByIdAndUpdate(
        mediaID,
        { $push: { bookmarks: { note, time } } },
        { new: true }
      );

      if (nMedia) return nMedia;
    },
    async removeBookmark(_, { mediaID, time }) {
      const nMedia = await Media.findByIdAndUpdate(
        mediaID,
        { $pull: { bookmarks: { time } } },
        { new: true }
      );

      if (nMedia) return nMedia;
    },
    async updateMedia(_, { mediaID, updates }) {
      const oMedia = await Media.find({ _id: { $in: mediaID } });

      let nMedia = [];

      const nameIdx = updates.findIndex((d) => d.name === "name");
      const tagsIdx = updates.findIndex((d) => d.name === "tags");

      for (i = 0; i < oMedia.length; i++) {
        let nMeta = oMedia[i].metadata.slice();

        for (j = 0; j < updates.length; j++) {
          let metaVal = { name: updates[j].name, value: updates[j].value };

          if (
            [
              "name",
              "tags",
              "location",
              "playDate",
              "playCount",
              "size",
              "totalTime",
              "kind",
            ].includes(metaVal.name)
          )
            continue;

          switch (updates[j].edit) {
            case MediaUpdateType.ADD:
            case MediaUpdateType.EDIT:
              const mIdx = nMeta.findIndex((d) => d.name === metaVal.name);
              if (mIdx > -1) nMeta[mIdx].value = metaVal.value;
              else {
                metaVal.value = parseVal(metaVal.value);

                nMeta.unshift(metaVal);
              }
              break;
            case MediaUpdateType.DELETE:
              nMeta = nMeta.filter((d) => d.name !== metaVal.name);
              break;
          }
        }

        const uMedia = await Media.findByIdAndUpdate(
          oMedia[i].id,
          {
            name: nameIdx > -1 ? updates[nameIdx].value : oMedia[i].name,
            dateModified: new Date(),
            metadata: nMeta,
            tags: tagsIdx > -1 ? updates[tagsIdx].value : oMedia[i].tags,
          },
          { new: true, populate: { path: "parents.parent" } }
        );

        nMedia.push(uMedia);
      }

      if (nMedia) {
        addAlbum(nMedia);

        return nMedia;
      }
    },
    async addMediaFromFolder(_, { folder }) {
      const s3 = new AWS.S3({
        endpoint: process.env.S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_ACCESS_SECRET_KEY,
        },
        s3ForcePathStyle: true,
        signatureVersion: "v4",
        params: {
          Bucket: "media",
          ACL: "public-read",
        },
      });

      const params = {
        Bucket: "media",
        Delimiter: "/",
        Prefix: folder + "/",
      };

      const data = await s3.listObjects(params).promise();

      for (let index = 0; index < data["Contents"].length; index++) {
        const mediaLocation = `/${data["Contents"][index]["Key"]}`;

        const mediaItem = await Media.aggregate([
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
          {
            $match: {
              $or: [
                { location: encodeURI(mediaLocation) },
                { location: mediaLocation },
              ],
            },
          },
        ]).allowDiskUse(true);

        if (!mediaItem.length) {
          addMediaPost({
            body: {
              EventName: "s3:ObjectCreated:Put",
              Key: `media${mediaLocation}`,
              Records: [
                {
                  eventVersion: "2.0",
                  eventSource: "minio:s3",
                  awsRegion: "",
                  eventTime: new Date(),
                  eventName: "s3:ObjectCreated:Put",
                  userIdentity: {},
                  requestParameters: {},
                  responseElements: {},
                  s3: {},
                  source: {},
                },
              ],
            },
          });
        }
      }

      return true;
    },
  },
};
