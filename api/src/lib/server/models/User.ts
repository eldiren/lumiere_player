import { ObjectType, Field, ID, GraphQLISODateTime } from "type-graphql";
import { getModelForClass } from "@typegoose/typegoose";
import type { RequestEvent } from "@sveltejs/kit";
import type { YogaInitialContext } from "graphql-yoga";

export enum Role {
  ADMIN = 0,
  READ,
  EDIT
}

@ObjectType()
export class Follower {
  @Field(() => User)
  user!: User;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;
}

@ObjectType()
export class User {
  @Field(() => ID)
  public _id!: string;

  @Field(() => String)
  public name!: string;

  roles!: Role[];

  @Field(() => String)
  public email!: string;

  @Field(() => Boolean)
  public emailVerified!: boolean;

  @Field(() => String, { nullable: true })
  public username?: string | null | undefined;

  @Field(() => String)
  public profileimg!: string;

  @Field(() => GraphQLISODateTime)
  public createdAt!: Date;

  @Field(() => GraphQLISODateTime)
  public updatedAt!: Date;

  @Field(() => Boolean)
  public isAdmin!: boolean;
}

export type Context = YogaInitialContext & RequestEvent;
export const UserModel = getModelForClass(User);
