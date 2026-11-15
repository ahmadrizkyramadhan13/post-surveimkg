import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app";

describe("Fase 0 — Server Scaffold & Healthcheck", () => {
  const app = createApp();

  it("GET /api/health mengembalikan status online untuk web server", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("online");
    expect(res.body.service).toBe("bmkg-post-survey-web");
  });

  it("GET / dengan header X-Inertia mengembalikan objek halaman JSON Inertia", async () => {
    const res = await request(app).get("/").set("X-Inertia", "true");
    expect(res.status).toBe(200);
    expect(res.headers["x-inertia"]).toBe("true");
    expect(res.body.component).toBe("Welcome");
    expect(res.body.props.database).toBe("db_postsurvei");
  });
});
