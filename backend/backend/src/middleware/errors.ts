import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../shared/errors/api-error.js";

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new ApiError(404, "NOT_FOUND", "Route not found"));
};

function publicError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof Error && "type" in error) {
    switch (error.type) {
      case "entity.parse.failed":
        return new ApiError(400, "INVALID_JSON", "Invalid JSON body");
      case "entity.too.large":
        return new ApiError(413, "BODY_TOO_LARGE", "Request body too large");
      case "encoding.unsupported":
      case "charset.unsupported":
        return new ApiError(415, "UNSUPPORTED_ENCODING", "Unsupported encoding");
    }
  }
  return new ApiError(500, "INTERNAL_ERROR", "Internal server error");
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const { status, code, message } = publicError(error);
  res.status(status).json({ error: { code, message, requestId: req.id } });
};
