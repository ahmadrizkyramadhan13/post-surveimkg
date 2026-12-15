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

const ENABLE_DEMO_LOGIN = import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true";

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
  const [switchingRole, setSwitchingRole] = useState<boolean>(false);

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

  const handleQuickSwitch = async (nip: string) => {
    if (switchingRole) return;
    setSwitchingRole(true);
    try {
      const res = await fetch("/api/auth/quick-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ nip }),
      });
      if (res.ok) {
        router.reload();
      }
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    window.location.href = "/login";
  };

  const surveyRef = activeSurveyId || "SRV-2026-001";

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 flex flex-col">
      {/* Top Navigation Bar 1 Baris Lurus (whitespace-nowrap) */}
      <header className="fixed top-0 left-0 w-full z-50 bg-white/95 backdrop-blur-xl border-b border-[#E5E7EB] shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 w-full px-4 lg:px-7 flex items-center justify-between gap-3 whitespace-nowrap overflow-x-auto">
          {/* Brand Kiri */}
          <div
            onClick={() => navigateTo("/dashboard")}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-full bg-[#4F46E5] flex items-center justify-center text-white shadow-[0_4px_12px_rgba(79,70,229,0.25)] shrink-0">
              <span className="material-symbols-outlined text-[19px]">radar</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-sm text-slate-900 tracking-tight leading-none">
                BMKG PASCA-SURVEI
              </span>
              <span className="text-[11px] text-slate-500 font-medium leading-tight mt-0.5">
                db_survei v5.1
              </span>
            </div>
          </div>

          {/* 4 Tab Navigasi Utama */}
          <nav className="flex items-center space-x-1 bg-[#F2F4F6] p-1 rounded-full whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={() => navigateTo("/dashboard")}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                activeTab === "dashboard"
                  ? "bg-[#4F46E5] text-white shadow-[0_2px_8px_rgba(79,70,229,0.25)]"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
              }`}
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigateTo(`/surveys/${surveyRef}/edit`)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                activeTab === "input"
                  ? "bg-[#4F46E5] text-white shadow-[0_2px_8px_rgba(79,70,229,0.25)]"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
              }`}
            >
              Input Survei
            </button>
            <button
              type="button"
              onClick={() => navigateTo(`/surveys/${surveyRef}/telemetry`)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                activeTab === "evaluasi"
                  ? "bg-[#4F46E5] text-white shadow-[0_2px_8px_rgba(79,70,229,0.25)]"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
              }`}
            >
              Evaluasi &amp; PDF
            </button>
            <button
              type="button"
              onClick={() => navigateTo("/history")}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                activeTab === "history"
                  ? "bg-[#4F46E5] text-white shadow-[0_2px_8px_rgba(79,70,229,0.25)]"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
              }`}
            >
              Arsip Histori
            </button>
          </nav>

          {/* Sisi Kanan: Link Pra-Survei, Status Python, Quick Switch Demo, Profil User, & Logout */}
          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href={preSurveyUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Buka Web Pra-Survei BMKG (Tab Baru)"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#4F46E5] border border-indigo-200 text-xs font-bold transition-all"
            >
              <span>↗ Buka Web Pra-Survei</span>
            </a>

            {/* Indikator Python Analytics */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                pythonOnline
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
              title="Status Microservice Python FastAPI (Port 8001)"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  pythonOnline ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                }`}
              />
              <span>{pythonOnline ? "Python Online" : "Python Offline"}</span>
            </div>

            {/* Quick Switch Role/User untuk Demo Dev (hanya dirender bila VITE_ENABLE_DEMO_LOGIN=true) */}
            {ENABLE_DEMO_LOGIN && (
              <div
                className="hidden xl:flex items-center bg-[#F2F4F6] p-0.5 rounded-full border border-slate-200/80 text-[11px]"
                title="Quick Switch Akun Demo (Diambil dari db_survei)"
              >
                <button
                  type="button"
                  disabled={switchingRole}
                  onClick={() => handleQuickSwitch("199408142019021002")}
                  className={`px-2.5 py-1 rounded-full font-semibold transition-all ${
                    user?.role === "USER"
                      ? "bg-white text-[#4F46E5] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  USER: Kevin
                </button>
                <button
                  type="button"
                  disabled={switchingRole}
                  onClick={() => handleQuickSwitch("199905222026031001")}
                  className={`px-2.5 py-1 rounded-full font-semibold transition-all ${
                    user?.role === "ADMIN"
                      ? "bg-white text-[#4F46E5] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  ADMIN: Ahmad
                </button>
              </div>
            )}

            {/* Info Pengguna Aktif & Badge Role dari DB */}
            {user && (
              <div className="flex items-center gap-2 pl-1">
                <div className="hidden sm:flex flex-col text-right">
                  <span className="text-xs font-semibold text-slate-900 leading-tight">
                    {user.name}
                  </span>
                  <span className="text-[10px] text-[#4F46E5] font-bold tracking-wider uppercase leading-tight">
                    Role: {user.role}
                  </span>
                </div>
                <div className="w-8 h-8 rounded-full bg-[#4F46E5] flex items-center justify-center shrink-0 text-white shadow-xs">
                  <span className="material-symbols-outlined text-[18px]">person</span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Keluar dari Sistem"
                  className="p-1.5 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors"
                >
                  <span className="material-symbols-outlined text-[17px]">logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full pt-16 flex-1">
        {/* Sub-header Segmented Switcher saat berada di Tab Evaluasi & PDF */}
        {activeTab === "evaluasi" && (
          <div className="w-full px-4 lg:px-7 pt-5 pb-1 max-w-[1600px] mx-auto">
            <div className="flex items-center bg-[#EDEFF2] p-1.5 rounded-xl max-w-xl mx-auto w-full shadow-inner gap-1">
              <button
                type="button"
                onClick={() => navigateTo(`/surveys/${surveyRef}/telemetry`)}
                className={`px-4 py-2 rounded-lg text-xs flex-1 text-center transition-all inline-flex items-center justify-center gap-1.5 ${
                  activeSubTab === "telemetry"
                    ? "bg-white text-[#4F46E5] font-semibold shadow-sm"
                    : "text-slate-600 hover:text-slate-900 font-medium"
                }`}
              >
                <span>📊</span>
                <span>1. Olah Data Python &amp; Raw Data (.CSV/.TXT)</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo(`/surveys/${surveyRef}/report`)}
                className={`px-4 py-2 rounded-lg text-xs flex-1 text-center transition-all inline-flex items-center justify-center gap-1.5 ${
                  activeSubTab === "report"
                    ? "bg-white text-[#4F46E5] font-semibold shadow-sm"
                    : "text-slate-600 hover:text-slate-900 font-medium"
                }`}
              >
                <span>📄</span>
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
