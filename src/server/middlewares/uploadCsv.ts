import * as path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";

export const MAX_CSV_SIZE_BYTES = 20 * 1024 * 1024; // Maksimal 20 MB per berkas Raw Data (.csv / .txt)

const ALLOWED_CSV_EXTENSIONS = new Set([".csv", ".txt"]);
const ALLOWED_CSV_MIMES = new Set([
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "text/tab-separated-values",
  "text/x-csv",
  "application/x-csv",
  "application/octet-stream",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_CSV_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();

    if (!ALLOWED_CSV_EXTENSIONS.has(ext) && !mime.includes("csv")) {
      return cb(
        new Error(
          `Format berkas "${file.originalname}" tidak didukung. Wajib mengunggah berkas berformat .csv atau .txt.`
        )
      );
    }

    if (
      mime &&
      !ALLOWED_CSV_MIMES.has(mime) &&
      !mime.includes("csv") &&
      !mime.includes("text")
    ) {
      return cb(
        new Error(
          `Tipe MIME berkas "${file.originalname}" (${file.mimetype}) bukan berkas CSV/TXT yang valid.`
        )
      );
    }

    return cb(null, true);
  },
});

/**
 * Middleware multer untuk unggah berkas Raw Data (.csv) maksimal 20 MB.
 * Mendukung field form `file`, `csv`, atau `dataset`.
 */
export function handleCsvUpload(
  req: Request,
  res: Response,
  next: NextFunction
) {
  upload.any()(req, res, (err: unknown) => {
    if (!err) {
      return next();
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "ValidationError",
          message: "Ukuran berkas CSV melebihi batas maksimal 20 MB.",
        });
      }
      return res.status(400).json({
        error: "ValidationError",
        message: `Gagal memproses unggahan berkas CSV: ${err.message}`,
      });
    }

    const message =
      err instanceof Error ? err.message : "Berkas CSV tidak valid.";
    return res.status(400).json({
      error: "ValidationError",
      message,
    });
  });
}
