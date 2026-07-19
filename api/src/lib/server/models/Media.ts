import mongoose from "mongoose";
import { ObjectType, Field, ID, Int, Float, GraphQLISODateTime } from "type-graphql";
import Anything from "$lib/graphql/anytype";
import type { MediaType } from "$lib/server/util/media";
import { prop, type Ref, getModelForClass, modelOptions, Severity, index } from "@typegoose/typegoose";

@ObjectType()
export class Parent {
  @Field(() => Media)
  @prop({ ref: () => Media })
  parent!: Ref<Media>;

  @Field(() => String)
  @prop({ type: String })
  order!: string;
}

@ObjectType()
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class Metadata {
  @Field(() => String)
  @prop({ type: String })
  name!: string;

  @Field(() => Anything)
  @prop({ type: mongoose.Schema.Types.Mixed })
  value: any;
}

@ObjectType()
export class Bookmark {
  @Field(() => String)
  @prop({ type: String })
  note!: string;

  @Field(() => Float)
  @prop({ type: Number })
  time!: number;
}

@ObjectType()
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
class SmartCriteria {
  @Field(() => String)
  @prop({ type: String })
  op!: string;

  @Field(() => Anything)
  @prop({ type: mongoose.Schema.Types.Mixed })
  value: any;
}

@ObjectType()
export class SmartQuery {
  @Field(() => String)
  @prop({ type: String })
  operation!: string;

  @Field(() => String)
  @prop({ type: String })
  field!: string;

  @Field(() => SmartCriteria)
  @prop({ _id: false, type: SmartCriteria })
  criteria!: SmartCriteria;
}

export class MediaACL {
  @prop({ type: mongoose.Types.ObjectId })
  userID!: mongoose.Types.ObjectId;

  @prop({ type: [Number] })
  roles!: number[];
}

// Wildcard text index: every string field in the document is indexed so a
// text search considers the whole document, and results can be sorted by the
// computed relevance ("textScore").
@index({ "$**": "text" })
// Playlist/collection/album membership is a flat parents.parent relation. This
// index makes "give me the members of playlist X" (getPlaylistMedia,
// collectionMembers) an index-backed lookup instead of a full collection scan.
@index({ "parents.parent": 1 })
@modelOptions({ schemaOptions: { collection: "media" } })
@ObjectType()
export class Media {
  @Field(() => ID)
  @prop({ type: mongoose.Types.ObjectId })
  public _id!: mongoose.Types.ObjectId;

  @prop({ _id: false, type: [MediaACL] })
  public acl!: MediaACL[];

  @Field(() => Int)
  @prop({ type: Number })
  public mediaType!: MediaType;

  @Field(() => [Parent], { nullable: "items" })
  @prop({ _id: false, type: [Parent] })
  public parents!: Parent[];

  @Field(() => GraphQLISODateTime)
  @prop({ type: Date })
  public dateModified!: Date;

  @Field(() => GraphQLISODateTime)
  @prop({ type: Date })
  public dateAdded!: Date;

  @Field(() => Int)
  @prop({ type: Number })
  public rating!: number;

  @Field(() => String)
  @prop({ type: String })
  public name!: string;

  @Field(() => [String], { nullable: "items" })
  @prop({ type: [String] })
  public tags!: string[];

  @Field(() => [Metadata], { nullable: "items" })
  @prop({ _id: false, type: [Metadata] })
  public metadata!: Metadata[];

  @Field(() => [Bookmark], { nullable: "items" })
  @prop({ _id: false, type: [Bookmark] })
  public bookmarks!: Bookmark[];

  @Field(() => Boolean, { nullable: true })
  @prop({ type: Boolean })
  public smart?: boolean;

  @Field(() => [SmartQuery], { nullable: "itemsAndList" })
  @prop({ _id: false, type: [SmartQuery] })
  public smartQuery?: SmartQuery[];

  @Field(() => [String], { nullable: "items" })
  @prop({ type: [String] })
  public artwork!: string[];

  @Field(() => String)
  @prop({ type: String })
  public description!: string;
}

export const MediaModel = getModelForClass(Media);
