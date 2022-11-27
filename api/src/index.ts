import mongoose from "mongoose";
import express, { Request, Response } from "express";
import { ApolloServer } from "apollo-server-lambda";
import { ApolloServer as ApolloServerExpress } from "apollo-server-express";
import { buildSchema } from "type-graphql";
import { addMediaPost } from "./util/media";
import { resolvers } from "./graphql/resolvers";
import Session from "express-session";
import MongoStore from "connect-mongo";

import {
  ApolloServerPluginLandingPageGraphQLPlayground,
  AuthenticationError,
} from "apollo-server-core";

require("dotenv").config();

const devEnv = ["local", "dev"].includes(process.env.NODE_ENV!);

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
      secure: !devEnv,
      sameSite: devEnv ? false : "none",
      maxAge: 1000 * 60 * 60 * 24 * 365, // 1 year
    },
  });

  const insertSession = (req: Request, _res: Response, next) => {
    const authHeader = req.headers.authorization;

    if (authHeader && !req.headers.cookie) {
      const sessionCookie = authHeader;
      req.headers.cookie = sessionCookie;
    }

    next();
  };

  const app = express();

  app.use(express.json());
  app.use(insertSession);
  app.use(session);

  app.post("/upload", addMediaPost);

  if (devEnv) {
    const apolloServer = new ApolloServerExpress({
      schema: await schema,
      plugins: [ApolloServerPluginLandingPageGraphQLPlayground()],
      context: ({ req }) => ({ req }),
    });

    await apolloServer.start();

    apolloServer.applyMiddleware({
      app,
      cors: {
        origin: process.env.ORIGIN!,
        credentials: true,
      },
    });

    app.listen(3001, () => {
      console.log("Server started on port 3001");
    });
  } else {
    const server = new ApolloServer({
      schema: await schema,
      context: ({ event, context, express }) => ({
        headers: event.headers,
        functionName: context.functionName,
        event,
        context,
        req: express.req,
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

if (devEnv) {
  graphqlHandler(null, null, null);
}
