const { model, Schema } = require("mongoose");

const playlistSchema = new Schema({
  name: String,
  media: [
    {
      item: {
        type: Schema.Types.ObjectId,
        ref: "Media",
      },
      order: Number,
    },
  ],
});

module.exports = model("Playlist", playlistSchema);
