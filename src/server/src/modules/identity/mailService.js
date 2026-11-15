'use strict';
const nodemailer = require('nodemailer');
const env = require('../../config/env');
const logger = require('../../shared/logger');

/**
 * MailService (SAD 4.8, Table 5): sends password reset emails through SMTP with Nodemailer.
 * Without SMTP_HOST (development) nothing is sent: the link is written to the server log.
 */
const transporter = env.smtp.host
  ? nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure, // false = STARTTLS on port 587
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
    })
  : null;

// The SMTP check is remembered for one minute so that every request does not open a connection.
let lastCheck = { at: 0, ok: false };

/** true when emails can be sent (UC 2.3, alternative flow 4: mail server unavailable). */
async function isAvailable() {
  if (!transporter) return !env.isProd; // the log fallback is for development only
  if (Date.now() - lastCheck.at < 60 * 1000) return lastCheck.ok;
  try {
    await transporter.verify();
    lastCheck = { at: Date.now(), ok: true };
  } catch (err) {
    logger.error({ err }, 'SMTP server unavailable');
    lastCheck = { at: Date.now(), ok: false };
  }
  return lastCheck.ok;
}

const TEXT = {
  vi: {
    subject: 'FITLife - Đặt lại mật khẩu',
    body: (name, link, minutes) =>
      `Xin chào ${name},\n\nBạn vừa yêu cầu đặt lại mật khẩu FITLife. Mở liên kết sau để đặt mật khẩu mới ` +
      `(hiệu lực trong ${minutes}):\n\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này. Mật khẩu của bạn không thay đổi.\n\nFITLife`,
  },
  en: {
    subject: 'FITLife - Reset your password',
    body: (name, link, minutes) =>
      `Hello ${name},\n\nYou asked to reset your FITLife password. Open this link to set a new password ` +
      `(valid for ${minutes}):\n\n${link}\n\nIf you did not ask for this, ignore this email. Your password has not changed.\n\nFITLife`,
  },
};

/** Sends the reset link. Plain text only, so no value can inject HTML into the email. */
async function sendPasswordReset({ to, fullName, link, lang }) {
  const t = TEXT[lang] || TEXT.vi;
  if (!transporter) {
    logger.warn({ to, link }, 'SMTP_HOST is empty: password reset link (development only, nothing was sent)');
    return;
  }
  await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject: t.subject,
    text: t.body(fullName, link, env.jwt.resetExpiresIn),
  });
}

module.exports = { isAvailable, sendPasswordReset };
