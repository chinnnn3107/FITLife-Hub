'use strict';
/**
 * System test coverage (S5-14): npm run cy:coverage [-- --spec <file>]
 * Starts the API with coverage on, runs Cypress, then stops the API through its own shutdown: killing it would
 * lose the coverage data. The report goes to src/server/coverage/system (unit tests use coverage/unit).
 */
const { fork, spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { LOG_FILE } = require('./server-log');

const SERVER = path.resolve(__dirname, '../../../../src/server');
const DIR = path.join(SERVER, 'coverage/system');
const URL = 'http://localhost:3000'; // baseUrl of cypress.config.js
// Windows has no SIGTERM for another process, so the API sends it to itself when this script says so (or ends).
const STOP = 'data:text/javascript,process.once("disconnect",()=>process.emit("SIGTERM"))';

const status = () => fetch(`${URL}/health`).then((r) => r.status, () => 0);

async function main() {
  if (await status()) throw new Error(`${URL} is already in use: stop that server first, its coverage cannot be measured.`);
  fs.rmSync(DIR, { recursive: true, force: true });
  const server = fork('src/server.js', {
    cwd: SERVER,
    execArgv: ['--import', STOP, '--require', path.join(__dirname, 'fake-ai-model.js')], // the fake model is off until a test uses it
    env: { LOG_LEVEL: 'warn', ...process.env, PORT: '3000', NODE_V8_COVERAGE: path.join(DIR, 'tmp') },
    silent: true,
  });
  // The output also goes to the log file where the specs of UC 2.3 read the reset links (scripts/server-log.js).
  const log = fs.createWriteStream(LOG_FILE);
  server.stdout.pipe(process.stdout);
  server.stderr.pipe(process.stderr);
  server.stdout.pipe(log);
  server.stderr.pipe(log);
  const stopped = once(server, 'exit');

  let result = 1;
  try {
    for (let i = 0; (await status()) !== 200; i += 1) {
      if (server.exitCode !== null || i === 60) throw new Error('The API did not start: check src/server/.env and SQL Server.');
      await wait(1000);
    }
    // Not spawnSync: this script must keep copying the API output to the log file while Cypress runs.
    const run = spawn(process.execPath, [path.resolve(__dirname, '../node_modules/cypress/bin/cypress'), 'run', ...process.argv.slice(2)], {
      cwd: path.resolve(__dirname, '..'), stdio: 'inherit',
    });
    const [code] = await once(run, 'exit');
    result = code ?? 1;
  } finally {
    if (server.connected) server.disconnect();
    await stopped;
  }

  const report = spawnSync(process.execPath, [
    require.resolve('c8/bin/c8.js'), 'report', '--all', '--src', 'src', '--include', 'src/**/*.js',
    '--reporter', 'text-summary', '--reporter', 'html', '--reporter', 'json-summary',
    '--reports-dir', DIR, '--temp-directory', path.join(DIR, 'tmp'),
  ], { cwd: SERVER, stdio: 'inherit' });
  if (report.status !== 0) throw new Error('c8 could not write the report.');
  fs.rmSync(path.join(DIR, 'tmp'), { recursive: true });
  require(path.join(SERVER, 'tests/agent/run')).writeModules(DIR);
  process.exitCode = result; // a failed Cypress test still fails the command
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
