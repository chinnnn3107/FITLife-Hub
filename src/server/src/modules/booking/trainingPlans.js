'use strict';
// Training plan files (PDF) of PT packages (PLN-01, PLN-04). The database keeps only the storage key
// (PURCHASED_PACKAGE.PlanURL). The files live in a PRIVATE folder that is never served as static files:
// they are downloaded only through GET /purchased-packages/{id}/training-plan/file, which checks who asks.
const multer = require('multer');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const env = require('../../config/env');
const { AppError, msg } = require('../../shared/errors');

const MAX_PLAN_SIZE = 10 * 1024 * 1024; // 10 MB (API Contract v1.2, Table 4)

let planDir = path.join(__dirname, '../../../private-uploads/plans');
if (process.env.PLAN_UPLOAD_DIR) {
  planDir = process.env.PLAN_UPLOAD_DIR;
}
planDir = path.resolve(planDir);

function invalidFile() {
  return new AppError(422, 'INVALID_FILE', msg('Hãy chọn một file PDF tối đa 10 MB.', 'Choose one PDF file of at most 10 MB.'));
}

// Multer rejects a file that REACHES its limit, so the limit is one byte above 10 MB: a file of exactly
// 10 MB is accepted (TC-UC2.49-04) and the size is checked again below.
const readOneFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PLAN_SIZE + 1, files: 1, fields: 0 },
}).single('file');

// Express middleware: reads the uploaded file into req.file.
function receive(req, res, next) {
  readOneFile(req, res, function (err) {
    if (err) {
      return next(invalidFile());
    }
    if (req.file && req.file.size > MAX_PLAN_SIZE) {
      return next(invalidFile());
    }
    next();
  });
}

// Saves a PDF with a new random name and returns its storage key. Each version gets a new key (PLN-04).
async function save(file) {
  if (env.isProd && !process.env.PLAN_UPLOAD_DIR) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', msg('Chưa cấu hình nơi lưu giáo án.', 'Configure PLAN_UPLOAD_DIR for the training plans.'));
  }
  // A PDF file starts with "%PDF-".
  if (!file || file.buffer.toString('ascii', 0, 5) !== '%PDF-') {
    throw invalidFile();
  }
  await fs.mkdir(planDir, { recursive: true });
  const fileName = randomUUID() + '.pdf';
  await fs.writeFile(path.join(planDir, fileName), file.buffer, { flag: 'wx' });
  return 'plans/' + fileName;
}

// The path of a stored plan. basename() keeps the path inside the plan folder.
function filePath(planKey) {
  return path.join(planDir, path.basename(planKey));
}

module.exports = { receive, save, filePath };
