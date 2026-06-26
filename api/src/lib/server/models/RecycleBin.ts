import mongoose from "mongoose";
import { prop, getModelForClass, modelOptions, Severity } from "@typegoose/typegoose";

// The recycle bin keeps a full snapshot of every deleted Media document so it can
// be restored verbatim (same _id, parents, metadata, etc.). It is intentionally
// not a GraphQL @ObjectType — the trash view reads it back as plain Media via the
// getDeletedMedia query, so nothing here is exposed directly to the schema.
@modelOptions({
  schemaOptions: { collection: "recyclebin" },
  options: { allowMixed: Severity.ALLOW }
})
export class DeletedMedia {
  // Reuses the original Media _id so restore is a straight re-insert.
  @prop({ type: mongoose.Types.ObjectId })
  public _id!: mongoose.Types.ObjectId;

  @prop({ type: Date })
  public deletedAt!: Date;

  @prop({ type: mongoose.Types.ObjectId })
  public deletedBy!: mongoose.Types.ObjectId;

  // Full snapshot of the deleted Media document.
  @prop({ type: mongoose.Schema.Types.Mixed })
  public media!: Record<string, unknown>;
}

export const DeletedMediaModel = getModelForClass(DeletedMedia);
