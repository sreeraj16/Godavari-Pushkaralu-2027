import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Accessibility,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  QrCode,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Select } from '@/components/ui/Primitives';
import { fetchFacilities } from '@/lib/assistant/client';
import type { AssistantLanguageCode, FacilityType, PilgrimFacility } from '@/types/assistant';

const TYPE_FILTERS: Array<{ id: FacilityType | 'all'; label: string; emoji: string }> = [
  { id: 'all', label: 'All', emoji: '📍' },
  { id: 'water', label: 'Water', emoji: '💧' },
  { id: 'toilet', label: 'Toilets', emoji: '🚻' },
  { id: 'medical', label: 'Medical', emoji: '🏥' },
  { id: 'ghat', label: 'Ghats', emoji: '🛕' },
  { id: 'help_point', label: 'Help Desk', emoji: '🛟' },
  { id: 'parking', label: 'Parking', emoji: '🅿️' },
  { id: 'transport', label: 'Bus/Train', emoji: '🚌' },
  { id: 'food', label: 'Food', emoji: '🍲' },
  { id: 'cloakroom', label: 'Cloakroom', emoji: '🎒' },
];

export function FacilityFinder({
  initialType = 'all',
  assistantLang,
}: {
  initialType?: FacilityType | 'all';
  assistantLang?: AssistantLanguageCode;
}) {
  const { poles, helpdesks, language, activePoleCode, setActivePoleCode, isOffline, addToast } = useSangam();
  const displayLang = assistantLang || language || 'en';

  const [selectedType, setSelectedType] = useState<FacilityType | 'all'>(initialType);
  const [selectedGhat, setSelectedGhat] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [facilities, setFacilities] = useState<PilgrimFacility[]>([]);
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string; pole_code?: string }>({
    lat: 17.0005,
    lng: 81.7704,
    label: 'Pushkar Ghat Main',
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    fetchFacilities({
      type: selectedType === 'all' ? undefined : selectedType,
      pole_code: activePoleCode || undefined,
      ghat_name: selectedGhat || undefined,
      lat: gpsCoords?.lat,
      lng: gpsCoords?.lng,
      isOffline,
    })
      .then((res) => {
        setFacilities(res.facilities);
        setOrigin(res.origin);
      })
      .catch(() => {});
  }, [selectedType, activePoleCode, selectedGhat, gpsCoords, isOffline]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current).setView([origin.lat, origin.lng], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    // Origin marker
    L.circleMarker([origin.lat, origin.lng], {
      radius: 10,
      color: '#ea580c',
      fillColor: '#fb923c',
      fillOpacity: 0.95,
      weight: 3,
    })
      .bindPopup(`<strong>You are here</strong><br/>${origin.label}`)
      .addTo(group);

    facilities.forEach((f) => {
      const color =
        f.type === 'medical'
          ? '#dc2626'
          : f.type === 'water'
          ? '#0284c7'
          : f.type === 'toilet'
          ? '#7c3aed'
          : f.type === 'police'
          ? '#1d4ed8'
          : '#0f766e';
      const title = f.name_i18n?.[displayLang] || f.name_i18n?.en || f.ghat_name;
      L.circleMarker([f.lat, f.lng], {
        radius: 8,
        color: '#ffffff',
        fillColor: color,
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(
          `<strong>${title}</strong><br/>Type: ${f.type.toUpperCase()} • Status: ${f.status.toUpperCase()}<br/>Hours: ${f.opens}-${f.closes}<br/>Distance: ${f.distance_m ?? 0}m`
        )
        .addTo(group);
    });
  }, [facilities, origin, displayLang]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      addToast('GPS unavailable on this browser. Select a Ghat Pole instead.', 'info');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setActivePoleCode('');
        setSelectedGhat('');
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        addToast('Using current GPS location for distances.', 'success');
      },
      () => {
        addToast('Location permission denied. Select a Ghat Pole or Ghat above.', 'warning');
      }
    );
  };

  const activePole = useMemo(
    () => poles.find((p) => p.pole_code === activePoleCode),
    [poles, activePoleCode]
  );

  return (
    <div className="space-y-4">
      <Card className="space-y-3 border-teal-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading font-bold text-lg text-teal-950 flex items-center gap-2">
              <Compass className="w-5 h-5 text-orange-600" />
              Find Nearest Pilgrim Facilities
            </h2>
            <p className="text-xs text-slate-600">
              Deterministic verified locations, open/crowded status, timings, and walking distance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
              {isOffline ? 'Offline Directory Active' : 'PWA Offline Cached'}
            </span>
            {activePole && (
              <span className="px-3 py-1.5 rounded-xl bg-orange-100 text-orange-950 border border-orange-300 text-xs font-bold flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-orange-700" />
                You are at {activePole.pole_code} ({activePole.label})
              </span>
            )}
          </div>
        </div>

        {/* Location Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Ghat Pole QR Location</label>
            <Select
              aria-label="Select Ghat Pole QR"
              value={activePoleCode}
              onChange={(e) => {
                setGpsCoords(null);
                setSelectedGhat('');
                setActivePoleCode(e.target.value);
              }}
              className="min-h-[44px] text-xs"
            >
              <option value="">-- Select / Scan Pole QR --</option>
              {poles.map((p) => (
                <option key={p.id} value={p.pole_code}>
                  {p.pole_code} • {p.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">Or Select Ghat</label>
            <Select
              aria-label="Select Ghat"
              value={selectedGhat}
              onChange={(e) => {
                setGpsCoords(null);
                setActivePoleCode('');
                setSelectedGhat(e.target.value);
              }}
              className="min-h-[44px] text-xs"
            >
              <option value="">Pushkar Ghat (Default)</option>
              <option value="Pushkar Ghat">Pushkar Ghat</option>
              <option value="Kotilingala Ghat">Kotilingala Ghat</option>
              <option value="Saraswati Ghat">Saraswati Ghat</option>
              <option value="Markandeya Ghat">Markandeya Ghat</option>
              <option value="Kovvur Bank">Kovvur West Bank</option>
              <option value="Dowleswaram">Dowleswaram</option>
            </Select>
          </div>

          <div className="flex items-end">
            <Button type="button" variant="outline" onClick={handleUseGps} className="w-full min-h-[44px]">
              <Navigation className="w-4 h-4 text-teal-700" /> Use Current GPS
            </Button>
          </div>
        </div>

        {/* Type Filter Buttons (>= 44px touch targets) */}
        <div className="flex flex-wrap gap-1.5">
          {TYPE_FILTERS.map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => setSelectedType(tf.id)}
              className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                selectedType === tf.id
                  ? 'bg-teal-800 text-white border-teal-800 shadow-sm'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{tf.emoji}</span>
              <span>{tf.label}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-6 p-2 space-y-2">
          <div ref={mapContainerRef} className="w-full h-[360px] rounded-2xl border border-orange-200 overflow-hidden" />
          {helpdesks.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                Offline Help Point Directory ({helpdesks.length} Booths Cached)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                {helpdesks.slice(0, 6).map((hd) => (
                  <div key={hd.id} className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-900 truncate">{hd.code} • {hd.sector}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${hd.is_online ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                      {hd.is_online ? 'OPEN' : 'OFFLINE'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6 space-y-2.5 max-h-[385px] overflow-y-auto">
          <div className="text-xs font-bold text-slate-700 flex items-center justify-between">
            <span>Showing {facilities.length} nearest verified facilities from {origin.label}</span>
          </div>
          {facilities.map((f) => {
            const name = f.name_i18n?.[displayLang] || f.name_i18n?.en || f.ghat_name;
            const distText =
              f.distance_m != null
                ? f.distance_m >= 1000
                  ? `${(f.distance_m / 1000).toFixed(1)} km`
                  : `${f.distance_m} m`
                : 'Nearby';
            return (
              <div key={f.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 text-sm">{name}</div>
                  <div className="flex items-center gap-1.5">
                    {f.is_demo && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">DEMO</span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-bold">{distText}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                        f.status === 'open'
                          ? 'bg-emerald-100 text-emerald-800'
                          : f.status === 'crowded'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {f.status}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-orange-600" /> {f.ghat_name}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-teal-700" /> {f.opens} – {f.closes}
                  </span>
                  {f.accessibility?.wheelchair && (
                    <span className="inline-flex items-center gap-1 text-teal-800 font-semibold">
                      <Accessibility className="w-3.5 h-3.5" /> Wheelchair
                    </span>
                  )}
                </div>
                <div className="pt-1">
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${f.lat}&mlon=${f.lng}#map=17/${f.lat}/${f.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-teal-800 font-bold hover:underline"
                  >
                    Open Map Directions <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
