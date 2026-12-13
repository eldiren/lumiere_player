import axios from "axios";
import { GraphQLError } from "graphql";

import { Resolver, Query, Arg, Field, ObjectType, Int, Authorized } from "type-graphql";

// Online cover art lookup for the edit dialog. Candidates come from iTunes, Deezer and
// MusicBrainz/Cover Art Archive — all keyless — and the chosen image is fetched back
// through the API so the client gets bytes it can re-encode (the hosts don't all send CORS).

// MusicBrainz asks for an identifying User-Agent with a contact URL.
const USER_AGENT = "LumierePlayer/0.7.7 ( https://github.com/eldiren/lumiere_player )";
const LOOKUP_TIMEOUT = 8_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

// Only the image hosts the sources above hand out may be fetched, so the proxy can't be
// pointed at arbitrary (or internal) URLs.
const ALLOWED_HOSTS = [
  /\.mzstatic\.com$/,
  /\.dzcdn\.net$/,
  /^coverartarchive\.org$/,
  /(^|\.)archive\.org$/,
  // Thumbnails of media that came from YouTube.
  /^i\.ytimg\.com$/
];

@ObjectType()
class ArtworkCandidate {
  @Field(() => String)
  url!: string;

  @Field(() => String)
  thumbnail!: string;

  // "itunes" | "deezer" | "musicbrainz"
  @Field(() => String)
  source!: string;

  @Field(() => String)
  title!: string;

  @Field(() => String)
  artist!: string;

  // Nominal edge length of `url`, 0 when the source doesn't say.
  @Field(() => Int)
  size!: number;
}

const searchITunes = async (term: string): Promise<ArtworkCandidate[]> => {
  const res = await axios.get("https://itunes.apple.com/search", {
    params: { term, entity: "album", media: "music", limit: 8 },
    timeout: LOOKUP_TIMEOUT
  });

  return (res.data?.results ?? [])
    .filter((r: any) => r.artworkUrl100)
    .map((r: any) => ({
      // The artwork URL encodes its own size; the CDN serves larger renditions on request.
      url: r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/1200x1200bb."),
      thumbnail: r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/300x300bb."),
      source: "itunes",
      title: r.collectionName ?? "",
      artist: r.artistName ?? "",
      size: 1200
    }));
};

const searchDeezer = async (artist: string, album: string): Promise<ArtworkCandidate[]> => {
  const q = artist ? `artist:"${artist}" album:"${album}"` : `album:"${album}"`;
  const res = await axios.get("https://api.deezer.com/search/album", {
    params: { q, limit: 8 },
    timeout: LOOKUP_TIMEOUT
  });

  return (res.data?.data ?? [])
    .filter((r: any) => r.cover_xl)
    .map((r: any) => ({
      url: r.cover_xl,
      thumbnail: r.cover_medium ?? r.cover_xl,
      source: "deezer",
      title: r.title ?? "",
      artist: r.artist?.name ?? "",
      size: 1000
    }));
};

const searchMusicBrainz = async (artist: string, album: string): Promise<ArtworkCandidate[]> => {
  const esc = (s: string) => s.replace(/(["\\])/g, "\\$1");
  const query = artist
    ? `releasegroup:"${esc(album)}" AND artist:"${esc(artist)}"`
    : `releasegroup:"${esc(album)}"`;

  const res = await axios.get("https://musicbrainz.org/ws/2/release-group", {
    params: { query, fmt: "json", limit: 5 },
    headers: { "User-Agent": USER_AGENT },
    timeout: LOOKUP_TIMEOUT
  });

  const groups: any[] = res.data?.["release-groups"] ?? [];

  // Search hits don't say whether art exists; ask CAA for each and keep the ones it has.
  const checked = await Promise.all(
    groups.map(async (g) => {
      try {
        const caa = await axios.get(`https://coverartarchive.org/release-group/${g.id}`, {
          headers: { "User-Agent": USER_AGENT },
          timeout: LOOKUP_TIMEOUT
        });
        const front = (caa.data?.images ?? []).find((i: any) => i.front) ?? caa.data?.images?.[0];

        if (!front) return null;

        return {
          url: front.thumbnails?.["1200"] ?? front.thumbnails?.large ?? front.image,
          thumbnail: front.thumbnails?.["250"] ?? front.thumbnails?.small ?? front.image,
          source: "musicbrainz",
          title: g.title ?? "",
          artist: g["artist-credit"]?.map((a: any) => a.name).join(", ") ?? "",
          size: front.thumbnails?.["1200"] ? 1200 : 0
        } as ArtworkCandidate;
      } catch {
        return null;
      }
    })
  );

  return checked.filter((c): c is ArtworkCandidate => !!c);
};

const isAllowedUrl = (raw: string) => {
  try {
    const u = new URL(raw);
    return (
      (u.protocol === "https:" || u.protocol === "http:") &&
      ALLOWED_HOSTS.some((h) => h.test(u.hostname))
    );
  } catch {
    return false;
  }
};

@Resolver()
export class ArtworkResolvers {
  @Authorized()
  @Query(() => [ArtworkCandidate])
  async findArtwork(
    @Arg("album", () => String) album: string,
    @Arg("artist", () => String, { nullable: true }) artist?: string
  ) {
    const name = album.trim();
    const by = artist?.trim() ?? "";

    if (!name) return [];

    // One slow or failing source shouldn't hide the others' results.
    const results = await Promise.allSettled([
      searchITunes(by ? `${by} ${name}` : name),
      searchDeezer(by, name),
      searchMusicBrainz(by, name)
    ]);

    const seen = new Set<string>();

    return results
      .flatMap((r) => {
        if (r.status === "rejected") console.log("Artwork lookup failed", r.reason?.message);
        return r.status === "fulfilled" ? r.value : [];
      })
      .filter((c) => {
        if (seen.has(c.url)) return false;
        seen.add(c.url);
        return true;
      });
  }

  // Returns the image as a data URL so the client can draw it to a canvas and re-encode it.
  @Authorized()
  @Query(() => String)
  async fetchArtwork(@Arg("url", () => String) url: string) {
    if (!isAllowedUrl(url)) throw new GraphQLError("Artwork host not allowed.");

    const res = await axios.get<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      headers: { "User-Agent": USER_AGENT },
      timeout: 20_000,
      maxContentLength: MAX_IMAGE_BYTES,
      // Redirects (CAA → archive.org) are followed, but the final host must be allowed too.
      beforeRedirect: (opts: any) => {
        if (!isAllowedUrl(opts.href ?? `${opts.protocol}//${opts.hostname}${opts.path}`))
          throw new Error("Artwork redirect host not allowed.");
      }
    });

    const type = String(res.headers["content-type"] ?? "").split(";")[0];

    if (!type.startsWith("image/")) throw new GraphQLError("Not an image.");

    return `data:${type};base64,${Buffer.from(res.data).toString("base64")}`;
  }
}
