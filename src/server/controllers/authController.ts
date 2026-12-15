import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import { verifyPassword, type SessionUser } from "../middlewares/auth";

function toSessionUser(user: {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: "USER" | "ADMIN";
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    nip: user.nip,
    email: user.email,
    role: user.role,
    unitKerja: "BMKG",
  };
}

/**
 * GET /login
 * Menampilkan layar Login Portal Pasca-Survei BMKG (Layar 1).
 */
export async function showLoginPage(req: Request, res: Response) {
  if (req.session?.user) {
    return res.redirect("/dashboard");
  }

  return res.inertia("Auth/Login", {
    database: "db_survei",
  });
}

/**
 * POST /api/auth/login
 * Memverifikasi NIP/Email dan kata sandi (bcrypt) terhadap tabel `User` bersama di `db_survei`.
 * ATURAN EMAS #1: Mengabaikan field `role` apa pun dari request body;
 * peran (`USER` atau `ADMIN`) diambil murni dari kolom `User.role` di database.
 * Tanpa bypass SSO mock maupun quick-switch demo.
 */
export async function login(req: Request, res: Response) {
  try {
    const rawIdentifier =
      typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";

    if (!rawIdentifier || !rawPassword) {
      return res.status(400).json({
        error: "ValidationError",
        message: "NIP/Email dan kata sandi wajib diisi.",
      });
    }

    const user = await prisma.user.findFirst({
      where: {
        isActive: true,
        OR: [{ nip: rawIdentifier }, { email: rawIdentifier }],
      },
    });

    if (!user) {
      return res.status(401).json({
        error: "InvalidCredentials",
        message: "NIP/Email atau kata sandi tidak sesuai",
      });
    }

    const passwordValid = await verifyPassword(rawPassword, user.passwordHash);
    if (!passwordValid) {
      return res.status(401).json({
        error: "InvalidCredentials",
        message: "NIP/Email atau kata sandi tidak sesuai",
      });
    }

    // Peran diambil murni dari kolom User.role di database
    const sessionUser = toSessionUser(user);
    req.session.user = sessionUser;

    await recordAuditLog({
      actorId: user.id,
      action: "USER_LOGIN",
      entity: "User",
      entityId: user.id,
      after: {
        nip: user.nip,
        role: user.role,
        mode: "LOCAL",
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: "Autentikasi berhasil.",
      user: sessionUser,
      redirectUrl: "/dashboard",
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Terjadi kesalahan saat memproses autentikasi.",
    });
  }
}

/**
 * POST /api/auth/logout
 * Mengakhiri sesi pengguna aktif dan mencatat PostAuditLog.
 */
export async function logout(req: Request, res: Response) {
  try {
    const currentUser = req.session?.user;
    if (currentUser) {
      await recordAuditLog({
        actorId: currentUser.id,
        action: "USER_LOGOUT",
        entity: "User",
        entityId: currentUser.id,
        ipAddress: getRequestIp(req),
      }).catch(() => undefined);
    }

    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      if (req.headers.accept?.includes("application/json") || req.path.startsWith("/api/")) {
        return res.status(200).json({
          message: "Berhasil keluar.",
          redirectUrl: "/login",
        });
      }
      return res.redirect("/login");
    });
  } catch {
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengakhiri sesi.",
    });
  }
}
