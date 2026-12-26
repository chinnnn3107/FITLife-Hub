// Reads the password reset links (UC 2.3) that the API writes to its log when SMTP_HOST is empty.
// The log file is src/server/server.log (README.md, section 3), or $env:FITLIFE_SERVER_LOG.
const fs = require('node:fs');
const path = require('node:path');

const LOG_FILE = process.env.FITLIFE_SERVER_LOG || path.resolve(__dirname, '../../../../src/server/server.log');

function readLog() {
  if (!fs.existsSync(LOG_FILE)) {
    throw new Error(`No server log at ${LOG_FILE}. Start the API with its output in that file (README.md, section 3).`);
  }
  const bytes = fs.readFileSync(LOG_FILE);
  // Windows PowerShell 5.1 writes "*>" and Tee-Object files as UTF-16 with a BOM.
  let text;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = bytes.toString('utf16le');
  } else {
    text = bytes.toString('utf8');
  }
  return text.replace(/\u001b\[[0-9;]*m/g, ''); // colours of pino-pretty
}

// Every reset link of this email, oldest first.
// pino-pretty puts `to` and `link` on their own lines after the message; JSON logs put them on one line.
function resetLinks(email) {
  const lines = readLog().split(/\r?\n/);
  const links = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(`"${email}"`)) continue;
    for (let j = i; j < i + 4 && j < lines.length; j++) {
      const match = /(https?:\/\/[^"\s]*reset-password\.html#token=[^"\s]+)/.exec(lines[j]);
      if (match) {
        links.push(match[1]);
        break;
      }
    }
  }
  return links;
}

module.exports = { readLog, resetLinks, LOG_FILE };
