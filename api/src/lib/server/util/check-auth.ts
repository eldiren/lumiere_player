import { Role, User } from "$lib/server/models/User";
import { ObjectId } from "mongodb";

export const authCheck = (user: User) => {
  return user.roles.includes(Role.ADMIN)
    ? { $exists: true }
    : { $elemMatch: { userID: new ObjectId(user._id), roles: Role.READ } };
};

export const isAdmin = (user: User) => {
  return user.roles.includes(Role.ADMIN);
};
