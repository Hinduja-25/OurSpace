import mongoose from "mongoose";

const boardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      default: "Untitled Board",
    },

    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    background: {
      type: String,
      default: "#ffffff",
      match: /^#[0-9a-fA-F]{6}$/,
    },

    // Canvas objects live in the Element collection, one document per object.
    // Updated whenever elements change, so dashboards can sort by real activity.
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true, versionKey: false },
  }
);

boardSchema.index({ ownerId: 1, updatedAt: -1 });

const Board = mongoose.model("Board", boardSchema);

export default Board;
