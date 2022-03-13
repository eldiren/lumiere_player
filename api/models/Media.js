const { model, Schema } = require("mongoose");

const mediaSchema = new Schema({
  mediaType: Number,
  parents: [
    {
      parent: { type: Schema.Types.ObjectId, ref: "Media" },
      order: Number,
    },
  ],
  dateModified: Date,
  dateAdded: Date,
  rating: Number,
  name: String,
  tags: [String],
  metadata: [
    {
      name: String,
      value: Schema.Types.Mixed,
    },
  ],
  bookmarks: [
    {
      note: String,
      time: Number,
    },
  ],
  smart: Boolean,
  smartQuery: String,
});

module.exports = model("Media", mediaSchema, "media");
