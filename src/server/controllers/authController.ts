import type { Request, Response } from "express";
import { prisma } from "../utils/db";
import { getRequestIp, recordAuditLog } from "../utils/audit";
import { hashPassword, type SessionUser } from "../middlewares/auth";

function toSessionUser(user: {
  id: number;
  name: string;
  nip: string;
  email: string;
  role: "USER" | "ADMIN";
  unitKerja: string;
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    nip: user.nip,
    email: user.email,
    role: user.role,
    unitKerja: user.unitKerja,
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
    ssoMode: process.env.SSO_MODE || "mock",
    database: "db_postsurvei",
  });
}

/**
 * POST /api/auth/login
 * Memverifikasi NIP/Email dan kata sandi terhadap tabel `User` di `db_postsurvei`.
 * ATURAN EMAS #1: Mengabaikan field `role` apa pun dari request body;
 * peran (`USER` atau `ADMIN`) diambil murni dari kolom `User.role` di database.
 */
export async function login(req: Request, res: Response) {
  try {
    const rawIdentifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
    const isSsoMock = Boolean(req.body?.ssoMock);

    if (!rawIdentifier || (!rawPassword && !isSsoMock)) {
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

    if (!isSsoMock) {
      const expectedHash = hashPassword(rawPassword);
      if (user.passwordHash !== expectedHash) {
        return res.status(401).json({
          error: "InvalidCredentials",
          message: "NIP/Email atau kata sandi tidak sesuai",
        });
      }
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
        mode: isSsoMock ? "SSO_MOCK" : "LOCAL",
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
 * Mengakhiri sesi pengguna aktif dan mencatat AuditLog.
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

/**
 * POST /api/auth/quick-switch
 * Khusus mode demo pengembangan di Topbar untuk berganti cepat antara
 * akun seeder USER (Johanes Kevin) dan ADMIN (Ahmad Rizky Ramadhan).
 * Role tetap diambil langsung dari record `User` di database `db_postsurvei`.
 */
export async function quickSwitch(req: Request, res: Response) {
  try {
    const targetNip = typeof req.body?.nip === "string" ? req.body.nip.trim() : "";
    const targetRole = typeof req.body?.targetRole === "string" ? req.body.targetRole.toUpperCase() : "";

    let user = null;
    if (targetNip) {
      user = await prisma.user.findUnique({ where: { nip: targetNip } });
    } else if (targetRole === "ADMIN" || targetRole === "USER") {
      user = await prisma.user.findFirst({
        where: { role: targetRole as "USER" | "ADMIN", isActive: true },
        orderBy: { id: "asc" },
      });
    }

    if (!user || !user.isActive) {
      return res.status(404).json({
        error: "NotFound",
        message: "Akun demo tidak ditemukan di database db_postsurvei.",
      });
    }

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
        mode: "QUICK_SWITCH_DEMO",
      },
      ipAddress: getRequestIp(req),
    });

    return res.status(200).json({
      message: `Beralih ke akun ${sessionUser.name} (${sessionUser.role})`,
      user: sessionUser,
    });
  } catch (err) {
    console.error("Quick switch error:", err);
    return res.status(500).json({
      error: "InternalServerError",
      message: "Gagal mengganti akun demo.",
    });
  }
}
