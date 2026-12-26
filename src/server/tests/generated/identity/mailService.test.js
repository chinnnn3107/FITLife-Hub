"use strict";
const { assert, useFakes, restoreFakes } = require("../../helpers");
const { describe, it, afterEach } = require("node:test");
const nodemailer = require("nodemailer");
const realEnv = require("../../../src/config/env");
const logger = require("../../../src/shared/logger");

const envPath = require.resolve("../../../src/config/env");
const servicePath = require.resolve("../../../src/modules/identity/mailService");
// The testing agent finds the tests of a component by a plain require of it; the tests reload a fresh copy below.
require("../../../src/modules/identity/mailService");

const FROM = "FITLife <no-reply@fitlife.local>";
const T0 = 1000000; // fixed clock value, never today's date

/**
 * Loads a fresh copy of mailService with a fake env and a fake Nodemailer transport.
 * The transporter is built when the module loads, so every test reloads the module.
 */
function loadService(options = {}) {
  const calls = { created: [], verify: 0, sendMail: [], warn: [], error: [] };
  const transport = {
    verify: async () => {
      calls.verify += 1;
      if (options.verify) return options.verify();
      return true;
    },
    sendMail: async (mail) => {
      calls.sendMail.push(mail);
      if (options.sendMail) return options.sendMail(mail);
      return { messageId: "fake-id" };
    },
  };
  useFakes(nodemailer, {
    createTransport: (config) => {
      calls.created.push(config);
      return transport;
    },
  });
  useFakes(logger, {
    warn: (...args) => {
      calls.warn.push(args);
    },
    error: (...args) => {
      calls.error.push(args);
    },
  });

  const fakeEnv = {
    ...realEnv,
    isProd: Boolean(options.isProd),
    jwt: { ...realEnv.jwt, resetExpiresIn: "30m" },
    smtp: {
      host: "",
      port: 587,
      secure: false,
      user: "",
      password: "",
      from: FROM,
      ...(options.smtp || {}),
    },
  };

  require.cache[envPath].exports = fakeEnv;
  delete require.cache[servicePath];
  let service;
  try {
    service = require(servicePath);
  } finally {
    require.cache[envPath].exports = realEnv;
  }
  return { service, calls };
}

function useClock() {
  const clock = { now: T0 };
  useFakes(Date, { now: () => clock.now });
  return clock;
}

const SMTP = { host: "smtp.test.local", user: "mailer", password: "secret" };

afterEach(() => {
  restoreFakes();
  delete require.cache[servicePath];
  require.cache[envPath].exports = realEnv;
});

describe("mailService transporter set-up", () => {
  it("UC 2.3: does not create a transporter when SMTP_HOST is empty", () => {
    const { calls } = loadService();
    assert.equal(calls.created.length, 0);
  });

  it("UC 2.3: creates the transporter with host, port, secure and auth when SMTP_USER is set", () => {
    const { calls } = loadService({ smtp: { ...SMTP, port: 465, secure: true } });
    assert.equal(calls.created.length, 1);
    assert.deepEqual(calls.created[0], {
      host: "smtp.test.local",
      port: 465,
      secure: true,
      auth: { user: "mailer", pass: "secret" },
    });
  });

  it("UC 2.3: creates the transporter without auth when SMTP_USER is empty", () => {
    const { calls } = loadService({ smtp: { host: "smtp.test.local" } });
    assert.equal(calls.created.length, 1);
    assert.deepEqual(calls.created[0], {
      host: "smtp.test.local",
      port: 587,
      secure: false, // STARTTLS on port 587
      auth: undefined,
    });
  });
});

describe("isAvailable", () => {
  it("UC 2.3: returns true without SMTP_HOST outside production because the link goes to the log", async () => {
    const { service, calls } = loadService({ isProd: false });
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 0);
  });

  it("UC 2.3: returns false without SMTP_HOST in production (UC 2.3, mail server unavailable)", async () => {
    const { service, calls } = loadService({ isProd: true });
    assert.equal(await service.isAvailable(), false);
    assert.equal(calls.verify, 0);
  });

  it("UC 2.3: returns true when the SMTP server answers verify", async () => {
    useClock();
    const { service, calls } = loadService({ smtp: SMTP });
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 1);
    assert.equal(calls.error.length, 0);
  });

  it("UC 2.3: returns false and logs an error when verify fails", async () => {
    useClock();
    const failure = new Error("connection refused");
    const { service, calls } = loadService({
      smtp: SMTP,
      verify: async () => {
        throw failure;
      },
    });
    assert.equal(await service.isAvailable(), false);
    assert.equal(calls.verify, 1);
    assert.equal(calls.error.length, 1);
    assert.deepEqual(calls.error[0][0], { err: failure });
    assert.equal(calls.error[0][1], "SMTP server unavailable");
  });

  it("UC 2.3: still checks the SMTP server in production when SMTP_HOST is set", async () => {
    useClock();
    const { service, calls } = loadService({ isProd: true, smtp: SMTP });
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 1);
  });

  it("UC 2.3: remembers a successful check for less than one minute", async () => {
    const clock = useClock();
    const { service, calls } = loadService({ smtp: SMTP });
    assert.equal(await service.isAvailable(), true);
    clock.now = T0 + 59999;
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 1);
  });

  it("UC 2.3: checks the SMTP server again after one minute", async () => {
    const clock = useClock();
    const { service, calls } = loadService({ smtp: SMTP });
    await service.isAvailable();
    clock.now = T0 + 60000;
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 2);
  });

  it("UC 2.3: remembers a failed check for one minute and then recovers", async () => {
    const clock = useClock();
    let down = true;
    const { service, calls } = loadService({
      smtp: SMTP,
      verify: async () => {
        if (down) throw new Error("down");
        return true;
      },
    });
    assert.equal(await service.isAvailable(), false);
    down = false;
    clock.now = T0 + 30000;
    assert.equal(await service.isAvailable(), false);
    assert.equal(calls.verify, 1);
    clock.now = T0 + 30000 + 60000;
    assert.equal(await service.isAvailable(), true);
    assert.equal(calls.verify, 2);
  });
});

describe("sendPasswordReset", () => {
  const email = {
    to: "an@example.com",
    fullName: "Nguyen Van An",
    link: "http://localhost:5500/reset-password?token=abc123",
  };

  it("UC 2.3: sends the English email when lang is en", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    const result = await service.sendPasswordReset({ ...email, lang: "en" });
    assert.equal(result, undefined);
    assert.equal(calls.sendMail.length, 1);
    const mail = calls.sendMail[0];
    assert.equal(mail.from, FROM);
    assert.equal(mail.to, "an@example.com");
    assert.equal(mail.subject, "FITLife - Reset your password");
    assert.ok(mail.text.startsWith("Hello Nguyen Van An,"));
    assert.ok(mail.text.includes("(valid for 30m)"));
    assert.ok(mail.text.includes(email.link));
    assert.ok(mail.text.includes("Your password has not changed."));
  });

  it("UC 2.3: sends the Vietnamese email when lang is vi", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    await service.sendPasswordReset({ ...email, lang: "vi" });
    const mail = calls.sendMail[0];
    assert.equal(mail.subject, "FITLife - Đặt lại mật khẩu");
    assert.ok(mail.text.startsWith("Xin chào Nguyen Van An,"));
    assert.ok(mail.text.includes("(hiệu lực trong 30m)"));
    assert.ok(mail.text.includes(email.link));
  });

  it("UC 2.3: falls back to Vietnamese when lang is missing", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    await service.sendPasswordReset({ ...email });
    assert.equal(calls.sendMail[0].subject, "FITLife - Đặt lại mật khẩu");
  });

  it("UC 2.3: sends plain text only, never HTML", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    await service.sendPasswordReset({ ...email, fullName: "<b>An</b>", lang: "en" });
    const mail = calls.sendMail[0];
    assert.equal("html" in mail, false);
    assert.deepEqual(Object.keys(mail).sort(), ["from", "subject", "text", "to"]);
  });

  it("UC 2.3: writes the link to the log and sends nothing without SMTP_HOST", async () => {
    const { service, calls } = loadService();
    const result = await service.sendPasswordReset({ ...email, lang: "en" });
    assert.equal(result, undefined);
    assert.equal(calls.sendMail.length, 0);
    assert.equal(calls.warn.length, 1);
    assert.deepEqual(calls.warn[0][0], { to: "an@example.com", link: email.link });
    assert.equal(
      calls.warn[0][1],
      "SMTP_HOST is empty: password reset link (development only, nothing was sent)",
    );
  });

  it("UC 2.3: passes on the error when the SMTP server rejects the email", async () => {
    const failure = new Error("550 mailbox unavailable");
    const { service } = loadService({
      smtp: SMTP,
      sendMail: async () => {
        throw failure;
      },
    });
    await assert.rejects(service.sendPasswordReset({ ...email, lang: "en" }), failure);
  });
});

describe("sendFreedSlot", () => {
  const slot = {
    to: "binh@example.com",
    fullName: "Tran Binh",
    date: "2026-11-20",
    startTime: "18:00",
    endTime: "19:00",
    trainerName: "Le Cuong",
    branchName: "FITLife Quan 1",
  };

  it("UC 2.48: sends the bilingual freed PT slot email", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    const result = await service.sendFreedSlot(slot);
    assert.equal(result, undefined);
    assert.equal(calls.sendMail.length, 1);
    const mail = calls.sendMail[0];
    assert.equal(mail.from, FROM);
    assert.equal(mail.to, "binh@example.com");
    assert.equal(mail.subject, "FITLife - PT slot available / Có PT trống");
    assert.equal("html" in mail, false);
    assert.ok(mail.text.startsWith("Xin chào Tran Binh,"));
    assert.ok(mail.text.includes("PT Le Cuong đã trống vào 2026-11-20 18:00 - 19:00 tại chi nhánh FITLife Quan 1"));
    assert.ok(mail.text.includes("Hello Tran Binh,"));
    assert.ok(mail.text.includes("Trainer Le Cuong is now free on 2026-11-20 18:00 - 19:00 at FITLife Quan 1"));
  });

  it("UC 2.48: only informs the member and does not claim a booking (REQ-05)", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    await service.sendFreedSlot(slot);
    assert.ok(calls.sendMail[0].text.includes("the first member to book gets the slot"));
  });

  it("UC 2.48: logs the slot and sends nothing without SMTP_HOST", async () => {
    const { service, calls } = loadService();
    await service.sendFreedSlot(slot);
    assert.equal(calls.sendMail.length, 0);
    assert.equal(calls.warn.length, 1);
    assert.deepEqual(calls.warn[0][0], {
      to: "binh@example.com",
      when: "2026-11-20 18:00 - 19:00",
      trainer: "Le Cuong",
      branch: "FITLife Quan 1",
    });
    assert.equal(
      calls.warn[0][1],
      "SMTP_HOST is empty: freed PT slot email (development only, nothing was sent)",
    );
  });

  it("UC 2.48: passes on the error when sending the freed slot email fails", async () => {
    const failure = new Error("timeout");
    const { service } = loadService({
      smtp: SMTP,
      sendMail: async () => {
        throw failure;
      },
    });
    await assert.rejects(service.sendFreedSlot(slot), failure);
  });
});

describe("sendGroupSessionCancelled", () => {
  const info = {
    to: "chi@example.com",
    fullName: "Pham Chi",
    className: "Yoga",
    date: "2026-11-21",
    startTime: "07:00",
    endTime: "08:00",
  };

  it("UC 2.10: sends the bilingual group session cancellation email", async () => {
    const { service, calls } = loadService({ smtp: SMTP });
    const result = await service.sendGroupSessionCancelled(info);
    assert.equal(result, undefined);
    assert.equal(calls.sendMail.length, 1);
    const mail = calls.sendMail[0];
    assert.equal(mail.from, FROM);
    assert.equal(mail.to, "chi@example.com");
    assert.equal(mail.subject, "FITLife - Group session cancelled / Buổi tập nhóm bị hủy");
    assert.equal("html" in mail, false);
    assert.ok(mail.text.startsWith("Xin chào Pham Chi,"));
    assert.ok(mail.text.includes("Buổi Yoga vào 2026-11-21 07:00 - 08:00 mà bạn đã đăng ký đã bị hủy."));
    assert.ok(mail.text.includes("Hello Pham Chi,"));
    assert.ok(mail.text.includes("The Yoga session on 2026-11-21 07:00 - 08:00 that you registered for has been cancelled."));
  });

  it("UC 2.10: logs the cancellation and sends nothing without SMTP_HOST", async () => {
    const { service, calls } = loadService();
    await service.sendGroupSessionCancelled(info);
    assert.equal(calls.sendMail.length, 0);
    assert.equal(calls.warn.length, 1);
    assert.deepEqual(calls.warn[0][0], {
      to: "chi@example.com",
      when: "2026-11-21 07:00 - 08:00",
    });
    assert.equal(
      calls.warn[0][1],
      "SMTP_HOST is empty: group session cancellation email (development only, nothing was sent)",
    );
  });

  it("UC 2.10: passes on the error when sending the cancellation email fails", async () => {
    const failure = new Error("421 service not available");
    const { service } = loadService({
      smtp: SMTP,
      sendMail: async () => {
        throw failure;
      },
    });
    await assert.rejects(service.sendGroupSessionCancelled(info), failure);
  });
});
