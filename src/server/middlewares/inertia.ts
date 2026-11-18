import { Request, Response, NextFunction } from "express";

export interface InertiaPageObject {
  component: string;
  props: Record<string, unknown>;
  url: string;
  version: string;
}

declare global {
  namespace Express {
    interface Response {
      inertia: (component: string, props?: Record<string, unknown>) => Response | void;
    }
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function renderHtmlShell(page: InertiaPageObject, isDev = true): string {
  const serializedPage = escapeHtmlAttr(JSON.stringify(page));
  const viteScripts = isDev
    ? `
    <script type="module">
      import RefreshRuntime from "/@react-refresh"
      RefreshRuntime.injectIntoGlobalHook(window)
      window.$RefreshReg$ = () => {}
      window.$RefreshSig$ = () => (type) => type
      window.__vite_plugin_react_preamble_installed__ = true
    </script>
    <script type="module" src="/@vite/client"></script>
    <script type="module" src="/src/client/main.tsx"></script>`
    : `<script type="module" src="/assets/main.js"></script>`;

  return `<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>BMKG Post-Survey Telemetry System (v5.1)</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" rel="stylesheet" />
  </head>
  <body class="bg-[#F4F5F7] text-slate-900 antialiased">
    <div id="app" data-page="${serializedPage}"></div>
    ${viteScripts}
  </body>
</html>`;
}

export function inertiaMiddleware(version = "5.1.0") {
  return (req: Request, res: Response, next: NextFunction) => {
    res.inertia = (component: string, props: Record<string, unknown> = {}) => {
      const page: InertiaPageObject = {
        component,
        props: {
          auth: {
            user: req.session?.user ?? null,
          },
          preSurveyUrl: process.env.PRE_SURVEY_URL || "http://localhost:3001",
          ...props,
        },
        url: req.originalUrl || req.url,
        version,
      };

      if (req.headers["x-inertia"]) {
        res.setHeader("X-Inertia", "true");
        res.setHeader("Vary", "X-Inertia");
        return res.status(200).json(page);
      }

      const isDev = process.env.NODE_ENV !== "production";
      const html = renderHtmlShell(page, isDev);
      return res.status(200).setHeader("Content-Type", "text/html").send(html);
    };

    next();
  };
}
