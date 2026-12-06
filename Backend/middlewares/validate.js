import { badRequest } from "../utils/AppError.js";
import { formatZodError } from "../validation/element.js";

// Validates req.params, req.query and req.body against zod schemas.
// Parsed values are stored in req.valid; req.body is replaced with the parsed body.
// (Express 5 makes req.query read-only, so parsed queries live in req.valid.query.)
export const validate = (schemas) => (req, _res, next) => {
  req.valid = req.valid ?? {};

  for (const key of ["params", "query", "body"]) {
    if (!schemas[key]) continue;

    const result = schemas[key].safeParse(req[key] ?? {});

    if (!result.success) {
      const issues = formatZodError(result.error);
      throw badRequest(issues[0]?.message ?? "Invalid request", issues);
    }

    req.valid[key] = result.data;
  }

  if (schemas.body) {
    req.body = req.valid.body;
  }

  next();
};
