'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MODULES, components, componentsOf, ownerOf } = require('../agent/components');

test('every component of src/ belongs to a module of the testing agent, and every module has components (S5-14)', () => {
  assert.deepEqual(components.filter((c) => !ownerOf(c)), []);
  assert.deepEqual(MODULES.map(([name]) => name).filter((name) => !componentsOf(name).length), []);
});
