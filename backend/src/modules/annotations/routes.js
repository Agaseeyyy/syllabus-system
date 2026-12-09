"use strict";

// Highlight-dimension settings API. Mounted at /v1/settings/annotations, so the
// paths stay next to the rest of the program settings surface.

const { Router } = require("express");
const multer = require("multer");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { ANNOTATION_SOURCE_MAX_BYTES } = require("@syllabus-system/shared");
const {
  createAnnotationSource,
  readProgramAnnotationSettings,
  readProgramAnnotationSettingsForActor,
  updateProgramAnnotationSettings,
} = require("./settings");
const { extractPdfSource, fetchUrlSource } = require("./sources");

const router = Router();
const readers = requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC);
const editors = requireRole(ROLES.PC, ROLES.ADMIN);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ANNOTATION_SOURCE_MAX_BYTES, files: 1 },
});

/** Field-level validation errors, never raw zod output. */
function fail(res, error) {
  if (error?.fieldErrors?.length) {
    return res.status(error.status ?? 422).json({ message: error.message, fieldErrors: error.fieldErrors });
  }
  if (error?.status) return res.status(error.status).json({ message: error.message });
  throw error;
}

router.get("/programs/:programId", readers, async (req, res, next) => {
  try {
    // Reads are scoped: a chair of another program gets 403, never a row.
    res.json(await readProgramAnnotationSettingsForActor(req.params.programId, req.user));
  } catch (error) { next(error); }
});

router.patch("/programs/:programId", editors, async (req, res) => {
  try {
    const saved = await updateProgramAnnotationSettings(req.params.programId, req.body, req.user);
    res.json({ message: "Highlight settings saved", ...(await readProgramAnnotationSettings(req.params.programId)), revision: saved.revision });
  } catch (error) { fail(res, error); }
});

// Both source endpoints authorize inside the service before doing any work, so
// an unauthorized caller cannot upload, fetch, or create a settings row.
router.post("/programs/:programId/sources/pdf", editors, upload.single("file"), async (req, res) => {
  try {
    const source = await createAnnotationSource(req.params.programId, req.user, () =>
      extractPdfSource({ buffer: req.file?.buffer, filename: req.file?.originalname }));
    res.json({ source });
  } catch (error) { fail(res, error); }
});

router.post("/programs/:programId/sources/url", editors, async (req, res) => {
  try {
    const url = String(req.body?.url ?? "").trim();
    if (!/^https?:\/\//i.test(url)) {
      return res.status(422).json({ message: "Enter a valid http(s) URL.", fieldErrors: [{ path: "sources.url", message: "Enter a valid http(s) URL." }] });
    }
    const source = await createAnnotationSource(req.params.programId, req.user, () => fetchUrlSource(url));
    res.json({ source });
  } catch (error) { fail(res, error); }
});

module.exports = router;
