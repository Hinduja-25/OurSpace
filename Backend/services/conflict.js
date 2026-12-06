// Field-level, first-commit-wins conflict detection.
//
// Every element stores fieldVersions: { attributeName: versionThatLastChangedIt }.
// A client sends the element version it last saw (baseVersion) along with a patch.
// The patch conflicts only if one of the attributes it touches was changed by
// someone else after baseVersion. Edits to different attributes (one user moves
// a shape while another recolours it) merge cleanly.

export const findConflictingFields = (fieldVersions, patch, baseVersion) =>
  Object.keys(patch).filter((field) => (fieldVersions?.[field] ?? 1) > baseVersion);

export const checkUpdate = ({ currentVersion, fieldVersions, patch, baseVersion }) => {
  if (baseVersion > currentVersion) {
    return { ok: false, reason: "INVALID_BASE_VERSION", fields: [] };
  }

  const fields = findConflictingFields(fieldVersions, patch, baseVersion);

  if (fields.length > 0) {
    return { ok: false, reason: "CONFLICT", fields };
  }

  return { ok: true, nextVersion: currentVersion + 1 };
};
