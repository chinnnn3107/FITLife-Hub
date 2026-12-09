'use strict';
// B013: "Tạo tài khoản khi khách mua gói" on the Members page opens the checkout with New customer chosen.
// Both pages run only in the browser, so the test checks that they use the same link parameter.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pages = path.join(__dirname, '../../../client/js/pages');

test('the Members page sends customer=new to the checkout', () => {
  const members = fs.readFileSync(path.join(pages, 'staff/members.js'), 'utf8');
  assert.ok(members.includes("appUrl('pages/staff/checkout.html?customer=new')"));
});

test('the checkout chooses New customer when the link has customer=new', () => {
  const checkout = fs.readFileSync(path.join(pages, 'retail/checkout.js'), 'utf8');
  assert.ok(checkout.includes(".get('customer') === 'new'"));
  assert.ok(checkout.includes("mode.value = 'newMember';"));
});
