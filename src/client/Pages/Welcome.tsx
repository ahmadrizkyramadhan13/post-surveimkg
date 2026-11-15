import React from "react";
import { Activity, Database, Server } from "lucide-react";

interface WelcomeProps {
  systemName: string;
  version: string;
  database: string;
  webPort: number;
  analyticsPort: number;
}

export default function Welcome({
  systemName,
  version,
  database,
  webPort,
  analyticsPort,
}: WelcomeProps) {
  return (
    <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-white border border-[#E5E7EB] rounded-[18px] shadow-sm p-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#4F46E5]/10 text-[#4F46E5] text-xs font-semibold mb-4">
          <span>FASE 0 • SCAFFOLD STANDALONE</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-2">{systemName}</h1>
        <p className="text-sm text-slate-600 mb-6">
          Arsitektur Mandiri ({version}) dengan tema visual Canto Light (#4F46E5) siap melanjutkan ke Fase 1.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 mb-1">
              <Server className="w-4 h-4 text-[#4F46E5]" />
              <span>Web Server</span>
            </div>
            <p className="text-slate-600">Port {webPort} (Express + Inertia)</p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 mb-1">
              <Activity className="w-4 h-4 text-[#4F46E5]" />
              <span>Python Analytics</span>
            </div>
            <p className="text-slate-600">Port {analyticsPort} (FastAPI)</p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 mb-1">
              <Database className="w-4 h-4 text-[#4F46E5]" />
              <span>Database</span>
            </div>
            <p className="text-slate-600">MySQL ({database})</p>
          </div>
        </div>
      </div>
    </div>
  );
}
