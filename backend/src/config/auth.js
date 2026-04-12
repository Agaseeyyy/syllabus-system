const { betterAuth } = require('better-auth');
const { jwt } = require('better-auth/plugins');
const { prismaAdapter } = require('better-auth/adapters/prisma');
const { prisma } = require('./db.js');

const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  basePath: '/api/auth',
  trustedOrigins: [process.env.BETTER_AUTH_URL],
  database: prismaAdapter(prisma, {
    provider: 'sqlite',
  }),
  emailAndPassword: {
    enabled: true,
  },
  // plugins: [jwt()],
});

module.exports = auth;
