import mongoose from "mongoose";
import { ObjectType, Field, ID, Int, Float } from "type-graphql";
import Anything from "../graphql/anytype";
import { MediaType } from "../util/media";

import {
  prop,
  Ref,
  getModelForClass,
  modelOptions,
  Severity,
} from "@typegoose/typegoose";

@ObjectType()
export class Parent {
  @Field(() => Media)
  @prop({ ref: () => Media })
  parent: Ref<Media>;

  @Field(() => [ID], { nullable: "items" })
  @prop({ type: [mongoose.Types.ObjectId] })
  ancestors: mongoose.Types.ObjectId[];

  @Field()
  @prop()
  order: string;
}

@ObjectType()
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class Metadata {
  @Field()
  @prop()
  name: string;

  @Field(() => Anything)
  @prop({ type: mongoose.Schema.Types.Mixed })
  value: any;
}

@ObjectType()
export class Bookmark {
  @Field()
  @prop()
  note: string;

  @Field(() => Float)
  @prop()
  time: number;
}

@ObjectType()
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
class SmartCriteria {
  @Field()
  @prop()
  op: string;

  @Field(() => Anything)
  @prop({ type: mongoose.Schema.Types.Mixed })
  value: any;
}

@ObjectType()
export class SmartQuery {
  @Field()
  @prop()
  operation: string;

  @Field()
  @prop()
  field: string;

  @Field(() => SmartCriteria)
  @prop({ _id: false, type: SmartCriteria })
  criteria: SmartCriteria;
}

export class MediaACL {
  @prop()
  userID: mongoose.Types.ObjectId;

  @prop({ type: [Number] })
  role: number[];
}

@modelOptions({ schemaOptions: { collection: "media" } })
@ObjectType()
export class Media {
  @Field(() => ID)
  @prop()
  public _id: mongoose.Types.ObjectId;

  @prop({ _id: false, type: [MediaACL] })
  public acl: MediaACL[];

  @Field(() => Int)
  @prop({ type: Number })
  public mediaType: MediaType;

  @Field(() => [Parent], { nullable: "items" })
  @prop({ _id: false, type: [Parent] })
  public parents: Parent[];

  @Field()
  @prop()
  public dateModified: Date;

  @Field()
  @prop()
  public dateAdded: Date;

  @Field(() => Int)
  @prop()
  public rating: Number;

  @Field()
  @prop()
  public name: string;

  @Field(() => [String], { nullable: "items" })
  @prop({ type: [String] })
  public tags: string[];

  @Field(() => [Metadata], { nullable: "items" })
  @prop({ _id: false, type: [Metadata] })
  public metadata: Metadata[];

  @Field(() => [Bookmark], { nullable: "items" })
  @prop({ _id: false, type: [Bookmark] })
  public bookmarks: Bookmark[];

  @Field({ nullable: true })
  @prop()
  public smart?: boolean;

  @Field(() => [SmartQuery], { nullable: "itemsAndList" })
  @prop({ _id: false, type: [SmartQuery] })
  public smartQuery?: SmartQuery[];

  @Field(() => [String], { nullable: "items" })
  @prop({ type: [String] })
  public artwork: string[];

  @Field()
  @prop()
  public description: string;

  @Field({ nullable: true })
  local: boolean;
}

export const MediaModel = getModelForClass(Media);
