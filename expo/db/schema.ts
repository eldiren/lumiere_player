import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const bookmarks = sqliteTable("bookmarks", {
  id: text().primaryKey(),
  mediaId: text("media_id")
    .notNull()
    .references(() => media.id),
  note: text().notNull(),
  time: integer().notNull()
});

export const tags = sqliteTable("tags", {
  tag: text().primaryKey().notNull()
});

export const artwork = sqliteTable("artwork", {
  artwork: text("artwork").primaryKey().notNull()
});

export const mediaTags = sqliteTable("media_tags", {
  tagId: text("tag_id")
    .notNull()
    .references(() => tags.tag),
  mediaId: text("media_id")
    .notNull()
    .references(() => media.id)
});

export const mediaArtwork = sqliteTable("media_artwork", {
  artworkId: text()
    .notNull()
    .references(() => artwork.artwork),
  mediaId: text("media_id")
    .notNull()
    .references(() => media.id)
});

export const media = sqliteTable("media", {
  id: text().primaryKey(),
  name: text().notNull(),
  smart: integer({ mode: "boolean" }),
  local: integer({ mode: "boolean" }),
  mediaType: integer("media_type").notNull(),
  rating: integer().notNull(),
  description: text().notNull(),
  metadata: text({ mode: "json" })
});

export const parents = sqliteTable("parents", {
  parentId: text("parent_id")
    .primaryKey()
    .notNull()
    .references(() => media.id),
  mediaId: text("media_id")
    .notNull()
    .references(() => media.id),
  order: text()
});
