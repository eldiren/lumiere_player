// Using a jchris's xspf-to-jspf-parser converted playlist
// this will add the resulting json to the database

const mongoose = require("mongoose");

require("dotenv").config({ path: "../.env" });

const mediaSchema = new mongoose.Schema({
  trackID: Number,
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

const playlistSchema = new mongoose.Schema({
  name: String,
  media: [
    {
      item: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Media",
      },
      order: Number,
    },
  ],
});

const mediaModel = mongoose.model("Media", mediaSchema, "media");
const playlistModel = mongoose.model("Playlist", playlistSchema);

mongoose.connect(process.env.MONGODB, { useNewUrlParser: true }).then(() => {
  console.log("Connected to database");
});

const fs = require("fs");
let rawdata = fs.readFileSync("playlist.json");
let xspf = JSON.parse(rawdata);

async function main() {
  await playlistModel.collection.insertOne({ name: xspf.playlist.title });
  try {
    for (const track of xspf.playlist.track) {
      const nMedia = await mediaModel.collection.insertOne({
        trackID: 0,
        size: 0,
        totalTime: track.duration ? track.duration : 0,
        mediaCount: 0,
        mediaNumber: 0,
        year: 0,
        dateModified: new Date().toISOString(),
        dateAdded: new Date().toISOString(),
        bitRate: 0,
        sampleRate: 0,
        playCount: 0,
        playDate: "",
        rating: 0,
        albumRating: 0,
        artworkCount: 0,
        fileFolderCount: 0,
        libraryFolderCount: 0,
        name: track.title
          ? track.title
          : unescape(track.location[0].split("/").pop().split(".")[0]),
        artist: "",
        albumArtist: "",
        album: "",
        genre: "",
        kind: "MPEG-4 video file",
        location: track.location[0].replace(
          "file:///Volumes/lomedia01/location",
          ""
        ),
      });

      if (nMedia) {
        await playlistModel.updateOne(
          { name: xspf.playlist.title },
          {
            $push: {
              media: {
                order:
                  track.extension["http://www.videolan.org/vlc/playlist/0"][0][
                    "vlc:id"
                  ],
                item: nMedia.insertedId,
              },
            },
          }
        );
      }
    }
  } catch (err) {
    console.log(err);
  }

  console.log("ended");
  process.exit(0);
}

main();
