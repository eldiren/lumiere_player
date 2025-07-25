import { relations } from "drizzle-orm";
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

export const mediaRelations = relations(media, ({ many }) => ({
  bookmarks: many(bookmarks),
  tags: many(mediaTags),
  parents: many(parents),
  artwork: many(mediaArtwork)
}));

export const bookmarksRelations = relations(bookmarks, ({ one }) => ({
  media: one(media, {
    fields: [bookmarks.mediaId],
    references: [media.id]
  })
}));

export const parentsRelations = relations(parents, ({ one }) => ({
  parent: one(media, {
    fields: [parents.parentId],
    references: [media.id],
    relationName: "parent"
  }),
  mediaItem: one(media, {
    fields: [parents.mediaId],
    references: [media.id],
    relationName: "mediaItem"
  })
}));

export const mediaTagsRelations = relations(mediaTags, ({ one }) => ({
  media: one(media, {
    fields: [mediaTags.mediaId],
    references: [media.id]
  }),
  tag: one(tags, {
    fields: [mediaTags.tagId],
    references: [tags.tag]
  })
}));

export const mediaArtworkRelations = relations(mediaArtwork, ({ one }) => ({
  media: one(media, {
    fields: [mediaArtwork.mediaId],
    references: [media.id]
  }),
  artwork: one(artwork, {
    fields: [mediaArtwork.artworkId],
    references: [artwork.artwork]
  })
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  media: many(mediaTags)
}));

export const artworkRelations = relations(artwork, ({ many }) => ({
  artwork: many(mediaArtwork)
}));
