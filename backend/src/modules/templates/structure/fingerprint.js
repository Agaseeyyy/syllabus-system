const crypto = require("crypto");

// Fields that describe compile OUTPUT, not the mapping itself: excluded so the
// fingerprint of the stored structure equals the fingerprint taken at compile
// time. lockedFields are fill-time values and never require recompilation.
const METADATA_KEYS = ["slots", "compiled", "compiledFrom"];

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

function structureFingerprint(structure) {
  const mapping = {};
  for (const [key, value] of Object.entries(structure ?? {})) {
    if (!METADATA_KEYS.includes(key)) mapping[key] = value;
  }
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalize(mapping)))
    .digest("hex");
}

module.exports = { structureFingerprint };
