'use strict';
const { z } = require('zod');

// The email is the login name (ACC-01). It is compared in lower case without spaces.
const email = z.string().trim().toLowerCase().max(100).pipe(z.email());

const loginBody = z.object({
  email,
  password: z.string().min(1).max(128),
});

module.exports = { email, loginBody };
