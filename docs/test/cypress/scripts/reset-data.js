// Rebuilds FITLifeDB and loads the demo data (src/database/run-all.ps1). DELETES all data of the database.
//   npm run db:reset              asks before it deletes
//   node scripts/reset-data.js --force    no question (used by cy.resetData)
// FITLIFE_DB_SERVER (default localhost\SQLEXPRESS); FITLIFE_DB_USER uses SQL login instead of Windows login.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

function resetData(force) {
  const script = path.resolve(__dirname, '../../../../src/database/run-all.ps1');
  const user = process.env.FITLIFE_DB_USER;
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-Server', process.env.FITLIFE_DB_SERVER || 'localhost\\SQLEXPRESS',
    ...(user ? ['-User', user] : ['-WindowsAuth']), ...(force ? ['-Force'] : [])];
  // Without the question the output is only shown when the rebuild fails.
  const run = spawnSync('powershell', args, force ? { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 } : { stdio: 'inherit' });
  if (run.status !== 0) throw new Error(`run-all.ps1 failed\n${String(run.stdout || '').slice(-2000)}${run.stderr || ''}`);
}

if (require.main === module) resetData(process.argv.includes('--force'));
module.exports = resetData;
