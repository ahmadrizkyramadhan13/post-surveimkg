import React, { useEffect, useRef } from "react";
import L from "leaflet";

interface MiniMapPickerProps {
  latitude: number;
  longitude: number;
  locationLabel?: string;
  stationCode?: string | null;
  readOnly?: boolean;
  onChange: (lat: number, lon: number) => void;
}

function isValidCoord(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

function createSensorPinIcon() {
  return L.divIcon({
    className: "bmkg-picker-pin",
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;transform:translate(-50%,-50%);">
        <span style="position:absolute;width:34px;height:34px;border-radius:9999px;background:rgba(79,70,229,0.22);border:1.5px solid rgba(79,70,229,0.45);"></span>
        <div style="width:26px;height:26px;border-radius:9999px;background:#4F46E5;color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(79,70,229,0.45);border:2.5px solid #ffffff;">
          <span class="material-symbols-outlined" style="font-size:15px;">sensors</span>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export default function MiniMapPicker({
  latitude,
  longitude,
  locationLabel,
  stationCode,
  readOnly = false,
  onChange,
}: MiniMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const readOnlyRef = useRef(readOnly);

  onChangeRef.current = onChange;
  readOnlyRef.current = readOnly;

  const safeLat = isValidCoord(latitude, longitude) ? latitude : -6.155;
  const safeLon = isValidCoord(latitude, longitude) ? longitude : 106.84;

  // Inisialisasi Leaflet Mini-Map Picker
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [safeLat, safeLon],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    const marker = L.marker([safeLat, safeLon], {
      icon: createSensorPinIcon(),
      draggable: !readOnlyRef.current,
    }).addTo(map);

    marker.on("dragend", () => {
      if (readOnlyRef.current) return;
      const pos = marker.getLatLng();
      onChangeRef.current(
        Number(pos.lat.toFixed(6)),
        Number(pos.lng.toFixed(6))
      );
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (readOnlyRef.current) return;
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLon = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLon]);
      onChangeRef.current(nextLat, nextLon);
    });

    mapRef.current = map;
    markerRef.current = marker;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sinkronkan mode draggable jika status readOnly berubah
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    if (marker.dragging) {
      if (readOnly) {
        marker.dragging.disable();
      } else {
        marker.dragging.enable();
      }
    }
  }, [readOnly]);

  // Sinkronkan posisi marker & peta saat koordinat diperbarui dari dropdown stasiun / input teks
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !isValidCoord(latitude, longitude)) return;

    const current = marker.getLatLng();
    if (
      Math.abs(current.lat - latitude) > 1e-6 ||
      Math.abs(current.lng - longitude) > 1e-6
    ) {
      marker.setLatLng([latitude, longitude]);
      map.panTo([latitude, longitude], { animate: true });
    }
  }, [latitude, longitude]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[16px] text-[#4F46E5]">
            map
          </span>
          <span>Mini-Map Picker Lokasi Survei (WGS-84)</span>
        </span>
        {readOnly ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
            <span className="material-symbols-outlined text-[12px]">lock</span>
            Read-Only
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Klik Peta / Geser Pin
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-[220px] rounded-2xl overflow-hidden border border-[#E5E7EB] shadow-sm bg-slate-100">
        <div
          ref={containerRef}
          className={`w-full h-full min-h-[220px] ${
            readOnly ? "cursor-default" : "cursor-crosshair"
          }`}
        />

        {/* Overlay Badge Koordinat Aktif */}
        <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] px-2.5 py-1 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200/80 shadow-xs text-[10px] font-semibold text-slate-800">
          {stationCode ? `${stationCode} • WGS-84` : "Koordinat WGS-84"}
        </div>

        <div className="pointer-events-none absolute bottom-7 left-2.5 z-[400] max-w-[85%] px-2.5 py-1.5 rounded-xl bg-slate-900/80 backdrop-blur-sm text-white shadow-md">
          <div className="flex items-center gap-1 text-[11px] font-mono font-bold text-emerald-300">
            <span className="material-symbols-outlined text-[14px]">
              location_on
            </span>
            <span>
              {safeLat.toFixed(6)}, {safeLon.toFixed(6)}
            </span>
          </div>
          {locationLabel && (
            <div className="text-[10px] text-slate-200 truncate mt-0.5">
              {locationLabel}
            </div>
          )}
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {readOnly
            ? "Pin koordinat terkunci permanen."
            : "Klik titik pada peta untuk memperbarui Latitude & Longitude otomatis."}
        </span>
        <span className="text-[10px] text-slate-500 font-medium">
          © OpenStreetMap contributors
        </span>
      </div>
    </div>
  );
}
