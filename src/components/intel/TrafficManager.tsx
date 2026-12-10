import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2, Route } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input } from '@/components/ui/Primitives';
import { SourceBadge } from '@/components/intel/UnifiedEventMap';
import { updateRoadStatusApi } from '@/lib/intel/client';
import type { RoadSegment, TrafficEvent } from '@/types/intel';

export function TrafficManager({
  roads,
  trafficEvents,
  onRefresh,
}: {
  roads: RoadSegment[];
  trafficEvents: TrafficEvent[];
  onRefresh: () => Promise<void>;
}) {
  const { user, addToast } = useSangam();
  const [evidenceByRoad, setEvidenceByRoad] = useState<Record<string, string>>({});

  const canModifyTraffic = Boolean(
    user && ['traffic_officer', 'control_room', 'police', 'admin', 'event_admin'].includes(user.role)
  );

  const handleStatus = async (road: RoadSegment, status: RoadSegment['status']) => {
    if (!user || !canModifyTraffic) {
      addToast('Traffic Officer, Control Room, Police, or Admin role required.', 'error');
      return;
    }
    const evidence = evidenceByRoad[road.id] || '';
    if (status === 'blocked' && !evidence.trim()) {
      addToast('Enter supporting evidence (camera/officer note) before confirming a road blockage.', 'warning');
      return;
    }
    await updateRoadStatusApi(
      road.id,
      { status, evidence_note: evidence || `Verified by ${user.full_name}`, confirmed_by_officer: true },
      user.id
    );
    addToast(`${road.name} marked ${status.toUpperCase()}. Ambulance routing updated.`, 'success');
    await onRefresh();
  };

  return (
    <Card className="space-y-3 border-teal-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
            <Route className="w-4 h-4 text-orange-600" /> Traffic Corridors & Diversion Confirmation
          </h3>
          <p className="text-xs text-slate-600">
            Closure is never inferred from low speed alone — requires officer confirmation with evidence. Confirmed blockages are excluded from ambulance routing.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {roads.map((r) => {
          const latest = trafficEvents.find((t) => t.road_id === r.id);
          return (
            <div key={r.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  {r.name}
                  <SourceBadge kind={r.status_source} />
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                    r.status === 'open'
                      ? 'bg-emerald-100 text-emerald-800'
                      : r.status === 'congested'
                      ? 'bg-amber-100 text-amber-900'
                      : r.status === 'blocked'
                      ? 'bg-red-700 text-white'
                      : 'bg-sky-100 text-sky-900'
                  }`}
                >
                  {r.status}
                </span>
              </div>

              <div className="text-slate-600 flex flex-wrap gap-3">
                <span>Vehicles: <strong>{latest?.vehicle_count ?? 0}</strong></span>
                <span>
                  Speed: {latest?.avg_speed_est != null ? `${latest.avg_speed_est} km/h` : 'Relative flow (uncalibrated)'}
                </span>
                {r.diversion_suggestion && (
                  <span className="text-teal-900 font-semibold">
                    Suggestion: {r.diversion_suggestion} {r.diversion_approved ? '(APPROVED)' : ''}
                  </span>
                )}
              </div>

              {canModifyTraffic && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={evidenceByRoad[r.id] || ''}
                    onChange={(e) => setEvidenceByRoad((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    placeholder="Evidence note (required for block)..."
                    className="w-56 py-1 text-xs"
                  />
                  {(['open', 'congested', 'blocked'] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={r.status === st ? 'primary' : st === 'blocked' ? 'danger' : 'outline'}
                      onClick={() => handleStatus(r, st)}
                    >
                      {st === 'blocked' && <AlertOctagon className="w-3 h-3" />}
                      {st.toUpperCase()}
                    </Button>
                  ))}
                  {!r.diversion_approved && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        if (!user) return;
                        await updateRoadStatusApi(r.id, { status: 'diversion', diversion_approved: true }, user.id);
                        addToast(`Diversion approved for ${r.name}`, 'success');
                        await onRefresh();
                      }}
                    >
                      <CheckCircle2 className="w-3 h-3" /> Approve Diversion
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
