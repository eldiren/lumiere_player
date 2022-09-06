import { AuthenticationError } from "apollo-server-lambda";
import jwt from "jsonwebtoken";
import { Context } from "src/interfaces/context";
import { User } from "src/models/User";

require("dotenv").config();

const SECRET_KEY = process.env.SECRET_KEY!;

export default function checkAuth(context: Context): User {
  const authHeader = context.req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split("Bearer ")[1];
    if (token) {
      try {
        const user = jwt.verify(token, SECRET_KEY);
        return user as User;
      } catch (err) {
        throw new AuthenticationError("Invalid/Expired token");
      }
    }
    throw new Error("Authentication token must be 'Bearer [token]");
  }
  throw new Error("Authorization header must be provided.");
}
