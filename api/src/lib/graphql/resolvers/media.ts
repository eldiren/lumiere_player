import { Media, Metadata, MediaModel } from "$lib/server/models/Media";
import { DeletedMediaModel } from "$lib/server/models/RecycleBin";
import type { Context } from "$lib/server/models/User";
import { PlayDataModel } from "$lib/server/models/PlayData";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import moment, { type MomentInput } from "moment";
import Anything from "../anytype";
import { authCheck, isAdmin } from "$lib/server/util/check-auth";
import axios from "axios";
import mongoose, { MongooseError } from "mongoose";
import ytdl from "@distube/ytdl-core";
import NodeID3 from "node-id3";
import { env } from "$env/dynamic/private";
import { GraphQLError } from "graphql";
import { ObjectId } from "mongodb";

import {
  S3Client,
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand
} from "@aws-sdk/client-s3";

import {
  addLocation,
  addAlbum,
  MediaUpdateType,
  MediaType,
  safePathSegment,
  type ListenBrainzTrackDictType
} from "$lib/server/util/media";
import { buildFuzzyQuery, nameWordsFilter, rankDocuments, tokenize } from "$lib/server/util/search";
import { makeS3Client, objectAcl, storageBucket, storagePrefix } from "$lib/server/util/storage";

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

// Upper bound on documents pulled from Mongo per retrieval query before
// rankDocuments() re-orders them. Pagination happens after ranking.
const SEARCH_CANDIDATES = 500;
// Only the fields rankDocuments() reads; the page itself is re-fetched in full.
const SEARCH_PROJECTION = { name: 1, tags: 1, metadata: 1, description: 1, bookmarks: 1 } as const;

const buildMediaPath = (media: Media, updates: MediaUpdateInput[]) => {
  const nameIdx = updates.findIndex((d) => d.name === "name");
  const nAlbumIdx = updates.findIndex((d) => d.name === "album");
  const nDiskNumberIdx = updates.findIndex((d) => d.name === "diskNumber");
  const nMediaNumberIdx = updates.findIndex((d) => d.name === "mediaNumber");
  const nArtistIdx = updates.findIndex((d) => d.name === "artist");
  const eAlbumDel = nAlbumIdx > -1 ? updates[nAlbumIdx].value === MediaUpdateType.DELETE : false;
  const eDiskNumberDel =
    nDiskNumberIdx > -1 ? updates[nDiskNumberIdx].value === MediaUpdateType.DELETE : false;
  const eMediaNumberDel =
    nMediaNumberIdx > -1 ? updates[nMediaNumberIdx].value === MediaUpdateType.DELETE : false;
  const eArtistDel = nArtistIdx > -1 ? updates[nArtistIdx].value === MediaUpdateType.DELETE : false;

  if (nAlbumIdx < 0 && nDiskNumberIdx < 0 && nMediaNumberIdx < 0 && nArtistIdx < 0) return "";

  const albumIdx = media.metadata.findIndex((d) => d.name === "album");
  const diskNumberIdx = media.metadata.findIndex((d) => d.name === "diskNumber");
  const mediaNumberIdx = media.metadata.findIndex((d) => d.name === "mediaNumber");
  const artistIdx = media.metadata.findIndex((d) => d.name === "artist");

  let prefix = "/Music/";

  // Every metadata value goes through safePathSegment(): a `/` in a title would
  // otherwise invent a folder level and a `?` would cut the playback URL short.
  const artist = !eArtistDel
    ? safePathSegment(
        nArtistIdx > -1 ? updates[nArtistIdx].value : media.metadata[artistIdx]?.value
      )
    : "";
  const album = !eAlbumDel
    ? safePathSegment(nAlbumIdx > -1 ? updates[nAlbumIdx].value : media.metadata[albumIdx]?.value)
    : "";

  prefix += `${artist || "Unknown Artist"}/`;

  if (album) prefix += `${album}/`;

  if (!eDiskNumberDel && (diskNumberIdx > -1 || nDiskNumberIdx > -1)) {
    prefix += `${nDiskNumberIdx > -1 ? updates[nDiskNumberIdx].value : media.metadata[diskNumberIdx].value}`;
  }

  if (!eMediaNumberDel && (mediaNumberIdx > -1 || nMediaNumberIdx > -1)) {
    let mediaNum =
      nMediaNumberIdx > -1 ? updates[nMediaNumberIdx].value : media.metadata[mediaNumberIdx].value;
    prefix += `${String(mediaNum).padStart(2, "0")} `;
  }

  prefix += `${safePathSegment(nameIdx > -1 ? updates[nameIdx].value : media.name) || "Untitled"}.mp3`;

  return prefix;
};

const moveObject = async (oldKey: string, newKey: string) => {
  if (oldKey === newKey) return;

  const s3 = makeS3Client();

  try {
    await s3.send(
      new CopyObjectCommand({
        Bucket: storageBucket(),
        CopySource: `/${storageBucket()}/${encodeURIComponent(oldKey.slice(1)).replace(/%2F/g, "/")}`,
        Key: newKey.slice(1),
        ...objectAcl()
      })
    );
  } catch (err) {
    console.log("Move: error on copy object", err);
    return false;
  }

  try {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: storageBucket(),
        Key: oldKey.slice(1)
      })
    );
  } catch (err) {
    console.log("Move: error on delete object", err);
    return false;
  }

  return true;
};

// Stored `location`/`artwork` values are relative paths ("/Music/.../x.mp3"); on read
// addLocation() prefixes them with `${STORAGE_URL}/<bucket>`. Either form may reach here,
// so strip the prefix (if present) and the leading slash to recover the bucket key.
const s3KeyFromPath = (p: string) => {
  if (!p) return "";
  const prefix = storagePrefix();
  let v = env.STORAGE_URL && p.startsWith(prefix) ? p.slice(prefix.length) : p;
  return v.replace(/^\/+/, "");
};

// Inverse of the `addLocation()` prefixing: a value read back by a client carries
// `${STORAGE_URL}/<bucket>`, but the bucket-relative form is what belongs in the DB.
const stripStorageUrl = (p: unknown) => {
  if (typeof p !== "string" || !env.STORAGE_URL) return p;
  const prefix = storagePrefix();
  return p.startsWith(prefix) ? p.slice(prefix.length) : p;
};

const getS3Object = async (s3: S3Client, key: string) => {
  const res = await s3.send(new GetObjectCommand({ Bucket: storageBucket(), Key: key }));
  if (!res.Body) throw new Error(`Empty body for ${key}`);
  return Buffer.from(await res.Body.transformToByteArray());
};

const sniffImageMime = (buf: Buffer) => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
    return "image/png";
  if (buf.length >= 4 && buf.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  if (
    buf.length >= 12 &&
    buf.toString("latin1", 0, 4) === "RIFF" &&
    buf.toString("latin1", 8, 12) === "WEBP"
  )
    return "image/webp";
  return "image/jpeg";
};

// Build a single ID3v2.3 APIC (attached picture) frame. node-id3 only writes one APIC
// per tag, so to embed every artwork image we construct the extra frames by hand.
// v2.3 frame layout: "APIC" + uint32be body size + 2 flag bytes, then the body:
// text-encoding byte, null-terminated MIME, picture-type byte, null-terminated
// description, picture data.
const buildApicFrame = (image: Buffer, isFront: boolean) => {
  const body = Buffer.concat([
    Buffer.from([0x00]), // ISO-8859-1 text encoding
    Buffer.from(sniffImageMime(image), "latin1"),
    Buffer.from([0x00]), // MIME terminator
    Buffer.from([isFront ? 0x03 : 0x00]), // 0x03 = Cover (front), 0x00 = Other
    Buffer.from([0x00]), // empty description + terminator
    image
  ]);

  const header = Buffer.alloc(10);
  header.write("APIC", 0, "latin1");
  header.writeUInt32BE(body.length, 4);
  header.writeUInt16BE(0x0000, 8);

  return Buffer.concat([header, body]);
};

// Replace the picture set of an already-tagged (ID3v2.3, no padding/extended header —
// the shape node-id3 always writes) buffer with `images`: drop every existing APIC frame
// and append one fresh frame per image, then fix up the syncsafe tag size in the header.
const setArtwork = (tagged: Buffer, images: Buffer[]) => {
  if (tagged.subarray(0, 3).toString("latin1") !== "ID3") return tagged;

  const tagSize = (tagged[6] << 21) | (tagged[7] << 14) | (tagged[8] << 7) | tagged[9];
  const bodyEnd = 10 + tagSize;

  const kept: Buffer[] = [];
  let pos = 10;
  while (pos + 10 <= bodyEnd) {
    if (tagged[pos] === 0x00) break; // reached padding
    const id = tagged.toString("latin1", pos, pos + 4);
    const frameEnd = pos + 10 + tagged.readUInt32BE(pos + 4);
    if (frameEnd > bodyEnd) break; // malformed size, bail out
    if (id !== "APIC") kept.push(tagged.subarray(pos, frameEnd));
    pos = frameEnd;
  }

  const frames = Buffer.concat([...kept, ...images.map((img, i) => buildApicFrame(img, i === 0))]);

  const header = Buffer.from(tagged.subarray(0, 10));
  header[6] = (frames.length >> 21) & 0x7f;
  header[7] = (frames.length >> 14) & 0x7f;
  header[8] = (frames.length >> 7) & 0x7f;
  header[9] = frames.length & 0x7f;

  return Buffer.concat([header, frames, tagged.subarray(bodyEnd)]);
};

// Fields that, when changed, should be reflected in the file's embedded ID3 tags.
const TAG_RELEVANT_FIELDS = [
  "name",
  "artist",
  "album",
  "genre",
  "mediaNumber",
  "mediaCount",
  "diskNumber",
  "diskCount",
  "year",
  "description",
  "artwork"
];

// Artwork keys -> bytes, shared across one bulk update so an album's cover is fetched once
// rather than once per track. Holds the promise so concurrent tracks share the same fetch.
type ArtworkCache = Map<string, Promise<Buffer | null>>;

const writeMediaTags = async (media: Media, artCache: ArtworkCache = new Map()) => {
  const location = media.metadata.find((d) => d.name === "location")?.value;
  if (!location) return;

  const key = s3KeyFromPath(location);
  if (!key.toLowerCase().endsWith(".mp3")) return;

  const find = (name: string) => media.metadata.find((d) => d.name === name)?.value;

  const tags: NodeID3.Tags = {};
  if (media.name) tags.title = String(media.name);

  const artist = find("artist");
  if (artist != null) tags.artist = String(artist);

  const album = find("album");
  if (album != null) tags.album = String(album);

  const genre = find("genre");
  if (genre != null) tags.genre = Array.isArray(genre) ? genre.join("/") : String(genre);

  const trackNo = find("mediaNumber");
  const trackOf = find("mediaCount");
  if (trackNo != null) tags.trackNumber = trackOf != null ? `${trackNo}/${trackOf}` : `${trackNo}`;

  const diskNo = find("diskNumber");
  const diskOf = find("diskCount");
  if (diskNo != null) tags.partOfSet = diskOf != null ? `${diskNo}/${diskOf}` : `${diskNo}`;

  const year = find("year");
  if (year != null) tags.year = String(year);

  if (media.description) tags.comment = { language: "eng", text: String(media.description) };

  const s3 = makeS3Client();

  let fileBuffer: Buffer;
  try {
    fileBuffer = await getS3Object(s3, key);
  } catch (err) {
    console.log("Tags: error fetching track", key, err);
    return;
  }

  // update() merges onto existing frames, preserving tags we don't map
  let tagged = NodeID3.update(tags, fileBuffer) as Buffer;

  // Re-derive the picture set from current artwork so it exactly matches the library.
  const artwork: Buffer[] = [];
  for (const art of media.artwork ?? []) {
    const artKey = s3KeyFromPath(art);
    if (!artKey) continue;

    let pending = artCache.get(artKey);
    if (!pending) {
      pending = getS3Object(s3, artKey).catch((err) => {
        console.log("Tags: error fetching artwork", artKey, err);
        return null;
      });
      artCache.set(artKey, pending);
    }

    const image = await pending;
    if (image) artwork.push(image);
  }
  tagged = setArtwork(tagged, artwork);

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: storageBucket(),
        Key: key,
        Body: tagged,
        ContentType: "audio/mpeg",
        ...objectAcl()
      })
    );
  } catch (err) {
    console.log("Tags: error uploading track", key, err);
  }
};

// How many items of one updateMedia call do their S3 work (move + re-tag) at once. Each
// track's work is a copy, a delete, a full download and a re-upload, so a whole album done
// one track after another easily outlasts the clients' request timeout.
const UPDATE_CONCURRENCY = 6;

// Run `fn` over `items` with at most `limit` in flight, keeping results in input order.
const mapLimit = async <T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let next = 0;

  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));

  return results;
};

// Value equality for stored metadata: Dates by instant, everything else structurally.
const sameValue = (a: unknown, b: unknown) => {
  if (a instanceof Date || b instanceof Date) {
    const ta = a instanceof Date ? a.getTime() : new Date(a as string).getTime();
    const tb = b instanceof Date ? b.getTime() : new Date(b as string).getTime();
    return ta === tb;
  }

  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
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
  // Public base (`${STORAGE_URL}/<bucket>`) that media/artwork/subtitle URLs are served
  // under. Clients strip it to recover the bucket-relative path they mirror locally.
  @Query(() => String)
  storagePrefix() {
    return storagePrefix();
  }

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
    @Arg("youtube", () => Boolean, { nullable: true }) youtube?: boolean,
    @Arg("adult", () => Boolean, { nullable: true }) adult?: boolean
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    const ytMedia: Media[] = [];

    const trimmedQuery = query.trim();
    const aclQuery = authCheck(context.locals.user);
    // Media flagged adult in its metadata stays out of results unless the client asks
    // for it; clients that don't send the flag get it hidden.
    const adultQuery = adult
      ? {}
      : { metadata: { $not: { $elemMatch: { name: "adult", value: true } } } };

    let media: Media[] = [];

    if (!trimmedQuery) {
      media = await MediaModel.find({ acl: aclQuery, ...adultQuery })
        .skip(offset)
        .limit(limit)
        .populate("parents.parent");
    } else {
      // Retrieval: Mongo only gathers candidates; ranking happens in rankDocuments()
      // (Meilisearch-style rules — see util/search.ts). textScore order is kept as
      // the final tie-breaker since the ranker's sort is stable.
      type Candidate = Pick<
        Media,
        "_id" | "name" | "tags" | "metadata" | "description" | "bookmarks"
      >;

      const textCandidates = (search: string) =>
        MediaModel.find(
          { $text: { $search: search }, acl: aclQuery, ...adultQuery },
          { ...SEARCH_PROJECTION, score: { $meta: "textScore" } }
        )
          .sort({ score: { $meta: "textScore" } })
          .limit(SEARCH_CANDIDATES)
          .lean<Candidate[]>();

      const nameFilter = nameWordsFilter(trimmedQuery);

      const [exact, byName] = await Promise.all([
        textCandidates(trimmedQuery),
        nameFilter
          ? MediaModel.find({ ...nameFilter, acl: aclQuery, ...adultQuery }, SEARCH_PROJECTION)
              .limit(SEARCH_CANDIDATES)
              .lean<Candidate[]>()
          : Promise.resolve([] as Candidate[])
      ]);

      const candidates = new Map<string, Candidate>();
      for (const c of [...byName, ...exact]) candidates.set(String(c._id), c);

      // Typo tolerance: only widen to edit-distance variants when the exact pass
      // can't fill the requested page. Merged, not substituted — the ranker
      // penalises typo matches, so exact hits stay on top.
      if (candidates.size < offset + limit) {
        const fuzzyQuery = buildFuzzyQuery(trimmedQuery);
        if (fuzzyQuery !== tokenize(trimmedQuery).join(" ")) {
          for (const c of await textCandidates(fuzzyQuery))
            if (!candidates.has(String(c._id))) candidates.set(String(c._id), c);
        }
      }

      const pageIds = rankDocuments([...candidates.values()], trimmedQuery)
        .slice(offset, offset + limit)
        .map((c) => String(c._id));

      const pageDocs = await MediaModel.find({ _id: { $in: pageIds } }).populate("parents.parent");
      const byId = new Map(pageDocs.map((d) => [String(d._id), d]));
      media = pageIds.map((id) => byId.get(id)).filter((d): d is NonNullable<typeof d> => !!d);
    }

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
    const s3 = makeS3Client();

    for (const f of fileNames) {
      const cmd = new PutObjectCommand({
        Bucket: storageBucket(),
        Key: "newfiles/" + f,
        ContentType: f.endsWith("mp3") ? "audio/mpeg" : "video/mp4"
      });

      const pUrl = await getSignedUrl(s3, cmd, { expiresIn: 180 });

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
    const s3 = makeS3Client();

    for (const f of fileNames) {
      const ext = f.split(".").pop()?.toLowerCase();

      const cmd = new PutObjectCommand({
        Bucket: storageBucket(),
        Key: "artwork/queue/" + f,
        // `image/jpg` isn't a real type; clients send `image/jpeg` for .jpg files.
        ContentType: `image/${ext === "jpg" ? "jpeg" : ext}`
      });

      const pUrl = await getSignedUrl(s3, cmd, { expiresIn: 180 });

      pUrls.push(pUrl);
    }

    return pUrls;
  }

  @Authorized()
  @Mutation(() => [String])
  async createSubtitleUrls(
    @Arg("fileNames", () => [String], { nullable: "items" }) fileNames: string[]
  ) {
    const pUrls: string[] = [];
    const s3 = makeS3Client();

    for (const f of fileNames) {
      const cmd = new PutObjectCommand({
        Bucket: storageBucket(),
        Key: "subtitles/" + f,
        ContentType: "text/vtt"
      });

      const pUrl = await getSignedUrl(s3, cmd, { expiresIn: 180 });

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
    const newTime = new Date();
    let media = await MediaModel.findOne({
      _id: mediaID,
      acl: authCheck(context.locals.user)
    });

    if (media) {
      let trackMetadata: ListenBrainzTrackDictType = {
        track_name: media.name,
        media_player: "Lumiere Player",
        media_player_version: env.VERSION
      };

      const artistIdx = media.metadata.findIndex((d) => d.name === "artist");
      if (artistIdx > -1) trackMetadata["artist_name"] = media.metadata[artistIdx].value;

      const albumIdx = media.metadata.findIndex((d) => d.name === "album");
      if (albumIdx > -1) trackMetadata["release_name"] = media.metadata[albumIdx].value;

      if (listenBrainzToken && media.mediaType === MediaType.TRACK) {
        try {
          const res = await axios.post(
            "https://api.listenbrainz.org/1/submit-listens",
            {
              listen_type: "single",
              payload: [
                {
                  listened_at: Math.floor(newTime.getTime() / 1000),
                  track_metadata: trackMetadata
                }
              ]
            },
            { headers: { Authorization: `Token ${listenBrainzToken}` } }
          );
        } catch (err) {
          console.log("Scrobble error:", err);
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
  @Mutation(() => Media)
  async updateBookmark(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("time", () => Float) time: number,
    @Arg("note", () => String) note: string
  ) {
    const nMedia = await MediaModel.findOneAndUpdate(
      { _id: mediaID, "bookmarks.time": time },
      { $set: { "bookmarks.$.note": note } },
      { new: true }
    );

    if (nMedia) return nMedia;

    throw new Error("Media or bookmark doesn't exist.");
  }

  @Authorized()
  @Mutation(() => [Media])
  async updateMedia(
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    @Arg("updates", () => [MediaUpdateInput], { nullable: "items" })
    updates: MediaUpdateInput[]
  ) {
    const oMedia = await MediaModel.find({ _id: { $in: mediaID } }).populate({
      path: "parents.parent",
      model: "Media"
    });

    const nameIdx = updates.findIndex((d) => d.name === "name");
    const tagsIdx = updates.findIndex((d) => d.name === "tags");
    const descIdx = updates.findIndex((d) => d.name === "description");
    const artIdx = updates.findIndex((d) => d.name === "artwork");
    const albumDeleted = updates.some(
      (d) => d.name === "album" && d.edit === MediaUpdateType.DELETE
    );

    const artCache: ArtworkCache = new Map();

    const updateOne = async (media: (typeof oMedia)[number]) => {
      // Plain copies: the comparisons below need the stored values untouched.
      let nMeta: Metadata[] = media.metadata.map((d) => ({ name: d.name, value: d.value }));

      // Which updates actually differ from what this item already holds. A retried bulk
      // edit (the client timed out but the server finished) then costs almost nothing:
      // items already carrying the change skip the DB write, the move and the re-tag.
      let changed = false;
      let tagsChanged = false;
      const markChanged = (name: string) => {
        changed = true;
        if (TAG_RELEVANT_FIELDS.includes(name)) tagsChanged = true;
      };

      if (nameIdx > -1 && !sameValue(updates[nameIdx].value, media.name)) markChanged("name");
      if (tagsIdx > -1 && !sameValue(updates[tagsIdx].value, media.tags)) markChanged("tags");
      if (descIdx > -1 && !sameValue(updates[descIdx].value, media.description))
        markChanged("description");
      if (artIdx > -1 && !sameValue(updates[artIdx].value, media.artwork)) markChanged("artwork");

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

        // Subtitles are stored bucket-relative so addLocation() can re-apply the
        // storage prefix on read; a value round-tripped from a client still has it.
        if (metaVal.name === "subtitle") metaVal.value = stripStorageUrl(metaVal.value);

        switch (updates[j].edit) {
          case MediaUpdateType.ADD:
          case MediaUpdateType.EDIT: {
            const value = parseVal(metaVal.value);
            const mIdx = nMeta.findIndex((d) => d.name === metaVal.name);
            if (mIdx > -1) {
              if (!sameValue(nMeta[mIdx].value, value)) {
                nMeta[mIdx] = { name: metaVal.name, value };
                markChanged(metaVal.name);
              }
            } else {
              nMeta.unshift({ name: metaVal.name, value });
              markChanged(metaVal.name);
            }
            break;
          }
          case MediaUpdateType.DELETE:
            if (nMeta.some((d) => d.name === metaVal.name)) {
              nMeta = nMeta.filter((d) => d.name !== metaVal.name);
              markChanged(metaVal.name);
            }
            break;
        }
      }

      if (media.mediaType === MediaType.TRACK) {
        const nLocation = buildMediaPath(media, updates);

        if (nLocation) {
          const mIdx = nMeta.findIndex((d) => d.name === "location");
          if (mIdx > -1 && nLocation !== nMeta[mIdx].value) {
            // Also covers a move that failed on an earlier attempt: the metadata already
            // matches, but the file is still at its old path.
            changed = true;
            console.log("Moving", nMeta[mIdx].value, nLocation);
            if (await moveObject(nMeta[mIdx].value, nLocation)) {
              nMeta[mIdx] = { name: "location", value: nLocation };
              console.log("Moved", nLocation);
            }
          }
        }
      }

      if (!changed) return media;

      let uMedia = await MediaModel.findByIdAndUpdate(
        media.id,
        {
          name: nameIdx > -1 ? updates[nameIdx].value : media.name,
          dateModified: new Date(),
          metadata: nMeta,
          tags: tagsIdx > -1 ? updates[tagsIdx].value : media.tags,
          description: descIdx > -1 ? updates[descIdx].value : media.description,
          artwork: artIdx > -1 ? updates[artIdx].value : media.artwork
        },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      // Removing the album metadata orphans the ALBUM parent link, so pull it too.
      if (uMedia && albumDeleted) {
        const albumParent = uMedia.parents.find(
          (p) => (p.parent as Media)?.mediaType === MediaType.ALBUM
        );

        if (albumParent) {
          const pulled = await MediaModel.findByIdAndUpdate(
            uMedia._id,
            { $pull: { parents: { parent: (albumParent.parent as Media)._id } } },
            { new: true, populate: { path: "parents.parent", model: "Media" } }
          );

          if (pulled) uMedia = pulled;
        }
      }

      // Best-effort so a tag failure never breaks the update.
      if (uMedia && tagsChanged && uMedia.mediaType === MediaType.TRACK)
        await writeMediaTags(uMedia, artCache);

      return uMedia;
    };

    const nMedia = (await mapLimit(oMedia, UPDATE_CONCURRENCY, updateOne)).filter(
      (m): m is NonNullable<typeof m> => !!m
    );

    await addAlbum(nMedia);

    return addLocation(nMedia);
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
      if (loc) acc.push(loc);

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

      if (loc) return !locMatches.includes(loc);
      else return true;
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
  async deleteMedia(
    @Ctx() context: Context,
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    // When true, also delete every item nested under any selected album/collection/
    // playlist instead of just detaching them. Defaults to detach-only.
    @Arg("deleteChildren", () => Boolean, { nullable: true }) deleteChildren?: boolean
  ) {
    if (!isAdmin(context.locals.user)) throw new GraphQLError("Unauthorized, admin only");

    const selected = await MediaModel.find({ _id: { $in: mediaID } });

    // Full set of ids to remove. When deleteChildren is set, expand every container
    // into its descendants so the whole subtree moves to the recycle bin together.
    const idSet = new Set(selected.map((m) => String(m._id)));
    const isContainer = (m: Media) =>
      [MediaType.ALBUM, MediaType.PLAYLIST, MediaType.COLLECTION].includes(m.mediaType);

    if (deleteChildren) {
      let frontier = selected.filter(isContainer);

      while (frontier.length) {
        const parentIds = frontier.map((m) => m._id);
        const children = await MediaModel.find({ "parents.parent": { $in: parentIds } });
        const fresh = children.filter((c) => !idSet.has(String(c._id)));

        fresh.forEach((c) => idSet.add(String(c._id)));
        frontier = fresh.filter(isContainer);
      }
    }

    const allIds = [...idSet].map((id) => new mongoose.Types.ObjectId(id));
    const docs = await MediaModel.find({ _id: { $in: allIds } });

    // Snapshot every doc into the recycle bin so it can be restored verbatim.
    if (docs.length) {
      await DeletedMediaModel.insertMany(
        docs.map((d) => ({
          _id: d._id,
          deletedAt: new Date(),
          deletedBy: context.locals.user._id,
          media: d.toObject()
        }))
      );
    }

    // Remove every deleted item from any surviving media's parent list — this both
    // detaches deleted containers from the children left behind (deleteChildren off)
    // and cleans up dangling references to deleted leaves.
    await MediaModel.updateMany(
      { "parents.parent": { $in: allIds } },
      { $pull: { parents: { parent: { $in: allIds } } } }
    );

    const dMedia = await MediaModel.deleteMany({ _id: { $in: allIds } });

    if (dMedia.deletedCount) {
      return docs;
    } else throw new Error("Delete failed");
  }

  // The recycle bin / "Recently Deleted" view. Admin only, like every trash op.
  @Authorized()
  @Query(() => [Media])
  async getDeletedMedia(@Ctx() context: Context) {
    if (!isAdmin(context.locals.user)) throw new GraphQLError("Unauthorized, admin only");

    const deleted = await DeletedMediaModel.find({}).sort({ deletedAt: -1 });

    // A snapshot's parent refs may point at media that is itself deleted, so the trash
    // list shows items flat rather than trying to resolve them.
    const media = deleted.map((d) => ({
      ...(d.media as object),
      parents: []
    })) as unknown as Media[];

    return addLocation(media);
  }

  @Authorized()
  @Mutation(() => [Media])
  async restoreMedia(
    @Ctx() context: Context,
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[]
  ) {
    if (!isAdmin(context.locals.user)) throw new GraphQLError("Unauthorized, admin only");

    const ids = mediaID.map((id) => new mongoose.Types.ObjectId(id));
    const deleted = await DeletedMediaModel.find({ _id: { $in: ids } });

    // Re-insert each snapshot verbatim (original _id and parents), then drop the bin entry.
    for (const d of deleted) {
      await MediaModel.collection.insertOne(d.media as never);
    }

    await DeletedMediaModel.deleteMany({ _id: { $in: ids } });

    const media = await MediaModel.find({ _id: { $in: ids } }).populate({
      path: "parents.parent",
      model: "Media"
    });

    return addLocation(media);
  }

  // Permanently purge the recycle bin. Underlying S3 objects are intentionally left
  // untouched, matching the previous hard-delete behaviour.
  @Authorized()
  @Mutation(() => Int)
  async emptyTrash(@Ctx() context: Context) {
    if (!isAdmin(context.locals.user)) throw new GraphQLError("Unauthorized, admin only");

    const res = await DeletedMediaModel.deleteMany({});

    return res.deletedCount ?? 0;
  }
}
