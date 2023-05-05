import type { OperationResult, TypedDocumentNode } from "@urql/svelte";
import type { Media } from "./media";

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface AuthInput {
  username?: string;
  email?: string;
  phonenum?: string;
  password: string;
}

export enum Role {
  ADMIN = 0,
  READ,
  EDIT
}

export interface User {
  _id: string;
  email: string;
  username: string;
  profileimg: string;
  createdAt: Date;
  updatedAt: Date;
  isAdmin: boolean;
  followers: User[];
  following: User[];
}

export enum UserInfoType {
  Current = 1,
  Profile,
}

export const emptyUser: User = {
  _id: "",
  email: "",
  username: "",
  profileimg: "",
  createdAt: new Date(),
  updatedAt: new Date(),
  isAdmin: false,
  followers: [],
  following: [],
};

export interface AuthMutationData {
  auth: User;
}

export interface AuthMutationVars {
  authInput: AuthInput;
}

export interface RegisterMutationData {
  register: User;
}

export interface RegisterMutationVars {
  registerInput: RegisterInput;
}

export interface GetUserInfoData {
  getUserInfo: User;
}

export interface GetUsersData {
  getUsers: User[];
}

export interface GetUserInfoVars {
  username?: string;
  id?: string;
}

export interface SetPermissionsMutationData {
  setPermissions: Media[];
}

export interface SetPermissionsMutationVars {
  principleID: string;
  mediaID: string[];
  recursive: boolean;
  roles: number[];
}

export interface LogoutMutationData {
  logout: boolean;
}

export type AuthState = {
  token: string;
};

export type GetAuthInput = {
  authState: AuthState;
  mutate: unknown;
};
