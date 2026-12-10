import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Cpu,
  MapPin,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldAlert,
  Siren,
  Users,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, SimulatedBadge } from '@/components/ui/Primitives';
import { SourceBadge, UnifiedEventMap } from '@/components/intel/UnifiedEventMap';
import { IncidentManager } from '@/components/intel/IncidentManager';
import { AlertCenter } from '@/components/intel/AlertCenter';
import { AmbulanceDispatch } from '@/components/intel/AmbulanceDispatch';
import { TrafficManager } from '@/components/intel/TrafficManager';
import {
  fetchIntelBootstrap,
  resetIntelDemoData,
  simulateCrowdSpikeApi,
  type IntelBootstrapPayload,
} from '@/lib/intel/client';
import { AMBULANCE_ENABLED, CROWD_ENABLED, TRAFFIC_ENABLED } from '@/lib/intel/config';
import { hubFetch } from '@/lib/backend/client';
import type { AmbulanceRouteOption } from '@/types/intel';

const IS_DEMO =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (typeof __DEMO_MODE__ !== 'undefined' && __DEMO_MODE__);

type IntelSubTab = 'overview' | 'incidents' | 'alerts' | 'ambulance' | 'traffic' | 'health';

export function ControlRoomDashboard() {
  const { user, isOffline, addToast } = useSangam();
  const [subTab, setSubTab] = useState<IntelSubTab>('overview');
  const [data, setData] = useState<IntelBootstrapPayload | null>(null);
  const [activeRoute, setActiveRoute] = useState<AmbulanceRouteOption | null>(null);

  const loadData = useCallback(async () => {
    const res = await fetchIntelBootstrap(user?.id, isOffline);
    setData(res);
  }, [user?.id, isOffline]);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 4000);
    return () => clearInterval(timer);
  }, [loadData]);

  const summary = data?.summary || {
    active_incidents: 0,
    critical_alerts: 0,
    high_risk_zones: 0,
    available_ambulances: 0,
    open_missing_cases: 0,
  };

  const crowdChartData = (data?.crowd_events || [])
    .slice(0, 16)
    .reverse()
    .map((ce) => ({
      time: new Date(ce.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      count: ce.people_count,
      zone: ce.zone_id.replace('zone-', ''),
    }));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-extrabold text-teal-950 flex items-center gap-2">
            <Activity className="w-6 h-6 text-orange-600" />
            Unified Event Intelligence & Control Room
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Role-scoped real-time operations • Every data layer carries a LIVE, SIMULATED, or HISTORICAL badge.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={loadData}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
          {IS_DEMO && user && ['admin', 'event_admin', 'control_room'].includes(user.role) && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await resetIntelDemoData(user.id);
                addToast('Synthetic demo rows reset (non-demo operational rows preserved).', 'success');
                await loadData();
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data
            </Button>
          )}
        </div>
      </div>

      {/* Control Room Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card className="bg-orange-50/70 border-orange-200">
          <div className="text-xs font-semibold text-orange-800">Active Incidents</div>
          <div className="text-2xl font-extrabold text-orange-950">{summary.active_incidents}</div>
        </Card>
        <Card className="bg-red-50/70 border-red-200">
          <div className="text-xs font-semibold text-red-800">Critical Alerts</div>
          <div className="text-2xl font-extrabold text-red-950">{summary.critical_alerts}</div>
        </Card>
        <Card className="bg-amber-50/70 border-amber-200">
          <div className="text-xs font-semibold text-amber-800">High-Risk Crowd Zones</div>
          <div className="text-2xl font-extrabold text-amber-950">{summary.high_risk_zones ?? 0}</div>
        </Card>
        <Card className="bg-sky-50/70 border-sky-200">
          <div className="text-xs font-semibold text-sky-800">Ambulances Available</div>
          <div className="text-2xl font-extrabold text-sky-950">{summary.available_ambulances ?? 0}</div>
        </Card>
        <Card className="bg-teal-50/70 border-teal-200">
          <div className="text-xs font-semibold text-teal-800">Open Missing Cases (Count)</div>
          <div className="text-2xl font-extrabold text-teal-950">{summary.open_missing_cases}</div>
        </Card>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Unified Map & Crowd', <MapPin className="w-4 h-4" />],
            ['incidents', `Incidents (${data?.incidents.length || 0})`, <AlertTriangle className="w-4 h-4" />],
            ['alerts', `Alerts (${data?.alerts.length || 0})`, <BellRing className="w-4 h-4" />],
            ...(AMBULANCE_ENABLED ? [['ambulance', 'Ambulance Dispatch', <Siren className="w-4 h-4" />]] : []),
            ...(TRAFFIC_ENABLED ? [['traffic', 'Traffic & Diversions', <Route className="w-4 h-4" />]] : []),
            ['health', 'Edge Health & Benchmarks', <Cpu className="w-4 h-4" />],
          ] as Array<[IntelSubTab, string, React.ReactNode]>
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
              subTab === id ? 'bg-teal-900 text-white border-teal-900' : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: UNIFIED MAP & CROWD */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          <Card className="space-y-3 border-teal-200">
            <UnifiedEventMap
              zones={data?.monitoring_zones || []}
              crowdEvents={data?.crowd_events || []}
              incidents={data?.incidents || []}
              ambulances={data?.ambulances || []}
              roads={data?.roads || []}
              alerts={data?.alerts || []}
              medicalFacilities={data?.medical_facilities || []}
              activeRoute={activeRoute}
              onSelectIncident={() => setSubTab('incidents')}
            />
          </Card>

          {CROWD_ENABLED && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <Card className="lg:col-span-7 space-y-3 border-orange-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-orange-600" />
                    Crowd Zone Density & Flow
                    <SourceBadge kind={data?.crowd_events?.[0]?.source === 'live' ? 'live' : 'simulated'} />
                  </h3>
                  {user && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const res = await simulateCrowdSpikeApi(
                          { zone_id: 'zone-kotilingala', people_count: 2450, flow_direction: 'temple_bottleneck' },
                          user.id
                        );
                        addToast(
                          res.draft_incident
                            ? `Simulated crowd surge logged -> Draft incident ${res.draft_incident.code} created for human confirmation.`
                            : 'Simulated crowd reading logged.',
                          'warning'
                        );
                        await loadData();
                      }}
                    >
                      Simulate Crowd Spike (Demo)
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(data?.monitoring_zones || []).map((z) => {
                    const latest = (data?.crowd_events || []).find((c) => c.zone_id === z.id);
                    return (
                      <div key={z.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900">{z.name}</span>
                          {!z.calibration && <SourceBadge kind="uncalibrated" />}
                        </div>
                        <div className="text-slate-600">
                          Count: <strong>{latest?.people_count ?? 0}</strong> / {z.capacity_estimate} • Density:{' '}
                          <strong>{latest?.density_value ?? 0}</strong> {latest?.density_unit || 'relative'}
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Flow: {latest?.flow_direction || 'stationary'}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                              latest?.risk_level === 'critical'
                                ? 'bg-red-700 text-white'
                                : latest?.risk_level === 'high'
                                ? 'bg-orange-600 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {latest?.risk_level || 'low'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card className="lg:col-span-5 space-y-2 border-teal-200">
                <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span>Crowd Count Trend</span>
                  <SimulatedBadge label={data?.crowd_events?.[0]?.source === 'live' ? 'LIVE' : 'SIMULATED'} />
                </div>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={crowdChartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="time" />
                      <YAxis />
                      <Tooltip />
                      <Area type="monotone" dataKey="count" stroke="#ea580c" fill="#fed7aa" name="People Count" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: INCIDENTS */}
      {subTab === 'incidents' && (
        <IncidentManager
          incidents={data?.incidents || []}
          assignments={data?.incident_assignments || []}
          updates={data?.incident_updates || []}
          onRefresh={loadData}
        />
      )}

      {/* SUBTAB 3: ALERTS */}
      {subTab === 'alerts' && (
        <AlertCenter alerts={data?.alerts || []} deliveries={data?.alert_deliveries || []} onRefresh={loadData} />
      )}

      {/* SUBTAB 4: AMBULANCE DISPATCH */}
      {AMBULANCE_ENABLED && subTab === 'ambulance' && (
        <AmbulanceDispatch
          ambulances={data?.ambulances || []}
          incidents={data?.incidents || []}
          onSelectRoute={(r) => setActiveRoute(r)}
          onRefresh={loadData}
        />
      )}

      {/* SUBTAB 5: TRAFFIC */}
      {TRAFFIC_ENABLED && subTab === 'traffic' && (
        <TrafficManager roads={data?.roads || []} trafficEvents={data?.traffic_events || []} onRefresh={loadData} />
      )}

      {/* SUBTAB 6: EDGE HEALTH, OUTBOX & MEASURED BENCHMARKS */}
      {subTab === 'health' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900">Edge Agents, Cameras & GPS Devices</h3>
                <SourceBadge kind="live" />
              </div>
              <div className="space-y-2 text-xs">
                {(data?.edge_devices || []).map((dev) => (
                  <div key={dev.id} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{dev.device_name}</div>
                      <div className="text-slate-600">
                        Type: {dev.type} • Model: {dev.model_status || 'unavailable'} • Queue: {dev.queue_depth ?? 0}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                        dev.status === 'online' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {dev.status}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900">Transactional Event Outbox & Dead-Letter Queue</h3>
                {user && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const res = await hubFetch<{ delivered: number; retried: number; deadLettered: number }>(
                        '/api/intel/outbox/process',
                        { method: 'POST', body: '{}' },
                        user.id
                      );
                      addToast(`Outbox processed: ${res.delivered} delivered, ${res.retried} retried, ${res.deadLettered} dead-lettered.`, 'info');
                      await loadData();
                    }}
                  >
                    Process Outbox
                  </Button>
                )}
              </div>
              <div className="text-xs text-slate-600">
                Pending/Processed Outbox: <strong>{data?.event_outbox?.length || 0}</strong> • Dead-Letter Queue:{' '}
                <strong className="text-red-700">{data?.event_dead_letter?.length || 0}</strong>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                {(data?.event_outbox || []).slice(0, 8).map((o) => (
                  <div key={o.id} className="p-2 rounded-lg bg-slate-50 border flex justify-between">
                    <span className="font-mono">{o.event_type} ({o.idempotency_key.slice(0, 8)})</span>
                    <span className="font-bold uppercase text-teal-800">{o.status} (att: {o.attempts})</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="space-y-3 border-indigo-200">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-indigo-700" />
              Model Registry & Measured Laptop Benchmarks (Honesty Rule: Measured Values Only)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              {(data?.model_registry || []).map((m) => (
                <div key={m.id} className="p-3 rounded-xl border bg-slate-50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{m.model_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                        m.status === 'ready' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <div className="text-slate-600">{m.task} • {m.runtime}</div>
                  <div className="text-[11px] text-slate-500">{m.notes}</div>
                </div>
              ))}
            </div>

            {(data?.benchmark_runs || []).length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-medium">
                No measured benchmark runs recorded yet. Run <code>python edge/benchmark.py</code> on the edge host to record real measured latency (p50/p95), FPS, and RAM. Accuracy is reported only against a labelled dataset; otherwise marked <strong>not evaluated</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="p-2 border">Model</th>
                      <th className="p-2 border">Precision / Res</th>
                      <th className="p-2 border">Hardware</th>
                      <th className="p-2 border">p50 / p95 (ms)</th>
                      <th className="p-2 border">FPS</th>
                      <th className="p-2 border">RAM (MB)</th>
                      <th className="p-2 border">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.benchmark_runs || []).map((b) => (
                      <tr key={b.id}>
                        <td className="p-2 border font-bold">{b.model_name} ({b.version})</td>
                        <td className="p-2 border">{b.precision} • {b.input_res}</td>
                        <td className="p-2 border">{b.hardware}</td>
                        <td className="p-2 border font-mono">{b.latency_ms_p50} / {b.latency_ms_p95}</td>
                        <td className="p-2 border font-mono">{b.throughput_fps}</td>
                        <td className="p-2 border font-mono">{b.ram_mb}</td>
                        <td className="p-2 border">{b.metrics?.accuracy_status || 'not evaluated'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
