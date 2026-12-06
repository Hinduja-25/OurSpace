// Escapes user input for safe use inside a RegExp.
export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Removes ASCII control characters except tab and newline.
// eslint-disable-next-line no-control-regex
export const stripControlChars = (value) => value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
