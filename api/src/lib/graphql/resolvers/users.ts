import mongoose, { type ObjectId } from "mongoose";
import { User, UserModel, type Context } from "$lib/server/models/User";
import { isAdmin } from "$lib/server/util/check-auth";
import { Media, MediaModel } from "$lib/server/models/Media";
import { MediaType } from "$lib/server/util/media";
import { Query, Mutation, Arg, Field, Ctx, InputType, ID, Authorized, Int } from "type-graphql";
import { GraphQLError } from "graphql";
import { auth } from "$lib/server/auth";
import { parseString } from "set-cookie-parser";
import { APIError } from "better-auth/api";
import { authInputSchema, registerInputSchema, zodToGraphQLError } from "$lib/server/util/types";

@InputType()
class RegisterInput {
  @Field(() => String)
  username!: string;

  @Field(() => String)
  email!: string;

  @Field(() => String)
  password!: string;

  @Field(() => String)
  confirmPassword!: string;
}

@InputType()
class AuthInput {
  @Field(() => String)
  password!: string;

  @Field(() => String, { nullable: true })
  username?: string;

  @Field(() => String, { nullable: true })
  email?: string;
}

export class UserResolvers {
  @Authorized()
  @Query(() => User)
  async getUserInfo(
    @Ctx() context: Context,
    @Arg("id", () => ID, { nullable: true })
    id?: string | mongoose.Types.ObjectId,
    @Arg("username", () => String, { nullable: true }) username?: string
  ): Promise<User> {
    const lookup: Record<string, unknown>[] = [];

    if (id) lookup.push({ _id: new mongoose.Types.ObjectId(id) });
    if (username) lookup.push({ username });
    if (lookup.length < 1 && context.locals.user._id)
      lookup.push({ _id: new mongoose.Types.ObjectId(context.locals.user._id) });

    if (!lookup.length) throw new GraphQLError("User not found");

    const user = await UserModel.findOne({ $or: lookup }).lean();

    if (!user) throw new GraphQLError("User not found");

    return {
      ...user,
      isAdmin: isAdmin(context.locals.user)
    };
  }

  @Authorized()
  @Query(() => [User])
  async getUsers(@Ctx() context: Context): Promise<User[]> {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    if (!isAdmin(context.locals.user)) throw new GraphQLError("Must be admin");

    const users = await UserModel.find({}).lean();

    return users.map((user) => ({ ...user, _id: user._id.toString() }));
  }

  @Mutation(() => User)
  async auth(
    @Arg("authInput", () => AuthInput) { password, username, email }: AuthInput,
    @Ctx() context: Context
  ): Promise<Omit<User, "roles">> {
    const parsed = authInputSchema.safeParse({ password, username, email });
    if (!parsed.success) {
      throw zodToGraphQLError(parsed.error);
    }

    if (username) username = username.toLowerCase();
    else username = "";

    if (email) email = email.toLowerCase();
    else email = "";

    try {
      const res = email
        ? await auth.api.signInEmail({
          body: { email, password },
          returnHeaders: true
        })
        : await auth.api.signInUsername({
          body: { username, password },
          returnHeaders: true
        });

      if (!res.response) throw new Error("Verify");

      const headers = Object.fromEntries(res.headers);

      if (!headers["set-cookie"]) throw new Error("Verify");

      const parsedCookie = parseString(headers["set-cookie"]);
      context.cookies.set(parsedCookie.name, parsedCookie.value, {
        maxAge: parsedCookie.maxAge,
        path: parsedCookie.path!,
        httpOnly: parsedCookie.httpOnly,
        secure: parsedCookie.secure,
        sameSite: parsedCookie.sameSite as boolean | "strict" | "lax" | "none" | undefined
      });

      const fUser = await UserModel.findOne({
        _id: new mongoose.Types.ObjectId(res.response.user.id)
      }).lean();

      if (!fUser) throw new Error("Not found");

      return {
        ...fUser,
        isAdmin: isAdmin(fUser)
      };
    } catch (err) {
      if (err instanceof APIError) throw new GraphQLError(err.message);
      else if (err instanceof Error && err.message === "Verify")
        throw new GraphQLError("User needs to verify email.");
      else if (err instanceof Error && err.message === "Not found")
        throw new GraphQLError("User not found.");
    }

    throw new GraphQLError("User login error.");
  }

  @Mutation(() => Boolean)
  async logout(@Ctx() context: Context): Promise<boolean> {
    if (!context.locals.user && !context.locals.session) throw new GraphQLError("Not logged in");

    await auth.api.signOut({ headers: context.request.headers, asResponse: true });

    return true;
  }

  @Mutation(() => User)
  async register(
    @Arg("registerInput", () => RegisterInput)
    { username, email, password, confirmPassword }: RegisterInput,
    @Ctx() context: Context
  ): Promise<Omit<User, "roles">> {
    const parsed = registerInputSchema.safeParse({ password, confirmPassword, username, email });
    if (!parsed.success) {
      throw zodToGraphQLError(parsed.error);
    }

    try {
      const res = await auth.api.signUpEmail({
        body: {
          email,
          username,
          password,
          name: "",
          profileimg: "",
          callbackURL: "/verify-email"
        },
        returnHeaders: true
      });

      const headers = Object.fromEntries(res.headers);

      if (!headers["set-cookie"]) throw new Error("Verify");

      const fUser = await UserModel.findOne({
        _id: new mongoose.Types.ObjectId(res.response.user.id)
      }).lean();

      if (!fUser) throw new Error("Not found");

      const parsedCookie = parseString(headers["set-cookie"]);

      context.cookies.set(parsedCookie.name, parsedCookie.value, {
        maxAge: parsedCookie.maxAge,
        path: parsedCookie.path!,
        httpOnly: parsedCookie.httpOnly,
        sameSite: parsedCookie.sameSite as boolean | "strict" | "lax" | "none" | undefined
      });

      return {
        ...fUser,
        isAdmin: isAdmin(fUser)
      };
    } catch (err) {
      if (err instanceof APIError) throw new GraphQLError(err.message);
      else if (err instanceof Error && err.message === "Verify")
        throw new GraphQLError("User needs to verify email.");
      else if (err instanceof Error && err.message === "Not found")
        throw new GraphQLError("User not found.");
    }

    throw new GraphQLError("User creation error.");
  }

  @Authorized()
  @Mutation(() => [Media], { nullable: "items" })
  async setPermissions(
    @Arg("principleID", () => ID) principleID: string,
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    @Arg("recursive", () => Boolean) recursive: boolean,
    @Arg("roles", () => [Int], { nullable: "items" }) roles: number[],
    @Ctx() context: Context
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    if (!isAdmin(context.locals.user)) throw new GraphQLError("Must be admin");

    const puser = await UserModel.findById(principleID);

    if (!puser) throw new GraphQLError("User not found");

    const updateACL = async (ids: mongoose.Types.ObjectId[]): Promise<Media[] | null> => {
      await MediaModel.updateMany({ _id: { $in: ids } }, {
        $pull: {
          acl: {
            userID: new mongoose.Types.ObjectId(principleID)
          }
        }
      });

      if (roles.length) {
        await MediaModel.updateMany({ _id: { $in: ids } }, {
          $push: {
            acl: {
              userID: new mongoose.Types.ObjectId(principleID),
              roles
            }
          }
        });
      }

      return MediaModel.find({ _id: { $in: ids } }).populate({
        path: "parents.parent",
        model: "Media"
      });
    };

    const uMedia: Media[] = [];

    for (let i = 0; i < mediaID.length; i++) {
      const cmedia = await updateACL(
        [new mongoose.Types.ObjectId(mediaID[i])]
      );

      if (!cmedia) continue;

      uMedia.push(cmedia[0]);

      if (recursive) {
        let mediaIDs: mongoose.Types.ObjectId[] = [];

        if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(cmedia[0].mediaType)) {
          if (!cmedia[0].smart) {
            const [smartMedia]: { _id: mongoose.Types.ObjectId, ids: mongoose.Types.ObjectId[] }[] = await MediaModel.aggregate([
              {
                $match: {
                  _id: new mongoose.Types.ObjectId(cmedia[0]._id)
                }
              },
              {
                $graphLookup: {
                  from: "media",
                  startWith: "$_id",
                  connectFromField: "_id",
                  connectToField: "parents.parent",
                  as: "descendants"
                }
              },
              {
                $project: {
                  ids: {
                    $concatArrays: [
                      "$descendants._id"
                    ]
                  }
                }
              }
            ]);

            mediaIDs = smartMedia?.ids ?? []
          }
        } else if (cmedia[0].mediaType === MediaType.ALBUM) {
          const albumMedia = await MediaModel.find({ album: cmedia[0].name }).populate("parents.parent");
          mediaIDs = albumMedia.map((m) => (m._id))
        }

        const media = await updateACL(mediaIDs);

        if (media) uMedia.push(...media);
      }
    }

    return uMedia;
  }
}
