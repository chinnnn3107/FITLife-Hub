'use strict';
/**
 * The main components of the API and the testing agent (Jira task) that covers each one (S5-14).
 * A component is one file under src/. The first module whose pattern matches owns it;
 * tests/unit/agent-components.test.js fails when a new file has no module.
 */
const fs = require('node:fs');
const path = require('node:path');

const SERVER = path.resolve(__dirname, '../..');
const SRC = path.join(SERVER, 'src');

// [module name of the agent, owner task, files under src/]
const MODULES = [
  // S5-18 Accounts, staff, schedules and check-in
  ['identity', 'S5-18', /^modules\/identity\//],
  ['staff', 'S5-18', /^modules\/staff\//],
  ['workSchedule', 'S5-18', /^modules\/workSchedule\//],
  ['timeSlot', 'S5-18', /^modules\/timeSlot\//],
  ['member', 'S5-18', /^modules\/member\//],
  ['checkIn', 'S5-18', /^(modules\/membership\/(check-in|package-validity)|jobs\/auto-check-out)/],
  // S5-19 PT booking
  ['booking', 'S5-19', /^(modules\/booking\/|jobs\/freed-slot)/],
  // S5-20 Branches, loyalty, group classes, body measurements and exercises
  ['branch', 'S5-20', /^modules\/branch\//],
  ['loyalty', 'S5-20', /^(modules\/sales\/loyalty|jobs\/loyalty)/],
  ['groupClass', 'S5-20', /^modules\/groupClass\//],
  ['bodyMeasurement', 'S5-20', /^modules\/bodyMeasurement\//],
  ['exercise', 'S5-20', /^modules\/exercise\//],
  // S5-21 Packages, POS, reports and the AI assistant
  ['catalogue', 'S5-21', /^modules\/catalogue\//],
  ['membership', 'S5-21', /^modules\/membership\//],
  ['catalog', 'S5-21', /^modules\/catalog\//],
  ['inventory', 'S5-21', /^modules\/inventory\//],
  ['sales', 'S5-21', /^(modules\/sales\/|shared\/sales)/],
  ['reporting', 'S5-21', /^modules\/reporting\//],
  ['assistant', 'S5-21', /^modules\/assistant\//],
  // S5-14 Shared code, in no business module
  ['shared', 'S5-14', /^shared\//],
  ['middleware', 'S5-14', /^middleware\//],
  ['config', 'S5-14', /^config\//],
  ['app', 'S5-14', /^((app|routes|server)\.js|db\/|jobs\/scheduler|modules\/health\/)/],
];

const toPosix = (p) => p.split(path.sep).join('/');

/** Every component as a path under src/, for example "modules/booking/booking.service.js". */
const components = fs
  .readdirSync(SRC, { recursive: true })
  .map(toPosix)
  .filter((f) => f.endsWith('.js'))
  .sort();

/** [module, owner] of a component, or undefined. */
const ownerOf = (component) => MODULES.find(([, , pattern]) => pattern.test(component));

const componentsOf = (moduleName) => components.filter((c) => (ownerOf(c) || [])[0] === moduleName);

/** The components that a test file loads itself; tests of the web client load none. */
function testedBy(testFile) {
  const source = fs.readFileSync(testFile, 'utf8');
  return [...source.matchAll(/require\(\s*["'](?:\.\.\/)+src\/([^"']+?)(?:\.js)?["']\s*\)/g)].map((m) => `${m[1]}.js`);
}

module.exports = { SERVER, SRC, MODULES, components, componentsOf, ownerOf, testedBy, toPosix };
