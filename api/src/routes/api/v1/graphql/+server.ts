import { createYoga, type YogaInitialContext } from "graphql-yoga";
import type { RequestEvent } from "@sveltejs/kit";
import "reflect-metadata";
import { buildSchema } from "type-graphql";
import { resolvers } from "$lib/graphql/resolvers";
import { renderGraphiQL } from "@graphql-yoga/render-graphiql";
import { env } from "$env/dynamic/private";
import { GraphQLError } from "graphql";

const schema = await buildSchema({
  authChecker: ({ context: { locals } }) => {
    if (locals.user?.id) return true;

    throw new GraphQLError("Not authenticated.", { extensions: { code: "UNAUTHENTICATED" } });
  },
  resolvers
});

const yogaApp = createYoga<RequestEvent>({
  context: (initialContext: YogaInitialContext) => ({
    ...initialContext,
    config: {}
  }),
  schema,
  graphqlEndpoint: "/api/v1/graphql",
  renderGraphiQL: env.NODE_ENV === "development" ? renderGraphiQL : undefined,
  fetchAPI: { Response }
});

export { yogaApp as GET, yogaApp as POST };
