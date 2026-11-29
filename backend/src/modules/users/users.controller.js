const usersService = require("./users.service");
const { ROLES } = require("../../shared/constants/roles");
const { recordAudit, AUDIT_ACTIONS } = require("../admin");

async function listUsers(req, res, next) {
  try {
    const { role, q, programId, needs, sort, page, pageSize, assignable } = req.query;
    // Non-admin viewers must not see admin accounts. The faculty roster is the
    // deliberate exception: it lists teaching load, and reaches this endpoint
    // through the teaching-stats branch, which ignores this flag.
    const isAdminViewer = req.user.role === ROLES.ADMIN;
    if (!isAdminViewer && role === ROLES.ADMIN) {
      return res.json({ users: [] });
    }
    const result = await usersService.listUsers(role, {
      includeAdmins: isAdminViewer,
      // Pagination is opt-in: the faculty/instructor lists keep loading every
      // row, so a request without page/pageSize gets the legacy flat list and
      // the admin table always sends both.
      page: page ?? undefined,
      pageSize: pageSize ?? undefined,
      query: q ?? "",
      programId: programId || undefined,
      needsAssignment: needs === "true" || needs === "1",
      // The course picker asks who may teach a placement, which is a different
      // question from the faculty roster the dashboard reviews.
      assignable: assignable === "true" || assignable === "1",
      sort,
      // The faculty stats branch narrows counts to the viewer's program scope.
      actor: req.user,
    });
    // The teaching branch still returns a plain array (unpaginated stats).
    res.json(Array.isArray(result) ? { users: result } : result);
  } catch (err) {
    next(err);
  }
}

async function updateUserRole(req, res, next) {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (role === ROLES.ADMIN && req.user.role !== ROLES.ADMIN) {
      return res.status(403).json({ error: "Forbidden: cannot assign admin role" });
    }
    const user = await usersService.updateUserRole(id, role, {
      actorId: req.user.id,
      actorRole: req.user.role,
    });
    recordAudit({
      actorId: req.user.id,
      action: AUDIT_ACTIONS.USER_ROLE_CHANGED,
      entityType: "user",
      entityId: id,
      metadata: { newRole: role, targetEmail: user?.email },
      ip: req.ip,
    });
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

async function updateUserProgram(req, res, next) {
  try {
    const { id } = req.params;
    const { programId = null } = req.body;
    const user = await usersService.updateUserProgram(id, programId, {
      actorId: req.user.id,
    });
    recordAudit({
      actorId: req.user.id,
      action: AUDIT_ACTIONS.USER_PROGRAM_ASSIGNED,
      entityType: "user",
      entityId: id,
      metadata: { programId, targetEmail: user?.email },
      ip: req.ip,
    });
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

async function updateUserSiasCode(req, res, next) {
  try {
    const { id } = req.params;
    const { code = null } = req.body || {};
    const user = await usersService.updateUserSiasCode(id, code, {
      actorId: req.user.id,
    });
    recordAudit({
      actorId: req.user.id,
      action: AUDIT_ACTIONS.USER_SIAS_CODE_CHANGED,
      entityType: "user",
      entityId: id,
      metadata: { siasInstructorCode: user.siasInstructorCode, targetEmail: user.email },
      ip: req.ip,
    });
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

async function getMyProfile(req, res, next) {
  try {
    const user = await usersService.getMyProfile(req.user.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

async function updateMyProfile(req, res, next) {
  try {
    const { title, credentials } = req.body ?? {};
    const user = await usersService.updateMyProfile(req.user.id, {
      title,
      credentials,
    });
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  getMyProfile,
  updateMyProfile,
  updateUserRole,
  updateUserProgram,
  updateUserSiasCode,
};
