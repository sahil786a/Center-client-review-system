import { crc32, inflateSync } from "node:zlib";
import { createRequire } from "node:module";
import multer from "multer";
import type { RequestHandler } from "express";
import { ApiError } from "../../shared/errors/api-error.js";

// Use the PNG codec already installed with qrcode.
const requireFromQr = createRequire(createRequire(import.meta.url).resolve("qrcode"));
const { PNG } = requireFromQr("pngjs") as {
  PNG: { sync: {
    read(data: Buffer): { width: number; height: number; data: Buffer };
    write(image: { width: number; height: number; data: Buffer }): Buffer;
  } };
};

const maxBytes = 2 * 1024 * 1024;
const invalid = () => new ApiError(400, "INVALID_LOGO", "Upload one valid PNG logo");
const upload = multer({
  storage: multer.memoryStorage(),
  preservePath: true,
  limits: { fileSize: maxBytes + 1, files: 1, fields: 0, parts: 2 },
  fileFilter(_req, file, done) {
    if (file.mimetype !== "image/png" || !/^[a-z0-9][a-z0-9 _-]{0,119}\.png$/i.test(file.originalname)) {
      return done(invalid());
    }
    done(null, true);
  },
}).single("logo");

export const receiveLogo: RequestHandler = (req, res, next) => {
  upload(req, res, error => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ||
        (req.file?.size ?? 0) > maxBytes) {
      return next(new ApiError(413, "LOGO_TOO_LARGE", "Logo exceeds 2 MiB"));
    }
    if (error || !req.file) return next(invalid());
    next();
  });
};

export function sanitizePng(data: Buffer) {
  if (data.length < 45 || data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      data.readUInt32BE(8) !== 13 || data.toString("latin1", 12, 16) !== "IHDR") throw invalid();
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  // Check dimensions and the compressed stream before allocating pixel buffers.
  if (!width || !height || width > 2048 || height > 2048 || data[28]! > 1) throw invalid();
  const depth = data.readUInt8(24);
  const color = data.readUInt8(25);
  const channels = [1, 0, 3, 1, 2, 0, 4][color];
  if (!channels || ![1, 2, 4, 8, 16].includes(depth) || (color === 3 && depth === 16) ||
      (channels > 1 && depth < 8) || data[26] !== 0 || data[27] !== 0) throw invalid();
  const compressed: Buffer[] = [];
  let ended = false;
  for (let offset = 8; offset < data.length;) {
    if (ended || offset + 12 > data.length) throw invalid();
    const size = data.readUInt32BE(offset);
    const end = offset + 8 + size;
    const type = data.toString("latin1", offset + 4, offset + 8);
    if (end + 4 > data.length || data.readUInt32BE(end) !== crc32(data.subarray(offset + 4, end)) ||
        (type === "IHDR" && offset !== 8) || type === "acTL") throw invalid();
    if (type === "IDAT") compressed.push(data.subarray(offset + 8, end));
    if (type === "IEND" && size !== 0) throw invalid();
    ended = type === "IEND";
    offset = end + 4;
  }
  if (!ended) throw invalid();
  try {
    const packed = Buffer.concat(compressed);
    const rowBytes = Math.ceil(width * channels * depth / 8) + 1;
    // Adam7 splits rows into passes with additional filter and padding bytes.
    const interlaced = data[28] === 1;
    const maxOutputLength = height * (rowBytes + (interlaced ? 14 : 0));
    const decoded = inflateSync(packed, { maxOutputLength });
    if (!interlaced && decoded.length !== maxOutputLength) {
      throw invalid();
    }
    const { data: pixels } = PNG.sync.read(data);
    return PNG.sync.write({ width, height, data: pixels });
  } catch {
    throw invalid();
  }
}
