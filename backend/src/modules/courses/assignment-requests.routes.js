const { Router } = require("express");
const {
  createAssignmentRequest,
  listAssignmentRequests,
  approveAssignmentRequest,
  rejectAssignmentRequest,
  cancelAssignmentRequest,
} = require("./assignment-requests.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// Only a teacher who is not on a roster sends a request; a chair or admin edits
// the roster directly. ADMIN bypasses requireRole.
router.post(
  "/:courseId/assignment-requests",
  requireRole(ROLES.INSTRUCTOR),
  createAssignmentRequest,
);

// Both the queue an instructor/chair must act on (scope=pending) and a caller's
// own open requests (scope=mine) live here; the service partitions by role.
router.get(
  "/assignment-requests",
  requireRole(ROLES.INSTRUCTOR, ROLES.PC),
  listAssignmentRequests,
);

// Approve/reject are decided by the roster or the chair; the service enforces
// which requests each may touch. Cancel is requester-only. ADMIN bypasses.
router.post(
  "/assignment-requests/:id/approve",
  requireRole(ROLES.INSTRUCTOR, ROLES.PC),
  approveAssignmentRequest,
);
router.post(
  "/assignment-requests/:id/reject",
  requireRole(ROLES.INSTRUCTOR, ROLES.PC),
  rejectAssignmentRequest,
);
router.post(
  "/assignment-requests/:id/cancel",
  requireRole(ROLES.INSTRUCTOR),
  cancelAssignmentRequest,
);

module.exports = router;
