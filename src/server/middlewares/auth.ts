import * as crypto from "crypto";
import type { Request, Response, NextFunction } from "express";
import type { Role } from "@prisma/client";

export interface SessionUser {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: Role;
  unitKerja: string;
}

declare module "express-session" {
  interface SessionData {
    user?: SessionUser;
  }
}

/**
 * Menghitung hash kata sandi yang selaras dengan `prisma/seed.ts`.
 */
export function hashPassword(plain: string): string {
  return crypto.createHash("sha256").update(plain + "_bmkg_salt").digest("hex");
}

/**
 * Middleware untuk memastikan pengguna sudah login.
 * - Jika request ke `/api/*` atau meminta JSON, kembalikan `401 Unauthorized`.
 * - Jika navigasi halaman browser/Inertia, alihkan ke `/login`.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.session && req.session.user) {
    return next();
  }

  if (req.path.startsWith("/api/") || req.headers.accept?.includes("application/json")) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Sesi autentikasi tidak ditemukan. Silakan masuk terlebih dahulu.",
    });
  }

  return res.redirect("/login");
}

/**
 * Middleware untuk memastikan pengguna yang login memiliki role `ADMIN` dari database.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session?.user) {
    return res.status(401).json({
      error: "Unauthorized",
      message: "Sesi autentikasi tidak ditemukan.",
    });
  }

  if (req.session.user.role !== "ADMIN") {
    return res.status(403).json({
      error: "Forbidden",
      message: "Akses ditolak. Fitur ini hanya dapat dijalankan oleh ADMIN.",
    });
  }

  return next();
}
