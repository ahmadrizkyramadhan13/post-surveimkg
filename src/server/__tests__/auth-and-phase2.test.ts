import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app";

describe("Fase 2 — Autentikasi (Role dari DB), Proteksi Route, Dashboard, History, & Unduhan", () => {
  const app = createApp();

  it("menolak akses ke /dashboard dan /api/surveys jika belum login", async () => {
    const pageRes = await request(app).get("/dashboard");
    expect(pageRes.status).toBe(302);
    expect(pageRes.headers.location).toBe("/login");

    const apiRes = await request(app)
      .get("/api/surveys")
      .set("Accept", "application/json");
    expect(apiRes.status).toBe(401);
  });

  it("GET /login mengembalikan halaman Auth/Login via protokol Inertia", async () => {
    const res = await request(app).get("/login").set("X-Inertia", "true");
    expect(res.status).toBe(200);
    expect(res.body.component).toBe("Auth/Login");
  });

  it("menolak kredensial salah pada POST /api/auth/login dengan HTTP 401", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ identifier: "199408142019021002", password: "salah_password" });
    expect(res.status).toBe(401);
    expect(res.body.message).toContain("NIP/Email atau kata sandi tidak sesuai");
  });

  it("mengambil role USER murni dari database meskipun body request menyertakan role ADMIN (Aturan Emas #1)", async () => {
    const agent = request.agent(app);

    const loginRes = await agent.post("/api/auth/login").send({
      identifier: "johanes.kevin@bmkg.go.id",
      password: "User@Bmkg2026",
      role: "ADMIN", // Harus diabaikan oleh server!
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.name).toBeTruthy();
    expect(loginRes.body.user.role).toBe("USER");

    // Akses /dashboard dengan sesi aktif
    const dashRes = await agent.get("/dashboard").set("X-Inertia", "true");
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.component).toBe("Dashboard/Index");
    expect(dashRes.body.props.auth.user.role).toBe("USER");
    expect(dashRes.body.props.kpi.TOTAL).toBeGreaterThanOrEqual(2);
    expect(dashRes.body.props.surveys.length).toBeGreaterThanOrEqual(2);

    // Akses /history dengan sesi aktif
    const histRes = await agent.get("/history").set("X-Inertia", "true");
    expect(histRes.status).toBe(200);
    expect(histRes.body.component).toBe("History/Index");
    expect(histRes.body.props.archiveStats.verifiedCount).toBeGreaterThanOrEqual(1);
  });

  it("menolak bypass ssoMock tanpa sandi dan memastikan endpoint quick-switch demo sudah dihapus (404)", async () => {
    const quickSwitchRes = await request(app)
      .post("/api/auth/quick-switch")
      .send({ nip: "199905222026031001" });
    expect(quickSwitchRes.status).toBe(404);

    const ssoNoPasswordRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: "ahmad.rizky@bmkg.go.id", password: "", ssoMock: true });
    expect(ssoNoPasswordRes.status).toBe(400);

    const ssoWrongPasswordRes = await request(app)
      .post("/api/auth/login")
      .send({
        identifier: "ahmad.rizky@bmkg.go.id",
        password: "bukan_password_asli",
        ssoMock: true,
      });
    expect(ssoWrongPasswordRes.status).toBe(401);
  });

  it("mendukung login bcrypt untuk semua akun db_survei (budi, kevin, ahmad), logout bersih, serta unduh CSV (SHA-256) dan PDF", async () => {
    // 1. Login akun Budi Santoso (USER dari PRA-SURVEIMKG) & uji logout bersih
    const budiAgent = request.agent(app);
    const budiLogin = await budiAgent.post("/api/auth/login").send({
      identifier: "budi.santoso@bmkg.go.id",
      password: "User@Bmkg2026",
    });
    expect(budiLogin.status).toBe(200);
    expect(budiLogin.body.user.role).toBe("USER");
    expect(budiLogin.body.user.email).toBe("budi.santoso@bmkg.go.id");

    const budiLogout = await budiAgent
      .post("/api/auth/logout")
      .set("Accept", "application/json");
    expect(budiLogout.status).toBe(200);

    const afterLogoutApi = await budiAgent
      .get("/api/surveys")
      .set("Accept", "application/json");
    expect(afterLogoutApi.status).toBe(401);

    // 2. Login akun ADMIN (Ahmad Rizky Ramadhan) via bcrypt & unduh CSV/PDF
    const adminAgent = request.agent(app);
    const adminLogin = await adminAgent.post("/api/auth/login").send({
      identifier: "ahmad.rizky@bmkg.go.id",
      password: "Admin@Bmkg2026",
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe("ADMIN");
    expect(adminLogin.body.user.name).toBeTruthy();

    // Unduh Raw CSV untuk SRV-2026-001
    const rawRes = await adminAgent.get("/api/surveys/SRV-2026-001/download-raw");
    expect(rawRes.status).toBe(200);
    expect(rawRes.headers["content-type"]).toContain("text/csv");
    expect(rawRes.headers["x-checksum-sha256"]).toBe(
      "354fe1d811eff6abe650cfb2908c55be5b4cbcf64ca46828ae3dfc4c6fd17ca9"
    );
    expect(rawRes.text).toContain("timestamp,standard_value,sensor_value");

    // Unduh Laporan PDF untuk SRV-2026-001
    const pdfRes = await adminAgent.get("/api/surveys/SRV-2026-001/download-pdf");
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
  });
});
