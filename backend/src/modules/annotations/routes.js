"use strict";

// Highlight-dimension settings API. Mounted at /v1/settings/annotations, so the
// paths stay next to the rest of the program settings surface.

const { Router } = require("express");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const {
  readProgramAnnotationSettings,
  readProgramAnnotationSettingsForActor,
  updateProgramAnnotationSettings,
} = require("./settings");

const router = Router();
const readers = requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC);
const editors = requireRole(ROLES.PC, ROLES.ADMIN);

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

module.exports = router;
