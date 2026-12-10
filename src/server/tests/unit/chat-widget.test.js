'use strict';
// The chat widget and member home harness (chat-widget.harness.mjs) needs the vm modules flag, so it runs in a child process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('chat widget, ApiClient and member home (DOM harness)', () => {
  const run = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', path.join(__dirname, 'chat-widget.harness.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
