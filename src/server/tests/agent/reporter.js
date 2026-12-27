'use strict';
/**
 * node:test reporter: one CSV row per test case, for the unit test report (S5-34).
 * Component, test file, test case name, Passed/Failed.
 */
const path = require('node:path');
const { SERVER, testedBy, toPosix } = require('./components');

const row = (cells) => `${cells.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')}\r\n`;

module.exports = async function* reporter(source) {
  yield '﻿'; // Excel reads the file as UTF-8
  yield row(['Component', 'Test file', 'Test case', 'Result']);
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    if (data.details.type === 'suite') continue;
    const file = data.file || data.name; // a file that cannot be loaded is reported under its own path
    const component = testedBy(file).join('; ') || 'web client (src/client)';
    const name = path.isAbsolute(data.name) ? 'the test file loads' : data.name;
    const result = type === 'test:fail' ? 'Failed' : data.skip !== undefined ? 'Skipped' : 'Passed';
    yield row([component, toPosix(path.relative(SERVER, file)), name, result]);
  }
};
