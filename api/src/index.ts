import mongoose from "mongoose";
import express from "express";
import { ApolloServer } from "apollo-server-lambda";
import { ApolloServer as ApolloServerExpress } from "apollo-server-express";
import { buildSchema } from "type-graphql";
import { addMediaPost } from "./util/media";
import { resolvers } from "./graphql/resolvers";
import Session from "express-session";
import MongoStore from "connect-mongo";
import https from "https";
import fs from "fs";

import {
  ApolloServerPluginLandingPageGraphQLPlayground,
  AuthenticationError,
} from "apollo-server-core";

require("dotenv").config();

const devEnv = ["local", "dev"].includes(process.env.NODE_ENV!);
const localEnv = process.env.LAMBDA! === "false";

export const graphqlHandler = async (event, context, callback) => {
  const schema = buildSchema({
    resolvers,
    authChecker: ({ context: { req } }) => {
      if (req.session.userID) {
        return true;
      }

      throw new AuthenticationError("Not authenticated.");
    },
  });

  try {
    await mongoose.connect(process.env.MONGODB!, {
      directConnection: true,
    });

    console.log("Connected to database");
  } catch (err) {
    console.log(err);
  }

  mongoose.connection.on("error", (err) => {
    console.log(err);
  });

  mongoose.connection.on("disconnected", (err) => {
    console.log(err);
  });

  const session = Session({
    secret: process.env.SECRET_KEY!,
    store: MongoStore.create({
      client: mongoose.connection.getClient() as any,
      collectionName: "usersessions",
    }),
    name: "qid",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 1000 * 60 * 60 * 24 * 365, // 1 year
    },
  });

  const app = express();

  app.use(express.json());
  app.use(session);

  app.post("/upload", addMediaPost);

  if (localEnv) {
    const apolloServer = new ApolloServerExpress({
      schema: await schema,
      plugins: devEnv ? [ApolloServerPluginLandingPageGraphQLPlayground()] : [],
      context: ({ req, res }) => ({ req, res }),
    });

    await apolloServer.start();

    apolloServer.applyMiddleware({
      app,
      cors: {
        origin: process.env.ORIGIN!,
        credentials: true,
      },
    });

    let httpServer = https.createServer(
      {
        key: fs.readFileSync("./ssl/localhost-key.pem"),
        cert: fs.readFileSync("./ssl/localhost.pem"),
      },
      app
    );

    await new Promise<void>((res) => httpServer.listen({ port: 3001 }, res));

    console.log("Server started on port 3001");
  } else {
    const server = new ApolloServer({
      schema: await schema,
      context: ({ event, context, express }) => ({
        headers: event.headers,
        functionName: context.functionName,
        event,
        context,
        req: express.req,
        res: express.res,
      }),
      plugins: devEnv ? [ApolloServerPluginLandingPageGraphQLPlayground()] : [],
    });

    const handler = server.createHandler({
      expressGetMiddlewareOptions: {
        cors: {
          origin: process.env.ORIGIN!,
          credentials: true,
        },
      },
      expressAppFromMiddleware(middleware) {
        app.use(middleware);

        return app;
      },
    });

    return handler(event, context, callback);
  }
};

if (localEnv) {
  graphqlHandler(null, null, null);
}
