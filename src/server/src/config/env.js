'use strict';
process.env.TZ = process.env.TZ || 'Asia/Ho_Chi_Minh'; // API Contract: all times are UTC+7
require('dotenv').config({ quiet: true });
const { z } = require('zod');

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z.string().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DB_SERVER: z.string().min(1),
  DB_INSTANCE: z.string().default(''),
  DB_PORT: z.coerce.number().int().positive().default(1433),
  DB_NAME: z.string().min(1).default('FITLifeDB'),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_ENCRYPT: bool.default(true),
  DB_TRUST_SERVER_CERT: bool.default(true),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  DB_POOL_MIN: z.coerce.number().int().min(0).default(0),

  JWT_SECRET: z.string().default(''),
  JWT_EXPIRES_IN: z.string().default('1h'),

  // Background jobs (auto check-out, loyalty year). Only ONE API instance may run them (SAD Table 2).
  SCHEDULER_ENABLED: bool.default(true),
  // DEV ONLY: accept the X-Dev-User header instead of a JWT until the S3-15 AuthMiddleware is merged.
  DEV_AUTH: bool.default(false),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
  console.error(`Invalid environment configuration (check .env, see .env.example):\n${lines.join('\n')}`);
  process.exit(1);
}

const e = parsed.data;
if (e.DEV_AUTH && e.NODE_ENV === 'production') {
  console.error('Invalid environment configuration: DEV_AUTH=true is not allowed in production.');
  process.exit(1);
}
module.exports = Object.freeze({
  nodeEnv: e.NODE_ENV,
  isProd: e.NODE_ENV === 'production',
  port: e.PORT,
  corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  logLevel: e.LOG_LEVEL,
  db: {
    server: e.DB_SERVER,
    instanceName: e.DB_INSTANCE || undefined,
    port: e.DB_INSTANCE ? undefined : e.DB_PORT,
    database: e.DB_NAME,
    user: e.DB_USER,
    password: e.DB_PASSWORD,
    encrypt: e.DB_ENCRYPT,
    trustServerCertificate: e.DB_TRUST_SERVER_CERT,
    poolMax: e.DB_POOL_MAX,
    poolMin: e.DB_POOL_MIN,
  },
  jwt: { secret: e.JWT_SECRET, expiresIn: e.JWT_EXPIRES_IN },
  schedulerEnabled: e.SCHEDULER_ENABLED,
  devAuth: e.DEV_AUTH,
});
