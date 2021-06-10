const { model, Schema } = require("mongoose");

const mediaSchema = new Schema({
  size: Number,
  totalTime: Number,
  mediaNumber: Number,
  mediaCount: Number,
  year: Number,
  dateModified: Date,
  dateAdded: Date,
  bitRate: Number,
  sampleRate: Number,
  playCount: Number,
  playDate: String,
  rating: Number,
  albumRating: Number,
  albumRatingComputed: String,
  artworkCount: Number,
  mediaType: String,
  fileFolderCount: Number,
  libraryFolderCount: Number,
  name: String,
  artist: String,
  albumArtist: String,
  album: String,
  genre: String,
  kind: String,
  location: String,
});

module.exports = model("Media", mediaSchema, "media");
