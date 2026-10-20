// Video stills for the seek bar's hover preview (`hover-spec.md`). A hidden <video> on the
// same source is seeked to the hovered spot and the frame drawn to a canvas, kept as a JPEG
// object URL. The track is cut into buckets of a few seconds, each decoded at most once, and
// only the most recently hovered bucket is fetched; a seek the pointer has since left is
// abandoned. Until the exact still lands the nearest one already decoded stands in.

// Stills kept at once; a 480px JPEG is a few tens of KB.
const MAX_STILLS = 200;
const STILL_WIDTH = 480;
// A seek for a spot the pointer has left is abandoned once it has run this long.
const STALE_AFTER = 150;
// A seek that never completes (a stalled stream) counts as a failure.
const FETCH_TIMEOUT = 10_000;
// Fetches failing in a row before the preview gives up on the source.
const MAX_FAILURES = 3;

export class ScrubPreview {
  /** The still for the last requested time, the nearest one meanwhile, or null. */
  url: string | null = $state(null);
  /** Width over height of the stills. */
  aspect = $state(16 / 9);
  /** False once the source turns out not to be decodable here; show the text tooltip. */
  available = $state(true);

  #source: HTMLVideoElement;
  #video: HTMLVideoElement | null = null;
  #canvas = document.createElement("canvas");

  #src = "";
  #duration = 0;
  #bucketSize = 1;
  // Insertion order is recency: a hit is moved to the end, eviction takes the front.
  #stills = new Map<number, string>();
  #failed = new Set<number>();
  #failures = 0;

  #shown = -1;
  #wanted: number | null = null;
  #fetching: { bucket: number; since: number } | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(source: HTMLVideoElement) {
    this.#source = source;
  }

  /** Point the preview at `time` seconds into the playing video. */
  request(time: number) {
    const src = this.#source.currentSrc || this.#source.src;
    const duration = this.#source.duration;

    if (!src || !Number.isFinite(duration) || duration <= 0) {
      this.url = null;
      return;
    }

    if (src !== this.#src) this.#reset(src, duration);
    if (!this.available) return;

    const bucket = Math.floor(Math.min(Math.max(time, 0), duration) / this.#bucketSize);
    this.#shown = bucket;

    const exact = this.#stills.get(bucket);
    if (exact) {
      this.#stills.delete(bucket);
      this.#stills.set(bucket, exact);
      this.url = exact;
      return;
    }

    this.url = this.#nearest(bucket);
    if (this.#failed.has(bucket) || this.#fetching?.bucket === bucket) return;

    this.#wanted = bucket;

    // Seeking again abandons the seek in flight, so a stale one is simply overtaken.
    if (!this.#fetching || performance.now() - this.#fetching.since > STALE_AFTER) this.#next();
  }

  #reset(src: string, duration: number) {
    for (const url of this.#stills.values()) URL.revokeObjectURL(url);
    this.#stills.clear();
    this.#failed.clear();
    this.#failures = 0;
    this.#wanted = null;
    this.#fetching = null;
    clearTimeout(this.#timer);

    this.#src = src;
    this.#duration = duration;
    this.#bucketSize = Math.min(Math.max(duration / 600, 1), 10);
    this.url = null;
    this.available = true;

    if (!this.#video) {
      const video = document.createElement("video");
      // The same CORS mode as the player, or drawing a frame would taint the canvas.
      video.crossOrigin = "anonymous";
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.onloadedmetadata = () => this.#next();
      video.onseeked = () => this.#capture();
      video.onerror = () => {
        clearTimeout(this.#timer);
        this.#fetching = null;
        this.available = false;
      };
      this.#video = video;
    }

    this.#video.src = src;
  }

  // The closest decoded still to `bucket` on either side.
  #nearest(bucket: number): string | null {
    let best: string | null = null;
    let distance = Infinity;

    for (const [b, url] of this.#stills) {
      const d = Math.abs(b - bucket);
      if (d < distance) {
        best = url;
        distance = d;
      }
    }

    return best;
  }

  #next() {
    // Before the metadata is in, setting the time only records where playback would start:
    // no seek happens and nothing would ever report. `onloadedmetadata` comes back here.
    if (this.#video && this.#video.readyState < HTMLMediaElement.HAVE_METADATA) {
      this.#fetching = null;
      return;
    }

    const bucket = this.#wanted;
    this.#wanted = null;
    clearTimeout(this.#timer);

    if (bucket === null || !this.#video) {
      this.#fetching = null;
      return;
    }

    this.#fetching = { bucket, since: performance.now() };
    this.#timer = setTimeout(() => this.#fail(bucket), FETCH_TIMEOUT);

    // The start of the bucket, so the still is never ahead of the time shown with it, short
    // of the very end where there may be no frame.
    const time = Math.min(bucket * this.#bucketSize, Math.max(this.#duration - 1, 0));

    // A keyframe seek where the browser has one: far cheaper, and close enough here.
    if (typeof this.#video.fastSeek === "function") this.#video.fastSeek(time);
    else this.#video.currentTime = time;
  }

  #capture() {
    const video = this.#video;
    const fetching = this.#fetching;
    // Only the last of several overlapping seeks reports, and only once it has landed.
    if (!video || !fetching || video.seeking) return;

    clearTimeout(this.#timer);

    if (!video.videoWidth || !video.videoHeight) {
      this.#fail(fetching.bucket);
      return;
    }

    const width = STILL_WIDTH;
    const height = Math.max(2, Math.round((width * video.videoHeight) / video.videoWidth));
    this.#canvas.width = width;
    this.#canvas.height = height;

    try {
      this.#canvas.getContext("2d")?.drawImage(video, 0, 0, width, height);
    } catch {
      // A source served without CORS headers: no frame can be read from it at all.
      this.#fetching = null;
      this.available = false;
      return;
    }

    this.aspect = width / height;

    // toBlob snapshots the canvas now, so the next seek can start straight away.
    const src = this.#src;
    const bucket = fetching.bucket;
    this.#canvas.toBlob(
      (blob) => {
        if (src !== this.#src) return;
        if (blob) this.#add(bucket, URL.createObjectURL(blob));
        else this.#fail(bucket);
      },
      "image/jpeg",
      0.8
    );

    this.#fetching = null;
    this.#next();
  }

  #add(bucket: number, url: string) {
    this.#failures = 0;

    const old = this.#stills.get(bucket);
    if (old) URL.revokeObjectURL(old);
    this.#stills.delete(bucket);
    this.#stills.set(bucket, url);

    while (this.#stills.size > MAX_STILLS) {
      const [oldest, oldUrl] = this.#stills.entries().next().value!;
      this.#stills.delete(oldest);
      URL.revokeObjectURL(oldUrl);
    }

    this.url = this.#stills.get(this.#shown) ?? this.#nearest(this.#shown);
  }

  #fail(bucket: number) {
    this.#failed.add(bucket);
    this.#failures += 1;
    if (this.#failures >= MAX_FAILURES) this.available = false;

    if (this.#fetching?.bucket === bucket) {
      this.#fetching = null;
      this.#next();
    }
  }
}

let shared: ScrubPreview | null = null;

/** The one preview for the player's video, however many seek bars show it. */
export const scrubPreviewFor = (source: HTMLVideoElement) => (shared ??= new ScrubPreview(source));
