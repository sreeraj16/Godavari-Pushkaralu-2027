import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellRing,
  Cpu,
  HeartPulse,
  MapPin,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldAlert,
  Siren,
  Users,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, KpiCard, SectionHeader, SimulatedBadge } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer, VisualMetricBar } from '@/components/ui/Charts';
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
import { GPS_CROWD_ENABLED } from '@/lib/addons/config';
import { GpsCrowdFusionPanel } from '@/components/addons/GpsCrowdLayerPanel';
import { hubFetch } from '@/lib/backend/client';
import type { AmbulanceRouteOption } from '@/types/intel';

const IS_DEMO =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (typeof __DEMO_MODE__ !== 'undefined' && __DEMO_MODE__);

type IntelSubTab = 'overview' | 'incidents' | 'alerts' | 'ambulance' | 'traffic' | 'health';

export function ControlRoomDashboard() {
  const { user, isOffline, addToast, crowdCells, crowdZoneStats, refreshData } = useSangam();
  const isMedical = user?.role === 'medical_team';
  const isTraffic = user?.role === 'traffic_officer';
  const defaultTabForRole: IntelSubTab = isMedical ? 'ambulance' : isTraffic ? 'traffic' : 'overview';
  const [subTab, setSubTab] = useState<IntelSubTab>(defaultTabForRole);
  const [data, setData] = useState<IntelBootstrapPayload | null>(null);
  const [activeRoute, setActiveRoute] = useState<AmbulanceRouteOption | null>(null);
  const [selectedWindow, setSelectedWindow] = useState('');

  useEffect(() => {
    setSubTab(user?.role === 'medical_team' ? 'ambulance' : user?.role === 'traffic_officer' ? 'traffic' : 'overview');
  }, [user?.role]);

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

  const zoneOccupancyData = (data?.monitoring_zones || []).map((z) => {
    const latest = (data?.crowd_events || []).find((c) => c.zone_id === z.id);
    const count = latest?.people_count ?? 0;
    const cap = z.capacity_estimate || 1000;
    const risk = latest?.risk_level || 'low';
    return {
      name: z.name.split('-')[0].split(':')[0].trim(),
      count,
      capacity: cap,
      pct: Math.min(100, Math.round((count / cap) * 100)),
      risk,
      color:
        risk === 'critical'
          ? CHART_COLORS.red
          : risk === 'high'
          ? CHART_COLORS.saffron
          : risk === 'moderate'
          ? CHART_COLORS.amber
          : CHART_COLORS.teal,
    };
  });

  const medicalIncidents = useMemo(
    () => (data?.incidents || []).filter((i) => i.category === 'medical' || i.category === 'water_rescue' || i.severity === 'critical'),
    [data?.incidents]
  );

  const ambulanceFleetData = useMemo(() => {
    const ambs = data?.ambulances || [];
    return [
      { name: 'Available', value: ambs.filter((a) => a.status === 'available').length, color: CHART_COLORS.emerald },
      { name: 'Dispatched', value: ambs.filter((a) => a.status === 'dispatched').length, color: CHART_COLORS.indigo },
      { name: 'Offline/Busy', value: ambs.filter((a) => a.status !== 'available' && a.status !== 'dispatched').length, color: CHART_COLORS.slate },
    ].filter((d) => d.value > 0);
  }, [data?.ambulances]);

  const medicalBreakdownData = useMemo(
    () => [
      { type: 'Medical', count: (data?.incidents || []).filter((i) => i.category === 'medical').length, color: CHART_COLORS.red },
      { type: 'Water Rescue', count: (data?.incidents || []).filter((i) => i.category === 'water_rescue').length, color: CHART_COLORS.sky },
      { type: 'Crowd Surge', count: (data?.incidents || []).filter((i) => i.category === 'crowd_surge').length, color: CHART_COLORS.saffron },
      { type: 'Fire Hazard', count: (data?.incidents || []).filter((i) => i.category === 'fire_hazard').length, color: CHART_COLORS.amber },
    ],
    [data?.incidents]
  );

  const roadStatusData = useMemo(() => {
    const rds = data?.roads || [];
    return [
      { name: 'Open', value: rds.filter((r) => r.status === 'open').length, color: CHART_COLORS.emerald },
      { name: 'Congested', value: rds.filter((r) => r.status === 'congested').length, color: CHART_COLORS.amber },
      { name: 'Diversion', value: rds.filter((r) => r.status === 'diversion').length, color: CHART_COLORS.sky },
      { name: 'Blocked', value: rds.filter((r) => r.status === 'blocked').length, color: CHART_COLORS.red },
    ].filter((d) => d.value > 0);
  }, [data?.roads]);

  const roleHeader = isMedical
    ? {
        icon: <HeartPulse className="w-6 h-6 text-red-600" />,
        title: 'Medical & Ambulance Dispatch Command',
        subtitle: `${user?.full_name || 'Medical Lead'} • Emergency medical triage, fleet readiness & hospital routing.`,
      }
    : isTraffic
    ? {
        icon: <Route className="w-6 h-6 text-sky-700" />,
        title: 'Traffic Corridors & Diversion Command',
        subtitle: `${user?.full_name || 'Traffic Officer'} • Corridor congestion, road block verification & ambulance route clearance.`,
      }
    : {
        icon: <Activity className="w-6 h-6 text-orange-600" />,
        title: 'Crowd & Safety Control Room',
        subtitle: `${user?.full_name || 'Control Room'} • Live crowd, incident, ambulance, and road status.`,
      };

  const visibleSubTabs: Array<[IntelSubTab, string, React.ReactNode]> = isMedical
    ? [
        ...(AMBULANCE_ENABLED ? [['ambulance', `Ambulance Dispatch (${summary.available_ambulances ?? 0} Ready)`, <Siren className="w-4 h-4" />] as [IntelSubTab, string, React.ReactNode]] : []),
        ['incidents', `Medical & Critical Incidents (${medicalIncidents.length})`, <HeartPulse className="w-4 h-4" />],
        ['overview', 'Live Medical Map', <MapPin className="w-4 h-4" />],
        ['alerts', `Alerts (${data?.alerts.length || 0})`, <BellRing className="w-4 h-4" />],
      ]
    : isTraffic
    ? [
        ...(TRAFFIC_ENABLED ? [['traffic', `Traffic & Diversions (${data?.roads.length || 0} Roads)`, <Route className="w-4 h-4" />] as [IntelSubTab, string, React.ReactNode]] : []),
        ['overview', 'Corridor Map & Crowd Pressure', <MapPin className="w-4 h-4" />],
        ['incidents', `Road & Crowd Incidents (${data?.incidents.length || 0})`, <AlertTriangle className="w-4 h-4" />],
        ['alerts', `Traffic Alerts (${data?.alerts.length || 0})`, <BellRing className="w-4 h-4" />],
      ]
    : [
        ['overview', 'Unified Map & Crowd', <MapPin className="w-4 h-4" />],
        ['incidents', `Incidents (${data?.incidents.length || 0})`, <AlertTriangle className="w-4 h-4" />],
        ['alerts', `Alerts (${data?.alerts.length || 0})`, <BellRing className="w-4 h-4" />],
        ...(AMBULANCE_ENABLED ? [['ambulance', 'Ambulance Dispatch', <Siren className="w-4 h-4" />] as [IntelSubTab, string, React.ReactNode]] : []),
        ...(TRAFFIC_ENABLED ? [['traffic', 'Traffic & Diversions', <Route className="w-4 h-4" />] as [IntelSubTab, string, React.ReactNode]] : []),
        ['health', 'Edge Health & Benchmarks', <Cpu className="w-4 h-4" />],
      ];

  return (
    <div className="space-y-5">
      {/* Role-Specific Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl sm:text-2xl font-extrabold text-teal-950 flex items-center gap-2">
            {roleHeader.icon}
            {roleHeader.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">{roleHeader.subtitle}</p>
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

      {/* Role-Specific KPIs & Evaluation Graphs */}
      {isMedical ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard tone="red" label="Medical / Rescue Cases" value={medicalIncidents.length} icon={<HeartPulse className="w-4 h-4" />} />
            <KpiCard tone="emerald" label="Ambulances Ready" value={summary.available_ambulances ?? 0} icon={<Siren className="w-4 h-4" />} />
            <KpiCard
              tone="indigo"
              label="Dispatched Units"
              value={(data?.ambulances || []).filter((a) => a.status === 'dispatched').length}
              icon={<Activity className="w-4 h-4" />}
            />
            <KpiCard tone="teal" label="Medical Camps Open" value={data?.medical_facilities?.length || 0} icon={<MapPin className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-5 space-y-2">
              <SectionHeader icon={<Siren className="w-4 h-4 text-red-600" />} title="Ambulance Fleet Readiness" subtitle="Live status across all riverfront units" />
              <div className="grid grid-cols-2 items-center gap-2">
                <SafeChartContainer height={150}>
                  <PieChart>
                    <Pie data={ambulanceFleetData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={36} outerRadius={56} paddingAngle={3} strokeWidth={0}>
                      {ambulanceFleetData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip unit=" units" />} />
                  </PieChart>
                </SafeChartContainer>
                <div className="space-y-1.5 text-xs">
                  {ambulanceFleetData.map((d) => (
                    <div key={d.name} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        {d.name}
                      </span>
                      <strong className="tabular-nums">{d.value}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-7 space-y-2">
              <SectionHeader icon={<HeartPulse className="w-4 h-4 text-orange-600" />} title="Emergency Case Mix" subtitle="Incidents requiring medical or rescue response" />
              <SafeChartContainer height={150}>
                <BarChart data={medicalBreakdownData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip unit=" cases" />} />
                  <Bar dataKey="count" name="Incidents" radius={[6, 6, 0, 0]} barSize={28}>
                    {medicalBreakdownData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </SafeChartContainer>
            </Card>
          </div>
        </>
      ) : isTraffic ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard tone="emerald" label="Open Corridors" value={(data?.roads || []).filter((r) => r.status === 'open').length} icon={<Route className="w-4 h-4" />} />
            <KpiCard tone="amber" label="Congested Roads" value={(data?.roads || []).filter((r) => r.status === 'congested').length} icon={<AlertTriangle className="w-4 h-4" />} />
            <KpiCard tone="red" label="Blocked Roads" value={(data?.roads || []).filter((r) => r.status === 'blocked').length} icon={<ShieldAlert className="w-4 h-4" />} />
            <KpiCard tone="sky" label="Approved Diversions" value={(data?.roads || []).filter((r) => r.diversion_approved).length} icon={<Activity className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-5 space-y-2">
              <SectionHeader icon={<Route className="w-4 h-4 text-sky-700" />} title="Corridor Status Mix" subtitle="Live road operational breakdown" />
              <div className="grid grid-cols-2 items-center gap-2">
                <SafeChartContainer height={150}>
                  <PieChart>
                    <Pie data={roadStatusData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={36} outerRadius={56} paddingAngle={3} strokeWidth={0}>
                      {roadStatusData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip unit=" roads" />} />
                  </PieChart>
                </SafeChartContainer>
                <div className="space-y-1.5 text-xs">
                  {roadStatusData.map((d) => (
                    <div key={d.name} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        {d.name}
                      </span>
                      <strong className="tabular-nums">{d.value}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
            <Card className="lg:col-span-7 space-y-2">
              <SectionHeader icon={<Users className="w-4 h-4 text-orange-600" />} title="Ghat Crowd Pressure Driving Traffic" subtitle="Zones feeding corridor congestion" />
              <SafeChartContainer height={150}>
                <BarChart data={zoneOccupancyData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip unit=" people" />} />
                  <Bar dataKey="count" name="Live Crowd" radius={[6, 6, 0, 0]} barSize={26}>
                    {zoneOccupancyData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </SafeChartContainer>
            </Card>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <KpiCard tone="orange" label="Active Incidents" value={summary.active_incidents} icon={<AlertTriangle className="w-4 h-4" />} />
          <KpiCard tone="red" label="Critical Alerts" value={summary.critical_alerts} icon={<BellRing className="w-4 h-4" />} />
          <KpiCard tone="amber" label="High-Risk Zones" value={summary.high_risk_zones ?? 0} icon={<Users className="w-4 h-4" />} />
          <KpiCard tone="sky" label="Ambulances Ready" value={summary.available_ambulances ?? 0} icon={<Siren className="w-4 h-4" />} />
          <KpiCard tone="teal" label="Open Missing Cases" value={summary.open_missing_cases} icon={<ShieldAlert className="w-4 h-4" />} />
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {visibleSubTabs.map(([id, label, icon]) => (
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
              crowdCells={crowdCells}
              selectedWindow={selectedWindow}
              activeRoute={activeRoute}
              onSelectIncident={() => setSubTab('incidents')}
            />
          </Card>

          {GPS_CROWD_ENABLED && (
            <GpsCrowdFusionPanel
              user={user}
              crowdCells={crowdCells}
              zoneStats={crowdZoneStats}
              selectedWindow={selectedWindow}
              onSelectWindow={setSelectedWindow}
              onAggregated={refreshData}
              addToast={addToast}
            />
          )}

          {CROWD_ENABLED && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <Card className="lg:col-span-7 space-y-3">
                <SectionHeader
                  icon={<Users className="w-4 h-4 text-orange-600" />}
                  title={
                    <span className="inline-flex items-center gap-2">
                      Crowd Zone Density &amp; Capacity
                      <SourceBadge kind={data?.crowd_events?.[0]?.source === 'live' ? 'live' : 'simulated'} />
                    </span>
                  }
                  subtitle="Live count vs. safe zone capacity across ghats"
                  action={
                    user && (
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
                    )
                  }
                />

                {zoneOccupancyData.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                    <SafeChartContainer height={175}>
                      <BarChart data={zoneOccupancyData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="capacity" name="Zone Capacity" fill="#cbd5e1" radius={[5, 5, 0, 0]} barSize={16} />
                        <Bar dataKey="count" name="Live Count" radius={[5, 5, 0, 0]} barSize={16}>
                          {zoneOccupancyData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </SafeChartContainer>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(data?.monitoring_zones || []).map((z) => {
                    const latest = (data?.crowd_events || []).find((c) => c.zone_id === z.id);
                    const tone =
                      latest?.risk_level === 'critical'
                        ? 'red'
                        : latest?.risk_level === 'high'
                        ? 'orange'
                        : 'teal';
                    return (
                      <div key={z.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900 truncate">{z.name}</span>
                          {!z.calibration && <SourceBadge kind="uncalibrated" />}
                        </div>
                        <VisualMetricBar
                          label={`Flow: ${latest?.flow_direction || 'stationary'}`}
                          value={latest?.people_count ?? 0}
                          max={z.capacity_estimate || 1000}
                          tone={tone}
                        />
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">
                            Density: <strong>{latest?.density_value ?? 0}</strong> {latest?.density_unit || 'relative'}
                          </span>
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

              <Card className="lg:col-span-5 space-y-3">
                <SectionHeader
                  icon={<BarChart3 className="w-4 h-4 text-teal-700" />}
                  title="Crowd Count Trend"
                  subtitle="Recent telemetry readings across active zones"
                  action={<SimulatedBadge label={data?.crowd_events?.[0]?.source === 'live' ? 'LIVE' : 'SIMULATED'} />}
                />
                <SafeChartContainer height={290}>
                  <AreaChart data={crowdChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="crowdTrendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS.saffron} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={CHART_COLORS.saffron} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip unit=" people" />} />
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke={CHART_COLORS.saffron}
                      strokeWidth={2.5}
                      fill="url(#crowdTrendGrad)"
                      name="People Count"
                    />
                  </AreaChart>
                </SafeChartContainer>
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
