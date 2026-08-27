const { ROLES } = require("../constants/roles");

module.exports = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }

    // Admins are superusers and have full access to all endpoints
    if (req.user.role === ROLES.ADMIN || req.user.role === "ADMIN") {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }

    next();
  };
};