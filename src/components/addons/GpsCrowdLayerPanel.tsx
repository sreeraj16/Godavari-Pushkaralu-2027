import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Layers, RefreshCw, ShieldAlert } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, SectionHeader } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { SourceBadge } from '@/components/intel/UnifiedEventMap';
import { triggerGpsAggregationApi } from '@/lib/addons/client';
import type { CrowdCell, CrowdZoneFusionStat } from '@/types/addons';
import type { AuthUser } from '@/types/sangam';

export function GpsCrowdFusionPanel({
  user,
  crowdCells,
  zoneStats,
  selectedWindow,
  onSelectWindow,
  onAggregated,
  addToast,
}: {
  user: AuthUser | null;
  crowdCells: CrowdCell[];
  zoneStats: CrowdZoneFusionStat[];
  selectedWindow: string;
  onSelectWindow: (winIso: string) => void;
  onAggregated: () => Promise<void>;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [busy, setBusy] = useState(false);

  const windows = useMemo(() => {
    const uniq = Array.from(new Set(crowdCells.map((c) => c.window_end))).sort((a, b) => b.localeCompare(a));
    return uniq;
  }, [crowdCells]);

  const activeWindow = selectedWindow || windows[0] || '';
  const windowCells = crowdCells.filter((c) => !activeWindow || c.window_end === activeWindow);
  const visibleCells = windowCells.filter((c) => !c.suppressed);
  const suppressedCount = windowCells.filter((c) => c.suppressed).length;

  const latestZoneStats = useMemo(() => {
    const seen = new Map<string, CrowdZoneFusionStat>();
    for (const z of zoneStats) {
      if (!seen.has(z.zone_id)) seen.set(z.zone_id, z);
    }
    return Array.from(seen.values());
  }, [zoneStats]);

  const fusionChartData = useMemo(
    () =>
      latestZoneStats.map((z) => ({
        zone: z.zone_name.split(':')[0].split('-')[0].trim(),
        cctv: z.cctv_estimate ?? 0,
        gps: z.gps_suppressed ? 0 : z.gps_device_count ?? 0,
        reg: z.registration_count ?? 0,
        fused: z.fused_estimate ?? 0,
      })),
    [latestZoneStats]
  );

  const handleAggregateNow = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await triggerGpsAggregationApi(user.id);
      await onAggregated();
      addToast(`H3 aggregation completed: ${res.cells_count} cell(s), ${res.purged} expired raw point(s) purged.`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Aggregation failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 border-teal-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <Layers className="w-4 h-4 text-teal-700" />
            Area Crowd Summary (Camera &amp; GPS)
          </h3>
          <p className="text-xs text-slate-600">
            Shows crowd levels by area. Small groups (&lt; {windowCells[0]?.k_threshold || 5} devices) are hidden for privacy.
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={handleAggregateNow}>
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Crowd Map
        </Button>
      </div>

      {/* Historical Time Slider */}
      {windows.length > 0 && (
        <div className="p-3 rounded-xl bg-slate-50 border text-xs space-y-1.5">
          <div className="flex items-center justify-between font-semibold text-slate-700">
            <span>Compare Past Windows ({windows.length})</span>
            <span className="font-mono">{activeWindow ? new Date(activeWindow).toLocaleTimeString() : '-'}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, windows.length - 1)}
            value={Math.max(0, windows.indexOf(activeWindow))}
            onChange={(e) => onSelectWindow(windows[Number(e.target.value)] || windows[0])}
            className="w-full accent-teal-700"
          />
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
            <span>Visible Areas: <strong>{visibleCells.length}</strong></span>
            <span>Privacy-Hidden Areas: <strong>{suppressedCount}</strong></span>
            <span>Rising Crowd Areas: <strong>{visibleCells.filter((c) => c.trend === 'rising').length}</strong></span>
          </div>
        </div>
      )}

      {/* Grouped Source Comparison BarChart (Shown Separately, Never Summed Blindly) */}
      {fusionChartData.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2">
          <div className="text-xs font-bold text-slate-800">
            Multi-Source Crowd Comparison by Zone (Shown Separately)
          </div>
          <SafeChartContainer height={185}>
            <BarChart data={fusionChartData} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="zone" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="cctv" name="1. CCTV Est." fill={CHART_COLORS.slate} radius={[4, 4, 0, 0]} barSize={12} />
              <Bar dataKey="gps" name="2. GPS Devices" fill={CHART_COLORS.teal} radius={[4, 4, 0, 0]} barSize={12} />
              <Bar dataKey="reg" name="3. Reg Count" fill={CHART_COLORS.amber} radius={[4, 4, 0, 0]} barSize={12} />
              <Bar dataKey="fused" name="4. Fused Est." fill={CHART_COLORS.indigo} radius={[4, 4, 0, 0]} barSize={12} />
            </BarChart>
          </SafeChartContainer>
        </div>
      )}

      {/* 4 Separate Figures per Zone (NEVER summed blindly) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {latestZoneStats.map((z) => (
          <div key={z.zone_id} className="p-3 rounded-xl border bg-white space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-slate-900">{z.zone_name}</div>
              <SourceBadge kind={z.cctv_source === 'live' ? 'live' : 'simulated'} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-1.5 rounded bg-slate-50 border">
                <div className="text-[10px] text-slate-500 uppercase font-bold">1. CCTV Est.</div>
                <div className="font-extrabold text-sm">{z.cctv_estimate ?? 'Unavailable'}</div>
              </div>
              <div className="p-1.5 rounded bg-teal-50 border border-teal-200">
                <div className="text-[10px] text-teal-800 uppercase font-bold">2. GPS Devices</div>
                <div className="font-extrabold text-sm">
                  {z.gps_suppressed ? 'Suppressed (<K)' : z.gps_device_count ?? 'None'}
                </div>
              </div>
              <div className="p-1.5 rounded bg-amber-50 border border-amber-200">
                <div className="text-[10px] text-amber-800 uppercase font-bold">3. Reg Count</div>
                <div className="font-extrabold text-sm">{z.registration_count}</div>
              </div>
              <div className="p-1.5 rounded bg-indigo-50 border border-indigo-200">
                <div className="text-[10px] text-indigo-800 uppercase font-bold">4. Fused Est.</div>
                <div className="font-extrabold text-sm">{z.fused_estimate ?? 'Not fused'}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <span>
                Confidence: <strong>{z.fused_confidence}</strong> • Freshness: <strong>{z.fused_freshness}</strong>
                {z.adoption_ratio != null ? ` • GPS Adoption: ${(z.adoption_ratio * 100).toFixed(1)}%` : ''}
              </span>
              {z.adjacent_flows[0] && (
                <span className="inline-flex items-center gap-1 text-teal-800 font-semibold">
                  <ArrowRightLeft className="w-3 h-3" />
                  Flow → {z.adjacent_flows[0].to_zone_name.split(':')[0]} ({z.adjacent_flows[0].net_flow_trend})
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
        <ShieldAlert className="w-3.5 h-3.5 text-teal-700" />
        Figures are shown separately because the same pilgrims appear across CCTV, consented GPS devices, and gate registrations.
      </div>
    </Card>
  );
}
