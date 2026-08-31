let authInstance = null;
let authHandler = null;

async function betterAuthMiddleware(req, res, next) {
  try {
    if (!authHandler) {
      const authModule = await import("../lib/auth.mjs");
      const { toNodeHandler } = await import("better-auth/node");

      authInstance = authModule.auth;
      authHandler = toNodeHandler(authInstance);
    }

    return await authHandler(req, res);
  } catch (error) {
    console.error("Better Auth Wrapper Error:", error);
    next(error);
  }
}

const getAuth = async () => {
  if (!authInstance) {
    const authModule = await import("../lib/auth.mjs");
    authInstance = authModule.auth;
  }
  return authInstance;
};

const { prisma } = require("../lib/db");

const PUBLIC_PATHS = [
  "/api/v1/book-lookup/healthz",
  "/v1/book-lookup/healthz",
  "/api/v1/syllabus/public",
  "/v1/syllabus/public",
];

async function isAuthenticated(req, res, next) {
  try {
    if (PUBLIC_PATHS.some((p) => req.path.startsWith(p))) {
      return next();
    }

    const auth = await getAuth();
    const { fromNodeHeaders } = await import("better-auth/node");
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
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
