const usersService = require("./users.service");
const { ROLES } = require("../../shared/constants/roles");
const { recordAudit, AUDIT_ACTIONS } = require("../admin");

async function listUsers(req, res, next) {
  try {
    const { role } = req.query;
    // Non-admin viewers must not see admin accounts.
    const isAdminViewer = req.user.role === ROLES.ADMIN;
    if (!isAdminViewer && role === ROLES.ADMIN) {
      return res.json({ users: [] });
    }
    const users = await usersService.listUsers(role, { includeAdmins: isAdminViewer });
    res.json({ users });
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

module.exports = { listUsers, updateUserRole, updateUserProgram };