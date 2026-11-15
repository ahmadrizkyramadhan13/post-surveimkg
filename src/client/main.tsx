import React from "react";
import { createRoot } from "react-dom/client";
import { createInertiaApp } from "@inertiajs/react";
import "./styles/app.css";

createInertiaApp({
  resolve: (name) => {
    const pages = import.meta.glob("./Pages/**/*.tsx", { eager: true }) as Record<
      string,
      { default: React.ComponentType }
    >;
    const page = pages[`./Pages/${name}.tsx`];
    if (!page) {
      throw new Error(`Halaman Inertia tidak ditemukan: ./Pages/${name}.tsx`);
    }
    return page.default;
  },
  setup({ el, App, props }) {
    createRoot(el).render(
      <React.StrictMode>
        <App {...props} />
      </React.StrictMode>
    );
  },
});
