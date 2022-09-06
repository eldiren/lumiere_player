import { MediaResolvers, MediaTypeResolvers } from "./media";
import { PlaylistsResolvers } from "./playlists";
import { UserResolvers } from "./users";

export const resolvers = [
  MediaResolvers,
  MediaTypeResolvers,
  PlaylistsResolvers,
  UserResolvers,
] as const;
