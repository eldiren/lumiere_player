//! Bundled assets: the app's own images, the Lucide icons the UI uses beyond the component
//! defaults, and the component defaults themselves. Only the icons named here are embedded.

use std::borrow::Cow;

use gpui_kit::assets::{Assets as ComponentAssets, icon_assets};
use gpui_kit::{AssetSource, Result, SharedString};

icon_assets!(
    AppIcons,
    [
        Album,
        BookmarkPlus,
        Captions,
        Check,
        ChevronDown,
        ChevronLeft,
        ChevronUp,
        CirclePlay,
        Cloud,
        CloudDownload,
        CloudOff,
        CloudSync,
        Copy,
        DiscAlbum,
        Download,
        EllipsisVertical,
        Film,
        Folder,
        Fullscreen,
        Gauge,
        HardDrive,
        Images,
        Info,
        LayersMinus,
        ListPlus,
        ListVideo,
        ListX,
        LogOut,
        Menu,
        Music,
        Pause,
        Pencil,
        PictureInPicture2,
        Plus,
        RefreshCw,
        Repeat,
        Repeat1,
        Save,
        Search,
        Settings,
        Shuffle,
        SkipBack,
        SkipForward,
        SquarePlay,
        Star,
        StarFill,
        Trash,
        TriangleAlert,
        Upload,
        Volume2,
        VolumeX,
        X
    ]
);

const IMAGES: &[(&str, &[u8])] = &[
    (
        "images/logo.png",
        include_bytes!("../assets/images/logo.png"),
    ),
    (
        "images/default_profile.png",
        include_bytes!("../assets/images/default_profile.png"),
    ),
    (
        "images/unknown_music.png",
        include_bytes!("../assets/images/unknown_music.png"),
    ),
    (
        "images/unknown_video.png",
        include_bytes!("../assets/images/unknown_video.png"),
    ),
    (
        "images/unknown_collection.png",
        include_bytes!("../assets/images/unknown_collection.png"),
    ),
];

pub const LOGO: &str = "images/logo.png";
pub const DEFAULT_PROFILE: &str = "images/default_profile.png";
pub const UNKNOWN_MUSIC: &str = "images/unknown_music.png";
pub const UNKNOWN_VIDEO: &str = "images/unknown_video.png";
pub const UNKNOWN_COLLECTION: &str = "images/unknown_collection.png";

pub struct AppAssets;

impl AssetSource for AppAssets {
    fn load(&self, path: &str) -> Result<Option<Cow<'static, [u8]>>> {
        if let Some((_, bytes)) = IMAGES.iter().find(|(name, _)| *name == path) {
            return Ok(Some(Cow::Borrowed(bytes)));
        }

        if let Some(icon) = AppIcons.load(path)? {
            return Ok(Some(icon));
        }

        ComponentAssets.load(path)
    }

    fn list(&self, path: &str) -> Result<Vec<SharedString>> {
        let mut names: Vec<SharedString> = IMAGES
            .iter()
            .filter(|(name, _)| name.starts_with(path))
            .map(|(name, _)| (*name).into())
            .collect();

        names.extend(AppIcons.list(path)?);
        names.extend(ComponentAssets.list(path)?);

        Ok(names)
    }
}
