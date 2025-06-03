import { Role, User } from "$lib/server/models/User";

export const authCheck = (user: User) => {
  return user.roles.includes(Role.ADMIN)
    ? { $exists: true }
    : { $elemMatch: { userID: user._id, role: Role.READ } };
};

export const isAdmin = (user: User) => {
  return user.roles.includes(Role.ADMIN);
};
