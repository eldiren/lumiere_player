import { Media, MediaModel } from "$lib/server/models/Media";
import { PlayDataModel } from "$lib/server/models/PlayData";
import type { Context } from "$lib/server/models/User";
import { authCheck } from "$lib/server/util/check-auth";
import { addLocation, MediaType } from "$lib/server/util/media";
import { storagePrefix } from "$lib/server/util/storage";
import { env } from "$env/dynamic/private";
import axios from "axios";
import mongoose from "mongoose";
import { ObjectId } from "mongodb";
import { GraphQLError } from "graphql";

import { Resolver, Query, Arg, Int, Field, ObjectType, Authorized, Ctx } from "type-graphql";

@ObjectType()
class RecommendationItem {
  @Field(() => Media)
  media!: Media;

  // True when the recommendation is a real document in our library (playable /
  // navigable); false for external ListenBrainz/MusicBrainz suggestions.
  @Field(() => Boolean)
  inLibrary!: boolean;

  // "library" | "listenbrainz"
  @Field(() => String)
  source!: string;
}

@ObjectType()
class Recommendations {
  @Field(() => [RecommendationItem])
  albums!: RecommendationItem[];

  @Field(() => [RecommendationItem])
  artists!: RecommendationItem[];

  @Field(() => [RecommendationItem])
  songs!: RecommendationItem[];
}

const recItem = (media: Media, inLibrary: boolean, source: string): RecommendationItem => ({
  media,
  inLibrary,
  source
});

// Build a Media-shaped object for items that don't exist in our library (e.g.
// external ListenBrainz suggestions), mirroring the YouTube search results.
const buildMedia = (opts: {
  name: string;
  mediaType: number;
  artist?: string;
  album?: string;
  artwork?: string;
}): Media =>
  ({
    _id: new mongoose.Types.ObjectId(),
    rating: 0,
    name: opts.name,
    mediaType: opts.mediaType,
    metadata: [
      ...(opts.artist ? [{ name: "artist", value: opts.artist }] : []),
      ...(opts.album ? [{ name: "album", value: opts.album }] : [])
    ],
    bookmarks: [],
    dateAdded: new Date(),
    dateModified: new Date(),
    tags: [],
    acl: [],
    parents: [],
    artwork: opts.artwork ? [opts.artwork] : [],
    description: ""
  }) as unknown as Media;

// Pull just the artist (and artwork) out of a track. Cheaper than
// flattenMetadataQuery when every track in the library is scanned.
const projectArtist = {
  $project: {
    artwork: 1,
    artist: {
      $let: {
        vars: {
          a: {
            $arrayElemAt: [
              { $filter: { input: "$metadata", cond: { $eq: ["$$this.name", "artist"] } } },
              0
            ]
          }
        },
        in: "$$a.value"
      }
    }
  }
};

// Cover Art Archive thumbnail for a ListenBrainz release.
const caaUrl = (mbid?: string, caaId?: number | string) =>
  mbid && caaId
    ? `https://archive.org/download/mbid-${mbid}/mbid-${mbid}-${caaId}_thumb250.jpg`
    : undefined;

// Pull Album/Artist/Song recommendations from the user's ListenBrainz profile.
// ListenBrainz stats are derived from MusicBrainz data; we read the
// names/cover-art directly so a single request per list keeps the query fast.
const getListenBrainzRecommendations = async (
  token: string,
  limit: number,
  acl: ReturnType<typeof authCheck>
) => {
  const result: {
    albums: RecommendationItem[];
    artists: RecommendationItem[];
    songs: RecommendationItem[];
  } = { albums: [], artists: [], songs: [] };

  try {
    const validate = await axios.get("https://api.listenbrainz.org/1/validate-token", {
      headers: { Authorization: `Token ${token}` }
    });

    const userName: string | undefined = validate.data?.user_name;
    if (!validate.data?.valid || !userName) return result;

    const stat = (kind: string) =>
      axios.get(
        `https://api.listenbrainz.org/1/stats/user/${encodeURIComponent(
          userName
        )}/${kind}?count=${limit}&range=all_time`
      );

    const [artistsRes, releasesRes, recordingsRes] = await Promise.allSettled([
      stat("artists"),
      stat("releases"),
      stat("recordings")
    ]);

    const artistsRaw: any[] =
      artistsRes.status === "fulfilled" ? (artistsRes.value.data?.payload?.artists ?? []) : [];
    const releasesRaw: any[] =
      releasesRes.status === "fulfilled" ? (releasesRes.value.data?.payload?.releases ?? []) : [];
    const recordingsRaw: any[] =
      recordingsRes.status === "fulfilled"
        ? (recordingsRes.value.data?.payload?.recordings ?? [])
        : [];

    const lower = (s?: string) => (s || "").toLowerCase();
    const docArtist = (m: any) => lower(m.metadata?.find((x: any) => x.name === "artist")?.value);

    // Albums: look up the real (navigable) library ALBUM documents that match a
    // recommended release by name, so they're returned as in-library items.
    const albumNames = [...new Set(releasesRaw.map((r) => lower(r.release_name)).filter(Boolean))];
    let albumMatches: Media[] = [];
    if (albumNames.length) {
      const docs = await MediaModel.aggregate<Media>([
        {
          $match: {
            mediaType: MediaType.ALBUM,
            acl,
            $expr: { $in: [{ $toLower: "$name" }, albumNames] }
          }
        }
      ]).allowDiskUse(true);
      albumMatches = addLocation(
        await MediaModel.populate(docs, { path: "parents.parent", model: "Media" })
      );
    }

    // Artists: there's no artist document, so an artist is "in library" when the
    // library has tracks credited to it. Collect the matching artist names.
    const artistNames = [...new Set(artistsRaw.map((a) => lower(a.artist_name)).filter(Boolean))];
    let libraryArtists = new Set<string>();
    if (artistNames.length) {
      const docs = await MediaModel.aggregate<{ _id: string }>([
        { $match: { mediaType: MediaType.TRACK, acl } },
        projectArtist,
        { $match: { $expr: { $in: [{ $toLower: { $ifNull: ["$artist", ""] } }, artistNames] } } },
        { $group: { _id: { $toLower: "$artist" } } }
      ]).allowDiskUse(true);
      libraryArtists = new Set(docs.map((d) => d._id));
    }

    result.artists = artistsRaw.map((a) =>
      recItem(
        buildMedia({ name: a.artist_name, mediaType: MediaType.ALBUM, artist: a.artist_name }),
        // Artists have no navigable document, so they stay display-only
        // (inLibrary = false). `source` still records whether the library has
        // tracks credited to this artist.
        false,
        libraryArtists.has(lower(a.artist_name)) ? "library" : "listenbrainz"
      )
    );

    result.albums = releasesRaw.map((r) => {
      const lname = lower(r.release_name);
      const lartist = lower(r.artist_name);
      const match = albumMatches.find(
        (m) => lower(m.name) === lname && (!lartist || !docArtist(m) || docArtist(m) === lartist)
      );
      return match
        ? recItem(match, true, "library")
        : recItem(
            buildMedia({
              name: r.release_name,
              mediaType: MediaType.ALBUM,
              artist: r.artist_name,
              artwork: caaUrl(r.caa_release_mbid, r.caa_id)
            }),
            false,
            "listenbrainz"
          );
    });

    result.songs = recordingsRaw.map((t) =>
      recItem(
        buildMedia({
          name: t.track_name,
          mediaType: MediaType.TRACK,
          artist: t.artist_name,
          album: t.release_name,
          artwork: caaUrl(t.caa_release_mbid, t.caa_id)
        }),
        false,
        "listenbrainz"
      )
    );
  } catch (err) {
    console.log("ListenBrainz recommendations error:", err);
  }

  return result;
};

@Resolver()
export class RecommendationsResolvers {
  @Authorized()
  @Query(() => Recommendations)
  async getRecommendations(
    @Ctx() context: Context,
    @Arg("listenBrainzToken", () => String, { nullable: true }) listenBrainzToken?: string,
    @Arg("limit", () => Int, { nullable: true }) limit?: number
  ) {
    if (!context.locals.user) throw new GraphQLError("Unauthorized, not logged in");

    limit = limit && limit > 0 ? limit : 12;
    const user = context.locals.user;
    const userId = new ObjectId(user._id);
    const acl = authCheck(user);

    // Songs: random sample of tracks, boosting undiscovered (unplayed) and
    // less-played items via the play history in the playdata collection.
    // Count this user's plays once up front (index-backed) and score a random
    // pool of candidates in memory, rather than joining playdata per track.
    const playsQuery = PlayDataModel.aggregate<{ _id: ObjectId; c: number }>([
      { $match: { userID: userId } },
      { $group: { _id: "$mediaID", c: { $sum: 1 } } }
    ]);

    const candidatesQuery = MediaModel.aggregate<Media>([
      { $match: { mediaType: MediaType.TRACK, acl } },
      { $sample: { size: limit * 20 } }
    ]).allowDiskUse(true);

    // Random base (0-1) plus a discovery bonus: unplayed gets the most,
    // less-played gets a diminishing boost.
    const scoreSongs = (candidates: Media[], playCounts: Map<string, number>) =>
      candidates
        .map((m) => {
          const playCount = playCounts.get(m._id.toString()) ?? 0;
          const score = Math.random() + (playCount === 0 ? 0.6 : (1 / (playCount + 1)) * 0.4);
          return { m, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ m }) => m);

    // Albums: random sample from the library.
    const albumsQuery = MediaModel.aggregate<Media>([
      { $match: { mediaType: MediaType.ALBUM, acl } },
      { $sample: { size: limit } }
    ]).allowDiskUse(true);

    // Artists: distinct artists drawn from the library's tracks (there is no
    // dedicated artist document, so build display-only items). Only the artist
    // entry is pulled out of metadata — flattening every field of every track
    // is what made this slow on large libraries.
    const artistsQuery = MediaModel.aggregate<{ _id: string; artwork: string[] }>([
      { $match: { mediaType: MediaType.TRACK, acl } },
      projectArtist,
      { $match: { artist: { $exists: true, $nin: [null, ""] } } },
      { $group: { _id: "$artist", artwork: { $first: "$artwork" } } },
      { $addFields: { score: { $rand: {} } } },
      { $sort: { score: -1 } },
      { $limit: limit }
    ]).allowDiskUse(true);

    // The song, album and artist queries are independent, so run them together.
    const [plays, candidates, albumDocs, artistDocs] = await Promise.all([
      playsQuery,
      candidatesQuery,
      albumsQuery,
      artistsQuery
    ]);
    const songDocs = scoreSongs(candidates, new Map(plays.map((p) => [p._id.toString(), p.c])));

    const songs = await MediaModel.populate(songDocs, {
      path: "parents.parent",
      model: "Media"
    });
    const albums = await MediaModel.populate(albumDocs, {
      path: "parents.parent",
      model: "Media"
    });

    const librarySongs = addLocation(songs).map((m) => recItem(m, true, "library"));
    const libraryAlbums = addLocation(albums).map((m) => recItem(m, true, "library"));
    const libraryArtists = artistDocs.map((a) =>
      recItem(
        buildMedia({
          name: a._id,
          mediaType: MediaType.ALBUM,
          artist: a._id,
          artwork: a.artwork?.length ? `${storagePrefix()}${a.artwork[0]}` : undefined
        }),
        // Artists aren't navigable documents, so treat as display-only.
        false,
        "library"
      )
    );

    const lb = listenBrainzToken
      ? await getListenBrainzRecommendations(listenBrainzToken, limit, acl)
      : { albums: [], artists: [], songs: [] };

    return {
      albums: [...libraryAlbums, ...lb.albums],
      artists: [...libraryArtists, ...lb.artists],
      songs: [...librarySongs, ...lb.songs]
    };
  }
}
