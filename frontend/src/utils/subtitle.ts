// Subtitles live in the storage root's `subtitles/` folder as `<name>_<lang>.vtt`
// (uploaded from the subtitle section of AppMediaEditDialog), so a track's language
// travels with its file name instead of needing a metadata field of its own.

export const SUBTITLE_FALLBACK_LANG = "en";

// Sanitised so the result is safe to use as an S3 key.
export const subtitleFileName = (name: string, lang: string) =>
  `${name
    .trim()
    .replace(/[^\w\-. ]+/g, "")
    .replace(/\s+/g, "_")}_${lang.trim().toLowerCase()}.vtt`;

// Pull the trailing `_<lang>` back off a stored subtitle path. Anything not following
// the convention — a URL typed in by hand, say — is assumed to be English.
export const subtitleLangFromUri = (uri: string) => {
  const file = uri.split("?")[0].split("/").pop() ?? "";
  const match = file.match(/_([a-z]{2,3}(?:-[a-z0-9]{2,8})*)\.vtt$/i);

  return match ? match[1].toLowerCase() : SUBTITLE_FALLBACK_LANG;
};

// "fr" -> "French", for the track label the player's caption menu shows.
export const subtitleLabel = (lang: string) => {
  try {
    return new Intl.DisplayNames([navigator.language], { type: "language" }).of(lang) ?? lang;
  } catch {
    return lang;
  }
};
