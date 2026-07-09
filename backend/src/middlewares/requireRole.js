/**
 * Middleware factory for role-based access control.
 * Returns a middleware that checks req.user.role is in the allowed roles list.
 * @param  {...string} allowedRoles
 * @returns {(req, res, next) => void}
 */
module.exports = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden: insufficient role" });
    }

    next();
  };
};