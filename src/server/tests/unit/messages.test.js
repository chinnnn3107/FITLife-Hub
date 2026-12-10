'use strict';
// S4-11C defects B001, B005-B008: the screen texts the fixes rely on exist in both languages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The client files are ES modules without a package.json: load a copy marked as "type": "module".
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitlife-i18n-'));
fs.cpSync(path.join(__dirname, '../../../client/js/i18n'), dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const load = (lang) => import(pathToFileURL(path.join(dir, lang + '.js')).href).then((m) => m.default);
const at = (dict, key) => key.split('.').reduce((node, part) => node?.[part], dict);

const KEYS = [
  'member.membership.openPlan', // B001
  'retail.noGrowthData', // B005, B006
  'retail.noReviewsYet', // B007
  'management.pt.noReviewsYet', // B007
  'staff.checkin.spa.noPackage', // B008
  'staff.checkin.spa.noUsable',
  'staff.checkin.spa.soldAtCounter',
];

for (const lang of ['en', 'vi']) {
  test(`S4-11C fix texts exist in ${lang}`, async () => {
    const dict = await load(lang);
    for (const key of KEYS) assert.equal(typeof at(dict, key), 'string', key);
    assert.match(at(dict, 'management.pt.noRatings'), lang === 'en' ? /different period/ : /kỳ khác/); // B006
  });
}
