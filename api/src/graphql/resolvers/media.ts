import { Media, MediaModel } from "../../models/Media";
import AWS from "aws-sdk";
import { Client } from "@elastic/elasticsearch";
import moment from "moment";
import { Request } from "express";
import Anything from "../anytype";
import { Context } from "../../interfaces/context";
import { authCheck } from "../../util/check-auth";
import axios from "axios";
import mongoose from "mongoose";

import {
  Resolver,
  Query,
  Mutation,
  Arg,
  Int,
  Field,
  InputType,
  ID,
  Float,
  Authorized,
  Ctx,
} from "type-graphql";

import {
  addLocation,
  addAlbum,
  MediaUpdateType,
  addMediaPost,
  flattenMetadataQuery,
  MediaType,
} from "../../util/media";

require("dotenv").config();

const client = new Client({
  node: process.env.ELASTIC_URL!,
  auth: {
    username: "elastic",
    password: process.env.ELASTIC_PASSWORD!,
  },
});

const parseVal = (val: any) => {
  var dateFormats = [
    moment.ISO_8601,
    "MM/DD/YYYY",
    "DD/MM/YYYY",
    "YYYY-MM-DD",
    "YYYY.MM.DD",
  ];

  if (val === "") val = val;
  else if (!isNaN(val)) val = parseInt(val);
  else if (moment(val, dateFormats, true).isValid()) val = new Date(val);

  return val;
};

@InputType()
class MediaUpdateInput {
  @Field()
  name: string;

  @Field(() => Anything)
  value: any;

  @Field(() => Int)
  edit: number;
}

@Resolver()
export class MediaResolvers {
  @Authorized()
  @Query(() => Media, { nullable: true })
  async getMedia(
    @Ctx() context: Context,
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("name", { nullable: true }) name: string,
    @Arg("mediaType", () => Int, { nullable: true }) mediaType: number
  ) {
    const userID = (context.req.session as any).userID;

    try {
      const query =
        mediaType === MediaType.ALBUM
          ? {
              name,
              mediaType,
              acl: await authCheck(userID),
            }
          : {
              _id: mediaID,
              acl: await authCheck(userID),
            };

      let media = await MediaModel.findOne(query).populate({
        path: "parents.parent",
        model: "Media",
      });

      if (media) return addLocation([media])[0];
    } catch (err) {
      console.log(err);
    }

    return null;
  }

  @Authorized()
  @Query(() => [Media])
  async search(
    @Ctx() context: Context,
    @Arg("query") query: string,
    @Arg("limit", () => Int) limit: number,
    @Arg("offset", () => Int) offset: number,
    @Arg("youtube", { nullable: true }) youtube?: boolean
  ) {
    let ytMedia: Media[] = [];
    const userID = (context.req.session as any).userID;

    const { body } = await client.search({
      index: "lumiereplayer",
      sort: "_id:asc",
      from: offset,
      size: offset + limit,
      body: {
        query: {
          simple_query_string: {
            query: `"${query}"`,
            fields: [],
          },
        },
      },
    });

    let res = body.hits.hits.map((hit) => {
      return hit._id;
    });

    const media = await MediaModel.find({
      _id: { $in: res },
      acl: await authCheck(userID),
    }).populate("parents.parent");

    if (youtube) {
      const ytSearch = await axios.get(
        `https://yt.lemnoslife.com/noKey/search?part=snippet&q=${query}&type=video&maxResults=${limit}`
      );

      if (ytSearch) {
        const vIDs = ytSearch.data.items.map((itm) => itm.id.videoId);
        const ytVidList = await axios.get(
          `https://yt.lemnoslife.com/noKey/videos?part=snippet&id=${vIDs}`
        );
        const ytChapters = await axios.get(
          `https://yt.lemnoslife.com/videos?part=chapters&id=${vIDs}`
        );

        if (ytChapters && ytVidList && ytChapters.data && ytVidList.data) {
          for (let i = 0; i < ytVidList.data.items.length; i++) {
            ytMedia.push({
              _id: new mongoose.Types.ObjectId(),
              rating: 0,
              name: ytVidList.data.items[i].snippet.title,
              bookmarks: ytChapters.data.items[i].chapters.chapters.map(
                (c: { title: string; time: number }) => ({
                  note: c.title,
                  time: c.time,
                })
              ),
              mediaType: MediaType.YOUTUBE,
              metadata: [
                { name: "youtubeID", value: ytVidList.data.items[i].id },
                {
                  name: "artist",
                  value: ytVidList.data.items[i].snippet.channelTitle,
                },
                {
                  name: "description",
                  value: ytVidList.data.items[i].snippet.description,
                },
                {
                  name: "year",
                  value: new Date(
                    ytVidList.data.items[i].snippet.publishedAt
                  ).getFullYear(),
                },
              ],
              dateAdded: new Date(ytVidList.data.items[i].snippet.publishedAt),
              tags: ytVidList.data.items[i].snippet.tags
                ? ytVidList.data.items[i].snippet.tags
                : [],
              acl: [],
              dateModified: new Date(),
              parents: [],
              local: () => false,
            });
          }
        }
      }
    }

    return [...addLocation(media), ...ytMedia];
  }

  @Authorized()
  @Mutation(() => [String])
  async createMediaUrls(
    @Arg("fileNames", () => [String], { nullable: "items" }) fileNames: string[]
  ) {
    let pUrls: string[] = [];
    const s3bucket = new AWS.S3({
      endpoint: process.env.S3_ENDPOINT!,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_ACCESS_SECRET_KEY!,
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
  }

  @Authorized()
  @Mutation(() => Media)
  async addPlay(@Arg("mediaID", () => ID) mediaID: string) {
    let media = await MediaModel.findOneAndUpdate(
      {
        _id: mediaID,
        "metadata.name": "playCount",
      },
      { $inc: { "metadata.$.value": 1 } },
      { new: true }
    );

    if (!media) {
      await MediaModel.findByIdAndUpdate(
        mediaID,
        { $push: { metadata: { name: "playCount", value: 1 } } },
        { new: true }
      );
    }

    media = await MediaModel.findOneAndUpdate(
      {
        _id: mediaID,
        "metadata.name": "playDate",
      },
      { "metadata.$.value": new Date() },
      { new: true }
    );

    if (!media) {
      media = await MediaModel.findByIdAndUpdate(
        mediaID,
        {
          $push: {
            metadata: { name: "playDate", value: new Date() },
          },
        },
        { new: true }
      );
    }

    if (media) return addLocation([media])[0];
    else throw new Error("Media not found.");
  }

  @Authorized()
  @Mutation(() => Media)
  async changeRating(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("rating", () => Int) rating: number
  ) {
    const nMedia = await MediaModel.findByIdAndUpdate(
      mediaID,
      { $set: { rating } },
      { new: true }
    );

    if (nMedia) return nMedia;

    throw new Error("Media doesn't exist.");
  }

  @Authorized()
  @Mutation(() => Media)
  async addBookmark(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("note") note: string,
    @Arg("time", () => Float) time: number
  ) {
    const nMedia = await MediaModel.findByIdAndUpdate(
      mediaID,
      { $push: { bookmarks: { note, time } } },
      { new: true }
    );

    if (nMedia) return nMedia;

    throw new Error("Media doesn't exist.");
  }

  @Authorized()
  @Mutation(() => Media)
  async removeBookmark(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("time", () => Float) time: number
  ) {
    const nMedia = await MediaModel.findByIdAndUpdate(
      mediaID,
      { $pull: { bookmarks: { time } } },
      { new: true }
    );

    if (nMedia) return nMedia;

    throw new Error("Media doesn't exist.");
  }

  @Authorized()
  @Mutation(() => [Media])
  async updateMedia(
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    @Arg("updates", () => [MediaUpdateInput], { nullable: "items" })
    updates: MediaUpdateInput[]
  ) {
    const oMedia = await MediaModel.find({ _id: { $in: mediaID } });

    let nMedia: Media[] = [];

    const nameIdx = updates.findIndex((d) => d.name === "name");
    const tagsIdx = updates.findIndex((d) => d.name === "tags");

    for (let i = 0; i < oMedia.length; i++) {
      let nMeta = oMedia[i].metadata.slice();

      for (let j = 0; j < updates.length; j++) {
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
            if (mIdx > -1) nMeta[mIdx].value = parseVal(metaVal.value);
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

      const uMedia = await MediaModel.findByIdAndUpdate(
        oMedia[i].id,
        {
          name: nameIdx > -1 ? updates[nameIdx].value : oMedia[i].name,
          dateModified: new Date(),
          metadata: nMeta,
          tags: tagsIdx > -1 ? updates[tagsIdx].value : oMedia[i].tags,
        },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      if (uMedia) nMedia.push(uMedia);
    }

    if (nMedia) {
      addAlbum(nMedia);

      return addLocation(nMedia);
    }

    return [];
  }

  @Authorized()
  @Mutation(() => Boolean)
  async addMediaFromFolder(@Arg("folder") folder: string) {
    const s3 = new AWS.S3({
      endpoint: process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_ACCESS_SECRET_KEY!,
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

    if (data["Contents"]) {
      for (let mIdx = 0; mIdx < data["Contents"].length; mIdx++) {
        const mediaLocation = `/${data["Contents"][mIdx]["Key"]}`;
        const mediaItem = await MediaModel.aggregate([
          ...flattenMetadataQuery,
          {
            $match: {
              $or: [
                { location: encodeURI(mediaLocation) },
                {
                  location: encodeURI(mediaLocation)
                    .replace("(", "%28")
                    .replace(")", "%29"),
                },
                { location: mediaLocation },
              ],
            },
          },
        ]).allowDiskUse(true);

        const ext = mediaLocation.split(".");
        if (!mediaItem.length && ["mp4", "mp3"].includes(ext.slice(-1)[0])) {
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
          } as Request);
        }
      }

      return true;
    }

    return false;
  }

  @Authorized()
  @Mutation(() => [Media])
  async deleteMedia(
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[]
  ) {
    const media = await MediaModel.find({ _id: { $in: mediaID } });

    for (let i = 0; i < media.length; i++) {
      if (
        [MediaType.PLAYLIST, MediaType.COLLECTION].includes(media[i].mediaType)
      ) {
        await MediaModel.updateMany(
          { "parents.parent": media[i]._id },
          { $pull: { "parents.parent": media[i]._id } }
        );

        await MediaModel.updateMany(
          { "parents.ancestors": media[i]._id },
          { $pull: { "parents.ancestors": media[i]._id } }
        );
      }
    }

    const dMedia = await MediaModel.deleteMany({ _id: { $in: mediaID } });

    if (dMedia.deletedCount) {
      return media;
    } else throw new Error("Delete failed");
  }
}
