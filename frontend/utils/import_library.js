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

var playlists = [];
var fs = require("fs"),
  itunes = require("itunes-data"),
  parser = itunes.parser(),
  stream = fs.createReadStream("iTunes.xml");

(async () => {
  await mediaModel.collection.deleteMany({});
  await playlistModel.collection.deleteMany({});
})();

parser.on("track", async function (track) {
  await mediaModel.collection.insertOne({
    trackID: track["Track ID"],
    size: track["Size"] ? track["Size"] : 0,
    totalTime: track["Total Time"] ? track["Total Time"] : 0,
    mediaCount: track["Track Count"] ? track["Track Count"] : 0,
    mediaNumber: track["Track Number"] ? track["Track Number"] : 0,
    year: track["Year"] ? track["Year"] : 0,
    dateModified: track["Date Modified"] ? track["Date Modified"] : "",
    dateAdded: track["Date Added"] ? track["Date Added"] : "",
    bitRate: track["Bit Rate"] ? track["Bit Rate"] : 0,
    sampleRate: track["Sample Rate"] ? track["Sample Rate"] : 0,
    playCount: track["Play Count"] ? track["Play Count"] : 0,
    playDate: track["Play Date UTC"] ? track["Play Date UTC"] : "",
    rating: track["Rating"] ? track["Rating"] : 0,
    albumRating: track["Album Rating"] ? track["Album Rating"] : 0,
    artworkCount: track["Artwork Count"] ? track["Artwork Count"] : 0,
    fileFolderCount: track["File Folder Count"] ? track["File Folder Count"] : 0,
    libraryFolderCount: track["Library Folder Count"] ? track["Library Folder Count"] : 0,
    name: track["Name"] ? track["Name"] : "",
    artist: track["Artist"] ? track["Artist"] : "",
    albumArtist: track["Album Artist"] ? track["Album Artist"] : "",
    album: track["Album"] ? track["Album"] : "",
    genre: track["Genre"] ? track["Genre"] : "",
    kind: track["Kind"] ? track["Kind"] : "",
    location: track["Location"].replace("file://localhost/H:/Media", ""),
  });
});

parser.on("playlist", async (playlist) => {
  // Not sure if all tracks are added yet, so we'll parse these later
  playlists.push(playlist);
});

stream.pipe(parser);

stream.on("end", async () => {
  for (var playlist of playlists) {
    console.log(playlist["Name"]);
    if (!["Library", "Downloaded", "Music", "Not missing"].includes(playlist["Name"]) && !playlist["Smart Info"]) {
      await playlistModel.collection.insertOne({ name: playlist["Name"] });
      try {
        for (const [i, v] of playlist["Playlist Items"].entries()) {
          const fMedia = await mediaModel.findOne({
            trackID: v["Track ID"],
          });
          if (fMedia) {
            await playlistModel.updateOne(
              { name: playlist["Name"] },
              {
                $push: { media: { order: i, item: fMedia["_id"] } },
              }
            );
          }
        }
      } catch (err) {
        console.log(err);
      }
    }
  }

  // Create Library Playlist
  console.log("Creating Library...")
  const media = await mediaModel.aggregate([{ $project: { item: "$_id", order: 1 } }]);
  await playlistModel.collection.insertOne({ name: "Library" });
  for (const [i, v] of media.entries()) {
    v.order = i;
  }

  await playlistModel.updateOne(
    { name: "Library" },
    {
      $push: { media },
    }
  );
  console.log("ended");
  process.exit(0);
});
