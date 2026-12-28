import type { RequestHandler } from "express";
import multer from "multer";
import { ApiError } from "../../shared/errors/api-error.js";

const maxBytes = 10 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  preservePath: true,
  limits: { fileSize: maxBytes + 1, files: 1, fields: 0, parts: 2 },
}).single("file");

export const receiveImport: RequestHandler = (req, res, next) => {
  upload(req, res, error => {
    if ((error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") ||
        (req.file?.size ?? 0) > maxBytes) {
      return next(new ApiError(413, "IMPORT_TOO_LARGE", "Import exceeds 10 MiB"));
    }
    if (error || !req.file || req.file.mimetype !== "application/json" ||
        !/^[a-z0-9][a-z0-9 _-]{0,119}\.json$/i.test(req.file.originalname)) {
      return next(new ApiError(400, "INVALID_IMPORT_FILE", "Upload one JSON file"));
    }
    next();
  });
};
