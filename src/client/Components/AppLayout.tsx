import React, { useEffect, useState } from "react";
import { router, usePage } from "@inertiajs/react";
import type { AuthUser } from "../types";

export type TopbarTabKey = "dashboard" | "input" | "evaluasi" | "history";
export type EvaluasiSubTabKey = "telemetry" | "report";

interface AppLayoutProps {
  children: React.ReactNode;
  activeTab: TopbarTabKey;
  activeSubTab?: EvaluasiSubTabKey;
  activeSurveyId?: number | string;
}

export default function AppLayout({
  children,
  activeTab,
  activeSubTab,
  activeSurveyId = "SRV-2026-001",
}: AppLayoutProps) {
  const { props } = usePage<{
    auth?: { user?: AuthUser | null };
    preSurveyUrl?: string;
  }>();
  const user = props.auth?.user ?? null;
  const preSurveyUrl = props.preSurveyUrl || "http://localhost:3001";

  const [pythonOnline, setPythonOnline] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    const checkPython = async () => {
      try {
        const res = await fetch("/api/analytics/health");
        if (!mounted) return;
        setPythonOnline(res.ok);
      } catch {
        if (!mounted) return;
        setPythonOnline(false);
      }
    };
    checkPython();
    const interval = setInterval(checkPython, 15000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const navigateTo = (url: string) => {
    router.visit(url);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    window.location.href = "/login";
  };

  const surveyRef = activeSurveyId || "SRV-2026-001";

  const navItems: { key: TopbarTabKey; label: string; url: string }[] = [
    { key: "dashboard", label: "Dashboard", url: "/dashboard" },
    { key: "input", label: "Input Survei", url: `/surveys/${surveyRef}/edit` },
    {
      key: "evaluasi",
      label: "Evaluasi & PDF",
      url: `/surveys/${surveyRef}/telemetry`,
    },
    { key: "history", label: "Arsip Histori", url: "/history" },
  ];

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 flex flex-col">
      {/* Top Navigation Bar Ramping (h-14) */}
      <header className="fixed top-0 left-0 w-full z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="h-14 w-full max-w-[1600px] mx-auto px-4 lg:px-6 flex items-center justify-between gap-4 whitespace-nowrap overflow-x-auto">
          {/* Kiri: Brand Resmi BMKG */}
          <button
            type="button"
            onClick={() => navigateTo("/dashboard")}
            className="flex items-center gap-2.5 shrink-0 text-left focus:outline-none"
          >
            <img
              src="/images/logo-bmkg.png"
              alt="Logo BMKG"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-[13px] text-slate-900 tracking-tight leading-tight">
                BMKG Pasca-Survei
              </span>
              <span className="text-[11px] text-slate-500 leading-tight">
                Telemetri &amp; Pelaporan
              </span>
            </div>
          </button>

          {/* Tengah: 4 Navigasi Utama (Segmented Pill Container) */}
          <nav
            aria-label="Navigasi Utama"
            className="flex items-center gap-1 rounded-full bg-slate-100/90 p-1 border border-slate-200/80 shrink-0"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateTo(item.url)}
                  className={`px-3.5 py-1.5 rounded-full text-xs transition-colors ${
                    isActive
                      ? "bg-[#4F46E5] text-white font-semibold shadow-sm"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/70 font-medium"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Kanan: Integrasi Pra-Survei, Status Python, & Akun */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <a
                href={preSurveyUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Web Pra-Survei BMKG (Tab Baru)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-medium transition-colors"
              >
                <span>Pra-Survei</span>
                <span className="material-symbols-outlined text-[14px] text-slate-400">
                  open_in_new
                </span>
              </a>

              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                  pythonOnline
                    ? "bg-slate-50 text-slate-700 border-slate-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
                title="Status Microservice Python FastAPI (Port 8001)"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    pythonOnline ? "bg-emerald-600" : "bg-amber-500"
                  }`}
                />
                <span>{pythonOnline ? "Python Online" : "Python Offline"}</span>
              </div>
            </div>

            {user && (
              <>
                <div className="h-5 w-px bg-slate-200" />
                <div className="flex items-center gap-2.5">
                  <div className="hidden md:flex flex-col text-right leading-tight">
                    <span className="text-xs font-semibold text-slate-900">
                      {user.name}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {user.role === "ADMIN" ? "Administrator" : "Pelaksana"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Keluar dari Sistem"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-700 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      logout
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full pt-14 flex-1">
        {/* Sub-tab Switcher untuk Evaluasi & PDF */}
        {activeTab === "evaluasi" && (
          <div className="w-full border-b border-slate-200 bg-white">
            <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigateTo(`/surveys/${surveyRef}/telemetry`)}
                className={`px-3.5 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5 transition-colors ${
                  activeSubTab === "telemetry"
                    ? "bg-indigo-50 text-[#4F46E5] font-semibold border border-indigo-200/80"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  analytics
                </span>
                <span>1. Olah Data Python &amp; Raw Data</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo(`/surveys/${surveyRef}/report`)}
                className={`px-3.5 py-1.5 rounded-full text-xs inline-flex items-center gap-1.5 transition-colors ${
                  activeSubTab === "report"
                    ? "bg-indigo-50 text-[#4F46E5] font-semibold border border-indigo-200/80"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  description
                </span>
                <span>2. Pratinjau Laporan PDF &amp; Pengesahan</span>
              </button>
            </div>
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
