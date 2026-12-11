import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Link2,
  Plus,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { SourceBadge } from '@/components/intel/UnifiedEventMap';
import {
  assignIncidentResponder,
  confirmAutoIncident,
  fetchIncidentRecommendations,
  reportIncidentOfflineOrOnline,
  updateIncidentStatus,
} from '@/lib/intel/client';
import type { Incident, IncidentAssignment, IncidentCategory, IncidentUpdate } from '@/types/intel';

export function IncidentManager({
  incidents,
  assignments,
  updates,
  onRefresh,
}: {
  incidents: Incident[];
  assignments: IncidentAssignment[];
  updates: IncidentUpdate[];
  onRefresh: () => Promise<void>;
}) {
  const { user, missingReports, isOffline, addToast } = useSangam();
  const [selectedId, setSelectedId] = useState<string>(incidents[0]?.id || '');
  const [cat, setCat] = useState<IncidentCategory>('medical');
  const [sev, setSev] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [locLabel, setLocLabel] = useState('Pushkar Ghat Pole 02');
  const [desc, setDesc] = useState('');
  const [linkedCaseRef, setLinkedCaseRef] = useState('');
  const [recs, setRecs] = useState<Array<{ assignee_type: string; assignee_id: string; assignee_name: string; distance_m: number; score: number; reasoning: string }>>([]);

  const selected = incidents.find((i) => i.id === selectedId) || incidents[0];
  const selectedUpdates = updates.filter((u) => u.incident_id === selected?.id);
  const selectedAssignments = assignments.filter((a) => a.incident_id === selected?.id);

  const severityChartData = useMemo(
    () => [
      { sev: 'Critical', count: incidents.filter((i) => i.severity === 'critical').length, color: CHART_COLORS.red },
      { sev: 'High', count: incidents.filter((i) => i.severity === 'high').length, color: CHART_COLORS.saffron },
      { sev: 'Medium', count: incidents.filter((i) => i.severity === 'medium').length, color: CHART_COLORS.amber },
      { sev: 'Low', count: incidents.filter((i) => i.severity === 'low').length, color: CHART_COLORS.teal },
    ],
    [incidents]
  );

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc.trim()) return;
    const res = await reportIncidentOfflineOrOnline(
      {
        category: cat,
        severity: sev,
        location_label: locLabel,
        description: desc,
        linked_case_ref: linkedCaseRef || undefined,
      },
      user?.id,
      isOffline
    );
    setDesc('');
    setLinkedCaseRef('');
    setSelectedId(res.incident.id);
    addToast(res.queuedOffline ? `Incident ${res.incident.code} queued offline!` : `Incident ${res.incident.code} created.`, 'success');
    await onRefresh();
  };

  const handleRecommend = async (incId: string) => {
    if (!user) return;
    const res = await fetchIncidentRecommendations(incId, user.id);
    setRecs(res.recommendations || []);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Report + Priority Queue */}
      <div className="lg:col-span-6 space-y-4">
        <Card className="space-y-3 border-orange-200">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-orange-600" /> Report New Incident (Human reports never downgraded by AI)
          </h3>
          <form onSubmit={handleReport} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Select value={cat} onChange={(e) => setCat(e.target.value as IncidentCategory)} className="text-xs py-2">
                <option value="medical">Medical</option>
                <option value="crowd_surge">Crowd Surge</option>
                <option value="water_rescue">Water Rescue</option>
                <option value="fire_hazard">Fire Hazard</option>
                <option value="missing_person_link">Missing Person Link</option>
                <option value="traffic_blockage">Traffic Blockage</option>
                <option value="sanitation_infrastructure">Sanitation / Infra</option>
                <option value="security">Security</option>
              </Select>
              <Select value={sev} onChange={(e) => setSev(e.target.value as 'low' | 'medium' | 'high' | 'critical')} className="text-xs py-2">
                <option value="critical">CRITICAL</option>
                <option value="high">HIGH</option>
                <option value="medium">MEDIUM</option>
                <option value="low">LOW</option>
              </Select>
            </div>
            <Input value={locLabel} onChange={(e) => setLocLabel(e.target.value)} placeholder="Location / Ghat / Pole" className="text-xs py-2" />
            <Input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Describe incident..." required className="text-xs py-2" />
            <Select value={linkedCaseRef} onChange={(e) => setLinkedCaseRef(e.target.value)} className="text-xs py-2">
              <option value="">Optional: Link to Existing Missing Case...</option>
              {missingReports.filter((m) => m.status !== 'closed').map((m) => (
                <option key={m.id} value={m.id}>{m.case_code} • {m.age_group} • {m.last_seen_label}</option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" size="sm" className="w-full">
              Submit Incident
            </Button>
          </form>
        </Card>

        <Card className="space-y-2.5 max-h-[470px] overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-teal-700" />
              Priority Queue (Weighted + Aging Score)
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-500 tabular-nums">
              {incidents.length} total
            </span>
          </div>
          {incidents.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
              <SafeChartContainer height={110}>
                <BarChart data={severityChartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="sev" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip unit=" incidents" />} />
                  <Bar dataKey="count" name="Incidents" radius={[5, 5, 0, 0]} barSize={22}>
                    {severityChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </SafeChartContainer>
            </div>
          )}
          {incidents.map((inc) => (
            <div
              key={inc.id}
              onClick={() => {
                setSelectedId(inc.id);
                setRecs([]);
              }}
              className={`p-3 rounded-xl border text-xs space-y-1 cursor-pointer transition ${
                selected?.id === inc.id ? 'border-teal-700 bg-teal-50/70' : 'border-slate-200 bg-white hover:border-teal-400'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-bold text-slate-900">
                  {inc.code} • {inc.category.replace('_', ' ').toUpperCase()}
                </span>
                <div className="flex items-center gap-1">
                  <SourceBadge kind={inc.data_source_kind} />
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px]">P:{inc.priority_score}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                      inc.severity === 'critical'
                        ? 'bg-red-700 text-white'
                        : inc.severity === 'high'
                        ? 'bg-orange-600 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {inc.severity}
                  </span>
                </div>
              </div>
              <div className="text-slate-700">{inc.description}</div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>{inc.location_label}</span>
                <span className="font-bold text-teal-900 uppercase">{inc.status}</span>
              </div>
            </div>
          ))}
        </Card>
      </div>

      {/* Right: Selected Incident Detail, Confirmation, Assignment & Timeline */}
      <Card className="lg:col-span-6 space-y-3">
        {!selected ? (
          <div className="text-xs text-slate-500 py-10 text-center">Select an incident to triage and assign.</div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
              <div>
                <div className="font-bold text-base text-slate-900 flex items-center gap-2">
                  {selected.code} • {selected.category.replace('_', ' ').toUpperCase()}
                  <SourceBadge kind={selected.data_source_kind} />
                </div>
                <div className="text-xs text-slate-600">{selected.location_label} • Priority Score {selected.priority_score}</div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-teal-100 text-teal-900 text-xs font-bold uppercase">{selected.status}</span>
            </div>

            <p className="text-xs text-slate-800 bg-slate-50 p-3 rounded-xl border border-slate-200">{selected.description}</p>

            {selected.linked_case_ref && (
              <div className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center gap-1.5 font-semibold">
                <Link2 className="w-4 h-4" /> Linked Missing-Person Case Ref: {selected.linked_case_ref} (human verification authoritative)
              </div>
            )}

            {selected.auto_detected && !selected.human_confirmed && user && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" /> Auto-detected incident requires human confirmation
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await confirmAutoIncident(selected.id, user.id);
                    addToast('Auto-detected incident confirmed by operator.', 'success');
                    await onRefresh();
                  }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Confirm Incident
                </Button>
              </div>
            )}

            {/* Recommendations & Assignment */}
            {user && selected.status !== 'resolved' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleRecommend(selected.id)}>
                    <UserPlus className="w-3.5 h-3.5" /> Recommend Nearest Team
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await updateIncidentStatus(selected.id, 'acknowledged', 'Acknowledged by control operator', user.id);
                      await onRefresh();
                    }}
                  >
                    Acknowledge
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await updateIncidentStatus(selected.id, 'escalated', 'Escalated to senior command', user.id);
                      await onRefresh();
                    }}
                  >
                    Escalate
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      await updateIncidentStatus(selected.id, 'resolved', 'Resolved and verified', user.id);
                      await onRefresh();
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                  </Button>
                </div>

                {recs.length > 0 && (
                  <div className="space-y-1.5 p-2.5 rounded-xl bg-teal-50/50 border border-teal-200">
                    <div className="text-[11px] font-bold text-teal-900">Ranked Responder Recommendations:</div>
                    {recs.map((r) => (
                      <div key={r.assignee_id} className="flex items-center justify-between gap-2 bg-white p-2 rounded-lg border text-xs">
                        <div>
                          <div className="font-bold">{r.assignee_name}</div>
                          <div className="text-[11px] text-slate-600">{r.reasoning}</div>
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={async () => {
                            await assignIncidentResponder(selected.id, r, user.id);
                            setRecs([]);
                            addToast(`Assigned ${r.assignee_name}`, 'success');
                            await onRefresh();
                          }}
                        >
                          Assign
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Assignments & Timeline */}
            {selectedAssignments.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-bold text-slate-700">Assignments</div>
                {selectedAssignments.map((a) => (
                  <div key={a.id} className="text-xs p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex justify-between">
                    <span><strong>{a.assignee_name}</strong> ({a.assignee_type})</span>
                    <span className="uppercase font-bold text-emerald-800">{a.status}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Incident Audit Timeline
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto text-xs">
                {selectedUpdates.length === 0 ? (
                  <div className="text-slate-500">Created at {new Date(selected.created_at).toLocaleTimeString()}</div>
                ) : (
                  selectedUpdates.map((u) => (
                    <div key={u.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="font-bold">{u.actor}</span> • {u.note}
                      <span className="text-[10px] text-slate-500 ml-2">{new Date(u.ts).toLocaleTimeString()}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
