'use strict';
// Unit tests of modules/booking/trainingPlans.js (S5-18, SCRUM-149): file type, size limit and storage of the
// training plan PDF (UC 2.49, PLN-01, PLN-04). The files go to a temporary folder, never to the real one.
const { assert } = require('../../helpers');
const { describe, it, after } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plans-'));
process.env.PLAN_UPLOAD_DIR = tmp; // read when trainingPlans.js loads
const trainingPlans = require('../../../src/modules/booking/trainingPlans');

after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A multipart request with one field "file", run through the receive middleware. */
function upload(content, { field = 'file', filename = 'plan.pdf', extraFile = false } = {}) {
  const boundary = '----fitlife';
  const part = (name, data) => Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`),
    data,
    Buffer.from('\r\n'),
  ]);
  const body = Buffer.concat([part(field, content), ...(extraFile ? [part(field, content)] : []), Buffer.from(`--${boundary}--\r\n`)]);
  const req = Readable.from([body]);
  req.headers = { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(body.length) };
  req.method = 'PUT';
  return new Promise((resolve) => trainingPlans.receive(req, {}, (err) => resolve({ err, file: req.file })));
}

describe('trainingPlans', () => {
  it('UC 2.49: receive reads one small PDF into req.file', async () => {
    const { err, file } = await upload(Buffer.from('%PDF-1.4 small'));
    assert.equal(err, undefined);
    assert.equal(file.size, 14);
  });

  it('UC 2.49 (BVA): a file above 10 MB is 422 INVALID_FILE', async () => {
    const { err } = await upload(Buffer.alloc(10 * 1024 * 1024 + 2, 0x25));
    assert.equal(err.status, 422);
    assert.equal(err.code, 'INVALID_FILE');
  });

  it('UC 2.49: two files, or a file in another field, are 422 INVALID_FILE', async () => {
    assert.equal((await upload(Buffer.from('%PDF-'), { extraFile: true })).err.code, 'INVALID_FILE');
    assert.equal((await upload(Buffer.from('%PDF-'), { field: 'other' })).err.code, 'INVALID_FILE');
  });

  it('PLN-04: save stores a PDF under a new random key each time', async () => {
    const file = { buffer: Buffer.from('%PDF-1.4 plan') };
    const first = await trainingPlans.save(file);
    const second = await trainingPlans.save(file);
    assert.match(first, /^plans\/[0-9a-f-]{36}\.pdf$/);
    assert.notEqual(first, second);
    assert.equal(fs.readFileSync(trainingPlans.filePath(first), 'utf8'), '%PDF-1.4 plan');
  });

  it('file type: a file that does not start with %PDF- is 422 INVALID_FILE, and no file is 422 too', async () => {
    await assert.rejects(trainingPlans.save({ buffer: Buffer.from('MZ executable') }), (err) => err.code === 'INVALID_FILE' && err.status === 422);
    await assert.rejects(trainingPlans.save(undefined), (err) => err.code === 'INVALID_FILE');
  });

  it('access: filePath keeps any key inside the plan folder (no ../ path traversal)', () => {
    assert.equal(trainingPlans.filePath('plans/../../etc/passwd'), path.join(path.resolve(tmp), 'passwd'));
    assert.equal(path.dirname(trainingPlans.filePath('plans/a.pdf')), path.resolve(tmp));
  });
});
