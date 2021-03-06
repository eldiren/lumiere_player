const { model, Schema, SchemaTypes } = require('mongoose');

const playlistSchema = new Schema({
  name: String,
  tracks: [{
    type: Schema.Types.ObjectId,
    ref : 'Track'
  }],
});

module.exports = model('Playlist', playlistSchema);
