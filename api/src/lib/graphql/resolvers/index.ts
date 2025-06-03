import { MediaResolvers } from "./media";
import { PlaylistsResolvers } from "./playlists";
import { UserResolvers } from "./users";

export const resolvers = [
  MediaResolvers,
  PlaylistsResolvers,
  UserResolvers,
] as const;
