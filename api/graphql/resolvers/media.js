const Media = require("../../models/Media");
const Playlist = require("../../models/Playlist");
const AWS = require("aws-sdk");

require("dotenv").config();

module.exports = {
  Query: {
    async getMedia(_, { limit, offset }) {
      try {
        limit = limit ? limit : 0;
        const media = await Media.find().limit(limit).skip(offset);

        return media;
      } catch (err) {
        throw new Error(err);
      }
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

      const playlistCnt = await Playlist.aggregate([
        { $match: { name: "Library" } },
        { $project: { mediaCnt: { $size: "$media" } } },
      ]);

      for (const [i, element] of media.entries()) {
        // Create signed urls for uploads on client side
        element.uploadUrl = s3bucket.getSignedUrl("putObject", {
          Bucket: "media",
          Key: element.location,
          ContentType: element.mediaType,
          Expires: 180,
        });

        const insertRes = await Media.collection.insertOne({
          size: element.size,
          totalTime: element.totalTime,
          mediaNumber: element.mediaNumber,
          mediaCount: element.mediaCount,
          year: element.year,
          dateModified: new Date(),
          dateAdded: new Date(),
          bitRate: element.bitRate,
          sampleRate: element.sampleRate,
          playCount: 0,
          playDate: "",
          rating: element.rating,
          albumRating: 0,
          artworkCount: element.artworkCount,
          name: element.name,
          artist: element.artist,
          albumArtist: element.albumArtist,
          album: element.album,
          genre: element.genre,
          kind: element.kind,
          location: "/" + element.location,
          uploadUrl: element.uploadUrl,
        });

        await Playlist.updateOne(
          { name: "Library" },
          {
            $push: {
              media: {
                order: i + playlistCnt[0].mediaCnt,
                item: insertRes.ops[0]["_id"],
              },
            },
          }
        );

        nMedia.push({ ...insertRes.ops[0], id: insertRes.ops[0]._id });
      }

      return nMedia;
    },
    async addPlay(_, { mediaID }) {
      const media = await Media.findByIdAndUpdate(
        mediaID,
        { $inc: { playCount: 1 }, playDate: new Date().toISOString() },
        { new: true }
      );
      return media;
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
  },
};
