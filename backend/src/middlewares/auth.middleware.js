let authInstance = null;
let authHandler = null;

// middleware function to handle the /api/auth/* routes
async function betterAuthMiddleware(req, res, next) {
  try {
    if (!authHandler) {
      // Load both ESM modules only once when the first request hits
      const authModule = await import("../config/auth.mjs");
      const { toNodeHandler } = await import("better-auth/node");

      authInstance = authModule.auth;
      authHandler = toNodeHandler(authInstance);
    }

    // Let better-auth handle the request
    return await authHandler(req, res);
  } catch (error) {
    console.error("Better Auth Wrapper Error:", error);
    next(error);
  }
}

// helper function to get the raw auth object for your custom routes
const getAuth = async () => {
  if (!authInstance) {
    const authModule = await import("../config/auth.mjs");
    authInstance = authModule.auth;
  }
  return authInstance;
};

const { prisma } = require("../config/db");

async function isAuthenticated(req, res, next) {
  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({
      headers: req.headers,
    });

    if (!session || !session.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, name: true, role: true },
    });

    if (!dbUser) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    req.user = dbUser;
    next();
  } catch (error) {
    console.error("isAuthenticated Error:", error);
    next(error);
  }
}

module.exports = {
  betterAuthMiddleware,
  getAuth,
  isAuthenticated,
};
