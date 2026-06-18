import { Media, Metadata, MediaModel } from "$lib/server/models/Media";
import type { Context } from "$lib/server/models/User";
import { PlayDataModel } from "$lib/server/models/PlayData";
import { S3Client, CopyObjectCommand, DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MeiliSearch } from "meilisearch";
import moment, { type MomentInput } from "moment";
import Anything from "../anytype";
import { authCheck } from "$lib/server/util/check-auth";
import axios from "axios";
import mongoose, { MongooseError } from "mongoose";
import ytdl from "@distube/ytdl-core";
import { addLocation, addAlbum, MediaUpdateType, MediaType, type ListenBrainzTrackDictType } from "$lib/server/util/media";
import { env } from "$env/dynamic/private";
import { GraphQLError } from "graphql";
import { ObjectId } from "mongodb";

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
  Ctx
} from "type-graphql";

const parseVal = (val: unknown) => {
  const dateFormats = [moment.ISO_8601, "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD", "YYYY.MM.DD"];

  if (val === "") return val;
  else if (typeof val === "string") {
    if (!isNaN(Number(val)) && !isNaN(parseFloat(val))) return parseInt(val);
    else if (moment(val as MomentInput, dateFormats, true).isValid()) return new Date(val);
  }

  return val;
};

const buildMediaPath = (media: Media, updates: MediaUpdateInput[]) => {
  const nameIdx = updates.findIndex((d) => d.name === "name");
  const nAlbumIdx = updates.findIndex((d) => d.name === "album");
  const nDiskNumberIdx = updates.findIndex((d) => d.name === "diskNumber");
  const nMediaNumberIdx = updates.findIndex((d) => d.name === "mediaNumber");
  const nArtistIdx = updates.findIndex((d) => d.name === "artist");
  const eAlbumDel = nAlbumIdx > -1 ? updates[nAlbumIdx].value === MediaUpdateType.DELETE : false;
  const eDiskNumberDel = nDiskNumberIdx > -1 ? updates[nDiskNumberIdx].value === MediaUpdateType.DELETE : false;
  const eMediaNumberDel = nMediaNumberIdx > -1 ? updates[nMediaNumberIdx].value === MediaUpdateType.DELETE : false;
  const eArtistDel = nArtistIdx > -1 ? updates[nArtistIdx].value === MediaUpdateType.DELETE : false;

  if (nAlbumIdx < 0 && nDiskNumberIdx < 0 && nMediaNumberIdx < 0 && nArtistIdx < 0) return ""


  const albumIdx = media.metadata.findIndex((d) => d.name === "album");
  const diskNumberIdx = media.metadata.findIndex((d) => d.name === "diskNumber");
  const mediaNumberIdx = media.metadata.findIndex((d) => d.name === "mediaNumber");
  const artistIdx = media.metadata.findIndex((d) => d.name === "artist");

  let prefix = "/Music/";

  if (!eArtistDel && (artistIdx > -1 || nArtistIdx > -1)) {
    prefix += `${nArtistIdx > -1 ? updates[nArtistIdx].value : media.metadata[artistIdx].value}/`;
  }
  else {
    prefix += "Unknown Artist/";
  }

  if (!eAlbumDel && (albumIdx > -1 || nAlbumIdx > -1)) {
    prefix += `${nAlbumIdx > -1 ? updates[nAlbumIdx].value : media.metadata[albumIdx].value}/`;
  }

  if (!eDiskNumberDel && (diskNumberIdx > -1 || nDiskNumberIdx > -1)) {
    prefix += `${nDiskNumberIdx > -1 ? updates[nDiskNumberIdx].value : media.metadata[diskNumberIdx].value}`;
  }

  if (!eMediaNumberDel && (mediaNumberIdx > -1 || nMediaNumberIdx > -1)) {
    let mediaNum = nMediaNumberIdx > -1 ? updates[nMediaNumberIdx].value : media.metadata[mediaNumberIdx].value
    prefix += `${String(mediaNum).padStart(2, "0")} `;
  }

  prefix += `${nameIdx > -1 ? updates[nameIdx].value : media.name}.mp3`;

  return prefix;
};

const moveObject = async (oldKey: string, newKey: string) => {
  if (oldKey === newKey) return;

  const s3 = new S3Client({
    region: "us-east-1",
    endpoint: env.S3_ENDPOINT!,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_ACCESS_SECRET_KEY!
    }
  });

  try {
    await s3.send(new CopyObjectCommand({
      Bucket: "media",
      CopySource: `/media/${encodeURIComponent(oldKey.slice(1)).replace(/%2F/g, "/")}`,
      Key: newKey.slice(1),
      ACL: "public-read"
    }));
  } catch (err) {
    console.log("Move: error on copy object", err);
    return false;
  }

  try {
    await s3.send(new DeleteObjectCommand({
      Bucket: "media",
      Key: oldKey.slice(1)
    }))
  } catch (err) {
    console.log("Move: error on delete object", err);
    return false;
  }

  return true;
};


@InputType()
class MediaUpdateInput {
  @Field(() => String)
  name!: string;

  @Field(() => Anything)
  value: any;

  @Field(() => Int)
  edit!: number;
}

@InputType()
class MetadataInput {
  @Field(() => String)
  name!: string;

  @Field(() => Anything)
  value: any;
}

@InputType()
class BookmarkInput {
  @Field(() => String)
  note!: string;

  @Field(() => Anything)
  time!: number;
}

@InputType()
class MediaInput {
  @Field(() => String)
  name!: string;

  @Field(() => Int)
  mediaType!: number;

  @Field(() => Date)
  dateModified!: Date;

  @Field(() => Date)
  dateAdded!: Date;

  @Field(() => Int)
  rating!: number;

  @Field(() => [MetadataInput])
  metadata!: MetadataInput[];

  @Field(() => [String])
  tags!: string[];

  @Field(() => [BookmarkInput])
  bookmarks!: BookmarkInput[];

  @Field(() => [String])
  artwork!: string[];

  @Field(() => String)
  description!: string;
}

@Resolver()
export class MediaResolvers {
  @Authorized()
  @Query(() => Media, { nullable: true })
  async getMedia(@Ctx() context: Context, @Arg("mediaID", () => ID) mediaID: string) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    try {
      const media = await MediaModel.findOne({
        _id: mediaID,
        acl: authCheck(context.locals.user)
      }).populate({
        path: "parents.parent",
        model: "Media"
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
    @Arg("query", () => String) query: string,
    @Arg("limit", () => Int) limit: number,
    @Arg("offset", () => Int) offset: number,
    @Arg("youtube", () => Boolean, { nullable: true }) youtube?: boolean
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    const ytMedia: Media[] = [];

    const meiliSearch = new MeiliSearch({
      host: env.MEILISEARCH_HOST!,
      apiKey: env.MEILISEARCH_API_KEY!
    });

    const searchRes = await meiliSearch.index(env.MEILISEARCH_INDEX!).search(query, {
      offset,
      limit,
      attributesToRetrieve: ["_id"]
    });

    const res = searchRes.hits.map((hit) => {
      return hit._id;
    });

    const media = await MediaModel.find({
      _id: { $in: res },
      acl: authCheck(context.locals.user)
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
                  time: c.time
                })
              ),
              mediaType: MediaType.YOUTUBE,
              metadata: [
                { name: "youtubeID", value: ytVidList.data.items[i].id },
                {
                  name: "artist",
                  value: ytVidList.data.items[i].snippet.channelTitle
                },
                {
                  name: "description",
                  value: ytVidList.data.items[i].snippet.description
                },
                {
                  name: "year",
                  value: new Date(ytVidList.data.items[i].snippet.publishedAt).getFullYear()
                }
              ],
              dateAdded: new Date(ytVidList.data.items[i].snippet.publishedAt),
              tags: ytVidList.data.items[i].snippet.tags
                ? ytVidList.data.items[i].snippet.tags
                : [],
              acl: [],
              dateModified: new Date(),
              parents: [],
              artwork: [],
              description: ""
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
    const pUrls: string[] = [];
    const s3 = new S3Client({
      region: "us-east-1",
      endpoint: env.S3_ENDPOINT!,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID!,
        secretAccessKey: env.S3_ACCESS_SECRET_KEY!
      }
    });

    for (const f of fileNames) {
      const cmd = new PutObjectCommand({
        Bucket: "media",
        Key: "newfiles/" + f,
        ContentType: f.endsWith("mp3") ? "audio/mpeg" : "video/mp4",
      })

      const pUrl = await getSignedUrl(s3, cmd, { expiresIn: 180 })

      pUrls.push(pUrl);
    }

    return pUrls;
  }

  @Authorized()
  @Mutation(() => [String])
  async createArtUrls(
    @Arg("fileNames", () => [String], { nullable: "items" }) fileNames: string[]
  ) {
    const pUrls: string[] = [];
    const s3 = new S3Client({
      region: "us-east-1",
      endpoint: env.S3_ENDPOINT!,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID!,
        secretAccessKey: env.S3_ACCESS_SECRET_KEY!
      }
    });

    for (const f of fileNames) {
      const ext = f.split(".").slice(-1);

      const cmd = new PutObjectCommand({
        Bucket: "media",
        Key: "artwork/queue/" + f,
        ContentType: `image/${ext}`,
      })

      const pUrl = await getSignedUrl(s3, cmd, { expiresIn: 180 })

      pUrls.push(pUrl);
    }

    return pUrls;
  }

  @Authorized()
  @Mutation(() => Media)
  async addPlay(
    @Ctx() context: Context,
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("listenBrainzToken", () => String, { nullable: true }) listenBrainzToken?: string
  ) {
    const newTime = new Date()
    let media = await MediaModel.findOne({
      _id: mediaID,
      acl: authCheck(context.locals.user)
    })

    if (media) {
      let trackMetadata: ListenBrainzTrackDictType = {
        track_name: media.name,
        media_player: "Lumiere Player",
        media_player_version: env.VERSION
      }

      const artistIdx = media.metadata.findIndex((d) => d.name === "artist");
      if (artistIdx > -1) trackMetadata["artist_name"] = media.metadata[artistIdx].value

      const albumIdx = media.metadata.findIndex((d) => d.name === "album");
      if (albumIdx > -1) trackMetadata["release_name"] = media.metadata[albumIdx].value

      if (listenBrainzToken && media.mediaType === MediaType.TRACK) {
        try {
          const res = await axios.post("https://api.listenbrainz.org/1/submit-listens", {
            listen_type: "single",
            payload: [{
              listened_at: Math.floor(newTime.getTime() / 1000),
              track_metadata: trackMetadata
            }]
          },
            { headers: { Authorization: `Token ${listenBrainzToken}` } }
          );
        } catch (err) {
          console.log("Scrobble error:", err)
        }
      }
    }

    media = await MediaModel.findOneAndUpdate(
      {
        _id: mediaID,
        "metadata.name": "playCount"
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
        "metadata.name": "playDate"
      },
      { "metadata.$.value": newTime },
      { new: true }
    ).populate({
      path: "parents.parent",
      model: "Media"
    });

    if (!media) {
      media = await MediaModel.findByIdAndUpdate(
        mediaID,
        {
          $push: {
            metadata: { name: "playDate", value: newTime }
          }
        },
        { new: true }
      ).populate({
        path: "parents.parent",
        model: "Media"
      });
    }

    await PlayDataModel.collection.insertOne({
      mediaID: new ObjectId(mediaID),
      userID: new ObjectId(context.locals.user._id),
      playDate: new Date()
    });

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
    ).populate({
      path: "parents.parent",
      model: "Media"
    });

    if (nMedia) {
      await addAlbum([nMedia]);
      return addLocation([nMedia])[0];
    }

    throw new Error("Media doesn't exist.");
  }

  @Authorized()
  @Mutation(() => Media)
  async addBookmark(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("note", () => String) note: string,
    @Arg("time", () => Float) time: number,
    @Arg("ytID", () => String, { nullable: true }) ytID?: string
  ) {
    let nMedia: Media | null = null;
    if (ytID) {
      try {
        const cookies = await axios.get(env.COOKIE_LOCATION!);

        const agent = ytdl.createProxyAgent({ uri: env.YT_PROXY_URL! }, cookies.data);
        const ytInfo = await ytdl.getInfo(`https://www.youtube.com/watch?v=${ytID}`, {
          agent
        });

        nMedia = await MediaModel.findByIdAndUpdate(
          mediaID,
          {
            $push: {
              bookmarks: ytInfo.videoDetails.chapters.map((c) => ({
                note: c.title,
                time: c.start_time
              }))
            }
          },
          { new: true }
        );
      } catch (err) {
        console.error(err);
        if (err instanceof MongooseError) throw new Error(err.message);
      }
    } else
      nMedia = await MediaModel.findByIdAndUpdate(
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

    const nMedia: Media[] = [];

    const nameIdx = updates.findIndex((d) => d.name === "name");
    const tagsIdx = updates.findIndex((d) => d.name === "tags");
    const descIdx = updates.findIndex((d) => d.name === "description");
    const artIdx = updates.findIndex((d) => d.name === "artwork");

    for (let i = 0; i < oMedia.length; i++) {
      let nMeta = oMedia[i].metadata.slice();

      if (oMedia[i].mediaType === MediaType.TRACK) {
        const nLocation = buildMediaPath(oMedia[i], updates)

        if (nLocation) {
          const mIdx = nMeta.findIndex((d) => d.name === "location");
          if (mIdx > -1 && (nLocation !== nMeta[mIdx].value)) {
            console.log("Moving", nMeta[mIdx].value, nLocation)
            if (await moveObject(nMeta[mIdx].value, nLocation)) {
              nMeta[mIdx].value = nLocation;
              console.log("Moved", nLocation)
            }
          }
        }
      }

      for (let j = 0; j < updates.length; j++) {
        const metaVal = { name: updates[j].name, value: updates[j].value };

        if (
          [
            "name",
            "tags",
            "description",
            "artwork",
            "location",
            "playDate",
            "playCount",
            "size",
            "totalTime",
            "kind"
          ].includes(metaVal.name)
        )
          continue;

        switch (updates[j].edit) {
          case MediaUpdateType.ADD:
          case MediaUpdateType.EDIT: {
            const mIdx = nMeta.findIndex((d) => d.name === metaVal.name);
            if (mIdx > -1) nMeta[mIdx].value = parseVal(metaVal.value);
            else {
              metaVal.value = parseVal(metaVal.value);

              nMeta.unshift(metaVal);
            }
            break;
          }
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
          description: descIdx > -1 ? updates[descIdx].value : oMedia[i].description,
          artwork: artIdx > -1 ? updates[artIdx].value : oMedia[i].artwork
        },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      if (uMedia) nMedia.push(uMedia);
    }

    if (nMedia) {
      await addAlbum(nMedia);

      return addLocation(nMedia);
    }

    return [];
  }

  @Authorized()
  @Mutation(() => [Media])
  async addMedia(
    @Arg("media", () => [MediaInput]) media: MediaInput[],
    @Arg("testRun", () => Boolean, { nullable: true }) testRun?: boolean
  ) {
    let nMedia: Media[] = [];

    const locations: string[] = media.reduce((acc, cval) => {
      const loc = cval.metadata.find((e) => e.name === "location")?.value;
      if (loc) {
        acc.push(loc);
        acc.push(encodeURI(loc));
        acc.push(encodeURI(loc).replace("(", "%28").replace(")", "%29"));
      }

      return acc;
    }, [] as string[]);

    const mediaMatches = await MediaModel.aggregate<Media>([
      {
        $match: {
          metadata: {
            $elemMatch: {
              name: "location",
              value: {
                $in: locations
              }
            }
          }
        }
      }
    ]).allowDiskUse(true);

    const locMatches: Metadata[] = mediaMatches.map(
      (m) => m.metadata.find((e) => e.name === "location")?.value
    );

    const processMedia = media.filter((m) => {
      const loc = m.metadata.find((e) => e.name === "location")?.value;

      if (loc) {
        return !(
          locMatches.includes(loc) ||
          locMatches.includes(encodeURI(loc)) ||
          locMatches.includes(encodeURI(loc).replace("(", "%28").replace(")", "%29"))
        );
      } else return true;
    });

    if (testRun)
      return processMedia.map((m) => ({
        ...m,
        _id: new ObjectId().toHexString(),
        acl: [],
        parents: []
      }));

    const insertRes = await MediaModel.collection.insertMany(
      processMedia.map((m) => ({ ...m, acl: [], parents: [] }))
    );

    nMedia = await MediaModel.find({
      _id: { $in: Object.entries(insertRes.insertedIds).map(([_, v]) => v) }
    }).populate({
      path: "parents.parent",
      model: "Media"
    });

    if (nMedia) await addAlbum(nMedia);

    return addLocation(nMedia);
  }

  @Authorized()
  @Mutation(() => [Media])
  async deleteMedia(@Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[]) {
    const media = await MediaModel.find({ _id: { $in: mediaID } });

    for (let i = 0; i < media.length; i++) {
      if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(media[i].mediaType)) {
        await MediaModel.updateMany(
          { "parents.parent": media[i]._id },
          { $pull: { "parents.parent": media[i]._id } }
        );
      }
    }

    const dMedia = await MediaModel.deleteMany({ _id: { $in: mediaID } });

    if (dMedia.deletedCount) {
      return media;
    } else throw new Error("Delete failed");
  }
}
