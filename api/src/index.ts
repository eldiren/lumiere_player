import mongoose from "mongoose";
import express from "express";
import { ApolloServer } from "apollo-server-lambda";
import { ApolloServer as ApolloServerExpress } from "apollo-server-express";
import { buildSchema } from "type-graphql";
import { addMediaPost } from "./util/media";
import { ApolloServerPluginLandingPageGraphQLPlayground } from "apollo-server-core";
import { resolvers } from "./graphql/resolvers";

require("dotenv").config();

const devEnv = ["local", "dev"].includes(process.env.NODE_ENV!);

export const graphqlHandler = async (event, context, callback) => {
  const schema = buildSchema({
    resolvers,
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

  const app = express();

  app.use(express.json());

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
        origin: "*",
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
      plugins: [ApolloServerPluginLandingPageGraphQLPlayground()],
    });

    const handler = server.createHandler({
      expressGetMiddlewareOptions: {
        cors: {
          origin: "*",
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
