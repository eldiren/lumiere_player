import { betterAuth } from "better-auth";
import { db } from "$lib/server/mongo";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { username } from "better-auth/plugins";

export const auth = betterAuth({
  database: mongodbAdapter(db),
  user: {
    modelName: "users",
    additionalFields: {
      profileimg: { type: "string" },
      role: { type: "number[]" }
    }
  },
  session: {
    modelName: "usersessions"
  },
  emailAndPassword: { enabled: true },
  plugins: [username()]
});
