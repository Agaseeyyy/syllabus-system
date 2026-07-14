const usersService = require("./users.service");

async function listUsers(req, res, next) {
  try {
    const { role } = req.query;
    const users = await usersService.listUsers(role);
    res.json({ users });
  } catch (err) {
    next(err);
  }
}

module.exports = { listUsers };