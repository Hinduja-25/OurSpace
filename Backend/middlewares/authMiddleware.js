import User from "../models/user.js";
import { extractToken, verifyToken } from "../utils/token.js";
import { unauthorized } from "../utils/AppError.js";

// Requires a valid session. Loads the user so deleted accounts lose access
// immediately, and exposes req.user = { id, name, email }.
export const protect = async (req, _res, next) => {
  const token = extractToken(req);

  if (!token) {
    throw unauthorized("Authentication required");
  }

  const userId = verifyToken(token);
  const user = await User.findById(userId).select("name email").lean();

  if (!user) {
    throw unauthorized("This account no longer exists", "INVALID_TOKEN");
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
  };

  next();
};
