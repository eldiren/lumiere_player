import mongoose from "mongoose";
import { prop, getModelForClass, modelOptions, index } from "@typegoose/typegoose";

// Play history is read per user (recommendations count a user's plays per media),
// so key the index on userID first.
@index({ userID: 1, mediaID: 1 })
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
