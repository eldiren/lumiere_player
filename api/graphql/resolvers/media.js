const Media = require("../../models/Media");
const AWS = require("aws-sdk");
const { Client } = require("@elastic/elasticsearch");
const mediautils = require("../../util/media");
const { addLocation } = require("../../util/media");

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
        const media = await Media.findById(mediaID);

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

      const media = await Media.find({ _id: { $in: res } });

      return mediautils.addLocation(media);
    },
  },
  Mutation: {
    async addMedia(_, { media }, context) {
      let nMedia = [];
      let s3bucket = new AWS.S3({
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

      for (const [i, element] of media.entries()) {
        element.metadata.forEach((v, i) => {
          if (v.name === "location")
            element.metadata[i].value = "/newfiles/" + v.value;
        });
        // Create signed urls for uploads on client side
        element.uploadUrl = s3bucket.getSignedUrl("putObject", {
          Bucket: "media",
          Key: element.metadata
            .find((e) => e.name === "location")
            .value.substring(1),
          ContentType: element.metadata.find((e) => e.name === "mediatype")
            .value,
          Expires: 180,
        });

        const insertRes = await Media.collection.insertOne({
          dateModified: new Date(),
          dateAdded: new Date(),
          mediaType: element.mediaType,
          rating: element.rating,
          name: element.name,
          metadata: element.metadata,
          tags: element.tags,
          parents: element.parents,
          bookmarks: [],
          uploadUrl: element.uploadUrl,
        });

        nMedia.push({ ...insertRes.ops[0], id: insertRes.ops[0]._id });
      }

      return nMedia;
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
  },
};
