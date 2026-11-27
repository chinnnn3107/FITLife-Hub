"use strict";
const nodemailer = require("nodemailer");
const env = require("../../config/env");
const logger = require("../../shared/logger");

/**
 * MailService (SAD 4.8, Table 5): sends password reset emails through SMTP with Nodemailer.
 * Without SMTP_HOST (development) nothing is sent: the link is written to the server log.
 */
let transporter = null;
if (env.smtp.host) {
  let auth;
  if (env.smtp.user) auth = { user: env.smtp.user, pass: env.smtp.password };

  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure, // false = STARTTLS on port 587
    auth: auth,
  });
}

// The SMTP check is remembered for one minute so that every request does not open a connection.
let lastCheck = { at: 0, ok: false };

/** true when emails can be sent (UC 2.3, alternative flow 4: mail server unavailable). */
async function isAvailable() {
  if (!transporter) return !env.isProd; // writing the link to the log is for development only

  if (Date.now() - lastCheck.at < 60 * 1000) return lastCheck.ok;

  try {
    await transporter.verify();
    lastCheck = { at: Date.now(), ok: true };
  } catch (err) {
    logger.error({ err }, "SMTP server unavailable");
    lastCheck = { at: Date.now(), ok: false };
  }
  return lastCheck.ok;
}

// The text of the email in each language.
function resetEmailText(lang, name, link, validFor) {
  if (lang === "en") {
    return {
      subject: "FITLife - Reset your password",
      body:
        "Hello " +
        name +
        ",\n\nYou asked to reset your FITLife password. Open this link to set a new password " +
        "(valid for " +
        validFor +
        "):\n\n" +
        link +
        "\n\nIf you did not ask for this, ignore this email. Your password has not changed.\n\nFITLife",
    };
  }
  return {
    subject: "FITLife - Đặt lại mật khẩu",
    body:
      "Xin chào " +
      name +
      ",\n\nBạn vừa yêu cầu đặt lại mật khẩu FITLife. Mở liên kết sau để đặt mật khẩu mới " +
      "(hiệu lực trong " +
      validFor +
      "):\n\n" +
      link +
      "\n\nNếu bạn không yêu cầu, hãy bỏ qua email này. Mật khẩu của bạn không thay đổi.\n\nFITLife",
  };
}

// Sends the reset link. Plain text only, so no value can put HTML into the email.
// email: { to, fullName, link, lang }
async function sendPasswordReset(email) {
  const to = email.to;
  const link = email.link;
  const text = resetEmailText(
    email.lang,
    email.fullName,
    link,
    env.jwt.resetExpiresIn,
  );
  if (!transporter) {
    logger.warn(
      { to, link },
      "SMTP_HOST is empty: password reset link (development only, nothing was sent)",
    );
    return;
  }
  await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject: text.subject,
    text: text.body,
  });
}

// UC 2.48 (REQ-05): a PT slot that the member asked for has become free. Nothing is booked automatically.
// slot: { to, fullName, date, startTime, endTime, trainerName, branchName }
async function sendFreedSlot(slot) {
  const when = slot.date + " " + slot.startTime + " - " + slot.endTime;
  const body =
    "Xin chào " +
    slot.fullName +
    ",\n\nPT " +
    slot.trainerName +
    " đã trống vào " +
    when +
    " tại chi nhánh " +
    slot.branchName +
    ", khung giờ bạn đã yêu cầu. " +
    "Hãy vào FITLife để đặt lịch; người đặt trước sẽ giữ được chỗ.\n\n" +
    "Hello " +
    slot.fullName +
    ",\n\nTrainer " +
    slot.trainerName +
    " is now free on " +
    when +
    " at " +
    slot.branchName +
    ", the time you asked for. " +
    "Open FITLife to book it; the first member to book gets the slot.\n\nFITLife";
  if (!transporter) {
    logger.warn(
      { to: slot.to, when: when, trainer: slot.trainerName, branch: slot.branchName },
      "SMTP_HOST is empty: freed PT slot email (development only, nothing was sent)",
    );
    return;
  }
  await transporter.sendMail({
    from: env.smtp.from,
    to: slot.to,
    subject: "FITLife - PT slot available / Có PT trống",
    text: body,
  });
}

// UC 2.10 (GRP-06): a group session the member registered for was cancelled by the branch.
// info: { to, fullName, className, date, startTime, endTime }
async function sendGroupSessionCancelled(info) {
  const when = info.date + " " + info.startTime + " - " + info.endTime;
  const body =
    "Xin chào " +
    info.fullName +
    ",\n\nBuổi " +
    info.className +
    " vào " +
    when +
    " mà bạn đã đăng ký đã bị hủy. " +
    "Bạn có thể đăng ký buổi khác trên FITLife.\n\n" +
    "Hello " +
    info.fullName +
    ",\n\nThe " +
    info.className +
    " session on " +
    when +
    " that you registered for has been cancelled. " +
    "You can register for another session on FITLife.\n\nFITLife";
  if (!transporter) {
    logger.warn(
      { to: info.to, when: when },
      "SMTP_HOST is empty: group session cancellation email (development only, nothing was sent)",
    );
    return;
  }
  await transporter.sendMail({
    from: env.smtp.from,
    to: info.to,
    subject: "FITLife - Group session cancelled / Buổi tập nhóm bị hủy",
    text: body,
  });
}

module.exports = {
  isAvailable,
  sendPasswordReset,
  sendFreedSlot,
  sendGroupSessionCancelled,
};
