import mongoose from "mongoose";

// Query-operator injection is prevented by validating every request with zod
// (IDs, emails and search terms must be strings) before they reach a query.
mongoose.set("strictQuery", true);

// Throws on failure so the server never starts without a database.
export const connectDB = async (uri) => {
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
  });
  console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
};

export const disconnectDB = () => mongoose.disconnect();
