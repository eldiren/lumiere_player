const Media = require("../../models/Media");
const AWS = require("aws-sdk");
const { Client } = require("@elastic/elasticsearch");
const mediautils = require("../../util/media");
const { addLocation, addAlbum } = require("../../util/media");

require("dotenv").config();

const client = new Client({
  node: process.env.ELASTIC_URL,
  auth: {
    username: "elastic",
    password: process.env.ELASTIC_PASSWORD,
  },
});

module.exports = {
  Query: {
    async getMedia(_, { mediaID }) {
      try {
        const media = await Media.findById(mediaID).populate("parents.parent");

        return mediautils.addLocation([media])[0];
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

      return mediautils.addLocation(media);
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
    async updateMedia(_, { mediaID, media }) {
      const frozenMeta = [
        "location",
        "playDate",
        "playCount",
        "size",
        "totalTime",
        "kind",
      ];
      const oMedia = await Media.findById(mediaID);

      const nMedia = await Media.findByIdAndUpdate(
        mediaID,
        {
          name: media.name,
          dateModified: new Date(),
          metadata: [
            ...oMedia.metadata.filter((m) => frozenMeta.includes(m.name)),
            ...media.metadata
              .filter((m) => !frozenMeta.includes(m.name))
              .map((m) => {
                if (m.value === "") m.value = m.value;
                else if (!isNaN(m.value)) m.value = parseInt(m.value);
                else if (Date.parse(m.value)) m.value = new Date(m.value);

                return m;
              }),
          ],
          tags: media.tags,
        },
        { new: true, populate: { path: "parents.parent" } }
      );

      if (nMedia) {
        addAlbum(nMedia);

        return nMedia;
      }
    },
  },
};
