const { model, Schema } = require("mongoose");

const mediaSchema = new Schema({
  mediaType: Number,
  parents: [
    {
      _id: false,
      parent: { type: Schema.Types.ObjectId, ref: "Media" },
      order: String,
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
  smartQuery: [
    {
      _id: false,
      operation: String,
      field: String,
      criteria: {
        _id: false,
        op: String,
        value: Schema.Types.Mixed,
      },
    },
  ],
});

module.exports = model("Media", mediaSchema, "media");
