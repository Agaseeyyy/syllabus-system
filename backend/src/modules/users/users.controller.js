const usersService = require("./users.service");
const { ROLES } = require("../../shared/constants/roles");

async function listUsers(req, res, next) {
  try {
    const { role } = req.query;
    const users = await usersService.listUsers(role);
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
    const user = await usersService.updateUserRole(id, role);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}

module.exports = { listUsers, updateUserRole };