import { db } from "$lib/server/mongo";
import { ObjectId, type Document } from "mongodb";
import { type DBUser, type User, Role } from "$lib/interfaces/types";

export const users = db.collection<DBUser>("users");

export const authCheck = async (userID: string) => {
  const user = await users.findOne({ _id: new ObjectId(userID) });

  let isAdmin = false;
  if (user) {
    if (user.role.includes(Role.ADMIN)) isAdmin = true;
  } else throw new Error("User not found");

  return isAdmin ? { $exists: true } : { $elemMatch: { userID: user._id, role: Role.READ } };
};

export const isAdmin = async (userID: string) => {
  const user = await users.findOne({ _id: new ObjectId(userID) });

  if (user) {
    return user.role.includes(Role.ADMIN);
  } else throw new Error("User not found");
};

export const getUserInfo = async (
  id: string | ObjectId | undefined,
  username: string | undefined
) => {
  const lookup: Document[] = [];

  if (!id && !username) throw new Error("id or username required");
  if (id) lookup.push({ _id: new ObjectId(id) });
  if (username) lookup.push({ username });

  const user = await users.findOne({ $or: lookup });
  if (user)
    return {
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      username: user.username,
      profileimg: user.profileimg,
      isAdmin: user.role.includes(Role.ADMIN)
    };

  throw new Error("User not found");
};

export const getUsers = async (userID: string): Promise<User[]> => {
  if (!(await isAdmin(userID))) throw new Error("Must be admin");

  const fusers = await users.find({}).toArray();

  return fusers.map((user) => ({
    ...user,
    _id: user._id.toString(),
    isAdmin: user.role.includes(Role.ADMIN)
  }));
};
