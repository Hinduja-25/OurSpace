// One-off migration: moves canvas objects from the old embedded `boards.objects`
// array into the Element collection, then removes the array.
//
//   npm run migrate:embedded            # migrate
//   npm run migrate:embedded -- --dry   # report only, change nothing
//
// Objects that do not pass element validation are skipped and reported.

import crypto from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDB, disconnectDB } from "../config/db.js";
import Element from "../models/element.js";
import { elementSchema, toStoredAttrs } from "../validation/element.js";
import { ELEMENT_ATTRIBUTES } from "../shared/elements.js";

const dryRun = process.argv.includes("--dry");

const toCandidate = (raw) => {
  const candidate = {
    id: typeof raw.id === "string" ? raw.id : crypto.randomUUID(),
    type: raw.type,
  };

  for (const key of ELEMENT_ATTRIBUTES) {
    if (raw[key] !== undefined) candidate[key] = raw[key];
  }

  return candidate;
};

const run = async () => {
  await connectDB(env.MONGODB_URI);

  const boards = mongoose.connection.collection("boards");
  const cursor = boards.find({ "objects.0": { $exists: true } });

  let boardCount = 0;
  let migrated = 0;
  let skipped = 0;

  for await (const board of cursor) {
    boardCount += 1;
    const docs = [];

    for (const [index, raw] of board.objects.entries()) {
      const parsed = elementSchema.safeParse(toCandidate(raw ?? {}));

      if (!parsed.success) {
        skipped += 1;
        console.warn(`Board ${board._id}: skipped object #${index} (${parsed.error.issues[0]?.message})`);
        continue;
      }

      const { id, type, attrs } = toStoredAttrs(parsed.data);
      docs.push({
        boardId: board._id,
        id,
        type,
        attrs,
        version: 1,
        fieldVersions: {},
        createdBy: board.ownerId,
        updatedBy: board.ownerId,
      });
    }

    if (!dryRun) {
      if (docs.length > 0) await Element.insertMany(docs, { ordered: false });
      await boards.updateOne({ _id: board._id }, { $unset: { objects: "" } });
    }

    migrated += docs.length;
  }

  console.log(
    `${dryRun ? "[dry run] " : ""}Boards: ${boardCount}, elements migrated: ${migrated}, skipped: ${skipped}`
  );
};

run()
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
