'use strict';
// A scripted AI model for the system tests (UC 2.38), loaded into the API by system-coverage.js (node --require).
// Off until a test writes the replies of the model: cy.task('aiModel', [{ call: {...} }, { text: '...' }, { error: 'timeout' }]).
// Every other part of the AI mode (tools, checks of the answer, fallback) is the real one. cy.task('aiModel', null) switches it off.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FILE = path.join(os.tmpdir(), 'fitlife-ai-model.json');

function aiModel(replies) {
  if (replies) fs.writeFileSync(FILE, JSON.stringify(replies));
  else fs.rmSync(FILE, { force: true });
  return null;
}

function install() {
  aiModel(null);
  const llm = require(path.resolve(__dirname, '../../../../src/server/src/modules/assistant/assistant.llm'));
  const { isEnabled, generate } = llm;
  llm.isEnabled = () => fs.existsSync(FILE) || isEnabled();
  llm.generate = async (request) => {
    if (!fs.existsSync(FILE)) return generate(request);
    const [reply, ...rest] = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    aiModel(rest);
    if (!reply || reply.error) throw new llm.LlmError(reply?.error || 'provider', 'Scripted failure.');
    return { parts: [reply], usage: { inputTokens: 1, outputTokens: 1 } };
  };
}

module.exports = { aiModel };
if (process.argv[1]?.replaceAll('\\', '/').endsWith('src/server.js')) install();
