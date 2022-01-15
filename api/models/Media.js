const { model, Schema } = require("mongoose");

const mediaSchema = new Schema({
  mediaType: Number,
  parents: [
    {
      id: Schema.Types.ObjectId,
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
  smartQuery: String
});

module.exports = model("Media", mediaSchema, "media");
