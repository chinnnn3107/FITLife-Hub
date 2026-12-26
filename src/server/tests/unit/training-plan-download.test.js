'use strict';
// SCRUM-129: the training plan is sent also when the path of the plan folder has a folder starting with a dot.
require('../helpers'); // safe environment values
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { it, before, after } = require('node:test');
const express = require('express');
const bookingService = require('../../src/modules/booking/booking.service');
const controller = require('../../src/modules/booking/booking.controller');

const PDF = '%PDF-1.4\nplan';
const original = bookingService.getTrainingPlanFile;
let root;
let server;

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'fitlife-'));
  const file = path.join(root, '.worktrees', 'plans', 'plan.pdf');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PDF);
  bookingService.getTrainingPlanFile = async () => file;

  const app = express();
  app.get('/file', controller.downloadTrainingPlan);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
});

after(async () => {
  bookingService.getTrainingPlanFile = original;
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
});

it('downloads a training plan stored below a folder that starts with a dot', async () => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/file`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/pdf/);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(await res.text(), PDF);
});
