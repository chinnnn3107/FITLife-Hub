'use strict';
const { z } = require('zod');

// The email is the login name (ACC-01). It is compared in lower case without spaces.
const email = z.string().trim().toLowerCase().max(100).pipe(z.email());

const loginBody = z.object({
  email,
  password: z.string().min(1).max(128),
});

// Password rules (API Contract 3.1): at least 8 characters with one letter and one digit.
// At most 72 characters, because bcrypt ignores everything after 72 bytes.
const newPassword = z
  .string()
  .min(8, 'The password must have at least 8 characters.')
  .max(72, 'The password must have at most 72 characters.')
  .regex(/[A-Za-z]/, 'The password must contain a letter.')
  .regex(/[0-9]/, 'The password must contain a digit.');

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword,
});

const forgotPasswordBody = z.object({ email });

const resetPasswordBody = z.object({
  resetToken: z.string().min(1).max(2000),
  newPassword,
});

// PATCH /accounts/{accountId}/status (UC 2.5, UC 2.25): lock (DISABLED) or unlock (ACTIVE) an account.
const accountParams = z.object({
  accountId: z.coerce.number().int().positive(),
});

const accountStatusBody = z.object({
  status: z.enum(['ACTIVE', 'DISABLED']),
});

module.exports = {
  email,
  newPassword,
  loginBody,
  changePasswordBody,
  forgotPasswordBody,
  resetPasswordBody,
  accountParams,
  accountStatusBody,
};
