'use strict';
/**
 * Runs the tests that need no database, email server or API key, under c8.
 *   npm run test:coverage   every unit, service and stubbed API test -> coverage/unit/
 * Writes test-report.csv (one row per test case), modules.md (coverage per module) and index.html (per line).
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER, SRC, MODULES, ownerOf, toPosix } = require('./components');

// These use the SQL Server of .env (npm test, npm run test:sql).
const NEEDS_DATABASE = /^tests\/(integration\/|(pt-booking|group-class)\.api\.test\.js$)/;

// dotenv never replaces a variable that is already set, so the values of .env cannot reach a test.
const ISOLATED = {
  NODE_ENV: 'test',
  DB_SERVER: '127.0.0.1', DB_INSTANCE: '', DB_PORT: '1', DB_NAME: 'none', DB_USER: 'none', DB_PASSWORD: 'none',
  JWT_SECRET: 'unit-test-secret-with-at-least-32-characters',
  SMTP_HOST: '', GEMINI_API_KEY: '', SQL_TEST_ENABLED: '', SCHEDULER_ENABLED: 'false',
};

const unitTests = () =>
  fs.readdirSync(path.join(SERVER, 'tests'), { recursive: true })
    .map((f) => `tests/${toPosix(f)}`)
    .filter((f) => f.endsWith('.test.js') && !NEEDS_DATABASE.test(f))
    .sort();

/** Runs test files without coverage and keeps the output (used by the agent to check a new test). */
const isolatedRun = (files) =>
  spawnSync(process.execPath, ['--test', ...files], { cwd: SERVER, env: { ...process.env, ...ISOLATED }, encoding: 'utf8' });

/** Runs test files. Coverage of `include` (patterns from src/server) and the reports go to `dir`. Returns true when all pass. */
function runTests(files, { dir, include = ['src/**/*.js'] }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const report = path.join(dir, 'test-report.csv');
  const run = spawnSync(process.execPath, [
    require.resolve('c8/bin/c8.js'), '--all', '--src', 'src', ...include.flatMap((p) => ['--include', p]),
    '--reporter', 'text-summary', '--reporter', 'html', '--reporter', 'json-summary',
    '--reports-dir', dir, '--temp-directory', path.join(dir, 'tmp'),
    process.execPath, '--test',
    '--test-reporter', 'dot', '--test-reporter-destination', 'stdout',
    '--test-reporter', './tests/agent/reporter.js', '--test-reporter-destination', report,
    ...files,
  ], { cwd: SERVER, env: { ...process.env, ...ISOLATED }, stdio: 'inherit' });
  fs.rmSync(path.join(dir, 'tmp'), { recursive: true, force: true }); // raw V8 data, already in the report

  const rows = fs.readFileSync(report, 'utf8').split('\r\n').filter((l) => /"(Passed|Failed|Skipped)"$/.test(l));
  const failed = rows.filter((l) => l.endsWith('"Failed"'));
  console.log(`\n${rows.length} test cases, ${failed.length} failed`);
  for (const line of failed) console.log(`  ${line}`);
  writeModules(dir);
  return run.status === 0;
}

/** Adds up the coverage of the files of each module and writes modules.md next to the c8 report. */
function writeModules(dir) {
  const summary = JSON.parse(fs.readFileSync(path.join(dir, 'coverage-summary.json'), 'utf8'));
  const METRICS = ['lines', 'functions', 'branches'];
  const totals = new Map();
  for (const [file, numbers] of Object.entries(summary)) {
    const owner = file === 'total' ? undefined : ownerOf(toPosix(path.relative(SRC, file)));
    for (const key of file === 'total' ? ['Total'] : [owner ? owner[0] : 'other']) {
      const sum = totals.get(key) || { files: 0, lines: [0, 0], functions: [0, 0], branches: [0, 0] };
      sum.files += 1;
      for (const m of METRICS) sum[m] = [sum[m][0] + numbers[m].covered, sum[m][1] + numbers[m].total];
      totals.set(key, sum);
    }
  }
  totals.get('Total').files = Object.keys(summary).length - 1;
  const percent = ([covered, total]) => (total ? `${((covered / total) * 100).toFixed(1)}%` : '-');
  const table = ['| Owner | Module | Files | Statements / lines | Functions | Branches |', '| --- | --- | ---: | ---: | ---: | ---: |'];
  for (const [name, owner] of [...MODULES, ['Total', '']]) {
    const sum = totals.get(name);
    if (sum) table.push(`| ${owner} | ${name} | ${sum.files} | ${METRICS.map((m) => percent(sum[m])).join(' | ')} |`);
  }
  fs.writeFileSync(path.join(dir, 'modules.md'), `${table.join('\n')}\n`);
  console.log(`\n${table.join('\n')}\n\nReports: ${dir}`);
}

module.exports = { runTests, isolatedRun, writeModules, unitTests };

if (require.main === module) process.exitCode = runTests(unitTests(), { dir: path.join(SERVER, 'coverage/unit') }) ? 0 : 1;
