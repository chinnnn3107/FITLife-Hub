'use strict';
/**
 * Unit testing agent (S5-14): for each component of a module it asks an AI coding agent for a unit test,
 * runs the test, lets the AI repair it once, then runs every test of the module and writes the report.
 *
 *   npm run test:agent -- booking            one or more module names of components.js, or "all"
 *
 * Generated tests are kept in tests/generated/<module>/ and run with npm test and npm run test:coverage.
 * A component that already has a generated test is not generated again: delete the file to do so.
 * AGENT_CMD replaces the default agent (Claude Code): any command that reads a prompt from stdin, can read
 * the files of src/server and prints the test file. Only generating needs it; running the tests does not.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER, MODULES, componentsOf, testedBy } = require('./components');
const { runTests, isolatedRun, unitTests } = require('./run');

// Read-only, without the settings of the user, and never the secrets in .env.
const AGENT_CMD = process.env.AGENT_CMD
  || 'claude -p --safe-mode --strict-mcp-config --no-session-persistence --tools Read,Glob,Grep --disallowedTools "Read(**/.env*)"';

const prompt = (component, file) => `Write one unit test file for src/${component} of this Express API. Read the component, what it requires, and tests/helpers.js first.

Rules:
- CommonJS, node:test and node:assert/strict. No new packages. The file will be saved as ${file}, so src/ is "../../../src/" and the helpers are "../../helpers".
- Require "../../helpers" before any file of src/.
- Never use a real database, email server or AI service, and no network. Replace the modules next to the component with useFakes (restoreFakes in afterEach), withTransaction with fakeTransaction, and build SQL errors with dbError.
- Many files destructure their dependencies when they load. Replace such a function (for example query of db/unitOfWork) on the exports of the dependency before the component is required.
- Cover every exported function: the normal case, each error (status and code, with rejectsWith) and each branch. For a repository check the SQL parameters and the mapping, not the whole SQL text. For routes and controllers call the handlers or the router with stubbed services.
- Take the expected values from the business rule in the comments and the API error codes, not from a guess. If the code looks wrong, still assert the correct behaviour and say so in a comment.
- Test names are short English sentences that name the function or the rule. No console output, no waiting, no dependence on today's date.

Print only the JavaScript of the test file, with no explanation.`;

function ask(text) {
  const run = spawnSync(AGENT_CMD, { cwd: SERVER, shell: true, input: text, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  if (run.status !== 0) throw new Error(`the agent command failed: ${(run.stderr || run.stdout || String(run.error)).trim().slice(0, 500)}`);
  const fenced = [...run.stdout.matchAll(/```(?:js|javascript|cjs)?\r?\n([\s\S]*?)```/g)].map((m) => m[1]);
  const code = (fenced.sort((a, b) => b.length - a.length)[0] || run.stdout).trim();
  if (!code.includes('node:test')) throw new Error('the agent did not return a test file');
  return `${code}\n`;
}

function generate(moduleName, component) {
  const file = `tests/generated/${moduleName}/${path.basename(component, '.js')}.test.js`;
  const target = path.join(SERVER, file);
  if (fs.existsSync(target)) return;
  console.log(`Generating ${file}`);
  const request = prompt(component, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, ask(request));
  const first = isolatedRun([file]);
  if (first.status === 0) return;
  console.log('  it fails, asking for one repair');
  // A test that still fails is kept: the report shows it, and the owner decides whether the test or the code is wrong.
  fs.writeFileSync(target, ask(`${request}\n\nYour previous file:\n${fs.readFileSync(target, 'utf8')}\n\nIt fails:\n${first.stdout.slice(-6000)}\n\nPrint the whole corrected file. Do not weaken an assertion that shows a defect of the component.`));
}

const names = process.argv.slice(2);
const known = MODULES.map(([name]) => name);
const selected = names.includes('all') ? known : names;
if (!selected.length || selected.some((name) => !known.includes(name))) {
  console.error(`Usage: npm run test:agent -- <module> [<module> ...] | all\nModules: ${known.join(', ')}`);
  process.exit(2);
}

let ok = true;
for (const moduleName of selected) {
  const own = componentsOf(moduleName);
  for (const component of own) {
    try {
      generate(moduleName, component);
    } catch (err) {
      ok = false;
      console.error(`  ${component}: ${err.message}`);
    }
  }
  const files = unitTests().filter((f) => testedBy(path.join(SERVER, f)).some((c) => own.includes(c)));
  if (files.length) ok = runTests(files, { dir: path.join(SERVER, 'coverage/agent', moduleName), include: own.map((c) => `src/${c}`) }) && ok;
  else console.log(`No test of ${moduleName} yet`);
}
process.exitCode = ok ? 0 : 1;
