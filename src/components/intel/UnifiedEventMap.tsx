import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { canSeeMissingDetails, CROWD_ENABLED, TRAFFIC_ENABLED, AMBULANCE_ENABLED } from '@/lib/intel/config';
import type { PilgrimFacility } from '@/types/assistant';
import type {
  AmbulanceRouteOption,
  AmbulanceUnit,
  CrowdEvent,
  Incident,
  IntelAlert,
  MonitoringZone,
  RoadSegment,
} from '@/types/intel';

export function SourceBadge({ kind }: { kind: 'live' | 'simulated' | 'historical' | 'uncalibrated' }) {
  const styles = {
    live: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    simulated: 'bg-amber-100 text-amber-900 border-amber-300',
    historical: 'bg-slate-200 text-slate-800 border-slate-300',
    uncalibrated: 'bg-purple-100 text-purple-900 border-purple-300',
  };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${styles[kind]}`}>
      {kind}
    </span>
  );
}

export function UnifiedEventMap({
  zones,
  crowdEvents,
  incidents,
  ambulances,
  roads,
  alerts,
  medicalFacilities,
  activeRoute,
  onSelectIncident,
}: {
  zones: MonitoringZone[];
  crowdEvents: CrowdEvent[];
  incidents: Incident[];
  ambulances: AmbulanceUnit[];
  roads: RoadSegment[];
  alerts: IntelAlert[];
  medicalFacilities: PilgrimFacility[];
  activeRoute?: AmbulanceRouteOption | null;
  onSelectIncident?: (inc: Incident) => void;
}) {
  const { user, helpdesks, poles, missingReports, foundReports } = useSangam();
  const [layers, setLayers] = useState({
    crowd: CROWD_ENABLED,
    incidents: true,
    ambulances: AMBULANCE_ENABLED,
    medical: true,
    helpPoints: true,
    poles: false,
    roads: TRAFFIC_ENABLED,
    missing: canSeeMissingDetails(user?.role),
    alerts: true,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView([17.0005, 81.7704], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    const grp = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = grp;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const grp = layerRef.current;
    if (!grp) return;
    grp.clearLayers();

    // 1. Crowd Zones
    if (layers.crowd) {
      zones.forEach((z) => {
        const latest = crowdEvents.find((c) => c.zone_id === z.id);
        const risk = latest?.risk_level || 'low';
        const color =
          risk === 'critical' ? '#dc2626' : risk === 'high' ? '#ea580c' : risk === 'moderate' ? '#d97706' : '#059669';
        L.polygon(z.polygon, { color, fillColor: color, fillOpacity: 0.22, weight: 2 })
          .bindPopup(
            `<strong>${z.name}</strong><br/>Risk: ${risk.toUpperCase()} • Count: ${latest?.people_count ?? 0}<br/>Density: ${latest?.density_value ?? 0} ${latest?.density_unit || 'relative'} ${z.calibration ? '(calibrated)' : '(UNCALIBRATED)'}<br/>Source: ${(latest?.source || 'simulated').toUpperCase()}`
          )
          .addTo(grp);
      });
    }

    // 2. Roads / Traffic
    if (layers.roads) {
      roads.forEach((r) => {
        const color =
          r.status === 'blocked' ? '#b91c1c' : r.status === 'congested' ? '#d97706' : r.status === 'diversion' ? '#2563eb' : '#10b981';
        L.polyline(r.geometry, { color, weight: r.status === 'open' ? 4 : 6, dashArray: r.status === 'diversion' ? '8 6' : undefined })
          .bindPopup(`<strong>${r.name}</strong><br/>Status: ${r.status.toUpperCase()} (${r.status_source.toUpperCase()})`)
          .addTo(grp);
      });
    }

    // 3. Active Recommended Route Overlay
    if (activeRoute && activeRoute.waypoints.length > 1) {
      L.polyline(activeRoute.waypoints, { color: '#0ea5e9', weight: 6, opacity: 0.9, dashArray: '10 6' })
        .bindPopup(`<strong>Recommended Route (${activeRoute.routing_engine})</strong><br/>ETA: ${Math.round(activeRoute.eta_seconds / 60)} min`)
        .addTo(grp);
    }

    // 4. Help Points & Poles
    if (layers.helpPoints) {
      helpdesks.forEach((hd) => {
        L.circleMarker([hd.lat, hd.lng], { radius: 8, color: '#fff', fillColor: '#0f766e', fillOpacity: 0.95, weight: 2 })
          .bindPopup(`<strong>${hd.code}: ${hd.name}</strong><br/>Status: ${hd.is_online ? 'ONLINE' : 'OFFLINE'} (LIVE)`)
          .addTo(grp);
      });
    }
    if (layers.poles) {
      poles.forEach((p) => {
        L.circleMarker([p.lat, p.lng], { radius: 4, color: '#ea580c', fillColor: '#fb923c', fillOpacity: 0.85, weight: 1 })
          .bindPopup(`<strong>${p.pole_code}</strong><br/>${p.label}`)
          .addTo(grp);
      });
    }

    // 5. Medical Facilities
    if (layers.medical) {
      medicalFacilities.forEach((m) => {
        L.circleMarker([m.lat, m.lng], { radius: 9, color: '#fff', fillColor: '#e11d48', fillOpacity: 0.9, weight: 2 })
          .bindPopup(`<strong>Medical: ${m.name_i18n?.en || m.ghat_name}</strong><br/>Status: ${m.status.toUpperCase()} (${m.is_demo ? 'SIMULATED' : 'LIVE'})`)
          .addTo(grp);
      });
    }

    // 6. Ambulances
    if (layers.ambulances) {
      ambulances.forEach((a) => {
        const fill = a.status === 'available' ? '#0284c7' : a.status === 'dispatched' ? '#9333ea' : '#64748b';
        L.circleMarker([a.lat, a.lng], { radius: 9, color: '#fff', fillColor: fill, fillOpacity: 0.95, weight: 2.5 })
          .bindPopup(`<strong>🚑 ${a.callsign}</strong><br/>${a.capability.toUpperCase()} • ${a.status.toUpperCase()} (${a.source.toUpperCase()})`)
          .addTo(grp);
      });
    }

    // 7. Incidents
    if (layers.incidents) {
      incidents
        .filter((i) => i.status !== 'resolved')
        .forEach((inc) => {
          const fill = inc.severity === 'critical' ? '#991b1b' : inc.severity === 'high' ? '#ea580c' : '#eab308';
          const marker = L.circleMarker([inc.lat, inc.lng], { radius: 8, color: '#0f172a', fillColor: fill, fillOpacity: 0.95, weight: 2 })
            .bindPopup(
              `<strong>${inc.code} [${inc.category}]</strong><br/>Severity: ${inc.severity.toUpperCase()} • Status: ${inc.status.toUpperCase()}<br/>${inc.description}<br/>Source: ${inc.data_source_kind.toUpperCase()}`
            )
            .addTo(grp);
          if (onSelectIncident) {
            marker.on('click', () => onSelectIncident(inc));
          }
        });
    }

    // 8. Missing/Found markers (Privacy-limited by role)
    if (layers.missing && canSeeMissingDetails(user?.role)) {
      missingReports
        .filter((m) => m.last_seen_lat && m.last_seen_lng && m.status !== 'closed')
        .forEach((m) => {
          L.circleMarker([m.last_seen_lat!, m.last_seen_lng!], { radius: 6, color: '#7f1d1d', fillColor: '#f87171', fillOpacity: 0.85, weight: 1.5 })
            .bindPopup(`<strong>Missing Case ${m.case_code}</strong><br/>Status: ${m.status.toUpperCase()} (PII protected)`)
            .addTo(grp);
        });
      foundReports
        .filter((f) => f.found_lat && f.found_lng && f.status !== 'closed')
        .forEach((f) => {
          L.circleMarker([f.found_lat!, f.found_lng!], { radius: 6, color: '#b45309', fillColor: '#fcd34d', fillOpacity: 0.85, weight: 1.5 })
            .bindPopup(`<strong>Found ${f.report_code}</strong><br/>Condition: ${f.condition}`)
            .addTo(grp);
        });
    }

    // 9. Alerts
    if (layers.alerts) {
      alerts
        .filter((a) => a.status !== 'resolved' && a.target_geom)
        .forEach((a) => {
          L.circle([a.target_geom!.lat, a.target_geom!.lng], {
            radius: a.target_geom!.radius_m || 250,
            color: a.critical ? '#dc2626' : '#f59e0b',
            fillOpacity: 0.12,
            weight: 2,
          })
            .bindPopup(`<strong>${a.critical ? 'CRITICAL ALERT' : 'ALERT'}</strong><br/>${a.title_i18n?.en}`)
            .addTo(grp);
        });
    }
  }, [layers, zones, crowdEvents, roads, activeRoute, helpdesks, poles, medicalFacilities, ambulances, incidents, missingReports, foundReports, alerts, user?.role, onSelectIncident]);

  const toggleItems: Array<{ key: keyof typeof layers; label: string; source: 'live' | 'simulated' | 'historical' }> = [
    { key: 'crowd', label: 'Crowd Zones', source: crowdEvents[0]?.source === 'live' ? 'live' : 'simulated' },
    { key: 'incidents', label: 'Incidents', source: 'live' },
    { key: 'ambulances', label: 'Ambulances', source: ambulances[0]?.source || 'simulated' },
    { key: 'medical', label: 'Medical Camps', source: 'simulated' },
    { key: 'roads', label: 'Roads & Traffic', source: roads[0]?.status_source || 'simulated' },
    { key: 'helpPoints', label: 'Help Points', source: 'live' },
    { key: 'poles', label: 'Ghat Poles', source: 'live' },
    { key: 'alerts', label: 'Alerts', source: 'live' },
    ...(canSeeMissingDetails(user?.role) ? [{ key: 'missing' as const, label: 'Missing/Found', source: 'live' as const }] : []),
  ];

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1 mr-1">
          <Layers className="w-3.5 h-3.5 text-teal-700" /> Map Layers:
        </span>
        {toggleItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
              layers[item.key] ? 'bg-teal-900 text-white border-teal-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <span>{item.label}</span>
            <SourceBadge kind={item.source} />
          </button>
        ))}
      </div>
      <div ref={containerRef} className="w-full h-[380px] rounded-2xl border border-teal-200 overflow-hidden shadow-inner" />
    </div>
  );
}
