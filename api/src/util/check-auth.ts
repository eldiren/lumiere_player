import { Role, UserModel } from "../models/User";

export const authCheck = async (userID: string) => {
  const user = await UserModel.findById(userID);

  let isAdmin = false;
  if (user) {
    if (user.role.includes(Role.ADMIN)) isAdmin = true;
  } else throw new Error("User not found");

  return isAdmin
    ? { $exists: true }
    : { $elemMatch: { userID: user._id, role: Role.READ } };
};

export const isAdmin = async (userID: string) => {
  const user = await UserModel.findById(userID);

  if (user) {
    return user.role.includes(Role.ADMIN);
  } else throw new Error("User not found");
};
