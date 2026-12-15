import React, { useState } from "react";
import { router } from "@inertiajs/react";

interface LoginProps {
  database?: string;
}

const ENABLE_DEMO_LOGIN = import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true";

export default function Login({ database = "db_survei" }: LoginProps) {
  const [selectedDemo, setSelectedDemo] = useState<"user" | "admin">("user");
  const [identifier, setIdentifier] = useState<string>(
    ENABLE_DEMO_LOGIN ? "johanes.kevin@bmkg.go.id" : ""
  );
  const [password, setPassword] = useState<string>(
    ENABLE_DEMO_LOGIN ? "User@Bmkg2026" : ""
  );
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  /**
   * 1-Klik Autofill untuk kemudahan Demo (hanya aktif saat VITE_ENABLE_DEMO_LOGIN === "true"):
   * HANYA mengisi input Email/NIP & Kata Sandi. Tidak mengirim role ke backend.
   */
  const applyDemoAccount = (target: "user" | "admin") => {
    setSelectedDemo(target);
    setErrorMsg(null);
    if (target === "user") {
      setIdentifier("johanes.kevin@bmkg.go.id");
      setPassword("User@Bmkg2026");
    } else {
      setIdentifier("ahmad.rizky@bmkg.go.id");
      setPassword("Admin@Bmkg2026");
    }
  };

  const submitLogin = async (e: React.FormEvent, ssoMock = false) => {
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
          ssoMock,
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
    <div className="min-h-screen bg-[#EEF2F6] flex items-center justify-center p-4 sm:p-6 lg:p-10 antialiased text-slate-800">
      {/* Centered 50/50 Split Card Container */}
      <main className="w-full max-w-[1140px] bg-white rounded-3xl border border-slate-200/90 shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        {/* PANEL KIRI (50% Lebar, Soft Indigo #F0F3FF) */}
        <div className="bg-[#F0F3FF] p-8 sm:p-10 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-indigo-100/80">
          <div>
            {/* Header Brand */}
            <div className="flex items-center gap-3 mb-2">
              <div className="w-12 h-12 rounded-2xl bg-[#4F46E5] flex items-center justify-center shadow-md shadow-indigo-500/25 shrink-0">
                <span className="material-symbols-outlined text-white text-2xl">radar</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-xl font-extrabold tracking-tight text-slate-900 leading-none">
                    BMKG
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-emerald-100 text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    PASCA-SURVEI
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-500 mt-1">
                  Badan Meteorologi, Klimatologi, dan Geofisika
                </span>
              </div>
            </div>

            {/* Konten Tengah: Judul & Deskripsi */}
            <div className="mt-8 mb-6">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-snug">
                Portal Pengolahan Data &amp; Laporan Pasca-Survei BMKG
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-2.5 leading-relaxed">
                Sistem Informasi Repositori Raw Data, Komputasi Statistik Python, dan Dokumentasi
                Histori Survei BMKG
              </p>
            </div>

            {/* 3 Kartu Langkah Putih */}
            <div className="space-y-3.5">
              {/* Kartu 1 */}
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-indigo-100/90 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 text-[#4F46E5]">
                  <span className="material-symbols-outlined text-xl">photo_camera</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    1. Input Kegiatan &amp; Dokumentasi Foto
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Pencatatan realisasi jadwal aktual, koordinat lokasi stasiun, dan galeri foto
                    lapangan.
                  </p>
                </div>
              </div>

              {/* Kartu 2 */}
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-indigo-100/90 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 text-[#4F46E5]">
                  <span className="material-symbols-outlined text-xl">analytics</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    2. Olah Data Python &amp; Repositori Raw CSV
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Komputasi metrik Pearson, MAE, RMSE &amp; Bland-Altman otomatis dengan validasi
                    SHA-256.
                  </p>
                </div>
              </div>

              {/* Kartu 3 */}
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-indigo-100/90 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0 text-[#4F46E5]">
                  <span className="material-symbols-outlined text-xl">description</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    3. Laporan PDF &amp; Portal Arsip Histori
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Pencetakan laporan A4 ber-peta OpenStreetMap serta publikasi arsip terverifikasi
                    Admin.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Kiri */}
          <div className="pt-6 mt-6 border-t border-indigo-100/80 flex items-center gap-2">
            <span className="material-symbols-outlined text-slate-400 text-[18px]">
              verified_user
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Deputi Bidang Instrumentasi, Kalibrasi, Rekayasa &amp; Jaringan Komunikasi BMKG
            </span>
          </div>
        </div>

        {/* PANEL KANAN (50% Lebar, Latar Belakang Putih #FFFFFF) */}
        <div className="bg-white p-8 sm:p-10 lg:p-12 flex flex-col justify-between">
          <div>
            {/* Header Form */}
            <div className="mb-5">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Masuk ke Akun Anda
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Gunakan kredensial NIP resmi BMKG. Peran (USER / ADMIN) ditentukan otomatis dari
                basis data.
              </p>
            </div>

            {/* QUICK DEMO SWITCHER (1-KLIK AUTOFILL) — hanya dirender bila VITE_ENABLE_DEMO_LOGIN=true */}
            {ENABLE_DEMO_LOGIN && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mb-5">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] font-bold text-slate-600 tracking-wider uppercase flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#4F46E5]">bolt</span>
                    QUICK DEMO SWITCHER (1-KLIK AUTOFILL)
                  </span>
                  <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full font-mono">
                    {database}
                  </span>
                </div>

                {/* Grid 2 Kartu Demo */}
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Kartu User: Johanes Kevin */}
                  <button
                    type="button"
                    onClick={() => applyDemoAccount("user")}
                    className={`text-left p-3 rounded-xl transition-all flex flex-col justify-between relative cursor-pointer focus:outline-none ${
                      selectedDemo === "user"
                        ? "border-2 border-[#4F46E5] bg-indigo-50/50"
                        : "border border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/80"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                        USER (Tim Survei)
                      </span>
                      {selectedDemo === "user" && (
                        <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                          check_circle
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-xs text-slate-900 truncate">
                      Johanes Kevin, S.Tr.Inst
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      199408142019021002
                    </div>
                  </button>

                  {/* Kartu Admin: Ahmad Rizky Ramadhan */}
                  <button
                    type="button"
                    onClick={() => applyDemoAccount("admin")}
                    className={`text-left p-3 rounded-xl transition-all flex flex-col justify-between relative cursor-pointer focus:outline-none ${
                      selectedDemo === "admin"
                        ? "border-2 border-[#4F46E5] bg-indigo-50/50"
                        : "border border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/80"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-[10px] font-bold text-[#4F46E5] uppercase tracking-wide">
                        ADMIN (Verifikator)
                      </span>
                      {selectedDemo === "admin" && (
                        <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
                          check_circle
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-xs text-slate-900 truncate">
                      Ahmad Rizky Ramadhan
                    </div>
                    <div className="text-[11px] font-mono text-indigo-900/80 mt-0.5">
                      199905222026031001
                    </div>
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-rose-600">error</span>
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Form Autentikasi (Tanpa Role Selector) */}
            <form className="space-y-4" onSubmit={(e) => submitLogin(e, false)}>
              {/* Input NIP / Email Kedinasan */}
              <div>
                <label
                  className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between"
                  htmlFor="nipInput"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-slate-500">
                      badge
                    </span>
                    NIP / Email Kedinasan
                  </span>
                  <span className="text-[11px] text-slate-400 font-normal">
                    Format NIP 18 Digit
                  </span>
                </label>
                <div className="relative">
                  <input
                    id="nipInput"
                    name="identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Masukkan NIP atau email @bmkg.go.id"
                    className="w-full h-11 pl-4 pr-10 text-xs sm:text-sm font-medium bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-100 transition-all outline-none text-slate-900"
                  />
                  <span className="material-symbols-outlined absolute right-3.5 top-3 text-[18px] text-slate-400 pointer-events-none">
                    person
                  </span>
                </div>
              </div>

              {/* Input Kata Sandi */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                    htmlFor="passwordInput"
                  >
                    <span className="material-symbols-outlined text-[16px] text-slate-500">
                      lock
                    </span>
                    Kata Sandi
                  </label>
                  {ENABLE_DEMO_LOGIN && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      Demo Aktif
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="passwordInput"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••••••"
                    className="w-full h-11 pl-4 pr-10 text-xs sm:text-sm font-medium bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:border-[#4F46E5] focus:ring-2 focus:ring-indigo-100 transition-all outline-none text-slate-900 tracking-wider"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    title="Tampilkan / Sembunyikan Kata Sandi"
                    className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-slate-700 focus:outline-none transition-colors"
                  >
                    <span className="material-symbols-outlined text-[19px]">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Baris Opsi: Checkbox & Lupa Sandi */}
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
                {ENABLE_DEMO_LOGIN && (
                  <span className="text-xs font-semibold text-[#4F46E5]">
                    {selectedDemo === "admin"
                      ? "Sandi Demo: Admin@Bmkg2026"
                      : "Sandi Demo: User@Bmkg2026"}
                  </span>
                )}
              </div>

              {/* Tombol Aksi Utama */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold rounded-xl shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] focus:outline-none"
              >
                {loading ? (
                  <>
                    <span className="inline-block animate-spin w-4 h-4 rounded-full border-2 border-white border-t-transparent" />
                    <span>Memverifikasi Akses...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Sistem</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </>
                )}
              </button>

              {/* Tombol SSO Opsional Sekunder */}
              <button
                type="button"
                disabled={loading}
                onClick={(e) => submitLogin(e, true)}
                className="w-full h-11 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-medium text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.99] focus:outline-none"
              >
                <span className="material-symbols-outlined text-[18px] text-indigo-600">
                  security
                </span>
                <span>Masuk dengan SSO BMKG (Intranet Terpadu)</span>
              </button>
            </form>
          </div>

          {/* Footer Kanan */}
          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-center text-center">
            <p className="text-xs text-slate-400 flex items-center justify-center gap-1.5 leading-snug">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              <span>
                v5.1 • Terhubung ke Python Analytics &amp; Node Server Kemayoran (
                <span className="font-mono text-slate-500">{database}</span>)
              </span>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
