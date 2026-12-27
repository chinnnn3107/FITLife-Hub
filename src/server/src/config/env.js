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

  // Secret used to sign login tokens (API Contract, Section 3.1). At least 32 characters.
  JWT_SECRET: z.string().min(32, 'must have at least 32 characters'),
  // Token life: 8 hours, one working shift (API Contract, Table 8)
  JWT_EXPIRES_IN: z.string().default('8h'),
  // Life of the password reset link (UC 2.3)
  RESET_TOKEN_EXPIRES_IN: z.string().default('30m'),
  // Web Client address, used to build the reset link sent by email
  CLIENT_URL: z.string().default('http://localhost:5500'),
  // bcrypt cost: 10 is the value of the seed hashes
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),

  // SMTP mail server for password reset emails (SAD Table 5). Empty SMTP_HOST in development:
  // the reset link is written to the server log instead of being sent.
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: bool.default(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().default('FITLife <no-reply@fitlife.local>'),

  // Background jobs (auto check-out, loyalty year). Only ONE API instance may run them (SAD Table 2).
  SCHEDULER_ENABLED: bool.default(true),
  // DEV ONLY: accept the X-Dev-User header when no Bearer token is sent (kept for local tests of other modules).
  DEV_AUTH: bool.default(false),

  // AI assistant (S5-07): the language model behind POST /ai/chat. 'none' or an empty key: every answer is FALLBACK.
  AI_PROVIDER: z.enum(['gemini', 'none']).default('gemini'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  // Time limit of one model call (guardrail document, Table 4); the whole request gets 2 seconds more.
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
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
  jwt: { secret: e.JWT_SECRET, expiresIn: e.JWT_EXPIRES_IN, resetExpiresIn: e.RESET_TOKEN_EXPIRES_IN },
  clientUrl: e.CLIENT_URL.replace(/\/+$/, ''),
  bcryptRounds: e.BCRYPT_ROUNDS,
  smtp: {
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure: e.SMTP_SECURE,
    user: e.SMTP_USER,
    password: e.SMTP_PASSWORD,
    from: e.MAIL_FROM,
  },
  schedulerEnabled: e.SCHEDULER_ENABLED,
  devAuth: e.DEV_AUTH,
  ai: { provider: e.AI_PROVIDER, apiKey: e.GEMINI_API_KEY, model: e.GEMINI_MODEL, timeoutMs: e.AI_TIMEOUT_MS },
});
