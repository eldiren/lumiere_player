import { db } from "$lib/server/mongo";
import { authCheck } from "$lib/server/models/User";
import { ObjectId, type Document } from "mongodb";
import { env } from "$env/dynamic/private";
import { parseFromTokenizer, type IAudioMetadata } from "music-metadata";
import { S3Client } from "@aws-sdk/client-s3";
import { makeTokenizer, type IS3Options } from "@tokenizer/s3";
import moment from "moment";
import AWS from "aws-sdk";
import { MeiliSearch } from "meilisearch";
import axios from "axios";
import ytdl from "@distube/ytdl-core";

import {
  CollectionPositionType,
  type Media,
  MediaType,
  type Metadata,
  type CollectionInput,
  type SmartQuery,
  MediaUpdateType,
  type MediaUpdateInput,
  type MediaInput
} from "$lib/interfaces/types";

export const mediaModel = db.collection<Media>("media");

const parseVal = (val: string) => {
  const dateFormats = [moment.ISO_8601, "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD", "YYYY.MM.DD"];

  let parsedVal: unknown;
  if (val === "") parsedVal = val;
  else if (!Number.isNaN(val)) parsedVal = parseInt(val);
  else if (moment(val, dateFormats, true).isValid()) parsedVal = new Date(val);

  return parsedVal;
};

const updateAncestors = async (media: Media) => {
  for (let pIdx = 0; pIdx < media.parents.length; pIdx++) {
    const ancestors: ObjectId[] = [];
    const parents = [media.parents[pIdx]];

    while (parents.length) {
      const p = parents.pop();

      if (p?.parent === media._id) {
        await mediaModel.updateOne(
          { _id: media._id },
          {
            $pull: { parents: { parent: p?.parent } }
          }
        );

        continue;
      }

      const pItem = await mediaModel.findOne({ _id: p?.parent });

      if (pItem) {
        ancestors.push(pItem._id);
        parents.push(...pItem.parents);
      }
    }

    await mediaModel.updateOne(
      {
        _id: media._id,
        "parents.parent": media.parents[pIdx].parent
      },
      { $set: { "parents.$.ancestors": ancestors } }
    );
  }
};

const processSmartQuery = async (
  collection: CollectionInput,
  smartQuery: SmartQuery[],
  mediaID: ObjectId | string,
  userID: string
) => {
  const finalQuery: Document[] = [];
  const finalMatch: Document[] = [];
  const finalSort: Document[] = [];
  const finalLimit: Document[] = [];

  const sortFound = smartQuery.findIndex((q) => q.operation === "sort") > -1;
  if (!sortFound) {
    smartQuery.push({
      operation: "sort",
      field: "id",
      criteria: {
        op: "none",
        value: -1
      }
    });
  }

  for (let sIdx = 0; sIdx < smartQuery.length; sIdx++) {
    const sQuery = smartQuery[sIdx];

    switch (sQuery.operation) {
      case "sort":
        finalSort.push({
          $sort: {
            [sQuery.field]: sQuery.criteria.value
          }
        });

        if (mediaID) {
          const sField = sQuery.criteria.value === -1 ? "$lt" : "$gt";
          if (sQuery.field === "id")
            finalMatch.push({
              $match: {
                _id: { [sField]: mediaID, acl: await authCheck(userID) }
              }
            });
          else {
            const lMedia = await mediaModel
              .aggregate(
                [
                  {
                    $match: { _id: mediaID }
                  },
                  ...flattenMetadataQuery,
                  {
                    $addFields: {
                      order: {
                        $filter: {
                          input: "$$ROOT.parents",
                          as: "p",
                          cond: {
                            $eq: ["$$p.parent", new ObjectId(collection.id)]
                          }
                        }
                      }
                    }
                  }
                ],
                { allowDiskUse: true }
              )
              .toArray();

            finalMatch.push({
              $match: {
                [sQuery.field]: { [sField]: lMedia[0][sQuery.field] },
                acl: await authCheck(userID)
              }
            });
          }
        } else {
          finalMatch.push({
            $match: { acl: await authCheck(userID) }
          });
        }
        break;
      case "limit":
        finalLimit.push({
          $limit: sQuery.criteria.value
        });

        finalMatch.push({
          $match: { acl: await authCheck(userID) }
        });
        break;
      case "match": {
        const opVal = sQuery.criteria.op
          ? { [`$${sQuery.criteria.op}`]: sQuery.criteria.value }
          : sQuery.criteria.value;
        finalQuery.push({
          $match: {
            [sQuery.field]: opVal,
            acl: await authCheck(userID)
          }
        });

        break;
      }
    }
  }

  return [finalQuery, finalSort, finalMatch, finalLimit];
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
    m.artwork = m.artwork.map((v: string) => `${env.S3_ENDPOINT}/media${v}`);

    for (let i = 0; i < m.metadata.length; i++) {
      if (m.metadata[i].name === "location")
        m.metadata[i].value = `${env.S3_ENDPOINT}/media${m.metadata[i].value}`;
    }

    return m;
  });

  return media;
};

export const addAlbum = async (media: Media[]) => {
  for (let i = 0; i < media.length; i++) {
    const album = media[i].metadata.filter((m) => m.name === "album").pop();

    if (album) {
      const albumData = media[i].parents.find(
        (p) => (p.parent as Media)?.mediaType === MediaType.ALBUM
      );

      if (albumData) {
        if ((albumData.parent as Media)?.name === album.value) continue;
        else {
          await mediaModel.updateOne(
            { _id: media[i]._id },
            {
              $pull: { parents: { parent: (albumData.parent as Media)?._id } }
            }
          );
        }
      }

      const albumMedia = await mediaModel.findOne({
        name: album.value,
        mediaType: MediaType.ALBUM
      });

      if (!albumMedia) {
        const nAlbumID = await mediaModel.insertOne({
          _id: new ObjectId(),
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

        const nAlbum = await mediaModel.findOne({ _id: nAlbumID.insertedId });

        if (nAlbum) {
          await mediaModel.updateOne(
            { _id: media[i]._id },
            {
              $push: {
                parents: {
                  parent: nAlbum._id,
                  ancestors: [nAlbum._id],
                  order: ""
                }
              }
            }
          );
        }
      } else {
        await mediaModel.updateOne(
          { _id: media[i]._id },
          {
            $push: {
              parents: {
                parent: albumMedia._id,
                ancestors: [albumMedia._id, ...albumMedia.parents.map((p) => p.parent as ObjectId)],
                order: ""
              }
            }
          }
        );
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

export const getCollections = async (
  collectionTypes: MediaType[],
  userID: string,
  limit: number,
  offset: number
) => {
  const collections = await mediaModel
    .find({
      $or: collectionTypes.map((type) => ({
        mediaType: type
      })),

      acl: await authCheck(userID)
    })
    .sort({ name: 1 })
    .limit(limit)
    .skip(offset)
    .toArray();

  return collections.map((collection) => ({
    ...collection,
    _id: collection._id.toString()
  }));
};

export const addCollection = async (name: string, type: number) => {
  const insertRes = await mediaModel.insertOne({
    _id: new ObjectId(),
    dateModified: new Date(),
    dateAdded: new Date(),
    mediaType: type,
    rating: 0,
    name,
    metadata: [],
    tags: [],
    parents: [],
    bookmarks: [],
    acl: [],
    artwork: [],
    description: ""
  });

  const nMedia = await mediaModel.findOne({ _id: insertRes.insertedId });
  if (nMedia) return nMedia;
  else throw new Error("Error adding collection.");
};

export const deleteCollection = async (mediaID: ObjectId[], collectionID: string | ObjectId) => {
  const nMedia: Media[] = [];
  collectionID = new ObjectId(collectionID);

  for (let i = 0; i < mediaID.length; i++) {
    await mediaModel.updateOne(
      { _id: mediaID[i] },
      { $pull: { parents: { parent: collectionID } } }
    );

    const res = await mediaModel
      .aggregate<Media>([
        { $match: { _id: new ObjectId(mediaID[i]) } },
        {
          $lookup: {
            from: "media",
            localField: "parents.parent",
            foreignField: "_id",
            as: "parents.parent"
          }
        }
      ])
      .toArray();

    const uMedia = res[0];

    const uMediaAncestors = await mediaModel
      .find({
        "parents.ancestors": mediaID[i]
      })
      .toArray();

    for (let i = 0; i < uMediaAncestors.length; i++) {
      await updateAncestors(uMediaAncestors[i]);
    }

    if (uMedia) nMedia.push({ ...uMedia, _id: uMedia._id });
  }

  return addLocation(nMedia);
};

export const getCollectionMedia = async (
  userID: string,
  collection: CollectionInput,
  limit: number,
  mediaID: string | ObjectId
) => {
  if (mediaID) mediaID = new ObjectId(mediaID);
  try {
    limit = limit ? limit : 0;
    let finalQuery: Document[] = [];
    let finalSort: Document[] = [];
    let finalMatch: Document[] = [];
    let finalLimit: Document[] = [];
    let lMedia: Media[] = [];

    if (mediaID) {
      lMedia = await mediaModel
        .aggregate<Media>(
          [
            {
              $match: { _id: mediaID, acl: await authCheck(userID) }
            },
            ...flattenMetadataQuery,
            collection.mediaType === MediaType.ALBUM
              ? {
                  $addFields: {
                    order: {
                      $ifNull: [
                        {
                          $concat: [
                            { $toString: "$diskNumber" },
                            "-",
                            { $toString: "$mediaNumber" }
                          ]
                        },
                        { $ifNull: ["$mediaNumber", "$name"] }
                      ]
                    }
                  }
                }
              : {
                  $addFields: {
                    order: {
                      $filter: {
                        input: "$$ROOT.parents",
                        as: "p",
                        cond: {
                          $eq: ["$$p.parent", new ObjectId(collection.id)]
                        }
                      }
                    }
                  }
                }
          ],
          { allowDiskUse: true }
        )
        .toArray();
    }

    if (collection.name === "Library") {
      if (mediaID)
        finalMatch.push({
          $match: { _id: { $gt: mediaID }, acl: await authCheck(userID) }
        });
      else {
        finalMatch.push({
          $match: { acl: await authCheck(userID) }
        });
      }
    } else if (collection.name === "Albums") {
      if (mediaID)
        finalMatch.push({
          $match: {
            $and: [
              { _id: { $gt: mediaID } },
              { mediaType: MediaType.ALBUM },
              { acl: await authCheck(userID) }
            ]
          }
        });
      else
        finalQuery.push({
          $match: {
            mediaType: MediaType.ALBUM,
            acl: await authCheck(userID)
          }
        });
    } else if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(collection.mediaType)) {
      const clistType = await mediaModel.findOne({ _id: new ObjectId(collection.id) });

      if (clistType?.smart) {
        [finalQuery, finalSort, finalMatch, finalLimit] = await processSmartQuery(
          collection,
          clistType.smartQuery!,
          mediaID,
          userID
        );
      } else {
        finalQuery.push({
          $match: {
            "parents.parent": new ObjectId(collection.id),
            acl: await authCheck(userID)
          }
        });

        finalQuery.push({
          $addFields: {
            order: {
              $filter: {
                input: "$$ROOT.parents",
                as: "p",
                cond: {
                  $eq: ["$$p.parent", new ObjectId(collection.id)]
                }
              }
            }
          }
        });

        finalSort.push({
          $sort: {
            "order.order": 1
          }
        });

        if (mediaID) {
          finalMatch.push({
            $match: {
              "order.order": { $gt: lMedia[0].order[0].order }
            }
          });
        }
      }
    } else if (collection.mediaType === MediaType.ALBUM) {
      finalQuery.push({
        $match: {
          "parents.parent": new ObjectId(collection.id),
          acl: await authCheck(userID)
        }
      });

      finalQuery.push({
        $addFields: {
          order: {
            $ifNull: [
              {
                $concat: [{ $toString: "$diskNumber" }, "-", { $toString: "$mediaNumber" }]
              },
              { $ifNull: ["$mediaNumber", "$name"] }
            ]
          }
        }
      });

      finalSort.push({
        $sort: {
          order: 1
        }
      });

      if (mediaID) {
        finalMatch.push({
          $match: {
            order: { $gt: lMedia[0].order }
          }
        });
      }
    }

    const media = await mediaModel
      .aggregate<Media>(
        [
          ...flattenMetadataQuery,
          ...finalQuery,
          ...finalSort,
          ...finalMatch,
          ...finalLimit,
          {
            $limit: limit
          },
          {
            $lookup: {
              from: "media",
              localField: "parents.parent",
              foreignField: "_id",
              as: "parents.parent"
            }
          }
        ],
        { allowDiskUse: true }
      )
      .toArray();

    return addLocation(media);
  } catch (err) {
    throw new Error(String(err));
  }
};

export const addToCollection = async (
  mediaID: string[],
  collectionID: string | ObjectId,
  position: number
) => {
  const nMedia: Media[] = [];
  const finalQuery: Document[] = [];
  const finalSort: Document[] = [];
  const ancestors: ObjectId[] = [];
  let nOrder = "";
  let lastOrder = "";
  let firstOrder = "";

  collectionID = new ObjectId(collectionID);

  const clistType = await mediaModel.findOne({ _id: collectionID });

  if (!clistType?.smart) {
    finalQuery.push({
      $match: {
        "parents.parent": collectionID
      }
    });

    finalQuery.push({
      $addFields: {
        order: {
          $filter: {
            input: "$$ROOT.parents",
            as: "p",
            cond: {
              $eq: ["$$p.parent", collectionID]
            }
          }
        }
      }
    });

    finalSort.push({
      $sort: {
        "order.order": 1
      }
    });
  } else {
    return [];
  }

  const clist = await mediaModel
    .aggregate([...flattenMetadataQuery, ...finalQuery, ...finalSort], {
      allowDiskUse: true
    })
    .toArray();

  if (clist.length) {
    firstOrder = clist[0].order[0].order;
    lastOrder = clist.slice(-1)[0].order[0].order;
  }

  switch (position) {
    case CollectionPositionType.FRONT:
      nOrder = generateOrder("", firstOrder);
      break;
    case CollectionPositionType.BACK:
      nOrder = generateOrder(lastOrder, "");
      break;
  }

  ancestors.push(clistType!._id);
  const parents = clistType!.parents.slice();

  while (parents.length) {
    const p = parents.pop();
    const pMedia = await mediaModel.findOne({ _id: p?.parent });

    if (pMedia) {
      ancestors.push(pMedia._id);
      parents.push(...pMedia.parents);
    }
  }

  for (let i = 0; i < mediaID.length; i++) {
    if (collectionID.toString() === mediaID[i]) continue;

    await mediaModel.updateOne(
      { _id: new ObjectId(mediaID[i]) },
      {
        $push: {
          parents: { parent: collectionID, ancestors, order: nOrder }
        }
      }
    );

    const res = await mediaModel
      .aggregate<Media>([
        { $match: { _id: new ObjectId(mediaID[i]) } },
        {
          $lookup: {
            from: "media",
            localField: "parents.parent",
            foreignField: "_id",
            as: "parents.parent"
          }
        }
      ])
      .toArray();

    const uMedia = res[0];

    const uMediaAncestors = await mediaModel
      .find({
        "parents.ancestors": mediaID[i]
      })
      .toArray();

    for (let i = 0; i < uMediaAncestors.length; i++) {
      await updateAncestors(uMediaAncestors[i]);
    }

    switch (position) {
      case CollectionPositionType.FRONT:
        nOrder = generateOrder("", nOrder);
        break;
      case CollectionPositionType.BACK:
        nOrder = generateOrder(nOrder, "");
        break;
    }

    if (uMedia) nMedia.push(uMedia);
  }

  return addLocation(nMedia);
};

export const reorderCollection = async (
  collection: CollectionInput,
  mediaID: ObjectId | string,
  destinationOrder: string,
  after: boolean
) => {
  mediaID = new ObjectId(mediaID);
  const plistType = await mediaModel.findOne({ _id: new ObjectId(collection.id) });

  const finalQuery: Document[] = [];
  const finalSort: Document[] = [];

  if (plistType?.smart) {
    return [];
  } else {
    finalQuery.push({
      $match: {
        "parents.parent": new ObjectId(collection.id)
      }
    });

    finalQuery.push({
      $addFields: {
        order: {
          $filter: {
            input: "$$ROOT.parents",
            as: "p",
            cond: {
              $eq: ["$$p.parent", new ObjectId(collection.id)]
            }
          }
        }
      }
    });

    finalSort.push({
      $sort: {
        "order.order": 1
      }
    });
  }

  const plist = await mediaModel
    .aggregate([...flattenMetadataQuery, ...finalQuery, ...finalSort], { allowDiskUse: true })
    .toArray();

  const nIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);

  const prevOrder = after ? destinationOrder : nIdx - 1 > -1 ? plist[nIdx - 1].order[0].order : "";
  const nextOrder = after
    ? nIdx + 1 < plist.length
      ? plist[nIdx + 1].order[0].order
      : ""
    : destinationOrder;

  const nOrder = generateOrder(prevOrder, nextOrder);

  await mediaModel.updateOne(
    {
      _id: mediaID,
      "parents.parent": new ObjectId(collection.id)
    },
    { $set: { "parents.$.order": nOrder } }
  );

  const uMedia = await mediaModel
    .aggregate<Media>([
      {
        $match: {
          _id: mediaID,
          "parents.parent": new ObjectId(collection.id)
        }
      },
      {
        $lookup: {
          from: "media",
          localField: "parents.parent",
          foreignField: "_id",
          as: "parents.parent"
        }
      }
    ])
    .toArray();

  if (uMedia.length) return uMedia[0];

  throw new Error("Update failed");
};

export const getMedia = async (userID: string, mediaID: string) => {
  try {
    const media = await mediaModel
      .aggregate<Media>([
        {
          $match: {
            _id: new ObjectId(mediaID),
            acl: await authCheck(userID)
          }
        },
        {
          $lookup: {
            from: "media",
            localField: "parents.parent",
            foreignField: "_id",
            as: "parents.parent"
          }
        }
      ])
      .toArray();

    if (media) return addLocation(media)[0];
  } catch (err) {
    console.log(err);
  }

  return null;
};

export const addPlay = async (mediaID: string) => {
  let media = await mediaModel.findOneAndUpdate(
    {
      _id: new ObjectId(mediaID),
      "metadata.name": "playCount"
    },
    { $inc: { "metadata.$.value": 1 } },
    { returnDocument: "after" }
  );

  if (!media) {
    await mediaModel.findOneAndUpdate(
      { _id: new ObjectId(mediaID) },
      { $push: { metadata: { name: "playCount", value: 1 } } },
      { returnDocument: "after" }
    );
  }

  media = await mediaModel.findOneAndUpdate(
    {
      _id: new ObjectId(mediaID),
      "metadata.name": "playDate"
    },
    { $set: { "metadata.$.value": new Date() } },
    { returnDocument: "after" }
  );

  if (!media) {
    await mediaModel.updateOne(
      { _id: new ObjectId(mediaID) },
      {
        $push: {
          metadata: { name: "playDate", value: new Date() }
        }
      }
    );

    const res = await mediaModel
      .aggregate<Media>([
        { $match: { _id: new ObjectId(mediaID) } },
        {
          $lookup: {
            from: "media",
            localField: "parents.parent",
            foreignField: "_id",
            as: "parents.parent"
          }
        }
      ])
      .toArray();
    media = res[0];
  }

  if (media) return addLocation([media])[0];
  else throw new Error("Media not found.");
};

export const search = async (
  userID: string,
  query: string,
  limit: number,
  offset: number,
  youtube?: boolean
) => {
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

  const media = await mediaModel
    .aggregate<Media>([
      {
        $match: {
          _id: { $in: res },
          acl: await authCheck(userID)
        }
      },
      {
        $lookup: {
          from: "media",
          localField: "parents.parent",
          foreignField: "_id",
          as: "parents.parent"
        }
      }
    ])
    .toArray();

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
            _id: new ObjectId(),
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
            tags: ytVidList.data.items[i].snippet.tags ? ytVidList.data.items[i].snippet.tags : [],
            acl: [],
            dateModified: new Date(),
            parents: [],
            artwork: [],
            description: "",
            local: false
          });
        }
      }
    }
  }

  return [...addLocation(media), ...ytMedia];
};

export const createMediaUrls = async (fileNames: string[]) => {
  const pUrls: string[] = [];
  const s3bucket = new AWS.S3({
    endpoint: env.S3_ENDPOINT!,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_ACCESS_SECRET_KEY!
    },
    s3ForcePathStyle: true,
    signatureVersion: "v4",
    params: {
      Bucket: "media",
      ACL: "public-read"
    }
  });

  for (const f of fileNames) {
    pUrls.push(
      s3bucket.getSignedUrl("putObject", {
        Bucket: "media",
        Key: "newfiles/" + f,
        ContentType: f.endsWith("mp3") ? "audio/mpeg" : "video/mp4",
        Expires: 180
      })
    );
  }

  return pUrls;
};

export const createArtUrls = async (fileNames: string[]) => {
  const pUrls: string[] = [];
  const s3bucket = new AWS.S3({
    endpoint: env.S3_ENDPOINT!,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_ACCESS_SECRET_KEY!
    },
    s3ForcePathStyle: true,
    signatureVersion: "v4",
    params: {
      Bucket: "media",
      ACL: "public-read"
    }
  });

  for (const f of fileNames) {
    const ext = f.split(".").slice(-1);

    pUrls.push(
      s3bucket.getSignedUrl("putObject", {
        Bucket: "media",
        Key: "artwork/queue/" + f,
        ContentType: `image/${ext}`,
        Expires: 180
      })
    );
  }

  return pUrls;
};

export const changeRating = async (mediaID: string, rating: number) => {
  await mediaModel.updateOne({ _id: new ObjectId(mediaID) }, { $set: { rating } });

  const nMedia = await mediaModel
    .aggregate<Media>([
      { $match: { _id: new ObjectId(mediaID) } },
      {
        $lookup: {
          from: "media",
          localField: "parents.parent",
          foreignField: "_id",
          as: "parents.parent"
        }
      }
    ])
    .toArray();

  if (nMedia.length) {
    await addAlbum(nMedia);
    return addLocation(nMedia)[0];
  }

  throw new Error("Media doesn't exist.");
};

export const addBookmark = async (mediaID: string, note: string, time: number, ytID?: string) => {
  let nMedia: Media | null = null;
  if (ytID) {
    try {
      const ytInfo = await ytdl.getInfo(`http://www.youtube.com/watch?v=${ytID}`);

      nMedia = await mediaModel.findOneAndUpdate(
        { _id: new ObjectId(mediaID) },
        {
          $push: {
            bookmarks: ytInfo.videoDetails.chapters.map((c) => ({
              note: c.title,
              time: c.start_time
            }))
          }
        },
        { returnDocument: "after" }
      );
    } catch (err) {
      throw new Error(err);
    }
  } else
    nMedia = await mediaModel.findOneAndUpdate(
      { _id: new ObjectId(mediaID) },
      { $push: { bookmarks: { note, time } } },
      { returnDocument: "after" }
    );

  if (nMedia) return nMedia;

  throw new Error("Media doesn't exist.");
};

export const removeBookmark = async (mediaID: string, time: number) => {
  const nMedia = await mediaModel.findOneAndUpdate(
    { _id: new ObjectId(mediaID) },
    { $pull: { bookmarks: { time } } },
    { returnDocument: "after" }
  );

  if (nMedia) return nMedia;

  throw new Error("Media doesn't exist.");
};

export const updateMedia = async (mediaID: string[], updates: MediaUpdateInput[]) => {
  const oMedia = await mediaModel.find({ _id: { $in: mediaID } }).toArray();

  const nMedia: Media[] = [];

  const nameIdx = updates.findIndex((d) => d.name === "name");
  const tagsIdx = updates.findIndex((d) => d.name === "tags");
  const descIdx = updates.findIndex((d) => d.name === "description");
  const artIdx = updates.findIndex((d) => d.name === "artwork");

  for (let i = 0; i < oMedia.length; i++) {
    let nMeta = oMedia[i].metadata.slice();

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

    await mediaModel.updateOne(
      { _id: new ObjectId(oMedia[i]._id) },
      {
        name: nameIdx > -1 ? updates[nameIdx].value : oMedia[i].name,
        dateModified: new Date(),
        metadata: nMeta,
        tags: tagsIdx > -1 ? updates[tagsIdx].value : oMedia[i].tags,
        description: descIdx > -1 ? updates[descIdx].value : oMedia[i].description,
        artwork: artIdx > -1 ? updates[artIdx].value : oMedia[i].artwork
      }
    );

    const uMedia = await mediaModel
      .aggregate<Media>([
        { $match: { _id: new ObjectId(oMedia[i]._id) } },
        {
          $lookup: {
            from: "media",
            localField: "parents.parent",
            foreignField: "_id",
            as: "parents.parent"
          }
        }
      ])
      .toArray();

    if (uMedia.length) nMedia.push(uMedia[0]);
  }

  if (nMedia) {
    await addAlbum(nMedia);

    return addLocation(nMedia);
  }

  return [];
};

export const addMedia = async (media: MediaInput[]) => {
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

  let locMatches = await mediaModel
    .aggregate<Media>(
      [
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
      ],
      { allowDiskUse: true }
    )
    .toArray();

  const mediaLocations = locMatches.map(
    (m) => m.metadata.find((e) => e.name === "location")?.value
  );

  const processMedia = media.filter((m) => {
    const loc: string = m.metadata.find((e) => e.name === "location")?.value;

    if (loc) {
      return !(
        mediaLocations.includes(loc) ||
        mediaLocations.includes(encodeURI(loc)) ||
        mediaLocations.includes(encodeURI(loc).replace("(", "%28").replace(")", "%29"))
      );
    } else return true;
  });

  const insertRes = await mediaModel.insertMany(
    processMedia.map((m) => ({ ...m, acl: [], parents: [] }))
  );

  nMedia = await mediaModel
    .aggregate<Media>([
      {
        $match: {
          _id: { $in: Object.entries(insertRes.insertedIds).map(([_, v]) => v) }
        }
      },
      {
        $lookup: {
          from: "media",
          localField: "parents.parent",
          foreignField: "_id",
          as: "parents.parent"
        }
      }
    ])
    .toArray();

  if (nMedia) await addAlbum(nMedia);

  return addLocation(nMedia);
};

export const deleteMedia = async (mediaID: string[]) => {
  const ids = mediaID.map((m) => new ObjectId(m));
  const media = await mediaModel.find({ _id: { $in: ids } }).toArray();

  for (let i = 0; i < media.length; i++) {
    if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(media[i].mediaType)) {
      await mediaModel.updateMany(
        { "parents.parent": media[i]._id },
        { $pull: { "parents.parent": media[i]._id } }
      );

      await mediaModel.updateMany(
        { "parents.ancestors": media[i]._id },
        { $pull: { "parents.ancestors": media[i]._id } }
      );
    }
  }

  const dMedia = await mediaModel.deleteMany({ _id: { $in: ids } });

  if (dMedia.deletedCount) {
    return media;
  } else throw new Error("Delete failed");
};

export const addMediaPost = async (key: string, contentType: string, length: number) => {
  const mediaUrl = `${env.S3_ENDPOINT!}/${key}`;
  const location = key.split("/").slice(1).join("/");
  const fileName = location.split("/").slice(-1)[0];

  let metadata: IAudioMetadata;

  try {
    const s3Tokenizer = await makeS3TestDataTokenizer(mediaUrl, { disableChunked: false });

    metadata = await parseFromTokenizer(s3Tokenizer);
  } catch (err) {
    console.log(err);
    return;
  }

  const metadataInput: Metadata[] = [];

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
    value: contentType
  });
  metadataInput.push({
    name: "size",
    value: length
  });
  metadataInput.push({
    name: "location",
    value: `/${location}`
  });

  metadataInput.push({
    name: "kind",
    value: (() => {
      if (key.endsWith("mp4")) return "MPEG-4 video file";
      if (key.endsWith("webm")) return "MPEG-4 video file";
      if (key.endsWith("mp3")) return "MPEG audio file";
      return "";
    })()
  });

  const insertRes = await mediaModel.insertOne({
    _id: new ObjectId(),
    description: "",
    dateModified: new Date(),
    dateAdded: new Date(),
    mediaType: key.endsWith("mp3") ? MediaType.TRACK : MediaType.VIDEO,
    rating: 0,
    name: metadata?.common.title ? metadata?.common.title : fileName.split(".")[0],
    metadata: metadataInput,
    tags: [],
    parents: [],
    bookmarks: [],
    acl: [],
    artwork: []
  });

  const nMedia = await mediaModel
    .aggregate<Media>([
      {
        $match: {
          _id: insertRes.insertedId
        }
      },
      {
        $lookup: {
          from: "media",
          localField: "parents.parent",
          foreignField: "_id",
          as: "parents.parent"
        }
      }
    ])
    .toArray();

  if (nMedia.length) addAlbum(nMedia);
};
