import { MediaResolvers } from "./media";
import { PlaylistsResolvers } from "./playlists";
import { UserResolvers } from "./users";
import { RecommendationsResolvers } from "./recommendations";

export const resolvers = [
  MediaResolvers,
  PlaylistsResolvers,
  UserResolvers,
  RecommendationsResolvers,
] as const;
