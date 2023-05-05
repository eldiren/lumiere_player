import mongoose from "mongoose";
import bcrpyt from "bcryptjs";
import { User, UserModel } from "../../models/User";
import { UserInputError } from "apollo-server-lambda";
import { Context } from "../../interfaces/context";
import { Length, IsEmail, IsAlphanumeric, IsOptional } from "class-validator";
import { isAdmin } from "../../util/check-auth";
import { Media, MediaModel } from "../../models/Media";
import { MediaType } from "../../util/media";

import {
  Query,
  Mutation,
  Arg,
  Field,
  Ctx,
  InputType,
  ID,
  Authorized,
  Int,
} from "type-graphql";

require("dotenv").config();

@InputType()
class RegisterInput {
  @Field()
  @Length(4, 20)
  @IsAlphanumeric()
  username: string;

  @Field()
  @IsEmail()
  @Length(6, 140)
  email: string;

  @Field()
  @Length(6, 32)
  password: string;

  @Field()
  @Length(6, 32)
  confirmPassword: string;
}

@InputType()
class AuthInput {
  @Field()
  @Length(6, 32)
  password: string;

  @Field({ nullable: true })
  @Length(4, 20)
  @IsAlphanumeric()
  @IsOptional()
  username?: string;

  @Field({ nullable: true })
  @IsEmail()
  @Length(6, 140)
  @IsOptional()
  email?: string;
}

export class UserResolvers {
  @Authorized()
  @Query(() => [User])
  async getFollowing(@Ctx() context: Context) {
    const userID = context.req.session.userID ? context.req.session.userID : "";

    const user = await UserModel.findById(userID);

    if (user) {
      let users: User[] = [];
      const userdata = await UserModel.findById(user._id).populate(
        "following.user"
      );

      if (userdata) {
        userdata.following.forEach((element) => {
          if (element.user) {
            users.push({
              ...(element.user as User),
            });
          }
        });

        return users;
      }
      return [];
    }

    throw new UserInputError("User(s) does not exist");
  }

  @Authorized()
  @Query(() => Boolean)
  async isFollowing(
    @Arg("username") username: string,
    @Ctx() context: Context
  ) {
    const userID = context.req.session.userID ? context.req.session.userID : "";
    const user = await UserModel.findById(userID);

    if (user) {
      username = username.toLowerCase();

      const fuser = await UserModel.findOne({ username });

      if (fuser) {
        const userdata = await UserModel.findOne({
          "following.user": fuser._id,
        });
        if (userdata) return true;
      }

      return false;
    }

    throw new UserInputError("User(s) does not exist");
  }

  @Authorized()
  @Query(() => User)
  async getUserInfo(
    @Ctx() context: Context,
    @Arg("id", () => ID, { nullable: true })
    id?: string | mongoose.Types.ObjectId,
    @Arg("username", { nullable: true }) username?: string
  ): Promise<User> {
    let lookup: any[] = [];
    const userID = context.req.session.userID;

    if (id) lookup.push({ _id: new mongoose.Types.ObjectId(id) });
    if (username) lookup.push({ username });
    if (lookup.length < 1 && userID)
      lookup.push({ _id: new mongoose.Types.ObjectId(userID) });

    if (!lookup.length) throw new UserInputError("User not found");

    const user = await UserModel.findOne({ $or: lookup });
    if (user)
      return {
        ...(user as any)._doc,
        isAdmin: await isAdmin(user._id.toString()),
      };

    throw new UserInputError("User not found");
  }

  @Authorized()
  @Query(() => [User])
  async getUsers(@Ctx() context: Context): Promise<User[]> {
    const userID = context.req.session.userID ? context.req.session.userID : "";

    if (!(await isAdmin(userID))) throw new UserInputError("Must be admin");

    const users = await UserModel.find({});

    return users;
  }

  @Mutation(() => User)
  async auth(
    @Arg("authInput") { password, username, email }: AuthInput,
    @Ctx() context: Context
  ): Promise<User> {
    if (!username && !email)
      throw new UserInputError("Username, or Email must be provided.");

    if (username) username = username.toLowerCase();
    else username = "";

    if (email) email = email.toLowerCase();
    else email = "";

    const user = await UserModel.findOne({
      $or: [{ username }, { email }],
    });

    if (!user) {
      throw new UserInputError("User not registered.", {
        errors: {
          username: "User not registered.",
        },
      });
    }

    const match = await bcrpyt.compare(password, user.password);

    if (!match) {
      throw new UserInputError("Wrong password", {
        errors: {
          password: "Wrong password.",
        },
      });
    }

    context.req.session.userID = user._id.toString();

    return {
      ...(user as any)._doc,
      isAdmin: await isAdmin(user._id.toString()),
    };
  }

  @Mutation(() => Boolean)
  async logout(@Ctx() context: Context): Promise<Boolean> {
    return new Promise((res, rej) =>
      context.req.session!.destroy((err) => {
        if (err) {
          console.log(err);
          return rej(false);
        }

        context.res.clearCookie("qid");
        return res(true);
      })
    );
  }

  @Mutation(() => User)
  async register(
    @Arg("registerInput")
    { username, email, password, confirmPassword }: RegisterInput,
    @Ctx() context: Context
  ): Promise<User> {
    const errors: { [key: string]: string }[] = [];

    if (password !== confirmPassword)
      errors.push({ confirmPassword: "Passwords must match." });

    if (!(errors.length < 1)) throw new UserInputError("Errors", { errors });

    const user = await UserModel.findOne({ email });

    // Check if user exists
    if (user) {
      throw new UserInputError("Email already exists.", {
        errors: {
          email: "Email already exists.",
        },
      });
    }

    const hashedPassword = await bcrpyt.hash(password, 12);

    // insert user into database
    const newUserID = await UserModel.collection.insertOne({
      role: [],
      email: email.toLowerCase(),
      username: username.toLowerCase(),
      password: hashedPassword,
      profileimg: "",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const newUser = await UserModel.findById(newUserID.insertedId);
    if (newUser) {
      context.req.session.userID = newUser._id.toString();

      return {
        ...(newUser as any)._doc,
        isAdmin: await isAdmin(newUser._id.toString()),
      };
    }

    throw new Error("User creation error.");
  }

  @Authorized()
  @Mutation(() => Boolean)
  async followUser(@Arg("username") username: string, @Ctx() context: Context) {
    const userID = context.req.session.userID ? context.req.session.userID : "";

    const cuser = await UserModel.findById(userID);

    if (cuser) {
      username = username.toLowerCase();

      const user = await UserModel.findOne({ _id: cuser._id });
      const fuser = await UserModel.findOne({ username });

      if (user && fuser) {
        if (
          user.following.some(
            (f) => f.user?.toString() === fuser._id.toString()
          )
        ) {
          // follower exists, remove
          await UserModel.findByIdAndUpdate(
            cuser._id,
            { $pull: { "user.following": fuser._id } },
            { new: true }
          );

          await UserModel.findByIdAndUpdate(
            fuser.id,
            { $pull: { "user.followers": cuser._id } },
            { new: true }
          );

          return true;
        } else {
          // add follower
          const cdate = new Date();

          user.following.unshift({
            user: fuser._id,
            createdAt: cdate,
          });

          fuser.followers.unshift({
            user: cuser._id,
            createdAt: cdate,
          });

          await user.save();
          await fuser.save();

          return true;
        }
      }
    }

    throw new UserInputError("User(s) does not exist");
  }

  @Authorized()
  @Mutation(() => [Media], { nullable: "items" })
  async setPermissions(
    @Arg("principleID", () => ID) principleID: string,
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    @Arg("recursive") recursive: boolean,
    @Arg("roles", () => [Int], { nullable: "items" }) roles: number[],
    @Ctx() context: Context
  ) {
    const userID = context.req.session.userID ? context.req.session.userID : "";

    if (!isAdmin(userID)) throw new UserInputError("Must be admin");

    const puser = await UserModel.findById(principleID);

    if (!puser) throw new UserInputError("User not found");

    const updateACL = async (query: any): Promise<Media[] | null> => {
      await MediaModel.updateMany(query, {
        $pull: {
          acl: {
            userID: new mongoose.Types.ObjectId(principleID),
          },
        },
      });

      if (roles.length) {
        await MediaModel.updateMany(query, {
          $push: {
            acl: {
              userID: new mongoose.Types.ObjectId(principleID),
              role: roles,
            },
          },
        });
      }

      return MediaModel.find(query).populate({
        path: "parents.parent",
        model: "Media",
      });
    };

    let uMedia: Media[] = [];

    for (let i = 0; i < mediaID.length; i++) {
      let cmedia = await updateACL({
        _id: new mongoose.Types.ObjectId(mediaID[i]),
      });

      if (!cmedia) continue;

      uMedia.push(cmedia[0]);

      if (recursive) {
        let recursiveQuery = {};

        if (
          [MediaType.PLAYLIST, MediaType.COLLECTION].includes(
            cmedia[0].mediaType
          )
        ) {
          if (!cmedia[0].smart) {
            recursiveQuery = {
              "parents.ancestors": new mongoose.Types.ObjectId(cmedia[0]._id),
            };
          }
        } else if (cmedia[0].mediaType === MediaType.ALBUM) {
          recursiveQuery = { album: cmedia[0].name };
        }

        const media = await updateACL(recursiveQuery);

        if (media) uMedia.push(...media);
      }
    }

    return uMedia;
  }
}
