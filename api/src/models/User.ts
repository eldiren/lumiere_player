import { ObjectType, Field, ID } from "type-graphql";
import { prop, Ref, getModelForClass } from "@typegoose/typegoose";
import mongoose from "mongoose";

@ObjectType()
export class Follower {
  @Field(() => User)
  @prop({ ref: () => User })
  user: Ref<User>;

  @Field()
  @prop()
  createdAt: Date;
}

@ObjectType()
export class User {
  @Field(() => ID)
  @prop()
  public _id: mongoose.Types.ObjectId;

  @Field()
  @prop()
  public firstName: string;

  @Field()
  @prop()
  public lastName: string;

  @Field()
  @prop()
  public email: string;

  @Field()
  @prop()
  public phonenum: string;

  @Field()
  @prop()
  public username: string;

  @Field()
  @prop()
  public password: string;

  @Field()
  @prop()
  public profileimg: string;

  @Field()
  @prop()
  public dateOfBirth: Date;

  @Field()
  @prop()
  public gender: string;

  @Field()
  @prop()
  public createdAt: Date;

  @Field()
  @prop()
  public updatedAt: Date;

  @Field(() => [Follower])
  @prop({ _id: false, type: [Follower] })
  public following: Follower[];

  @Field(() => [Follower])
  @prop({ _id: false, type: [Follower] })
  public followers: Follower[];
}

export const UserModel = getModelForClass(User);
