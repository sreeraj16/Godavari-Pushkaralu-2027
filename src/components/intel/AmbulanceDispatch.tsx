import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Navigation, ShieldCheck, Siren, Truck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Select } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { SourceBadge } from '@/components/intel/UnifiedEventMap';
import {
  dispatchAmbulanceHumanApproved,
  fetchAmbulanceRecommendations,
  stepAmbulanceSimApi,
} from '@/lib/intel/client';
import type { AmbulanceRecommendation, AmbulanceRouteOption, AmbulanceUnit, Incident } from '@/types/intel';

export function AmbulanceDispatch({
  ambulances,
  incidents,
  onSelectRoute,
  onRefresh,
}: {
  ambulances: AmbulanceUnit[];
  incidents: Incident[];
  onSelectRoute: (route: AmbulanceRouteOption | null) => void;
  onRefresh: () => Promise<void>;
}) {
  const { user, addToast } = useSangam();
  const activeMedicalIncidents = incidents.filter((i) => i.status !== 'resolved');
  const [selectedIncId, setSelectedIncId] = useState<string>(
    activeMedicalIncidents.find((i) => i.category === 'medical' || i.severity === 'critical')?.id || activeMedicalIncidents[0]?.id || ''
  );
  const [recs, setRecs] = useState<AmbulanceRecommendation[]>([]);
  const [humanApprovalChecked, setHumanApprovalChecked] = useState(false);

  const canApprove = Boolean(
    user && ['medical_team', 'control_room', 'police', 'admin', 'event_admin'].includes(user.role)
  );

  const etaChartData = useMemo(
    () =>
      recs.map((r, idx) => ({
        unit: r.ambulance.callsign,
        etaMin: Math.max(1, Math.round(r.eta_seconds / 60)),
        color: idx === 0 ? CHART_COLORS.emerald : CHART_COLORS.sky,
      })),
    [recs]
  );

  useEffect(() => {
    if (!user || !selectedIncId) return;
    fetchAmbulanceRecommendations(selectedIncId, user.id)
      .then((res) => {
        setRecs(res.recommendations || []);
        if (res.recommendations?.[0]?.primary_route) {
          onSelectRoute(res.recommendations[0].primary_route);
        }
      })
      .catch(() => setRecs([]));
  }, [selectedIncId, user, ambulances, onSelectRoute]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Fleet Registry + Simulator */}
        <Card className="lg:col-span-5 space-y-3 border-sky-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Siren className="w-4 h-4 text-red-600" /> Ambulance Fleet ({ambulances.length})
            </h3>
            {user && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await stepAmbulanceSimApi(user.id);
                  addToast('Simulated GPS positions updated.', 'info');
                  await onRefresh();
                }}
              >
                <Activity className="w-3.5 h-3.5" /> Step GPS Simulator
              </Button>
            )}
          </div>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {ambulances.map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-sky-700" />
                    {a.callsign}
                    <SourceBadge kind={a.source} />
                  </div>
                  <div className="text-slate-600">
                    {a.capability.toUpperCase()} • ({a.lat.toFixed(4)}, {a.lng.toFixed(4)})
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                    a.status === 'available'
                      ? 'bg-emerald-100 text-emerald-800'
                      : a.status === 'dispatched'
                      ? 'bg-purple-100 text-purple-900'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Right: Road-Network Dispatch Recommendation & Human Approval */}
        <Card className="lg:col-span-7 space-y-3 border-teal-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Navigation className="w-4 h-4 text-teal-700" /> Road-Network Dispatch Recommendation
            </h3>
            <Select value={selectedIncId} onChange={(e) => setSelectedIncId(e.target.value)} className="w-64 text-xs py-1.5">
              {activeMedicalIncidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.code} • {inc.category} ({inc.severity.toUpperCase()})
                </option>
              ))}
            </Select>
          </div>

          <label className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={humanApprovalChecked}
              onChange={(e) => setHumanApprovalChecked(e.target.checked)}
            />
            Human Dispatch Approval: I confirm this ambulance dispatch recommendation (logged in audit_logs).
          </label>

          {etaChartData.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700">Estimated Response Time Comparison (Minutes)</div>
              <SafeChartContainer height={120}>
                <BarChart data={etaChartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="unit" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip unit=" min" />} />
                  <Bar dataKey="etaMin" name="ETA" radius={[5, 5, 0, 0]} barSize={24}>
                    {etaChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </SafeChartContainer>
            </div>
          )}

          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {recs.length === 0 ? (
              <div className="text-xs text-slate-500 py-8 text-center">Select an incident and ensure Medical/Control/Police role is active.</div>
            ) : (
              recs.map((rec, idx) => (
                <div
                  key={rec.ambulance.id}
                  className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                    idx === 0 ? 'border-teal-500 bg-teal-50/50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">
                      #{idx + 1} {rec.ambulance.callsign} • ETA {Math.round(rec.eta_seconds / 60)} min ({rec.eta_seconds}s)
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => onSelectRoute(rec.primary_route)}>
                        Show Route
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={!canApprove || !humanApprovalChecked || rec.ambulance.status !== 'available'}
                        onClick={async () => {
                          if (!user) return;
                          await dispatchAmbulanceHumanApproved(
                            {
                              incident_id: selectedIncId,
                              ambulance_id: rec.ambulance.id,
                              approved_by_human: true,
                              reasoning: rec.reasoning,
                            },
                            user.id
                          );
                          setHumanApprovalChecked(false);
                          addToast(`Human-approved dispatch: ${rec.ambulance.callsign}`, 'success');
                          await onRefresh();
                        }}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Approve & Dispatch
                      </Button>
                    </div>
                  </div>
                  <div className="text-slate-700">{rec.reasoning}</div>
                  {rec.target_hospital && (
                    <div className="text-[11px] text-teal-900 font-semibold">
                      Nearest Medical Facility: {rec.target_hospital.name} ({rec.target_hospital.distance_m}m from scene)
                    </div>
                  )}
                  {rec.alternative_routes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {rec.alternative_routes.map((alt) => (
                        <button
                          key={alt.route_id}
                          type="button"
                          onClick={() => onSelectRoute(alt)}
                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800 cursor-pointer"
                        >
                          Alt: {alt.road_names[0] || alt.route_id} ({Math.round(alt.eta_seconds / 60)}m)
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
