'use strict';
const { describe, it, afterEach } = require('node:test');
const { assert, useFakes, restoreFakes } = require('../../helpers');

const bcrypt = require('bcryptjs');
const env = require('../../../src/config/env');
const passwordHasher = require('../../../src/modules/identity/passwordHasher');

// Low-cost fixture hash so the tests stay fast; verify reads the cost from the hash itself.
const FIXTURE_PASSWORD = 'Correct#Pass1';
const FIXTURE_HASH = bcrypt.hashSync(FIXTURE_PASSWORD, 4);

const costOf = (h) => Number(h.split('$')[2]);

afterEach(() => restoreFakes());

describe('passwordHasher.hash', () => {
  it('UC 2.1, 2.3, 2.4: hash returns a bcrypt hash, not the plain password (ACC-01)', async () => {
    const h = await passwordHasher.hash('Secret#123');
    assert.equal(typeof h, 'string');
    assert.notEqual(h, 'Secret#123');
    assert.ok(!h.includes('Secret#123'));
    assert.match(h, /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/);
    assert.equal(await bcrypt.compare('Secret#123', h), true);
  });

  it('UC 2.1, 2.3, 2.4: hash uses the configured bcrypt cost', async () => {
    const h = await passwordHasher.hash('Secret#123');
    assert.equal(costOf(h), env.bcryptRounds);
  });

  it('UC 2.1, 2.3, 2.4: hash passes the password and env.bcryptRounds to bcrypt', async () => {
    const calls = [];
    useFakes(bcrypt, {
      hash: async (password, rounds) => {
        calls.push([password, rounds]);
        return 'fake-hash';
      },
    });
    const h = await passwordHasher.hash('Secret#123');
    assert.equal(h, 'fake-hash');
    assert.deepEqual(calls, [['Secret#123', env.bcryptRounds]]);
  });

  it('UC 2.1, 2.3, 2.4: hash uses a new random salt each time', async () => {
    const a = await passwordHasher.hash('Same#Pass1');
    const b = await passwordHasher.hash('Same#Pass1');
    assert.notEqual(a, b);
  });

  it('UC 2.1, 2.3, 2.4: hash propagates a bcrypt failure', async () => {
    useFakes(bcrypt, {
      hash: async () => {
        throw new Error('bcrypt failed');
      },
    });
    await assert.rejects(passwordHasher.hash('x'), /bcrypt failed/);
  });
});

describe('passwordHasher.verify', () => {
  it('UC 2.2: verify returns true when the password matches the hash', async () => {
    assert.equal(await passwordHasher.verify(FIXTURE_PASSWORD, FIXTURE_HASH), true);
  });

  it('UC 2.2: verify returns false for a wrong password', async () => {
    assert.equal(await passwordHasher.verify('Wrong#Pass1', FIXTURE_HASH), false);
  });

  it('UC 2.2: verify reads the cost and salt from the hash itself', async () => {
    // FIXTURE_HASH was made with cost 4, which differs from the configured cost.
    assert.equal(costOf(FIXTURE_HASH), 4);
    assert.equal(await passwordHasher.verify(FIXTURE_PASSWORD, FIXTURE_HASH), true);
  });

  it('UC 2.2: verify accepts a hash produced by hash', async () => {
    const h = await passwordHasher.hash('Round#Trip1');
    assert.equal(await passwordHasher.verify('Round#Trip1', h), true);
    assert.equal(await passwordHasher.verify('round#trip1', h), false);
  });

  for (const missing of [null, undefined, '']) {
    it(`UC 2.2: verify returns false when the hash is ${JSON.stringify(missing) ?? 'undefined'} (unknown email)`, async () => {
      assert.equal(await passwordHasher.verify('Any#Pass1', missing), false);
    });
  }

  it('UC 2.2: verify still compares against a dummy bcrypt hash when the email is unknown', async () => {
    // Same work for an unknown email as for a wrong password, so registered emails cannot be guessed by timing.
    const calls = [];
    useFakes(bcrypt, {
      compare: async (password, h) => {
        calls.push([password, h]);
        return false;
      },
    });
    const result = await passwordHasher.verify('Any#Pass1', null);
    assert.equal(result, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'Any#Pass1');
    assert.match(calls[0][1], /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/);
  });

  it('UC 2.2: verify uses the same dummy hash for every unknown email', async () => {
    const seen = [];
    useFakes(bcrypt, {
      compare: async (_password, h) => {
        seen.push(h);
        return false;
      },
    });
    await passwordHasher.verify('a', undefined);
    await passwordHasher.verify('b', null);
    assert.equal(seen.length, 2);
    assert.equal(seen[0], seen[1]);
  });

  it('UC 2.2: verify dummy hash uses the configured cost so timing matches a real hash', async () => {
    let dummy;
    useFakes(bcrypt, {
      compare: async (_password, h) => {
        dummy = h;
        return false;
      },
    });
    await passwordHasher.verify('x', null);
    assert.equal(costOf(dummy), env.bcryptRounds);
  });

  it('UC 2.2: verify passes a real hash to bcrypt unchanged', async () => {
    const calls = [];
    useFakes(bcrypt, {
      compare: async (password, h) => {
        calls.push([password, h]);
        return true;
      },
    });
    assert.equal(await passwordHasher.verify('pw', FIXTURE_HASH), true);
    assert.deepEqual(calls, [['pw', FIXTURE_HASH]]);
  });
});
