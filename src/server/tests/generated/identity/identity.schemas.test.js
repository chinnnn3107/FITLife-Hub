'use strict';
const { describe, it } = require('node:test');
const { assert } = require('../../helpers');

const {
  email,
  newPassword,
  loginBody,
  changePasswordBody,
  forgotPasswordBody,
  resetPasswordBody,
  accountParams,
  accountStatusBody,
} = require('../../../src/modules/identity/identity.schemas');

// The schemas are pure zod objects with no database, mail or AI dependency, so no fakes are needed.

/** Returns the error messages of a failed safeParse. */
function messages(result) {
  assert.equal(result.success, false);
  return result.error.issues.map((issue) => issue.message);
}

/** Returns the paths of the failed fields of a failed safeParse. */
function failedPaths(result) {
  assert.equal(result.success, false);
  return result.error.issues.map((issue) => issue.path.join('.'));
}

/** Builds a valid email of exactly n characters. */
function emailOfLength(n) {
  const domain = '@example.com';
  return 'a'.repeat(n - domain.length) + domain;
}

describe('email', () => {
  it('UC 2.2: accepts a valid email address', () => {
    assert.equal(email.parse('member@example.com'), 'member@example.com');
  });

  it('UC 2.2: trims spaces and converts the email to lower case (ACC-01)', () => {
    assert.equal(email.parse('  Member@Example.COM  '), 'member@example.com');
  });

  it('UC 2.2: rejects a string that is not an email', () => {
    assert.equal(email.safeParse('not-an-email').success, false);
  });

  it('UC 2.2: rejects an empty string', () => {
    assert.equal(email.safeParse('').success, false);
  });

  it('UC 2.2: rejects a string that is only spaces', () => {
    assert.equal(email.safeParse('   ').success, false);
  });

  it('UC 2.2: accepts an email of exactly 100 characters', () => {
    const value = emailOfLength(100);
    assert.equal(value.length, 100);
    assert.equal(email.parse(value), value);
  });

  it('UC 2.2: rejects an email longer than 100 characters', () => {
    const value = emailOfLength(101);
    assert.equal(value.length, 101);
    assert.equal(email.safeParse(value).success, false);
  });

  it('UC 2.2: checks the length of the email after the spaces are trimmed', () => {
    const value = emailOfLength(100);
    assert.equal(email.parse(`   ${value}   `), value);
  });

  it('UC 2.2: rejects a value that is not a string', () => {
    assert.equal(email.safeParse(123).success, false);
    assert.equal(email.safeParse(undefined).success, false);
    assert.equal(email.safeParse(null).success, false);
  });
});

describe('newPassword', () => {
  it('UC 2.3, 2.4: accepts a password with a letter and a digit and at least 8 characters', () => {
    assert.equal(newPassword.parse('abcdefg1'), 'abcdefg1');
  });

  it('UC 2.3, 2.4: rejects a password shorter than 8 characters', () => {
    const result = newPassword.safeParse('abc1234');
    assert.ok(messages(result).includes('The password must have at least 8 characters.'));
  });

  it('UC 2.3, 2.4: accepts a password of exactly 72 characters', () => {
    const value = 'a1'.repeat(36);
    assert.equal(value.length, 72);
    assert.equal(newPassword.parse(value), value);
  });

  it('UC 2.3, 2.4: rejects a password longer than 72 characters because bcrypt ignores the rest', () => {
    const value = 'a1'.repeat(36) + 'x';
    assert.equal(value.length, 73);
    const result = newPassword.safeParse(value);
    assert.ok(messages(result).includes('The password must have at most 72 characters.'));
  });

  it('UC 2.3, 2.4: rejects a password without a letter', () => {
    const result = newPassword.safeParse('12345678');
    assert.deepEqual(messages(result), ['The password must contain a letter.']);
  });

  it('UC 2.3, 2.4: rejects a password without a digit', () => {
    const result = newPassword.safeParse('abcdefgh');
    assert.deepEqual(messages(result), ['The password must contain a digit.']);
  });

  it('UC 2.3, 2.4: accepts upper-case letters as the required letter', () => {
    assert.equal(newPassword.parse('ABCDEFG1'), 'ABCDEFG1');
  });

  it('UC 2.3, 2.4: does not count a non-Latin letter as the required letter', () => {
    const result = newPassword.safeParse('ééééééé1');
    assert.deepEqual(messages(result), ['The password must contain a letter.']);
  });

  it('UC 2.3, 2.4: reports every broken rule of a short password with no digit', () => {
    const result = newPassword.safeParse('abc');
    const found = messages(result);
    assert.ok(found.includes('The password must have at least 8 characters.'));
    assert.ok(found.includes('The password must contain a digit.'));
  });

  it('UC 2.3, 2.4: rejects a value that is not a string', () => {
    assert.equal(newPassword.safeParse(12345678).success, false);
  });
});

describe('loginBody', () => {
  it('UC 2.2: accepts an email and a password and normalises the email', () => {
    assert.deepEqual(loginBody.parse({ email: ' Staff@Gym.VN ', password: 'x' }), {
      email: 'staff@gym.vn',
      password: 'x',
    });
  });

  it('UC 2.2: does not apply the new-password rules to the login password', () => {
    assert.equal(loginBody.safeParse({ email: 'a@b.co', password: 'short' }).success, true);
  });

  it('UC 2.2: rejects an empty password', () => {
    const result = loginBody.safeParse({ email: 'a@b.co', password: '' });
    assert.deepEqual(failedPaths(result), ['password']);
  });

  it('UC 2.2: accepts a password of exactly 128 characters', () => {
    assert.equal(loginBody.safeParse({ email: 'a@b.co', password: 'p'.repeat(128) }).success, true);
  });

  it('UC 2.2: rejects a password longer than 128 characters', () => {
    const result = loginBody.safeParse({ email: 'a@b.co', password: 'p'.repeat(129) });
    assert.deepEqual(failedPaths(result), ['password']);
  });

  it('UC 2.2: rejects an invalid email', () => {
    const result = loginBody.safeParse({ email: 'nope', password: 'x' });
    assert.deepEqual(failedPaths(result), ['email']);
  });

  it('UC 2.2: rejects a body without fields', () => {
    const paths = failedPaths(loginBody.safeParse({}));
    assert.ok(paths.includes('email'));
    assert.ok(paths.includes('password'));
  });

  it('UC 2.2: drops unknown fields', () => {
    const parsed = loginBody.parse({ email: 'a@b.co', password: 'x', role: 'ADMIN' });
    assert.deepEqual(parsed, { email: 'a@b.co', password: 'x' });
  });
});

describe('changePasswordBody', () => {
  it('UC 2.4: accepts the current password and a valid new password', () => {
    assert.deepEqual(changePasswordBody.parse({ currentPassword: 'old', newPassword: 'newPass1' }), {
      currentPassword: 'old',
      newPassword: 'newPass1',
    });
  });

  it('UC 2.4: rejects an empty current password', () => {
    const result = changePasswordBody.safeParse({ currentPassword: '', newPassword: 'newPass1' });
    assert.deepEqual(failedPaths(result), ['currentPassword']);
  });

  it('UC 2.4: rejects a current password longer than 128 characters', () => {
    const result = changePasswordBody.safeParse({ currentPassword: 'p'.repeat(129), newPassword: 'newPass1' });
    assert.deepEqual(failedPaths(result), ['currentPassword']);
  });

  it('UC 2.4: applies the password rules to the new password', () => {
    const result = changePasswordBody.safeParse({ currentPassword: 'old', newPassword: 'password' });
    assert.deepEqual(failedPaths(result), ['newPassword']);
    assert.deepEqual(messages(result), ['The password must contain a digit.']);
  });

  it('UC 2.4: rejects a body without the new password', () => {
    const result = changePasswordBody.safeParse({ currentPassword: 'old' });
    assert.deepEqual(failedPaths(result), ['newPassword']);
  });
});

describe('forgotPasswordBody', () => {
  it('UC 2.3: accepts an email and normalises it', () => {
    assert.deepEqual(forgotPasswordBody.parse({ email: ' Member@Example.com' }), {
      email: 'member@example.com',
    });
  });

  it('UC 2.3: rejects an invalid email', () => {
    const result = forgotPasswordBody.safeParse({ email: 'member@' });
    assert.deepEqual(failedPaths(result), ['email']);
  });

  it('UC 2.3: rejects a body without an email', () => {
    assert.deepEqual(failedPaths(forgotPasswordBody.safeParse({})), ['email']);
  });
});

describe('resetPasswordBody', () => {
  it('UC 2.3: accepts a reset token and a valid new password', () => {
    assert.deepEqual(resetPasswordBody.parse({ resetToken: 'tok', newPassword: 'newPass1' }), {
      resetToken: 'tok',
      newPassword: 'newPass1',
    });
  });

  it('UC 2.3: rejects an empty reset token', () => {
    const result = resetPasswordBody.safeParse({ resetToken: '', newPassword: 'newPass1' });
    assert.deepEqual(failedPaths(result), ['resetToken']);
  });

  it('UC 2.3: accepts a reset token of exactly 2000 characters', () => {
    const result = resetPasswordBody.safeParse({ resetToken: 't'.repeat(2000), newPassword: 'newPass1' });
    assert.equal(result.success, true);
  });

  it('UC 2.3: rejects a reset token longer than 2000 characters', () => {
    const result = resetPasswordBody.safeParse({ resetToken: 't'.repeat(2001), newPassword: 'newPass1' });
    assert.deepEqual(failedPaths(result), ['resetToken']);
  });

  it('UC 2.3: applies the password rules to the new password', () => {
    const result = resetPasswordBody.safeParse({ resetToken: 'tok', newPassword: 'short1' });
    assert.deepEqual(failedPaths(result), ['newPassword']);
    assert.deepEqual(messages(result), ['The password must have at least 8 characters.']);
  });
});

describe('accountParams', () => {
  it('UC 2.5, 2.25: converts the account id of the URL to a number', () => {
    assert.deepEqual(accountParams.parse({ accountId: '42' }), { accountId: 42 });
  });

  it('UC 2.5, 2.25: accepts a numeric account id', () => {
    assert.deepEqual(accountParams.parse({ accountId: 7 }), { accountId: 7 });
  });

  it('UC 2.5, 2.25: rejects an account id of zero', () => {
    assert.deepEqual(failedPaths(accountParams.safeParse({ accountId: '0' })), ['accountId']);
  });

  it('UC 2.5, 2.25: rejects a negative account id', () => {
    assert.deepEqual(failedPaths(accountParams.safeParse({ accountId: '-3' })), ['accountId']);
  });

  it('UC 2.5, 2.25: rejects an account id that is not an integer', () => {
    assert.deepEqual(failedPaths(accountParams.safeParse({ accountId: '1.5' })), ['accountId']);
  });

  it('UC 2.5, 2.25: rejects an account id that is not a number', () => {
    assert.deepEqual(failedPaths(accountParams.safeParse({ accountId: 'abc' })), ['accountId']);
  });

  it('UC 2.5, 2.25: rejects a missing account id', () => {
    assert.equal(accountParams.safeParse({}).success, false);
  });
});

describe('accountStatusBody', () => {
  it('UC 2.5, 2.25: accepts ACTIVE to unlock an account (UC 2.5, UC 2.25)', () => {
    assert.deepEqual(accountStatusBody.parse({ status: 'ACTIVE' }), { status: 'ACTIVE' });
  });

  it('UC 2.5, 2.25: accepts DISABLED to lock an account (UC 2.5, UC 2.25)', () => {
    assert.deepEqual(accountStatusBody.parse({ status: 'DISABLED' }), { status: 'DISABLED' });
  });

  it('UC 2.5, 2.25: rejects any other status', () => {
    assert.deepEqual(failedPaths(accountStatusBody.safeParse({ status: 'LOCKED' })), ['status']);
  });

  it('UC 2.5, 2.25: rejects a status in lower case', () => {
    assert.deepEqual(failedPaths(accountStatusBody.safeParse({ status: 'active' })), ['status']);
  });

  it('UC 2.5, 2.25: rejects a missing status', () => {
    assert.deepEqual(failedPaths(accountStatusBody.safeParse({})), ['status']);
  });
});
