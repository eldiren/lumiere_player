import mongoose from "mongoose";
import express from "express";
import { ApolloServer } from "apollo-server-lambda";
import { buildSchema } from "type-graphql";
import { addMediaPost } from "./util/media";
import { ApolloServerPluginLandingPageGraphQLPlayground } from 'apollo-server-core';
import { resolvers } from "./graphql/resolvers";

require("dotenv").config();

export const graphqlHandler = async (event, context, callback) => {
  const server = new ApolloServer({
    schema: await buildSchema({
      resolvers,
    }),
    context: ({ event }) => ({ req: { headers: event.headers } }),
    plugins: [
      ApolloServerPluginLandingPageGraphQLPlayground(),
    ],
  });

  mongoose
    .connect(process.env.MONGODB!, {
      directConnection: true,
    })
    .then(() => console.log("Connected to database"))
    .catch((err) => console.log(err));

  mongoose.connection.on("error", (err) => {
    console.log(err);
  });

  mongoose.connection.on("disconnected", (err) => {
    console.log(err);
  });

  const handler = server.createHandler({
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

  return handler(event, context, callback);
};
