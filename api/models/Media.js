const { model, Schema } = require("mongoose");

const mediaSchema = new Schema({
  mediaType: Number,
  parents: [
    {
      _id: false,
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
      _id: false,
      name: String,
      value: Schema.Types.Mixed,
    },
  ],
  bookmarks: [
    {
      _id: false,
      note: String,
      time: Number,
    },
  ],
  smart: Boolean,
  smartQuery: String,
});

module.exports = model("Media", mediaSchema, "media");
