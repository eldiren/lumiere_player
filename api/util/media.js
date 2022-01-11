module.exports = {
  addLocation(mediaList) {
    const media = mediaList.map((m) => {
      for (let i = 0; i < m.metadata.length; i++) {
        if (m.metadata[i].name === "location")
          m.metadata[
            i
          ].value = `https://storage.example.com/media${m.metadata[i].value}`;
      }
      return m;
    });

    return media;
  },
};
