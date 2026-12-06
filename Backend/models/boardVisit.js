import mongoose from "mongoose";

// When a user last opened a board. Powers the dashboard's "Recent" list
// for owners and collaborators alike.
const boardVisitSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  boardId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Board",
    required: true,
  },

  visitedAt: {
    type: Date,
    default: Date.now,
  },
});

boardVisitSchema.index({ userId: 1, boardId: 1 }, { unique: true });
boardVisitSchema.index({ userId: 1, visitedAt: -1 });

const BoardVisit = mongoose.model("BoardVisit", boardVisitSchema);

export default BoardVisit;
