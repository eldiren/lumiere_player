import { MediaResolvers } from "./media";
import { PlaylistsResolvers } from "./playlists";
import { UserResolvers } from "./users";
import { RecommendationsResolvers } from "./recommendations";
import { ArtworkResolvers } from "./artwork";

export const resolvers = [
  MediaResolvers,
  PlaylistsResolvers,
  UserResolvers,
  RecommendationsResolvers,
  ArtworkResolvers,
] as const;
