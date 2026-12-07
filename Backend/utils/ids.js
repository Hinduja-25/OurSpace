import mongoose from "mongoose";

// ID string of a string, an ObjectId, a document ({ _id }) or a user object
// such as req.user ({ id }). ObjectId is checked first: its own `id`
// property is raw bytes, not a string.
export const idString = (value) => {
  if (value == null) return undefined;
  if (typeof value === "string") return value;
  if (value instanceof mongoose.Types.ObjectId) return value.toString();
  if (value._id != null) return idString(value._id);
  if (typeof value.id === "string") return value.id;
  return String(value);
};
