import Element from "../models/element.js";
import { prepareImport } from "../services/importService.js";

// POST /api/boards/:id/import — owner, editor.
// Validates an exported board file and returns its elements with fresh IDs.
// Nothing is saved here: the client inserts the result through the normal
// operation pipeline, so an import syncs live and can be undone like any edit.
export const prepareBoardImport = async (req, res) => {
  const existingCount = await Element.countDocuments({ boardId: req.board._id });
  const { elements, skipped } = prepareImport(req.body.file, { existingCount });

  res.status(200).json({
    success: true,
    title: req.body.file.title ?? null,
    elements,
    skipped,
  });
};
