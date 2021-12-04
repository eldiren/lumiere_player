const { model, Schema } = require("mongoose");

require("dotenv").config();

const mediaSchema = new Schema({
  mediaType: Number,
  parents: [{
    id: Schema.Types.ObjectId,
    order: Number
  }],
  dateModified: Date,
  dateAdded: Date,
  rating: Number,
  name: String,
  tags: [String],
  metadata: [{
    name: String,
    value: Schema.Types.Mixed
  }]
});

module.exports = model("Media", mediaSchema, "media");
