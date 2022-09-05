const { ApolloServer } = require("apollo-server-lambda");
const mongoose = require("mongoose");
const express = require("express");
const { addMediaPost } = require("./util/media");

const typeDefs = require("./graphql/typedefs");
const resolvers = require("./graphql/resolvers");

require("dotenv").config();

const server = new ApolloServer({
  typeDefs,
  resolvers,
  context: ({ event }) => ({ req: { headers: event.headers } }),
});

mongoose.connect(process.env.MONGODB, { directConnection: true }).then(() => {
  console.log("Connected to database");
});

mongoose.connection.on("error", (err) => {
  console.log(err);
});

mongoose.connection.on("disconnected", (err) => {
  console.log(err);
});

exports.graphqlHandler = server.createHandler({
  expressGetMiddlewareOptions: {
    cors: {
      origin: "*",
      credentials: true,
    },
  },
  expressAppFromMiddleware(middleware) {
    const app = express();

    app.post("/upload", express.json(), addMediaPost);
    app.use(middleware);

    return app;
  },
});
