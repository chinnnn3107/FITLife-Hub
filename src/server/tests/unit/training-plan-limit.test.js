'use strict';
// UC 2.49, API Contract v1.2 Table 4: a training plan of at most 10 MB is accepted. No database is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
require('../helpers'); // safe environment values
const express = require('express');
const trainingPlans = require('../../src/modules/booking/trainingPlans');

test('UC 2.49: a plan of exactly 10 MB is accepted, one byte more is INVALID_FILE', async (t) => {
  const app = express();
  app.put('/', trainingPlans.receive, (req, res) => res.json({ size: req.file.size }));
  app.use((err, req, res, next) => res.status(err.status).json({ code: err.code }));
  const server = app.listen(0);
  t.after(() => server.close());

  async function upload(size) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(size)]), 'plan.pdf');
    const res = await fetch(`http://127.0.0.1:${server.address().port}/`, { method: 'PUT', body: form });
    return { status: res.status, ...(await res.json()) };
  }

  const max = 10 * 1024 * 1024;
  assert.deepEqual(await upload(max), { status: 200, size: max });
  assert.deepEqual(await upload(max + 1), { status: 422, code: 'INVALID_FILE' });
});
