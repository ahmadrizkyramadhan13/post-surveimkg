import * as path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";

export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB per foto
export const MAX_PHOTOS_PER_SURVEY = 10;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export function resolveSafePhotoExtension(
  originalName: string,
  mimeType: string
): string | null {
  const ext = path.extname(originalName).toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) {
    return ext === ".jpeg" ? ".jpg" : ext;
  }
  switch (mimeType.toLowerCase()) {
    case "image/jpeg":
    case "image/jpg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    default:
      return null;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_SIZE_BYTES,
    files: MAX_PHOTOS_PER_SURVEY,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype.toLowerCase());
    const extOk = ext === "" || ALLOWED_EXTENSIONS.has(ext);

    if (!mimeOk || !extOk) {
      return cb(
        new Error(
          `Format berkas "${file.originalname}" tidak didukung. Hanya gambar JPG, PNG, atau WEBP yang diizinkan.`
        )
      );
    }

    return cb(null, true);
  },
});

/**
 * Middleware multer untuk multi-upload foto dokumentasi lapangan.
 * Menggunakan memoryStorage agar berkas fisik hanya ditulis ke `storage/photos/`
 * setelah validasi status VERIFIED, kuota 10 foto, dan caption berhasil.
 */
export function handlePhotoUpload(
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
          message: "Ukuran berkas foto melebihi batas maksimal 5 MB per foto.",
        });
      }
      if (err.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
          error: "ValidationError",
          message: `Maksimal ${MAX_PHOTOS_PER_SURVEY} foto dapat diunggah sekaligus.`,
        });
      }
      return res.status(400).json({
        error: "ValidationError",
        message: `Gagal memproses unggahan berkas: ${err.message}`,
      });
    }

    const message =
      err instanceof Error ? err.message : "Berkas foto tidak valid.";
    return res.status(400).json({
      error: "ValidationError",
      message,
    });
  });
}
