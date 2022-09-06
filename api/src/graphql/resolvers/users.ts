import bcrpyt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User, UserModel } from "../../models/User";
import { UserInputError } from "apollo-server-lambda";
import checkAuth from "../../util/check-auth";
import { Query, Mutation, Arg, Field, Ctx, InputType } from "type-graphql";
import { Context } from "src/interfaces/context";

require("dotenv").config();

function generateTokens(user: User) {
  return [
    jwt.sign(
      {
        id: user._id,
        email: user.email,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      process.env.SECRET_KEY!,
      { expiresIn: "5s" }
    ),
    jwt.sign(
      {
        id: user._id,
        //session: session.id,
      },
      process.env.SECRET_KEY!,
      { expiresIn: "1y" }
    ),
  ];
}

@InputType()
class RegisterInput {
  @Field()
  username: string;

  @Field()
  email: string;

  @Field()
  password: string;

  @Field()
  confirmPassword: string;

  @Field()
  firstName: string;

  @Field()
  lastName: string;

  @Field()
  phonenum: string;

  @Field()
  dateOfBirth: string;

  @Field()
  gender: string;
}

export class UserResolvers {
  @Query(() => User)
  async auth(
    @Arg("password") password: string,
    @Arg("username", { nullable: true }) username?: string,
    @Arg("email", { nullable: true }) email?: string,
    @Arg("phonenum", { nullable: true }) phonenum?: string
  ) {
    const errors = { username: "", email: "", password: "" };

    if (!username && !email && !phonenum)
      errors.username = "Username, Email, or Phone number must be provided.";

    if (username) {
      username = username.toLowerCase();

      if (!username.match("^[a-zA-Z0-9_]+$"))
        errors.username = "Username is invalid";

      if (username.length < 4 || username.length > 20)
        errors.username = "Username must be between 4 and 20 characters";
    } else username = "";

    if (email) {
      email = email.toLowerCase();

      if (!email.match("^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+.[a-zA-Z0-9-.]+$"))
        errors.email = "Invalid email address.";

      if (email.length < 6 || email.length > 140)
        errors.email = "Email must be between 6 and 32 characters long.";
    } else email = "";

    if (!phonenum) phonenum = "";

    if (password.length < 6 || password.length > 32)
      errors.password = "Password must be between 6 and 32 characters";

    if (!(Object.keys(errors).length < 1))
      throw new UserInputError("Errors", { errors });

    const user = await UserModel.findOne({
      $or: [{ username }, { email }, { phonenum }],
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

    const tokens = generateTokens(user);

    return {
      ...user,
      _id: user._id,
      accessToken: tokens[0],
      refreshToken: tokens[1],
    };
  }

  @Query(() => [User])
  async getFollowing(@Ctx() context: Context) {
    const user = checkAuth(context);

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

  @Query(() => Boolean)
  async isFollowing(
    @Arg("username") username: string,
    @Ctx() context: Context
  ) {
    checkAuth(context);
    username = username.toLowerCase();

    const fuser = await UserModel.findOne({ username });

    if (fuser) {
      const userdata = await UserModel.findOne({ "following.user": fuser._id });
      if (userdata) return true;
    }

    return false;
  }

  @Query(() => User)
  async getUserInfo(@Arg("username") username: string) {
    const user = await UserModel.findOne({ username: username });
    if (user) {
      return {
        ...user,
        id: user._id,
      };
    }

    throw new UserInputError("User not found");
  }

  @Mutation(() => User)
  async register(
    @Arg("registerInput")
    {
      username,
      email,
      password,
      confirmPassword,
      firstName,
      lastName,
      phonenum,
      dateOfBirth,
      gender,
    }: RegisterInput
  ) {
    // Validate the data
    const errors = {
      username: "",
      email: "",
      password: "",
      confirmPassword: "",
      firstName: "",
      lastName: "",
      phonenum: "",
      dateOfBirth: "",
      gender: "",
    };
    if (!username.toLowerCase().match("^[a-zA-Z0-9_]+$"))
      errors.username =
        "Invalid username, must contain only letters and numbers";
    if (
      !email
        .toLowerCase()
        .match("^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+.[a-zA-Z0-9-.]+$")
    )
      errors.email = "Invalid email address.";
    if (username.length < 4 || username.length > 20)
      errors.username = "Username must be between 3 and 20 characters long.";
    if (password.length < 6 || password.length > 32)
      errors.password = "Password must be between 6 and 32 characters long.";
    if (email.length < 6 || email.length > 140)
      errors.email = "Email must be between 6 and 32 characters long.";
    if (password !== confirmPassword)
      errors.confirmPassword = "Passwords must match.";
    if (!firstName) errors.firstName = "First Name is required.";
    if (!lastName) errors.lastName = "Last Name is required.";
    if (!phonenum) errors.phonenum = "Phone number is required.";
    if (!dateOfBirth) errors.dateOfBirth = "Date of birth is required.";
    if (!gender) errors.gender = "Gender is required.";

    if (!(Object.keys(errors).length < 1))
      throw new UserInputError("Errors", { errors });

    const user = await UserModel.findOne({ email });

    // Check if user exists
    if (user) {
      throw new UserInputError("Email already exists.", {
        errors: {
          email: "Email already exists.",
        },
      });
    }

    const hashed_password = await bcrpyt.hash(password, 12);

    // insert user into database
    const newUserID = await UserModel.collection.insertOne({
      isVerified: false,
      official: false,
      firstName,
      lastName,
      email: email.toLowerCase(),
      phonenum,
      username: username.toLowerCase(),
      password: hashed_password,
      profileimg: "assets/img/default.png",
      dateOfBirth,
      gender,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const newUser = await UserModel.findById(newUserID.insertedId);
    if (newUser) {
      const tokens = generateTokens(newUser);

      return {
        ...newUser,
        id: newUser._id,
        accessToken: tokens[0],
        refreshToken: tokens[1],
      };
    }

    throw new Error("User creation error.");
  }

  @Mutation(() => Boolean)
  async followUser(@Arg("username") username: string, @Ctx() context: Context) {
    const cuser: User = checkAuth(context);
    username = username.toLowerCase();

    const user = await UserModel.findOne({ _id: cuser._id });
    const fuser = await UserModel.findOne({ username });

    if (user && fuser) {
      if (
        user.following.some((f) => f.user?.toString() === fuser._id.toString())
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

    throw new UserInputError("User(s) does not exist");
  }
}
