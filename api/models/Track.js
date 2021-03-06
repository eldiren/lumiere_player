const { model, Schema } = require('mongoose');

const trackSchema = new Schema({
  size: Number,
  totalTime: Number,
  trackNumber: Number,
  trackCount: Number,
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
  trackType: String,
  fileFolderCount: Number,
  libraryFolderCount: Number,
  name: String,
  artist: String,
  albumArtist: String,
  album: String,
  genre: String,
  kind: String,
  location: String
});

module.exports = model('Track', trackSchema);

