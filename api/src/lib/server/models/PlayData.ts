import mongoose from "mongoose";
import { prop, getModelForClass, modelOptions } from "@typegoose/typegoose";

@modelOptions({ schemaOptions: { collection: "playdata" } })
export class PlayData {
  @prop({ type: mongoose.Types.ObjectId })
  public _id!: mongoose.Types.ObjectId;

  @prop({ type: mongoose.Types.ObjectId })
  public mediaID!: mongoose.Types.ObjectId;

  @prop({ type: Number })
  public userID!: mongoose.Types.ObjectId;

  @prop({ type: Date })
  public playDate!: Date;
}

export const PlayDataModel = getModelForClass(PlayData);
