import { env } from "$env/dynamic/private";
import { MongoClient } from "mongodb";

const client = new MongoClient(env.MONGODB);

export const start_mongo = (): Promise<MongoClient> => {
  console.log("Starting mongo...");
  return client.connect();
};

export const db = client.db();
