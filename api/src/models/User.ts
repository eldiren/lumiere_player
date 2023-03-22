import { ObjectType, Field, ID } from "type-graphql";
import { prop, Ref, getModelForClass } from "@typegoose/typegoose";
import mongoose from "mongoose";

export enum Role {
  ADMIN = 0,
  READ,
  EDIT
}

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

  @prop({type: [Number]})
  role: Role[];

  @Field()
  @prop()
  public email: string;

  @Field()
  @prop()
  public username: string;

  @prop()
  public password: string;

  @Field()
  @prop()
  public profileimg: string;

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

  @Field()
  @prop()
  public isAdmin: boolean;

  @Field()
  public token: string;
}

export const UserModel = getModelForClass(User);
