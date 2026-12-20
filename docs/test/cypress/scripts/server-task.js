// Tasks of the system tests that the API has no endpoint for. Each runs in the API folder, with its modules, .env and database.
//   cy.task('sql', text)          prepares a state that only time creates (a session that has ended, points of last year)
//   cy.task('closeLoyaltyYear')   runs the loyalty year job of UC 2.41 once, as the scheduler does; gives the number of members, or 'failed'
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function inServer(code, input = '') {
  const run = spawnSync(process.execPath, ['-e', `(async (input) => { ${code} })(process.argv[1])
    .then((r) => process.stdout.write('\\nRESULT' + JSON.stringify(r ?? null)), (e) => { console.error(e.message); process.exitCode = 1; })
    .finally(() => require('./src/db/pool').closePool())`, input], {
    cwd: path.resolve(__dirname, '../../../../src/server'), encoding: 'utf8', env: { ...process.env, LOG_LEVEL: 'error' },
  });
  if (run.status !== 0) throw new Error(run.stderr || run.stdout);
  return JSON.parse(run.stdout.split('RESULT').pop());
}

module.exports = {
  sql: (text) => inServer("return (await require('./src/db/unitOfWork').query(null, input)).recordset", text),
  closeLoyaltyYear: () => inServer("return require('./src/jobs/loyalty-cycle.job').run({ logger: { info() {} } }).then((r) => r.processed, () => 'failed')"),
};
