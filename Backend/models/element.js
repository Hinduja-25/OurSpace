import mongoose from "mongoose";
import { ELEMENT_TYPES } from "../shared/elements.js";

// One document per canvas object.
// attrs holds the validated, type-specific properties (x, y, points, text, ...).
// version is server-authoritative and increases on every accepted change.
// fieldVersions records the version at which each attribute last changed,
// which lets non-overlapping concurrent edits merge (see services/conflict.js).
const elementSchema = new mongoose.Schema(
  {
    boardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Board",
      required: true,
    },

    // Client-generated UUID, unique within a board.
    id: {
      type: String,
      required: true,
      maxlength: 64,
    },

    type: {
      type: String,
      enum: ELEMENT_TYPES,
      required: true,
    },

    attrs: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    version: {
      type: Number,
      default: 1,
      min: 1,
    },

    fieldVersions: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
    minimize: false,
    id: false, // the "id" path is our own client id, not the Mongoose virtual
  }
);

elementSchema.index({ boardId: 1, id: 1 }, { unique: true });
elementSchema.index({ boardId: 1, "attrs.zIndex": 1 });

// Flat JSON shape shared with the frontend.
export const serializeElement = (doc) => ({
  ...doc.attrs,
  id: doc.id,
  type: doc.type,
  version: doc.version,
  createdBy: doc.createdBy?.toString(),
  updatedBy: doc.updatedBy?.toString(),
});

const Element = mongoose.model("Element", elementSchema);

export default Element;
