<script lang="ts">
  import { Button, DropdownMenu } from "bits-ui";
  import toast from "svelte-french-toast";
  import { nanoid } from "nanoid";
  import { CircularProgress } from "./lumiere-ui";
  import {
    MediaListStore,
    mediaDir,
    openPreferences,
    openYoutube,
    installFfmpeg,
    updateYtDlp,
    ytDlpStatus
  } from "./AppStore.svelte";
  import YtDlpUpdateToast from "./YtDlpUpdateToast.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import type {
    YtDlpStatus,
    YtDownloadJob,
    YtFormatOptions,
    YtProbeResult
  } from "../interfaces/youtube";

  type QueueItem = {
    title: string;
    thumbnail: string;
    status: "queued" | "downloading" | "processing" | "done" | "failed" | "cancelled";
    progress: number;
    error: string;
    request: YtDownloadJob;
  };

  const VIDEO_CONTAINERS = [
    { value: "mp4", label: "MP4" },
    { value: "mkv", label: "MKV" },
    { value: "webm", label: "WebM" }
  ];
  const AUDIO_CONTAINERS = [
    { value: "m4a", label: "M4A" },
    { value: "mp3", label: "MP3" },
    { value: "opus", label: "Opus" },
    { value: "flac", label: "FLAC" },
    { value: "wav", label: "WAV" }
  ];
  const VIDEO_QUALITIES = [
    { value: "best", label: "Best Available" },
    { value: "2160", label: "2160p (4K)" },
    { value: "1440", label: "1440p (2K)" },
    { value: "1080", label: "1080p (Full HD)" },
    { value: "720", label: "720p (HD)" },
    { value: "480", label: "480p" },
    { value: "360", label: "360p" }
  ];
  const AUDIO_QUALITIES = [
    { value: "best", label: "Best" },
    { value: "320", label: "320 kbps" },
    { value: "256", label: "256 kbps" },
    { value: "192", label: "192 kbps" },
    { value: "128", label: "128 kbps" }
  ];
  const VIDEO_CODECS = [
    { value: "any", label: "Any (Best)" },
    { value: "h264", label: "H.264" },
    { value: "h265", label: "H.265 (HEVC)" },
    { value: "vp9", label: "VP9" },
    { value: "av1", label: "AV1" }
  ];
  const AUDIO_CODECS = [
    { value: "any", label: "Any (Best)" },
    { value: "aac", label: "AAC (M4A)" },
    { value: "opus", label: "Opus" }
  ];
  // YouTube only serves H.264 up to 1080p.
  const H264_MAX = 1080;

  const PRESETS: { name: string; options: YtFormatOptions }[] = [
    {
      name: "Max Compatibility",
      options: {
        mode: "video",
        container: "mp4",
        quality: "1080",
        videoCodec: "h264",
        audioCodec: "aac"
      }
    },
    {
      name: "Best Quality",
      options: {
        mode: "video",
        container: "mkv",
        quality: "best",
        videoCodec: "any",
        audioCodec: "any"
      }
    },
    {
      name: "Small File",
      options: {
        mode: "video",
        container: "mp4",
        quality: "720",
        videoCodec: "h264",
        audioCodec: "aac"
      }
    },
    {
      name: "Audio Only (M4A)",
      options: {
        mode: "audio",
        container: "m4a",
        quality: "best",
        videoCodec: "any",
        audioCodec: "any"
      }
    },
    {
      name: "Audio Only (MP3)",
      options: {
        mode: "audio",
        container: "mp3",
        quality: "320",
        videoCodec: "any",
        audioCodec: "any"
      }
    }
  ];

  const OPTIONS_KEY = "ytFormatOptions";

  const loadOptions = (): YtFormatOptions => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) || "null");
      if (saved?.mode) return { ...PRESETS[0].options, ...saved };
    } catch {
      // Storage unavailable or corrupt; fall back to the default preset.
    }
    return { ...PRESETS[0].options };
  };

  let url = $state("");
  let probing = $state(false);
  let probeError = $state("");
  let info = $state<YtProbeResult | null>(null);
  // Set when a URL carrying both a video and a playlist was narrowed to the one video.
  let singleFromPlaylist = $state(false);
  let selected = $state<Record<string, boolean>>({});
  let options = $state<YtFormatOptions>(loadOptions());
  let folder = $state("");
  let fileName = $state("");
  let queue = $state<Record<string, QueueItem>>({});
  let queueOrder = $state<string[]>([]);
  let running = false;
  let probeToken = 0;

  const saveFolder = $derived(folder || $mediaDir);
  const selectedCount = $derived(
    info?.type === "playlist" ? info.entries.filter((e) => selected[e.url]).length : 0
  );
  const activePreset = $derived(
    PRESETS.find((p) =>
      (Object.keys(p.options) as (keyof YtFormatOptions)[]).every((k) =>
        p.options.mode === "audio" && (k === "videoCodec" || k === "audioCodec")
          ? true
          : p.options[k] === options[k]
      )
    )?.name ?? "Custom"
  );
  const canDownload = $derived(
    !!info &&
      !!$mediaDir &&
      $ytDlpStatus.state === "ready" &&
      // Wait for ffmpeg on first launch rather than quietly falling back to low quality.
      $ytDlpStatus.ffmpegState !== "installing" &&
      (info.type === "video" || selectedCount > 0)
  );

  // Keep the format choices consistent: WebM can only hold VP9/AV1 + Opus, H.264 tops
  // out at 1080p, and without ffmpeg nothing can be converted.
  $effect(() => {
    if (options.mode === "video") {
      if (!VIDEO_CONTAINERS.some((c) => c.value === options.container)) options.container = "mp4";
      if (!VIDEO_QUALITIES.some((c) => c.value === options.quality)) options.quality = "1080";
      if (options.container === "webm") {
        if (options.videoCodec === "h264" || options.videoCodec === "h265")
          options.videoCodec = "vp9";
        if (options.audioCodec === "aac") options.audioCodec = "opus";
      }
      if (
        options.videoCodec === "h264" &&
        (options.quality === "best" || Number(options.quality) > H264_MAX)
      )
        options.quality = String(H264_MAX);
    } else {
      if (!AUDIO_CONTAINERS.some((c) => c.value === options.container)) options.container = "m4a";
      if (!AUDIO_QUALITIES.some((c) => c.value === options.quality)) options.quality = "best";
      // Only once ffmpeg has definitely failed; while it is still downloading the saved
      // choice is kept.
      if ($ytDlpStatus.ffmpegState === "error" && !$ytDlpStatus.ffmpeg) options.container = "m4a";
    }
  });

  $effect(() => {
    const snapshot = $state.snapshot(options);
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(snapshot));
    } catch {
      // Only a convenience; the dialog works without it.
    }
  });

  const setMode = (mode: YtFormatOptions["mode"]) => {
    if (options.mode === mode) return;
    const preset = PRESETS.find((p) => p.options.mode === mode)!;
    options = { ...preset.options };
  };

  const codecNote = $derived.by(() => {
    if (options.mode === "audio") {
      if (options.container === "flac" || options.container === "wav")
        return "Lossless container; the source audio is converted without further loss.";
      return "";
    }
    if (options.videoCodec === "h264")
      return `H.264 codec selected. Maximum quality is limited to ${H264_MAX}p.`;
    if (options.container === "webm") return "WebM supports VP9/AV1 video with Opus audio.";
    if (options.videoCodec === "av1") return "AV1 may not play on older hardware.";
    return "";
  });

  const isUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

  const errorMessage = (err: unknown) =>
    String((err as Error)?.message ?? err).replace(
      /^Error invoking remote method '[^']+': (Error: )?/,
      ""
    );

  const resetPreview = () => {
    info = null;
    probeError = "";
    fileName = "";
    selected = {};
    singleFromPlaylist = false;
  };

  const probe = async (target: string, noPlaylist = false, quiet = false) => {
    if (typeof window.api === "undefined" || !isUrl(target)) {
      if (!quiet) probeError = "Enter a valid http(s) link";
      return;
    }

    const token = ++probeToken;
    probing = true;
    resetPreview();

    try {
      const res = await window.api.invokeYoutubeProbe({ url: target.trim(), noPlaylist });
      if (token !== probeToken) return;

      info = res;
      fileName = res.title;
      selected = Object.fromEntries(res.entries.map((e) => [e.url, true]));
      singleFromPlaylist = noPlaylist && res.type === "video";

      // A bare playlist link has no single video to fall back to.
      if (noPlaylist && res.type === "playlist")
        probeError = "This link points to a playlist only; pick videos from the list instead.";
    } catch (err) {
      if (token !== probeToken) return;
      // A clipboard that just happens to hold some unrelated link shouldn't greet the
      // user with an error, so auto-detection fails silently and leaves the field empty.
      if (quiet) url = "";
      else probeError = errorMessage(err);
    } finally {
      if (token === probeToken) probing = false;
    }
  };

  const pasteFromClipboard = async (quiet: boolean) => {
    if (typeof window.api === "undefined") return;

    const text = (await window.api.invokeReadClipboard()).trim();

    if (!isUrl(text)) {
      if (!quiet) probeError = "The clipboard doesn't contain a link";
      return;
    }

    url = text;
    await probe(text, false, quiet);
  };

  const togglePlaylistMode = () => {
    if (info?.type === "playlist") probe(url, true);
    else probe(url, false);
  };

  const pickFolder = async () => {
    if (typeof window.api === "undefined") return;
    const picked = await window.api.invokeYoutubePickFolder({ defaultPath: saveFolder });
    if (picked) folder = picked;
  };

  const formatDuration = (seconds: number) => {
    if (!seconds) return "";
    const s = Math.floor(seconds % 60);
    const m = Math.floor((seconds / 60) % 60);
    const h = Math.floor(seconds / 3600);
    const pad = (n: number) => String(n).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  };

  const formatViews = (views: number) =>
    new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(
      views
    );

  const enqueue = (item: Omit<QueueItem, "status" | "progress" | "error">) => {
    queue[item.request.jobID] = { ...item, status: "queued", progress: 0, error: "" };
    queueOrder.push(item.request.jobID);
  };

  const startDownload = () => {
    if (!info || !canDownload) return;

    const format = $state.snapshot(options);
    const target = saveFolder;

    if (info.type === "video") {
      enqueue({
        title: info.title,
        thumbnail: info.thumbnail,
        request: {
          jobID: nanoid(),
          url: info.url,
          folder: target,
          fileName: fileName.trim() || info.title,
          options: format
        }
      });
    } else {
      const playlist = info;
      // Playlists can repeat a title; each file still needs its own name.
      const used = new Map<string, number>();

      playlist.entries.forEach((entry, idx) => {
        if (!selected[entry.url]) return;

        const count = (used.get(entry.title) ?? 0) + 1;
        used.set(entry.title, count);

        enqueue({
          title: entry.title,
          thumbnail: entry.thumbnail,
          request: {
            jobID: nanoid(),
            url: entry.url,
            folder: target,
            fileName: count > 1 ? `${entry.title} (${count})` : entry.title,
            options: format,
            playlist: {
              id: playlist.id,
              title: playlist.title,
              index: idx + 1,
              count: playlist.entries.length
            }
          }
        });
      });
    }

    url = "";
    resetPreview();
    void runQueue();
  };

  // Downloads run one at a time so a large playlist doesn't hammer the site (and get
  // rate limited). Each finished file goes straight into the library.
  const runQueue = async () => {
    if (running || typeof window.api === "undefined") return;
    running = true;

    let added = 0;
    let failed = 0;

    try {
      while (true) {
        const jobID = queueOrder.find((id) => queue[id].status === "queued");
        if (!jobID) break;

        const item = queue[jobID];
        item.status = "downloading";

        try {
          const media = await window.api.invokeYoutubeDownload($state.snapshot(item.request));
          MediaListStore.addMedia({ media: [media] });
          item.status = "done";
          item.progress = 1;
          added++;
        } catch (err) {
          const message = errorMessage(err);

          if (message === "Cancelled") item.status = "cancelled";
          else {
            item.status = "failed";
            item.error = message;
            failed++;
          }
        }
      }
    } finally {
      running = false;
    }

    if (added) toast.success(`Added ${added} download${added === 1 ? "" : "s"} to the library`);
    if (failed) toast.error(`${failed} download${failed === 1 ? "" : "s"} failed`);
  };

  const cancelItem = (jobID: string) => {
    const item = queue[jobID];

    if (item.status === "queued") item.status = "cancelled";
    else if (item.status === "downloading" || item.status === "processing")
      window.api?.invokeYoutubeCancel({ jobID });
  };

  const retryItem = (jobID: string) => {
    const item = queue[jobID];
    item.status = "queued";
    item.progress = 0;
    item.error = "";
    void runQueue();
  };

  const clearFinished = () => {
    queueOrder = queueOrder.filter((id) => {
      const keep = ["queued", "downloading", "processing"].includes(queue[id].status);
      if (!keep) delete queue[id];
      return keep;
    });
  };

  let notifiedLatest = "";
  let lastState: YtDlpStatus["state"] | "" = "";
  let lastFfmpegState: YtDlpStatus["ffmpegState"] | "" = "";

  const handleStatus = (status: YtDlpStatus) => {
    ytDlpStatus.set(status);

    if (lastState === "installing" && status.state === "ready" && !status.error)
      toast.success(`yt-dlp ${status.version} is ready`);
    lastState = status.state;

    if (lastFfmpegState === "installing" && status.ffmpegState === "ready")
      toast.success("ffmpeg is ready");
    lastFfmpegState = status.ffmpegState;

    if (status.state === "ready" && status.updateAvailable && notifiedLatest !== status.latest) {
      notifiedLatest = status.latest;
      toast(YtDlpUpdateToast as any, {
        duration: 15000,
        props: { version: status.version, latest: status.latest }
      });
    }
  };

  if (typeof window.api !== "undefined") {
    window.api.onYoutubeEntry((data) => {
      if (data.mediaDir) mediaDir.set(data.mediaDir);
      openYoutube.set(true);
    });

    window.api.onYoutubeProgress((data) => {
      const item = queue[data.id];

      if (item && (item.status === "downloading" || item.status === "processing")) {
        item.progress = data.progress;
        item.status = data.status === "processing" ? "processing" : "downloading";
      }
    });

    window.api.onYtDlpStatus(handleStatus);
    window.api.invokeYtDlpStatus().then(handleStatus);
  }

  // Opening the dialog with a link on the clipboard skips the paste step entirely. On
  // first launch yt-dlp may still be downloading, so this also runs once it is ready.
  let wasOpen = false;
  let wasReady = false;
  $effect(() => {
    const open = $openYoutube;
    const ready = $ytDlpStatus.state === "ready";

    if (open && ready && (!wasOpen || !wasReady) && !url && !probing) void pasteFromClipboard(true);
    wasOpen = open;
    wasReady = ready;
  });

  const selectClass =
    "rounded-md border-0 bg-zinc-200 px-3 py-1.5 text-zinc-800 outline-none focus:ring-2 focus:ring-indigo-400 disabled:opacity-50 dark:bg-zinc-700 dark:text-zinc-200";
  const linkClass = "text-indigo-500 hover:underline dark:text-indigo-400";
</script>

<Dialog.Root bind:open={$openYoutube}>
  <Dialog.Content
    class="flex max-h-[90vh] flex-col gap-0 border-0 bg-zinc-300 p-0 shadow-lg sm:max-w-2xl dark:bg-zinc-800">
    <Dialog.Header class="border-b border-zinc-400/40 px-6 py-4 dark:border-zinc-700">
      <Dialog.Title class="text-xl text-zinc-800 dark:text-zinc-200">Add New Download</Dialog.Title>
    </Dialog.Header>

    <div class="flex flex-col gap-5 overflow-y-auto px-6 py-5">
      {#if $ytDlpStatus.state === "installing"}
        <div
          class="flex items-center gap-3 rounded-lg bg-zinc-200 p-3 text-sm text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200">
          <CircularProgress
            size={20}
            strokeWidth={3}
            color="#818cf8"
            bgColor="#00000000"
            progress={$ytDlpStatus.progress || undefined}
            indeterminate={!$ytDlpStatus.progress} />
          Downloading yt-dlp…
        </div>
      {:else if $ytDlpStatus.state !== "ready"}
        <div
          class="flex items-center justify-between gap-3 rounded-lg bg-red-500/15 p-3 text-sm text-zinc-800 dark:text-zinc-200">
          <span>{$ytDlpStatus.error || "yt-dlp is not installed."}</span>
          <Button.Root class="shrink-0 {linkClass}" onclick={updateYtDlp}>Install</Button.Root>
        </div>
      {:else if $ytDlpStatus.updateAvailable}
        <div
          class="flex items-center justify-between gap-3 rounded-lg bg-indigo-500/15 p-3 text-sm text-zinc-800 dark:text-zinc-200">
          <span>yt-dlp {$ytDlpStatus.latest} is available (installed {$ytDlpStatus.version}).</span>
          <Button.Root class="shrink-0 {linkClass}" onclick={updateYtDlp}>Update</Button.Root>
        </div>
      {/if}

      {#if $ytDlpStatus.ffmpegState === "installing"}
        <div
          class="flex items-center gap-3 rounded-lg bg-zinc-200 p-3 text-sm text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200">
          <CircularProgress
            size={20}
            strokeWidth={3}
            color="#818cf8"
            bgColor="#00000000"
            progress={$ytDlpStatus.ffmpegProgress || undefined}
            indeterminate={!$ytDlpStatus.ffmpegProgress} />
          Downloading ffmpeg… {Math.round($ytDlpStatus.ffmpegProgress * 100)}%
        </div>
      {/if}

      <div class="flex flex-col gap-2">
        <label for="yt-url" class="font-semibold text-zinc-800 dark:text-zinc-200"
          >Video / Playlist URL</label>
        <div class="flex gap-2">
          <input
            id="yt-url"
            class="min-w-0 flex-1 rounded-md border-2 border-zinc-400/60 bg-zinc-100 px-3 py-1.5 text-zinc-800 outline-none focus:border-indigo-400 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
            placeholder="https://"
            bind:value={url}
            onkeydown={(e) => e.key === "Enter" && probe(url)} />
          <Button.Root
            class="rounded-md bg-zinc-200 px-3 text-zinc-800 hover:bg-zinc-200/70 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
            title="Paste from clipboard"
            onclick={() => pasteFromClipboard(false)}>
            <i class="material-icons align-middle">content_paste</i>
          </Button.Root>
          <Button.Root
            class="rounded-md bg-zinc-200 px-3 text-zinc-800 hover:bg-zinc-200/70 disabled:opacity-50 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
            title="Look up link"
            disabled={probing}
            onclick={() => probe(url)}>
            <i class="material-icons align-middle">arrow_circle_right</i>
          </Button.Root>
        </div>
        {#if probeError}
          <p class="text-sm text-red-500">{probeError}</p>
        {/if}
      </div>

      {#if probing}
        <div
          class="flex items-center justify-center rounded-xl bg-zinc-200 p-8 dark:bg-zinc-700/60">
          <CircularProgress
            size={32}
            strokeWidth={4}
            color="#818cf8"
            bgColor="#00000000"
            indeterminate />
        </div>
      {:else if info?.type === "video"}
        <div class="flex flex-col gap-3 rounded-xl bg-zinc-200 p-4 dark:bg-zinc-700/60">
          <div class="flex items-center gap-4">
            {#if info.thumbnail}
              <img
                src={info.thumbnail}
                alt=""
                class="aspect-video w-48 shrink-0 rounded-lg object-cover" />
            {/if}
            <div class="flex min-w-0 flex-col gap-1">
              <p class="line-clamp-2 font-semibold text-zinc-800 dark:text-zinc-200">
                {info.title}
              </p>
              {#if info.uploader}
                <p class="text-sm text-zinc-600 dark:text-zinc-400">{info.uploader}</p>
              {/if}
              <div class="flex items-center gap-4 text-sm text-zinc-600 dark:text-zinc-400">
                {#if info.duration}
                  <span class="flex items-center gap-1"
                    ><i class="material-icons !text-base">schedule</i>{formatDuration(
                      info.duration
                    )}</span>
                {/if}
                {#if info.viewCount}
                  <span class="flex items-center gap-1"
                    ><i class="material-icons !text-base">visibility</i>{formatViews(
                      info.viewCount
                    )}</span>
                {/if}
              </div>
            </div>
          </div>
          {#if singleFromPlaylist}
            <Button.Root class="self-end text-sm {linkClass}" onclick={togglePlaylistMode}
              >Entire Playlist</Button.Root>
          {/if}
        </div>
      {:else if info?.type === "playlist"}
        {@const playlist = info}
        <div class="flex flex-col gap-3 rounded-xl bg-zinc-200 p-4 dark:bg-zinc-700/60">
          <div class="flex items-center justify-between gap-2">
            <div class="flex min-w-0 flex-col">
              <p class="font-semibold text-zinc-800 dark:text-zinc-200">Entire Playlist</p>
              <p class="truncate text-sm text-zinc-600 dark:text-zinc-400">
                {playlist.title}{playlist.uploader ? ` · ${playlist.uploader}` : ""}
              </p>
            </div>
            <Button.Root class="shrink-0 {linkClass}" onclick={togglePlaylistMode}
              >Single Video</Button.Root>
          </div>
          <div class="flex items-center gap-4 text-sm">
            <Button.Root
              class={linkClass}
              onclick={() =>
                (selected = Object.fromEntries(playlist.entries.map((e) => [e.url, true])))}
              >Select All</Button.Root>
            <Button.Root class={linkClass} onclick={() => (selected = {})}
              >Deselect All</Button.Root>
            <span class="ml-auto text-zinc-600 dark:text-zinc-400"
              >{selectedCount} / {playlist.entries.length}</span>
          </div>
          <ul class="flex max-h-72 flex-col gap-2 overflow-y-auto">
            {#each playlist.entries as entry (entry.url)}
              <li>
                <label
                  class="flex cursor-pointer items-center gap-3 rounded-lg bg-zinc-300/60 p-2 dark:bg-zinc-800/60">
                  <Checkbox
                    checked={!!selected[entry.url]}
                    onCheckedChange={(v) => (selected[entry.url] = v)} />
                  {#if entry.thumbnail}
                    <img
                      src={entry.thumbnail}
                      alt=""
                      loading="lazy"
                      class="aspect-video w-24 shrink-0 rounded object-cover" />
                  {/if}
                  <div class="flex min-w-0 flex-col">
                    <p class="truncate text-zinc-800 dark:text-zinc-200">{entry.title}</p>
                    <p class="text-sm text-zinc-600 dark:text-zinc-400">
                      {formatDuration(entry.duration)}
                    </p>
                  </div>
                </label>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if info}
        <div class="flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <p class="font-semibold text-zinc-800 dark:text-zinc-200">Format</p>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                class="flex items-center gap-1 text-zinc-800 hover:opacity-80 dark:text-zinc-200">
                <i class="material-icons !text-lg">bolt</i>
                Quick Presets ({activePreset})
                <i class="material-icons !text-lg">expand_more</i>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content
                class="z-50 min-w-48 rounded-md bg-zinc-200 p-1 shadow-lg dark:bg-zinc-900"
                align="end">
                {#each PRESETS as preset}
                  <DropdownMenu.Item
                    class="cursor-pointer rounded px-3 py-1.5 text-zinc-800 outline-none data-highlighted:bg-zinc-300 dark:text-zinc-200 dark:data-highlighted:bg-zinc-700"
                    onSelect={() => (options = { ...preset.options })}>
                    {preset.name}
                  </DropdownMenu.Item>
                {/each}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>

          <div class="flex w-fit rounded-md bg-zinc-200 p-0.5 dark:bg-zinc-700">
            {#each [["video", "Video"], ["audio", "Audio"]] as [mode, label]}
              <Button.Root
                class="rounded px-4 py-1 {options.mode === mode
                  ? 'bg-indigo-400 text-white'
                  : 'text-zinc-800 dark:text-zinc-200'}"
                onclick={() => setMode(mode as YtFormatOptions["mode"])}>{label}</Button.Root>
            {/each}
          </div>

          <div class="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-4 gap-y-3">
            <label for="yt-container" class="text-zinc-800 dark:text-zinc-200">File Type</label>
            <select id="yt-container" class={selectClass} bind:value={options.container}>
              {#each options.mode === "video" ? VIDEO_CONTAINERS : AUDIO_CONTAINERS as c}
                <option
                  value={c.value}
                  disabled={options.mode === "audio" && !$ytDlpStatus.ffmpeg && c.value !== "m4a"}
                  >{c.label}</option>
              {/each}
            </select>

            <label for="yt-quality" class="text-zinc-800 dark:text-zinc-200">Quality</label>
            <select
              id="yt-quality"
              class={selectClass}
              bind:value={options.quality}
              disabled={options.mode === "audio" &&
                (["flac", "wav"].includes(options.container) || !$ytDlpStatus.ffmpeg)}>
              {#each options.mode === "video" ? VIDEO_QUALITIES : AUDIO_QUALITIES as q}
                <option
                  value={q.value}
                  disabled={options.mode === "video" &&
                    options.videoCodec === "h264" &&
                    (q.value === "best" || Number(q.value) > H264_MAX)}>{q.label}</option>
              {/each}
            </select>

            {#if options.mode === "video"}
              <label for="yt-vcodec" class="text-zinc-800 dark:text-zinc-200">Video Codec</label>
              <select
                id="yt-vcodec"
                class={selectClass}
                bind:value={options.videoCodec}
                disabled={!$ytDlpStatus.ffmpeg}>
                {#each VIDEO_CODECS as c}
                  <option
                    value={c.value}
                    disabled={options.container === "webm" &&
                      (c.value === "h264" || c.value === "h265")}>{c.label}</option>
                {/each}
              </select>

              <label for="yt-acodec" class="text-zinc-800 dark:text-zinc-200">Audio Codec</label>
              <select
                id="yt-acodec"
                class={selectClass}
                bind:value={options.audioCodec}
                disabled={!$ytDlpStatus.ffmpeg}>
                {#each AUDIO_CODECS as c}
                  <option
                    value={c.value}
                    disabled={options.container === "webm" && c.value === "aac"}>{c.label}</option>
                {/each}
              </select>
            {/if}
          </div>

          {#if !$ytDlpStatus.ffmpeg && $ytDlpStatus.ffmpegState !== "installing"}
            <div class="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-500">
              <i class="material-icons !text-base">warning</i>
              <span class="flex-1">
                {$ytDlpStatus.ffmpegError || "ffmpeg is not installed."} Without it only single-file formats
                can be downloaded and quality is limited.
              </span>
              <Button.Root class="shrink-0 {linkClass}" onclick={installFfmpeg}
                >Install ffmpeg</Button.Root>
            </div>
          {:else if codecNote}
            <p class="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <i class="material-icons !text-base text-sky-500">info</i>
              {codecNote}
            </p>
          {/if}
        </div>

        <div class="flex flex-col gap-2">
          <p class="font-semibold text-zinc-800 dark:text-zinc-200">Save Folder</p>
          {#if $mediaDir}
            <div class="flex gap-2">
              <input
                class="min-w-0 flex-1 rounded-md bg-zinc-100 px-3 py-1.5 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400"
                value={saveFolder}
                readonly />
              <Button.Root
                class="rounded-md bg-zinc-200 px-4 text-zinc-800 hover:bg-zinc-200/70 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
                onclick={pickFolder}>Select…</Button.Root>
            </div>
            {#if info.type === "video"}
              <input
                aria-label="File name"
                class="rounded-md bg-zinc-100 px-3 py-1.5 text-zinc-800 outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-zinc-900 dark:text-zinc-200"
                bind:value={fileName} />
            {/if}
          {:else}
            <div
              class="flex items-center justify-between gap-3 rounded-lg bg-amber-500/15 p-3 text-sm text-zinc-800 dark:text-zinc-200">
              <span>Set a Local Media Directory in Preferences to download.</span>
              <Button.Root
                class="shrink-0 {linkClass}"
                onclick={() => {
                  openYoutube.set(false);
                  openPreferences.set(true);
                }}>Open Preferences</Button.Root>
            </div>
          {/if}
        </div>
      {/if}

      {#if queueOrder.length}
        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <p class="font-semibold text-zinc-800 dark:text-zinc-200">Downloads</p>
            <Button.Root class="text-sm {linkClass}" onclick={clearFinished}
              >Clear Finished</Button.Root>
          </div>
          <ul class="flex max-h-60 flex-col gap-2 overflow-y-auto">
            {#each queueOrder as jobID (jobID)}
              {@const item = queue[jobID]}
              <li class="flex items-center gap-3 rounded-lg bg-zinc-200 p-2 dark:bg-zinc-700/60">
                {#if item.thumbnail}
                  <img
                    src={item.thumbnail}
                    alt=""
                    class="aspect-video w-16 shrink-0 rounded object-cover" />
                {/if}
                <div class="flex min-w-0 flex-1 flex-col gap-1">
                  <p class="truncate text-sm text-zinc-800 dark:text-zinc-200">{item.title}</p>
                  {#if item.status === "downloading"}
                    <div class="h-1.5 overflow-hidden rounded bg-zinc-300 dark:bg-zinc-600">
                      <div
                        class="h-full bg-indigo-400 transition-[width]"
                        style="width: {Math.round(item.progress * 100)}%">
                      </div>
                    </div>
                  {:else}
                    <p
                      class="truncate text-xs {item.status === 'failed'
                        ? 'text-red-500'
                        : 'text-zinc-600 dark:text-zinc-400'}"
                      title={item.error}>
                      {#if item.status === "queued"}Waiting…
                      {:else if item.status === "processing"}Processing…
                      {:else if item.status === "done"}Added to library
                      {:else if item.status === "cancelled"}Cancelled
                      {:else}{item.error || "Failed"}{/if}
                    </p>
                  {/if}
                </div>
                {#if item.status === "done"}
                  <i class="material-icons text-green-500">check_circle</i>
                {:else if item.status === "failed" || item.status === "cancelled"}
                  <Button.Root
                    class="text-zinc-800 dark:text-zinc-200"
                    title="Retry"
                    onclick={() => retryItem(jobID)}
                    ><i class="material-icons">refresh</i></Button.Root>
                {:else}
                  <Button.Root
                    class="text-zinc-800 dark:text-zinc-200"
                    title="Cancel"
                    onclick={() => cancelItem(jobID)}
                    ><i class="material-icons">close</i></Button.Root>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>

    <div class="flex justify-end gap-3 border-t border-zinc-400/40 px-6 py-4 dark:border-zinc-700">
      <Button.Root
        class="rounded-md bg-zinc-200 px-5 py-1.5 text-zinc-800 hover:bg-zinc-200/70 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
        onclick={() => openYoutube.set(false)}
        >{queueOrder.length && !info ? "Close" : "Cancel"}</Button.Root>
      <Button.Root
        class="rounded-md bg-indigo-400 px-5 py-1.5 text-white hover:bg-indigo-400/85 disabled:opacity-50"
        disabled={!canDownload}
        onclick={startDownload}>
        {info?.type === "playlist" ? `Download Selected (${selectedCount})` : "Download"}
      </Button.Root>
    </div>
  </Dialog.Content>
</Dialog.Root>
