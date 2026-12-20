"use strict";
// Upload of package and variant images (PUT /packages/{id}/image, PUT /product-variants/{id}/image).
const multer = require("multer");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { AppError, msg } = require("../../shared/errors");
const { fail } = require("../../shared/salesUtils");
const env = require("../../config/env");

const MAX_IMAGE_SIZE = 3 * 1024 * 1024; // 3 MB

// Folder where the images are saved.
let uploadDir = path.join(__dirname, "../../../uploads");
if (process.env.IMAGE_UPLOAD_DIR) uploadDir = process.env.IMAGE_UPLOAD_DIR;

uploadDir = path.resolve(uploadDir);

// multer reads the field "file" of a multipart/form-data request and keeps the file in memory.
const readOneFile = multer({
  storage: multer.memoryStorage(),
  // multer refuses a file as soon as it reaches fileSize, so + 1 accepts exactly 3 MB (B043).
  limits: { fileSize: MAX_IMAGE_SIZE + 1, files: 1, fields: 0 },
}).single("file");

// Express middleware: reads the uploaded file into req.file.
function receive(req, res, next) {
  readOneFile(req, res, function (err) {
    if (err)
      return next(
        new AppError(
          422,
          "VALIDATION_ERROR",
          msg(
            "Ảnh tối đa 3 MB, chỉ chọn một tệp.",
            "Choose one image up to 3 MB.",
          ),
        ),
      );

    next();
  });
}

// Looks at the first bytes of the file to know its real type. Returns 'png', 'jpg', 'webp' or null.
function findImageType(bytes) {
  const pngStart = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.subarray(0, 8).equals(pngStart)) return "png";

  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpg";

  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

// Saves the file with a new random name.
// Returns { imageUrl, remove }: call remove() to delete the file again when saving the URL fails.
async function store(file) {
  if (env.isProd && !process.env.IMAGE_UPLOAD_DIR) {
    fail(
      503,
      "SERVICE_UNAVAILABLE",
      "Chưa cấu hình nơi lưu ảnh bền vững.",
      "Configure a persistent IMAGE_UPLOAD_DIR or replace the image storage adapter.",
    );
  }
  if (!file) fail(422, "VALIDATION_ERROR", "Hãy chọn ảnh.", "Choose an image.");

  const imageType = findImageType(file.buffer);
  if (!imageType) {
    fail(
      422,
      "VALIDATION_ERROR",
      "Chỉ hỗ trợ PNG, JPG hoặc WebP.",
      "Only PNG, JPG and WebP images are supported.",
    );
  }

  await fs.mkdir(uploadDir, { recursive: true });
  const fileName = randomUUID() + "." + imageType;
  const filePath = path.join(uploadDir, fileName);
  await fs.writeFile(filePath, file.buffer, { flag: "wx" }); // 'wx': never overwrite an existing file

  async function remove() {
    try {
      await fs.unlink(filePath);
    } catch (err) {
      // The file is already gone: nothing to do.
    }
  }

  return { imageUrl: "/uploads/" + fileName, remove: remove };
}

module.exports = { receive, store, uploadDir };
