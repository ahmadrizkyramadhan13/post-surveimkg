import React, { useState } from "react";
import { router } from "@inertiajs/react";

interface LoginProps {
  database?: string;
}

export default function Login({ database = "db_survei" }: LoginProps) {
  const [identifier, setIdentifier] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        // ATURAN EMAS #1: Hanya mengirim identifier & password (tanpa role)
        body: JSON.stringify({
          identifier,
          password,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.message || "NIP/Email atau kata sandi tidak sesuai");
        setLoading(false);
        return;
      }

      router.visit(data.redirectUrl || "/dashboard");
    } catch {
      setErrorMsg("Gagal menghubungi server autentikasi. Periksa koneksi Anda.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4 py-6 antialiased text-slate-900">
      <main className="w-full max-w-[960px] bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Panel Kiri: Identitas BMKG & Alur Kerja */}
        <div className="lg:col-span-6 bg-slate-50 p-6 sm:p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200">
          <div>
            {/* Brand Header Resmi BMKG */}
            <div className="flex items-center gap-3">
              <img
                src="/images/logo-bmkg.png"
                alt="Logo Resmi BMKG"
                className="h-11 w-auto object-contain shrink-0"
              />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold tracking-tight text-slate-900 leading-none">
                    BMKG Pasca-Survei
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Telemetri
                  </span>
                </div>
                <span className="text-xs text-slate-500 mt-1">
                  Badan Meteorologi, Klimatologi, dan Geofisika
                </span>
              </div>
            </div>

            {/* Judul & Ringkasan */}
            <div className="mt-6 mb-5">
              <h1 className="text-xl sm:text-[22px] font-semibold text-slate-900 tracking-tight leading-snug">
                Portal Pengolahan Data &amp; Pelaporan Pasca-Survei
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-600 mt-2 leading-relaxed">
                Sistem repositori raw data sensor, komputasi statistik interkomparasi Python, dan
                arsip laporan survei lapangan BMKG.
              </p>
            </div>

            {/* 3 Langkah Alur Kerja Ringkas */}
            <div className="space-y-2.5">
              <div className="bg-white rounded-xl px-3.5 py-3 border border-slate-200 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 text-slate-700">
                  <span className="material-symbols-outlined text-[18px]">photo_camera</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-[13px] font-semibold text-slate-900 leading-snug">
                    1. Input Kegiatan &amp; Dokumentasi Foto
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                    Realisasi jadwal aktual (WIB), koordinat WGS-84, dan galeri foto lapangan.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl px-3.5 py-3 border border-slate-200 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 text-slate-700">
                  <span className="material-symbols-outlined text-[18px]">analytics</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-[13px] font-semibold text-slate-900 leading-snug">
                    2. Olah Data Python &amp; Repositori Raw CSV
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                    Statistik Pearson r, MAE, RMSE, dan Bland-Altman dengan validasi SHA-256.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl px-3.5 py-3 border border-slate-200 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0 text-slate-700">
                  <span className="material-symbols-outlined text-[18px]">description</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-[13px] font-semibold text-slate-900 leading-snug">
                    3. Laporan PDF A4 &amp; Arsip Histori
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                    Cetak laporan pelaksanaan dan teknis beserta arsip survei terpublikasi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-5 mt-5 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-500">
            <span className="material-symbols-outlined text-[16px] text-slate-400">
              verified_user
            </span>
            <span>Deputi Bidang Instrumentasi, Kalibrasi, Rekayasa &amp; Jaringan Komunikasi</span>
          </div>
        </div>

        {/* Panel Kanan: Form Masuk */}
        <div className="lg:col-span-6 bg-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="mb-5">
              <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
                Masuk ke Sistem
              </h2>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-1">
                Gunakan NIP atau email kedinasan BMKG. Peran akun ditentukan otomatis dari basis
                data.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[17px] text-rose-600 shrink-0">
                  error
                </span>
                <span>{errorMsg}</span>
              </div>
            )}

            <form className="space-y-4" onSubmit={submitLogin}>
              {/* Input NIP / Email Kedinasan */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    className="text-xs font-medium text-slate-700"
                    htmlFor="nipInput"
                  >
                    NIP / Email Kedinasan
                  </label>
                  <span className="text-[11px] text-slate-400">NIP 18 digit atau @bmkg.go.id</span>
                </div>
                <div className="relative">
                  <input
                    id="nipInput"
                    name="identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Masukkan NIP atau email kedinasan"
                    className="w-full h-10 pl-3.5 pr-9 text-[13px] bg-white border border-slate-300 rounded-lg focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15 transition-colors outline-none text-slate-900 placeholder:text-slate-400"
                  />
                  <span className="material-symbols-outlined absolute right-3 top-2.5 text-[18px] text-slate-400 pointer-events-none">
                    person
                  </span>
                </div>
              </div>

              {/* Input Kata Sandi */}
              <div>
                <label
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                  htmlFor="passwordInput"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="passwordInput"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full h-10 pl-3.5 pr-10 text-[13px] bg-white border border-slate-300 rounded-lg focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-600/15 transition-colors outline-none text-slate-900 placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    title="Tampilkan / Sembunyikan Kata Sandi"
                    className="absolute right-2.5 top-2 p-1 text-slate-400 hover:text-slate-700 focus:outline-none transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Ingat Sesi */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5] accent-[#4F46E5] cursor-pointer"
                  />
                  <span className="text-xs text-slate-600">Ingat sesi saya di perangkat ini</span>
                </label>
              </div>

              {/* Tombol Masuk */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-60 text-white text-[13px] font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-600/30"
              >
                {loading ? (
                  <>
                    <span className="inline-block animate-spin w-4 h-4 rounded-full border-2 border-white border-t-transparent" />
                    <span>Memverifikasi Akses...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Sistem</span>
                    <span className="material-symbols-outlined text-[17px]">arrow_forward</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
              <span>Python Analytics &amp; Node Server</span>
            </span>
            <span className="font-mono text-[11px] text-slate-500">{database}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
