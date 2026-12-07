import mongoose from "mongoose";
import Notification, { serializeNotification } from "../../models/notification.js";
import { badRequest, notFound } from "../../utils/AppError.js";
import { idString } from "../../utils/ids.js";
import { dispatch } from "./channels.js";

// Creates, reads and updates notifications. Everything is scoped to the
// recipient's user ID, so nobody can see or change someone else's.

export const MAX_PAGE_SIZE = 50;
const FINAL_STATUSES = new Set(["accepted", "declined", "approved", "rejected", "cancelled"]);


export const unreadCount = (userId) => Notification.countDocuments({ userId, readAt: null });

// True when an unread notification already says exactly this.
const sameUnread = (existing, next) =>
  existing &&
  !existing.readAt &&
  existing.type === next.type &&
  idString(existing.actorId) === idString(next.actorId) &&
  JSON.stringify(existing.data ?? {}) === JSON.stringify(next.data ?? {}) &&
  JSON.stringify(existing.action ? { ...existing.action, refId: idString(existing.action.refId) } : null) ===
    JSON.stringify(next.action ? { ...next.action, refId: idString(next.action.refId) } : null);

const upsertOne = async (userId, fields, dedupeKey) => {
  const existing = await Notification.findOne({ userId, dedupeKey }).lean();
  if (sameUnread(existing, fields)) return null; // nothing new to say

  const update = { $set: { ...fields, readAt: null, occurredAt: new Date() } };
  const options = { upsert: true, returnDocument: "after", setDefaultsOnInsert: true };

  try {
    return await Notification.findOneAndUpdate({ userId, dedupeKey }, update, options).lean();
  } catch (error) {
    // Two identical events raced to insert; the second one updates instead.
    if (error.code !== 11000) throw error;
    return Notification.findOneAndUpdate({ userId, dedupeKey }, update, { returnDocument: "after" }).lean();
  }
};

/**
 * Sends one notification to each recipient. The actor never notifies
 * themselves. A repeated event with the same dedupeKey refreshes the existing
 * notification (unread again, moved to the top) instead of adding another, and
 * is skipped entirely if an unread one already says the same thing.
 *
 * Never throws: a notification problem must not undo the action that caused it.
 */
export const notify = async ({ recipients, type, board = null, actor = null, data = {}, action = null, dedupeKey }) => {
  const actorId = actor ? idString(actor) : null;
  const unique = [...new Set(recipients.map(idString).filter(Boolean))].filter((id) => id !== actorId);
  if (unique.length === 0) return [];

  const fields = {
    type,
    boardId: board ? idString(board) : null,
    actorId,
    actorName: actor?.name ?? "",
    data: { ...(board?.title !== undefined ? { boardTitle: board.title } : {}), ...data },
    action: action ? { kind: action.kind, refId: action.refId, status: action.status ?? "pending" } : null,
  };

  const created = [];
  await Promise.all(
    unique.map(async (userId) => {
      try {
        const doc = await upsertOne(userId, fields, dedupeKey);
        if (!doc) return;
        const notification = serializeNotification(doc);
        created.push(notification);
        await dispatch({ kind: "created", userId, notification, unreadCount: await unreadCount(userId) });
      } catch (error) {
        console.error(`Could not notify user ${userId} (${type}):`, error.message);
      }
    })
  );
  return created;
};

/**
 * Takes back an unread notification that no longer applies (e.g. a role was
 * changed and then changed back before the user saw it). Returns true if one
 * was removed.
 */
export const retract = async (userId, dedupeKey) => {
  const doc = await Notification.findOneAndDelete({ userId, dedupeKey: dedupeKey, readAt: null }).lean();
  if (!doc) return false;
  const id = doc._id.toString();
  await dispatch({ kind: "deleted", userId: idString(userId), notificationId: id, unreadCount: await unreadCount(userId) });
  return true;
};

export const findUnread = (userId, dedupeKey) => Notification.findOne({ userId, dedupeKey, readAt: null }).lean();

/**
 * Records the outcome of an invitation or access request on every
 * notification about it (so the buttons disappear in every open tab).
 * Decided notifications are marked as read.
 */
export const setActionStatus = async (kind, refId, status) => {
  const filter = { "action.kind": kind, "action.refId": refId };
  const docs = await Notification.find(filter).select("_id userId").lean();
  if (docs.length === 0) return;

  const set = { "action.status": status };
  if (FINAL_STATUSES.has(status)) set.readAt = new Date();
  await Notification.updateMany({ ...filter, readAt: null }, { $set: set });
  await Notification.updateMany(filter, { $set: { "action.status": status } });

  const updated = await Notification.find({ _id: { $in: docs.map((d) => d._id) } }).lean();
  await Promise.all(
    updated.map(async (doc) => {
      const userId = doc.userId.toString();
      await dispatch({ kind: "updated", userId, notification: serializeNotification(doc), unreadCount: await unreadCount(userId) });
    })
  );
};

// ---------------------------------------------------------------------------
// Inbox operations for the signed-in user

// Cursor for "older than this one": occurredAt plus ID breaks ties.
const encodeCursor = (doc) => Buffer.from(`${doc.occurredAt.toISOString()}|${doc._id}`).toString("base64url");

const decodeCursor = (cursor) => {
  const [time, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const date = new Date(time);
  if (Number.isNaN(date.getTime()) || !mongoose.isValidObjectId(id)) throw badRequest("Invalid cursor");
  return { date, id: new mongoose.Types.ObjectId(id) };
};

export const listNotifications = async (userId, { limit = 20, cursor, unreadOnly = false } = {}) => {
  const size = Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
  const filter = { userId };
  if (unreadOnly) filter.readAt = null;

  if (cursor) {
    const { date, id } = decodeCursor(cursor);
    filter.$or = [{ occurredAt: { $lt: date } }, { occurredAt: date, _id: { $lt: id } }];
  }

  const docs = await Notification.find(filter).sort({ occurredAt: -1, _id: -1 }).limit(size + 1).lean();
  const page = docs.slice(0, size);

  return {
    notifications: page.map(serializeNotification),
    nextCursor: docs.length > size ? encodeCursor(page[page.length - 1]) : null,
    unreadCount: await unreadCount(userId),
  };
};

export const setRead = async (userId, notificationId, read = true) => {
  const doc = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { readAt: read ? new Date() : null } },
    { returnDocument: "after" }
  ).lean();
  if (!doc) throw notFound("Notification not found");

  const notification = serializeNotification(doc);
  const count = await unreadCount(userId);
  await dispatch({ kind: "updated", userId: idString(userId), notification, unreadCount: count });
  return { notification, unreadCount: count };
};

export const markAllRead = async (userId) => {
  const result = await Notification.updateMany({ userId, readAt: null }, { $set: { readAt: new Date() } });
  await dispatch({ kind: "readAll", userId: idString(userId), unreadCount: 0 });
  return { updated: result.modifiedCount, unreadCount: 0 };
};

export const deleteNotification = async (userId, notificationId) => {
  const doc = await Notification.findOneAndDelete({ _id: notificationId, userId }).lean();
  if (!doc) throw notFound("Notification not found");

  const count = await unreadCount(userId);
  await dispatch({ kind: "deleted", userId: idString(userId), notificationId: doc._id.toString(), unreadCount: count });
  return { unreadCount: count };
};
