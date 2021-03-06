const { ApolloServer } = require('apollo-server');
const gql = require('graphql-tag');
const mongoose = require('mongoose');

const typeDefs = require('./graphql/typedefs');
const resolvers = require('./graphql/resolvers')

require('dotenv').config()

const server = new ApolloServer({
  cors: {
    origin: '*',
    credentials: true
  },
  typeDefs,
  resolvers,
  context: ({ req }) => ({ req })
});

mongoose.connect(process.env.MONGODB, { useNewUrlParser: true })
.then(() => {
  console.log("Connected to database");
  return server.listen({ port: 5000 });
})
.then(res => {
  console.log(`Server running at ${res.url}`)
})
