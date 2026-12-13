# Change Log

## [0.7.7] - 2026-12-07

### Added

- Reorder several items at once on desktop: dragging a selected row in selection mode moves the whole selection, kept together and in list order, in playlists, collections and Quick Play
- Shift-click to select a range of rows in selection mode on desktop, and Cmd-click (macOS) or Ctrl-click (Windows, Linux) to add or remove single rows
- `reorderPlaylistItems` mutation, which moves a block of items beside a target in one database write

### Changed

- Selected rows on desktop are highlighted instead of showing checkboxes; in selection mode a plain click selects just that row
- The line shown while dragging a row on desktop marks the side of the target the items will land on

### Fixed

- Desktop offering drag-to-reorder in lists without an order of their own: smart playlists, Library, Albums and Trash

## [0.7.6] - 2026-12-03

### Changed

- Adding many items to a playlist or collection, or removing them, is done in one database write per request instead of one per item
- Desktop sends large collection adds/removes in pieces of up to 200 items, one after another so the order is kept; each piece is queued and retried on its own, and oversized changes queued by older builds are split on replay

### Fixed

- Car stereos connected over Bluetooth showing "No Album Info" for tracks played from the mobile app: the track's album is now included in the system's now-playing info on iOS and Android
- Adding or removing a large selection in a playlist or collection timing out, and failing the same way on every retry
- Playlist and collection lists skipping items or ending early while scrolling when items shared a position
- Desktop playlist and collection lists not loading more items when the bottom row was an add still waiting to sync

## [0.7.5] - 2026-12-01

### Added

- "Show adult content in search" preference on web, desktop and mobile: media whose `adult` metadata is on stays out of search results unless it's enabled
- Toggle (on/off) metadata fields when editing media, alongside text and list fields: pick the type, or start a new field's name with `?` (as `@` starts a list)
- A menu button on the mobile full-screen player that opens Media Info for what's playing, to rate, edit or delete it
- On iOS 26 and later the mobile mini player sits in the tab bar's bottom accessory, shrinking beside the tab bar when it collapses on scroll; Android and older iOS keep the floating mini player

### Changed

- Mobile app moved to Expo SDK 58 (React Native 0.88): stable native tabs, Android tab icons drawn natively as Material Symbols, and the bookmarks list in a native bottom sheet on iOS and Android
- Mobile request errors show the server's message, or the HTTP status, instead of "Unknown"
- YouTube items in mobile media and playlist lists show an icon

### Fixed

- Playlist tab on mobile opening an empty "Playlist" screen instead of the list of playlists, with an error at launch
- Mobile development server crashing whenever a new Tailwind class was added (NativeWind 4.2.7)

## [0.7.4] - 2026-11-30

### Added

- Double-click the video to enter or leave fullscreen on desktop; a single click still plays/pauses

### Changed

- Bulk edits (e.g. retagging a whole album) are sent in chunks, each queued and retried on its own, with one summary toast of how many items updated or failed; oversized edits queued by older builds are split on replay
- The server moves and re-tags the items of one `updateMedia` call in parallel, fetches a shared cover once per request, and skips items that already carry the change, so a retried edit costs almost nothing

### Fixed

- Bulk edits across many tracks timing out, and failing the same way on every retry
- Portrait artwork spilling out of its square on desktop (e.g. the edit dialog's artwork carousel)
- Scrubber hover preview of a portrait video overflowing its box

## [0.7.3] - 2026-11-21

### Added

- Subtitle generation on desktop: Whisper transcribes an item's audio locally and uploads the result as its WebVTT subtitle. The chosen model is downloaded on first use, and jobs run in the background, listed in the notifications drawer
- `S3_BUCKET` to store media in a bucket other than `media`, and `S3_PUBLIC_READ=false` for services that reject public ACLs
- Private buckets: point `STORAGE_URL` at the API's `/files` route, which checks the session and redirects to a short-lived presigned URL. Desktop and mobile send the session with storage requests to the API's own origin

### Changed

- Library search ranking modelled on Meilisearch's rules (words, typo, proximity, attribute, exactness), with prefix matching on the last term and typo tolerance, so titles outrank descriptions that merely repeat a word

## [0.7.2] - 2026-11-17

### Added

- YouTube downloads through a proxy, configured like a browser's connection settings: HTTP, HTTPS (or the HTTP one again) and SOCKS v4/v5, with `user:password@host` credentials. An older single proxy URL is migrated
- Hardware video decoding on desktop: D3D11VA on Windows (on by default), with pictures scaled and converted to the displayed image by the GPU's video processor
- Opt-in hardware decoding on Linux with `LUMIERE_PLAYER_HWDEC=auto`: VA-API (Intel, AMD, or NVIDIA through `nvidia-vaapi-driver`), then CUDA, then VDPAU, scaling and converting on the GPU with `scale_vaapi` / `scale_cuda`
- `LUMIERE_PLAYER_HWDEC` can name a single FFmpeg device (`d3d11va`, `vaapi`, `cuda`, `vulkan`...) or `none` to decode on the CPU

### Changed

- The hardware device is looked for on its own thread, so slow driver start-up doesn't hold up playback; videos opened before it is found decode on the CPU
- Large frame buffers are recycled instead of freshly allocated each frame, which was slow to first touch on Windows

### Fixed

- Streams the device can't decode, or a device that stops working, fall back to threaded CPU decoding from the playhead

## [0.7.1] - 2026-10-24

### Added

- Windows release bundle script (`script/bundle-windows.cmd`) and icon generation in `build.rs`
- Error toast when recommendations fail to load (other than when offline)

### Fixed

- Recommendations speed, with a `userID`/`mediaID` index on play history
- Windows playback stutter: swscale conversion is spread over the CPU's cores and writes straight into the image's pixels
- Audio clock drifting or going backwards while the decoder fell behind

## [0.7.0] - 2026-10-20

### Added

- Hover scrub with thumbnail previews on the seek bar

### Changed

- FFmpeg embedded in process on Linux and Windows, lowering hover and play latency

### Fixed

- Seek bar receiving clicks through dialogs in front of it (e.g. adding a bookmark)
- On macOS, unsupported audio was removed before the ffmpeg engine could fall back

## [0.6.9] - 2026-10-08

### Added

- YouTube thumbnail fetched as artwork for items with `youtubeID` metadata

### Fixed

- Artwork fetch fixes

## [0.6.8] - 2026-10-04

### Added

- Local search on desktop

## [0.6.7] - 2026-10-03

### Changed

- Desktop app rewritten in Rust with GPUI, supporting Linux and macOS with full feature parity except picture in picture
- The Svelte frontend moved into `api/` and is used purely for the web

## [0.6.6] - 2026-09-29

### Added

- Search for cover art online

## [0.6.5] - 2026-09-23

### Added

- App can download and bundle yt-dlp and ffmpeg, and keeps yt-dlp updated
- Uploading metadata for any yt-dlp supported media

### Fixed

- Adding media from YouTube

## [0.6.4] - 2026-09-23

### Fixed

- Names without URL encoding could break location finding in clients; metadata rename now handles unusual characters
- Contrast of header buttons

## [0.6.3] - 2026-09-18

### Added

- iOS 27 support
- Retry and cancel downloads on mobile

### Fixed

- Duplicates in collections
- Pull to refresh speed and album order on mobile
- Delete fixes and Expo optimizations

## [0.6.2] - 2026-09-15

### Added

- Adding subtitles
- Retry and cancel for downloads
- Dialog for fully failed offline mutations

### Changed

- Better connectivity state and retry mechanisms for offline mutations
- Stop fetching while offline

## [0.6.1] - 2026-09-04

### Fixed

- Local media detection on play

## [0.6.0] - 2026-08-13

### Fixed

- Desktop local play

## [0.5.9] - 2026-08-08

### Added

- Edit info on Expo, now 1:1 with desktop

### Fixed

- Album sort regression
- Pull down refresh and styles
- Artwork being clobbered when editing on desktop
- Type errors

## [0.5.8] - 2026-07-21

### Added

- Shuffle and repeat on mobile and desktop

### Fixed

- Icon fix, package manager lock for Expo

## [0.5.7] - 2026-07-20

### Added

- Create smart playlists with an iTunes style rules dialog, and edit their rules; more rule types across clients and API

### Changed

- Index on parents cuts query time by about 6.5x; metadata is only flattened for smart queries

## [0.5.6] - 2026-07-19

### Fixed

- Downloaded media on iOS used absolute local URLs that changed with the app's UUID, breaking playback after updates

## [0.5.5] - 2026-07-18

### Added

- Go to collection on mobile, with scroll animation
- iOS simulator local/remote setup and instructions

### Changed

- Updated to Expo 57

### Fixed

- Go to album and go to collection
- Player overlapping regression, style fixes

## [0.5.4] - 2026-07-01

### Added

- Edit bookmarks

### Fixed

- Controls work in fullscreen
- Screenshot listener firing twice

## [0.5.3] - 2026-06-30

### Added

- Metadata is written to track files on disk on update
- Grab artwork from the album in the media edit dialog
- Download all synced media

### Changed

- Updated success and error notifications
- Electron 43

### Fixed

- Hover on Linux (Wayland)
- Location handling for unusual storage URLs

## [0.5.2] - 2026-06-26

### Added

- Desktop downloads
- Trash model so deletions can be restored
- Seek bar sections with a hover tip showing the bookmark summary and scrub time
- Password manager support on iOS

### Fixed

- Album, playlist, and collection deletions; removed encoded locations
- Slider drag issue
- Next play

## [0.5.1] - 2026-06-23

### Added

- Sync a whole playlist on desktop and mobile; download all on mobile
- Cached images

### Changed

- List optimizations

### Fixed

- Linux about section

## [0.5.0] - 2026-06-22

### Added

- Clearing the local store on mobile

### Changed

- Search uses MongoDB text indexes with fuzzy matching across all text in media documents; Meilisearch removed
- File downloads use the new `expo-file-system`

### Fixed

- Logout crash, info carousel, style fixes

## [0.4.9] - 2026-06-21

### Changed

- Ordering uses a fractional indexing package; out of range orders rebalance on the fly and old orders are corrected as needed

### Fixed

- Album ordering
- Deletes and adds, duplicate entries in lists
- Items can be added to Quick Play while in Quick Play

## [0.4.8] - 2026-06-18

### Added

- Play history tracked in the database
- Recommendations from ListenBrainz and from library play data

### Changed

- Toast updates, Prettier update

## [0.4.7] - 2026-06-17

### Added

- Remote play: Bonjour discovery and a remote screen on mobile to find Lumiere Player instances and send play commands

## [0.4.6] - 2026-06-16

### Changed

- Updated to Expo 56; picker and bottom sheet from `expo/ui`, navigation fully in expo-router

### Fixed

- iOS 26 blur

## [0.4.5] - 2026-06-06

### Changed

- Recursive permissions use `$graphLookup` over all media under a parent; `ancestors` removed

## [0.4.4] - 2026-06-05

### Added

- Scrobbling through the ListenBrainz API
- Automatic rename and move of audio media from metadata
- Flatpak output format
- Local EAS builds for production and development

### Changed

- Package updates

## [0.4.3] - 2026-02-05

### Fixed

- Use mtime where ctime is invalid

## [0.4.2] - 2025-11-07

### Changed

- Mobile app moved from Capacitor to Expo (Expo 54, NativeWind, EAS) with songs, floating player, playlists, database sync, and AirPlay; desktop uses Electron directly

## [0.4.1] - 2025-11-07

### Added

- Stacked collections and back navigation, each media list with its own data store kept in sync

## [0.4.0] - 2025-10-08

### Added

- Take screenshots of video from the right click menu

## [0.3.9] - 2025-10-07

### Changed

- Player creation centralized in the app store

## [0.3.8] - 2025-10-04

### Added

- Test run for adding media to find unsynced media without syncing

### Fixed

- Signup regression, bookmarks use a textarea

## [0.3.7] - 2025-09-26

### Changed

- Updated to Capacitor 7

## [0.3.6] - 2025-09-26

### Added

- Mobile search tab

## [0.3.5] - 2025-09-26

### Added

- Preferences settings tab

### Fixed

- Safe area overlap with the status bar, layout scrolling

## [0.3.4] - 2025-09-19

### Added

- Bookmarks shown in the slider

### Changed

- Slider moved to bits-ui; interfaces to types, enums removed
- Video fits the player regardless of aspect ratio

## [0.3.3] - 2025-09-13

### Changed

- Urql replaced with a custom fetch client, with better validation errors

## [0.3.2] - 2025-09-09

### Changed

- Updated to Svelte 5 with runes

## [0.3.1] - 2025-09-07

### Changed

- SMUI replaced with bits-ui and Tailwind; shared components moved to `lumiere-ui`

## [0.3.0] - 2025-09-04

### Added

- Detailed placeholder images for collections, videos, and music

### Fixed

- Logo crop, style fixes

## [0.2.9] - 2025-08-26

### Fixed

- Parents populated in `getMediaByType`

## [0.2.8] - 2025-08-15

### Changed

- Artwork upload and update handled by notifications through an event bus
- Metadata input submits on enter, description uses a textarea

## [0.2.7] - 2025-07-29

### Fixed

- Names and usernames missing from `getUsers`

## [0.2.6] - 2025-07-23

### Changed

- `getPlaylists` and `getCollections` consolidated into `getMediaByType`

## [0.2.5] - 2025-07-17

### Fixed

- Notifications, CSP for image uploads

## [0.2.4] - 2025-07-09

### Added

- Separate storage URL for S3 providers where it differs from the endpoint (e.g. Storj)

### Fixed

- yt-dlp needs cookies and a proxy when run from AWS

## [0.2.3] - 2025-06-10

### Changed

- Updated to Svelte 4 and Capacitor 5
- Capacitor Electron replaced with our own Electron setup
- YouTube functionality uses ytdl directly
- Custom star rating component

### Fixed

- `parseVal` logic, `getUserInfo` regression

## [0.2.2] - 2025-06-04

### Added

- API URL preference controls API calls

### Fixed

- CORS

## [0.2.1] - 2025-06-02

### Changed

- API moved to SvelteKit and GraphQL Yoga, auth to better-auth, deployment to SST

## [0.2.0] - 2025-05-26

### Changed

- pnpm, Node 20, package updates, iOS update

## [0.1.9] - 2024-03-06

### Changed

- Search moved from Elasticsearch to Meilisearch

## [0.1.8] - 2023-09-22

### Added

- Mute on click of the volume control
- Offline mutations are resent when back online

### Fixed

- Download on mobile

## [0.1.7] - 2023-09-02

### Added

- Quick Play; Videos playlist removed
- Running a local API server (Docker)
- Context menu with spellcheck
- Sorted collections

### Changed

- YouTube metadata through ytdl/ytpl

## [0.1.6] - 2023-06-02

### Added

- Image drag and drop and an image carousel in media edit
- Artwork and description for new albums and collections

## [0.1.5] - 2023-05-27

### Added

- LokiJS manages all client data, offline first with optimistic mutations and an offline mutation queue
- Artwork in the UI
- Media session metadata for car, lock, and other device screens
- Playback speed controls
- Preferences, including a local media directory
- Add from folder, processed client side
- Add YouTube videos and playlists by ID; bookmarks from YouTube video IDs
- Icons to tell media apart
- Albums are parents of their media; recursive permissions through ancestors
- Logout

### Fixed

- Search crashes, media reorder, downloads on mobile

## [0.1.4] - 2023-01-24

### Added

- Setting permissions
- YouTube search

### Changed

- Frontend converted from React to Svelte

### Fixed

- Chapters

## [0.1.3] - 2022-11-10

### Added

- User authentication and authorization

### Changed

- TypeScript conversion, state moved to Signals

### Fixed

- Fullscreen on iOS, Library and Album browsing

## [0.1.2] - 2022-09-05

### Added

- Download media for offline/local play
- Add media to collections
- Upload notifications
- AirPlay and Files app on iOS
- Select all

### Changed

- Apollo Client replaced with Urql, with optimistic offline updates
- Capacitor 3

### Fixed

- Reordering, opening files through Electron

## [0.1.1] - 2022-06-29

### Added

- Add, update, and delete media, including multiple media metadata edits
- Metadata and media based playlists, smart playlists
- Search
- Bookmarks
- Add playlists and collections
- Add missing media from the server location
- Disk number and count metadata
- Open local files from the Electron menu
- Video forward/reverse keys

### Changed

- Albums are first class media
- Order stored as strings, cursor pagination
- Switched to Vite and MUI v5

## [0.1.0] - 2021-08-16

### Added

- React frontend with Electron and Capacitor (iOS) builds
- Serverless API
- Playlists, albums, and playlist reordering
- Video playback and fullscreen
- Ratings and play counts
- Previous and next play
- Infinite scroll
- iTunes library and XSPF import

## [0.0.1] - 2021-05-05

### Added

- Base play functionality, playlists, and general styling
