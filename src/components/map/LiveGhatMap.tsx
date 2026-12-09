import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Flame, MapPin } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, SimulatedBadge } from '@/components/ui/Primitives';

export function LiveGhatMap({ selectedCaseId }: { selectedCaseId?: string }) {
  const { helpdesks, poles, missingReports, foundReports, events } = useSangam();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [showPoles, setShowPoles] = useState(false);
  const [showHotspots, setShowHotspots] = useState(false);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current).setView([17.0005, 81.7704], 14);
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
    if (!group) return;
    group.clearLayers();

    // Safe meeting points
    (events[0]?.safe_meeting_points || []).forEach((smp) => {
      L.circleMarker([smp.lat, smp.lng], {
        radius: 9,
        color: '#059669',
        fillColor: '#34d399',
        fillOpacity: 0.75,
        weight: 2,
      })
        .bindPopup(`<strong>Safe Meeting Point</strong><br/>${smp.name}`)
        .addTo(group);
    });

    // Helpdesks, Police, Medical camps
    helpdesks.forEach((hd) => {
      const color =
        !hd.is_online
          ? '#64748b'
          : hd.desk_type === 'police'
          ? '#1d4ed8'
          : hd.desk_type === 'medical'
          ? '#dc2626'
          : '#0f766e';
      L.circleMarker([hd.lat, hd.lng], {
        radius: 10,
        color: '#ffffff',
        fillColor: color,
        fillOpacity: 0.95,
        weight: 2.5,
      })
        .bindPopup(
          `<strong>${hd.code}: ${hd.name}</strong><br/>Status: ${hd.is_online ? 'ONLINE' : 'OFFLINE'}<br/>Type: ${hd.desk_type}<br/>Active cases: ${hd.active_cases_count}`
        )
        .addTo(group);
    });

    // Location Poles (optional toggle)
    if (showPoles) {
      poles.forEach((p) => {
        L.circleMarker([p.lat, p.lng], {
          radius: 4,
          color: '#ea580c',
          fillColor: '#fb923c',
          fillOpacity: 0.9,
          weight: 1,
        })
          .bindPopup(`<strong>${p.pole_code}</strong><br/>${p.label}`)
          .addTo(group);
      });
    }

    // Missing report markers (last-seen spots only, never continuous tracking)
    missingReports
      .filter((m) => m.last_seen_lat && m.last_seen_lng && m.status !== 'closed')
      .forEach((m) => {
        const isSelected = m.id === selectedCaseId;
        L.circleMarker([m.last_seen_lat!, m.last_seen_lng!], {
          radius: isSelected ? 11 : 7,
          color: '#b91c1c',
          fillColor: m.status === 'reunited' ? '#10b981' : '#ef4444',
          fillOpacity: 0.9,
          weight: isSelected ? 3 : 1.5,
        })
          .bindPopup(
            `<strong>Case ${m.case_code} (${m.status.toUpperCase()})</strong><br/>Last seen: ${m.last_seen_label || '-'}<br/>Age group: ${m.age_group}`
          )
          .addTo(group);
      });

    // Found report markers
    foundReports
      .filter((f) => f.found_lat && f.found_lng && f.status !== 'closed')
      .forEach((f) => {
        L.circleMarker([f.found_lat!, f.found_lng!], {
          radius: 7,
          color: '#d97706',
          fillColor: '#fbbf24',
          fillOpacity: 0.9,
          weight: 2,
        })
          .bindPopup(`<strong>Found ${f.report_code}</strong><br/>${f.found_label || '-'}<br/>Condition: ${f.condition}`)
          .addTo(group);
      });

    // P2 Crowd Hotspot Heatmap overlay
    if (showHotspots) {
      helpdesks.forEach((hd, idx) => {
        const densityRadius = 220 + (hd.active_cases_count + (idx === 0 ? 4 : 1)) * 65;
        L.circle([hd.lat, hd.lng], {
          radius: densityRadius,
          color: '#ea580c',
          fillColor: '#f97316',
          fillOpacity: 0.22,
          weight: 1,
        })
          .bindPopup(`<strong>Hotspot: ${hd.sector}</strong><br/>Estimated crowd pressure zone`)
          .addTo(group);
      });
    }
  }, [helpdesks, poles, missingReports, foundReports, events, showPoles, showHotspots, selectedCaseId]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-teal-700 inline-block" /> Help Point</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-700 inline-block" /> Police</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-600 inline-block" /> Medical / Missing</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-400 inline-block" /> Found</span>
          <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-emerald-400 inline-block" /> Safe Meeting</span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant={showPoles ? 'primary' : 'outline'} onClick={() => setShowPoles(!showPoles)}>
            <MapPin className="w-3.5 h-3.5" />
            30 Ghat Poles
          </Button>
          <Button size="sm" variant={showHotspots ? 'secondary' : 'outline'} onClick={() => setShowHotspots(!showHotspots)}>
            <Flame className="w-3.5 h-3.5" />
            Crowd Heatmap <SimulatedBadge label="P2" />
          </Button>
        </div>
      </div>
      <div ref={mapContainerRef} className="w-full h-[360px] rounded-2xl border border-orange-200 overflow-hidden shadow-inner" />
    </div>
  );
}
