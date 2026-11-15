import { createApp } from "./app";

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3002);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "custom",
    });
    app.use(vite.middlewares);
  }

  app.listen(port, () => {
    console.log(`[BMKG Post-Survey v5.1] Web Server berjalan di http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Gagal menjalankan server:", err);
  process.exit(1);
});
