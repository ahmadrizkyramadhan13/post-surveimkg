import { spawn, type ChildProcess } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";

const ROOT_DIR = path.resolve(__dirname, "..");
const ANALYTICS_DIR = path.join(ROOT_DIR, "services", "analytics");
const IS_WINDOWS = process.platform === "win32";

const PYTHON_PORT = 8001;
const WEB_PORT = Number(process.env.PORT || 3002);

const ANSI = {
  reset: "\x1b[0m",
  cyan: "\x1b[36m",
  indigo: "\x1b[34m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  dim: "\x1b[2m",
};

function resolveVenvPython(): string {
  const candidates = IS_WINDOWS
    ? [
        path.join(ANALYTICS_DIR, ".venv", "Scripts", "python.exe"),
        path.join(ANALYTICS_DIR, ".venv", "bin", "python"),
      ]
    : [
        path.join(ANALYTICS_DIR, ".venv", "bin", "python"),
        path.join(ANALYTICS_DIR, ".venv", "bin", "python3"),
      ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Python virtual environment tidak ditemukan di ${path.join(
      ANALYTICS_DIR,
      ".venv"
    )}. Buat terlebih dahulu sebelum menjalankan npm run dev:all.`
  );
}

function resolveTsxCli(): string {
  const tsxCli = path.join(ROOT_DIR, "node_modules", "tsx", "dist", "cli.mjs");
  if (!fs.existsSync(tsxCli)) {
    throw new Error(
      `tsx CLI tidak ditemukan di ${tsxCli}. Jalankan npm install terlebih dahulu.`
    );
  }
  return tsxCli;
}

function pipePrefixedStream(
  stream: NodeJS.ReadableStream | null,
  prefix: string,
  color: string,
  isErr = false
) {
  if (!stream) return;
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const out = isErr ? process.stderr : process.stdout;
    out.write(`${color}${prefix}${ANSI.reset} ${line}\n`);
  });
}

function terminateChildTree(child: ChildProcess | null) {
  if (!child || child.pid === undefined || child.killed) return;
  if (IS_WINDOWS) {
    spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else {
    try {
      child.kill("SIGTERM");
    } catch {
      // Ignore already exited child
    }
  }
}

async function waitForHealth(
  url: string,
  label: string,
  timeoutMs = 25000
): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        return true;
      }
    } catch {
      // Service still starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  console.warn(
    `${ANSI.yellow}[BMKG dev:all] Peringatan: ${label} belum merespons dalam ${
      timeoutMs / 1000
    } detik.${ANSI.reset}`
  );
  return false;
}

async function main() {
  const venvPython = resolveVenvPython();
  const tsxCli = resolveTsxCli();

  console.log(
    `${ANSI.indigo}[BMKG dev:all] Memulai layanan gabungan BMKG Post-Survey Telemetry v5.1...${ANSI.reset}`
  );
  console.log(
    `${ANSI.dim}  • Python Analytics : ${venvPython} (port ${PYTHON_PORT})${ANSI.reset}`
  );
  console.log(
    `${ANSI.dim}  • Express + Vite   : ${process.execPath} src/server/index.ts (port ${WEB_PORT})${ANSI.reset}`
  );

  let shuttingDown = false;
  let pyProcess: ChildProcess | null = null;
  let webProcess: ChildProcess | null = null;

  const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(
      `\n${ANSI.yellow}[BMKG dev:all] Menghentikan seluruh layanan (Python:${PYTHON_PORT} & Web:${WEB_PORT})...${ANSI.reset}`
    );
    terminateChildTree(webProcess);
    terminateChildTree(pyProcess);
    setTimeout(() => process.exit(exitCode), 350);
  };

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));

  pyProcess = spawn(
    venvPython,
    [
      "-m",
      "uvicorn",
      "main:app",
      "--host",
      "127.0.0.1",
      "--port",
      String(PYTHON_PORT),
      "--reload",
    ],
    {
      cwd: ANALYTICS_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }
  );
  pipePrefixedStream(pyProcess.stdout, `[PYTHON:${PYTHON_PORT}]`, ANSI.cyan);
  pipePrefixedStream(
    pyProcess.stderr,
    `[PYTHON:${PYTHON_PORT}]`,
    ANSI.cyan,
    true
  );

  webProcess = spawn(process.execPath, [tsxCli, "watch", "src/server/index.ts"], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(WEB_PORT),
      PYTHON_ANALYTICS_URL:
        process.env.PYTHON_ANALYTICS_URL || `http://127.0.0.1:${PYTHON_PORT}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  pipePrefixedStream(webProcess.stdout, `[WEB:${WEB_PORT}]   `, ANSI.green);
  pipePrefixedStream(webProcess.stderr, `[WEB:${WEB_PORT}]   `, ANSI.green, true);

  pyProcess.on("exit", (code, signal) => {
    if (!shuttingDown) {
      console.error(
        `${ANSI.red}[PYTHON:${PYTHON_PORT}] Berhenti tak terduga (code=${code}, signal=${signal}).${ANSI.reset}`
      );
      shutdown(code ?? 1);
    }
  });

  webProcess.on("exit", (code, signal) => {
    if (!shuttingDown) {
      console.error(
        `${ANSI.red}[WEB:${WEB_PORT}] Berhenti tak terduga (code=${code}, signal=${signal}).${ANSI.reset}`
      );
      shutdown(code ?? 1);
    }
  });

  const [pyReady, webReady] = await Promise.all([
    waitForHealth(`http://127.0.0.1:${PYTHON_PORT}/health`, "Python FastAPI"),
    waitForHealth(`http://127.0.0.1:${WEB_PORT}/api/health`, "Express + Vite Web"),
  ]);

  if (!shuttingDown && pyReady && webReady) {
    console.log(
      `${ANSI.green}[BMKG dev:all] Kedua layanan siap! Web UI: http://localhost:${WEB_PORT} | Analytics API: http://127.0.0.1:${PYTHON_PORT}${ANSI.reset}`
    );
  }
}

main().catch((err) => {
  console.error(
    `${ANSI.red}[BMKG dev:all] Gagal menjalankan orkestrator:${ANSI.reset}`,
    err
  );
  process.exit(1);
});
