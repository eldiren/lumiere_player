const { model, Schema } = require("mongoose");

const playlistSchema = new Schema({
  name: String,
  media: [
    {
      type: Schema.Types.ObjectId,
      ref: "Media",
    },
  ],
});

module.exports = model("Playlist", playlistSchema);
