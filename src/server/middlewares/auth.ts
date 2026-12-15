import * as crypto from "crypto";
import bcrypt from "bcryptjs";
import type { Request, Response, NextFunction } from "express";
import type { Role } from "@prisma/client";

export interface SessionUser {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: Role;
  unitKerja?: string;
}

declare module "express-session" {
  interface SessionData {
    user?: SessionUser;
  }
}

/**
 * Menghitung hash bcrypt untuk penyimpanan kata sandi bersama di `db_survei`.
 */
export async function hashPasswordBcrypt(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

/**
 * Hash SHA-256 legacy (kompatibilitas mundur jika masih terdapat hash lama).
 */
export function hashPassword(plain: string): string {
  return crypto.createHash("sha256").update(plain + "_bmkg_salt").digest("hex");
}

/**
 * Memverifikasi kata sandi terhadap `User.passwordHash` di `db_survei`.
 * Mendukung hash `bcrypt` ($2a$/$2b$/$2y$) standar PRA-SURVEIMKG dan fallback legacy SHA-256.
 */
export async function verifyPassword(
  plain: string,
  storedHash: string
): Promise<boolean> {
  if (!plain || !storedHash) return false;
  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    return bcrypt.compare(plain, storedHash);
  }
  return hashPassword(plain) === storedHash;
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
