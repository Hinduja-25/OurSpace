import mongoose from "mongoose";

export const MEMBER_ROLES = ["editor", "viewer"];

const boardMemberSchema = new mongoose.Schema(
  {
    boardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Board",
      required: true,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    role: {
      type: String,
      enum: MEMBER_ROLES,
      required: true,
      default: "viewer",
    },

    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
  }
);

// A user can have only one membership per board.
boardMemberSchema.index({ boardId: 1, userId: 1 }, { unique: true });
// Dashboard lookup: "boards shared with me".
boardMemberSchema.index({ userId: 1 });

const BoardMember = mongoose.model("BoardMember", boardMemberSchema);

export default BoardMember;
