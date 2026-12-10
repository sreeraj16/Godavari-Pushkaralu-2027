import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Clock,
  Database,
  FileDown,
  GitBranch,
  MapPin,
  Megaphone,
  Plus,
  Settings,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select, SimulatedBadge, StatusChip } from '@/components/ui/Primitives';
import { LiveGhatMap } from '@/components/map/LiveGhatMap';
import { hubFetch } from '@/lib/backend/client';
import { downloadPoliceExportCsv, downloadPoliceExportPdf } from '@/lib/pdf/generators';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { AdminAssistantManager } from '@/components/assistant/AdminAssistantManager';
import type { EscalationTier } from '@/types/sangam';

export function PoliceAdminPortal() {
  const {
    user,
    events,
    helpdesks,
    volunteers,
    families,
    pilgrims,
    missingReports,
    auditLogs,
    addToast,
    refreshData,
  } = useSangam();

  const [auditSearch, setAuditSearch] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState<string | undefined>();
  const [annTextEn, setAnnTextEn] = useState('');
  const [annTextTe, setAnnTextTe] = useState('');
  const [annTextHi, setAnnTextHi] = useState('');
  const [tempCampName, setTempCampName] = useState('');
  const [eventNameInput, setEventNameInput] = useState(events[0]?.name || 'Godavari Pushkaralu 2027');

  const activeMissing = missingReports.filter((m) => m.status !== 'reunited' && m.status !== 'closed');
  const reunitedCases = missingReports.filter((m) => m.status === 'reunited');
  const suspiciousAudits = auditLogs.filter((a) => a.suspicious_flag);

  // Golden-hour escalation calculation
  const getGoldenHourInfo = (createdAt: string): { mins: number; autoTier: EscalationTier } => {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
    const autoTier: EscalationTier =
      mins >= 60 ? 'police' : mins >= 30 ? 'central_command' : mins >= 15 ? 'regional_coordinator' : 'local_desk';
    return { mins, autoTier };
  };

  // Helpdesk workload chart + P2 load balancing suggestion
  const deskChartData = useMemo(
    () =>
      helpdesks.map((h) => ({
        code: h.code,
        cases: missingReports.filter((m) => m.helpdesk_id === h.id && m.status !== 'closed').length || h.active_cases_count,
        capacity: h.capacity_score,
      })),
    [helpdesks, missingReports]
  );

  // Family Reunification Graph (groups with multiple cases or linked members)
  const familyGroups = useMemo(() => {
    const map = new Map<string, typeof missingReports>();
    missingReports.forEach((m) => {
      if (!m.family_id) return;
      const arr = map.get(m.family_id) || [];
      arr.push(m);
      map.set(m.family_id, arr);
    });
    return Array.from(map.entries());
  }, [missingReports]);

  const handleEscalateCase = async (caseId: string, tier: EscalationTier) => {
    if (!user) return;
    await hubFetch(
      `/api/missing-reports/${caseId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          escalation_tier: tier,
          priority: 'golden_hour_escalated',
          timeline_summary: `Escalated to ${tier.replace('_', ' ').toUpperCase()} by ${user.full_name}`,
          event_type: 'escalated',
        }),
      },
      user.id
    );
    await refreshData();
    addToast(`Case escalated to ${tier}`, 'warning');
  };

  const handleAssignVolunteer = async (caseId: string, volunteerId: string) => {
    if (!user) return;
    const vol = volunteers.find((v) => v.id === volunteerId);
    await hubFetch(
      `/api/missing-reports/${caseId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          assigned_volunteer_id: volunteerId,
          timeline_summary: `Assigned to ${vol?.full_name || volunteerId}`,
          event_type: 'volunteer_assigned',
        }),
      },
      user.id
    );
    await refreshData();
    addToast('Volunteer assigned', 'success');
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !annTextEn.trim()) return;
    try {
      await hubFetch(
        '/api/announcements',
        {
          method: 'POST',
          body: JSON.stringify({
            text_en: annTextEn,
            text_te: annTextTe || annTextEn,
            text_hi: annTextHi || annTextEn,
            helpdesk_id: helpdesks[0]?.id,
          }),
        },
        user.id
      );
      setAnnTextEn('');
      setAnnTextTe('');
      setAnnTextHi('');
      await refreshData();
      addToast('Anonymized public announcement published!', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Rejected by PII filter', 'error');
    }
  };

  const generateMultilingualDraft = () => {
    setAnnTextEn('Attention: A pilgrim wearing a yellow saree is safe at Help Point C (Saraswati Ghat). Family members please contact the nearest Help Desk.');
    setAnnTextTe('గమనిక: పసుపు చీర ధరించిన యాత్రికులు సహాయ కేంద్రం C (సరస్వతి ఘాట్) వద్ద సురక్షితంగా ఉన్నారు. కుటుంబ సభ్యులు సమీప సహాయ కేంద్రాన్ని సంప్రదించండి.');
    setAnnTextHi('ध्यान दें: पीली साड़ी पहने एक तीर्थयात्री सहायता केंद्र C (सरस्वती घाट) पर सुरक्षित हैं। परिवार के सदस्य निकटतम सहायता केंद्र पर संपर्क करें।');
  };

  const filteredAudits = auditLogs.filter(
    (a) =>
      !auditSearch.trim() ||
      a.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
      (a.actor_name || '').toLowerCase().includes(auditSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* KPI Header */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-red-50/70 border-red-200">
          <div className="text-xs font-semibold text-red-700">Active Missing Cases</div>
          <div className="text-2xl font-extrabold text-red-950">{activeMissing.length}</div>
        </Card>
        <Card className="bg-emerald-50/70 border-emerald-200">
          <div className="text-xs font-semibold text-emerald-700">Reunited Cases</div>
          <div className="text-2xl font-extrabold text-emerald-950">{reunitedCases.length}</div>
        </Card>
        <Card className="bg-teal-50/70 border-teal-200">
          <div className="text-xs font-semibold text-teal-700">Registered Pilgrims</div>
          <div className="text-2xl font-extrabold text-teal-950">{pilgrims.length}</div>
        </Card>
        <Card className="bg-amber-50/70 border-amber-200">
          <div className="text-xs font-semibold text-amber-800">Suspicious Access Flags</div>
          <div className="text-2xl font-extrabold text-amber-950">{suspiciousAudits.length}</div>
        </Card>
      </div>

      {/* Live Map */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange-600" />
            Live Godavari Riverfront GIS Command Map
          </h2>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => downloadPoliceExportPdf(missingReports)}>
              <FileDown className="w-3.5 h-3.5" /> Police PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadPoliceExportCsv(missingReports)}>
              <FileDown className="w-3.5 h-3.5" /> Police CSV
            </Button>
          </div>
        </div>
        <LiveGhatMap selectedCaseId={selectedCaseId} />
      </Card>

      {/* Golden-Hour Escalation Queue & Workload Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-red-600" />
            Golden-Hour Countdown & Escalation Queue
          </h3>
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {missingReports.map((c) => {
              const { mins, autoTier } = getGoldenHourInfo(c.created_at);
              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedCaseId(c.id)}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs cursor-pointer hover:border-teal-400"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{c.case_code} • {c.age_group.toUpperCase()}</span>
                    <div className="flex items-center gap-2">
                      <span className={`font-mono font-bold ${mins >= 30 ? 'text-red-700' : 'text-amber-700'}`}>
                        ⏱ {mins}m elapsed
                      </span>
                      <StatusChip status={c.status} />
                    </div>
                  </div>
                  <div className="text-slate-600">
                    Tier: <strong>{c.escalation_tier}</strong> (Rule suggests: {autoTier}) • {c.last_seen_label}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={c.assigned_volunteer_id || ''}
                      onChange={(e) => handleAssignVolunteer(c.id, e.target.value)}
                      className="w-48 py-1 text-xs"
                    >
                      <option value="">Assign Volunteer...</option>
                      {volunteers.map((v) => (
                        <option key={v.id} value={v.id}>{v.full_name}</option>
                      ))}
                    </Select>
                    <Button size="sm" variant="secondary" onClick={() => handleEscalateCase(c.id, 'police')}>
                      <AlertOctagon className="w-3.5 h-3.5" />
                      Escalate to Police
                    </Button>
                    {user && ['police', 'admin'].includes(user.role) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await hubFetch(`/api/missing-reports/${c.id}`, { method: 'DELETE' }, user.id);
                          await refreshData();
                          addToast(`Case ${c.case_code} cancelled by ${user.role}`, 'info');
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-teal-700" />
              Help-Desk Workload & Load Balancing
            </h3>
            <SimulatedBadge label="P2 Balance" />
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deskChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="code" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="cases" fill="#0f766e" name="Active Cases" radius={[6, 6, 0, 0]} />
                <Bar dataKey="capacity" fill="#fb923c" name="Staff Capacity" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-xs bg-teal-50 border border-teal-200 p-2.5 rounded-xl text-teal-900">
            <strong>Load Balancing Suggestion (P2):</strong> HP-A has peak crowd load; route overflow volunteers from HP-E / HP-F to Pushkar Ghat Sector 1.
          </div>
        </Card>
      </div>

      {/* Family Reunification Graph & Anonymized PA Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-teal-700" />
            Family Reunification Graph (Linked Cases)
          </h3>
          <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
            {familyGroups.map(([famId, cases]) => {
              const fam = families.find((f) => f.id === famId);
              return (
                <div key={famId} className="p-3 rounded-xl border bg-slate-50 space-y-1.5">
                  <div className="font-bold text-teal-900">
                    {fam?.family_code || famId} • Leader: {fam?.leader_name || 'Protected'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cases.map((c) => (
                      <span key={c.id} className="px-2 py-1 rounded-lg bg-white border flex items-center gap-1.5">
                        <strong>{c.case_code}</strong> <StatusChip status={c.status} />
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-orange-600" />
              Anonymized PA Announcement Publisher
            </h3>
            <Button size="sm" variant="outline" onClick={generateMultilingualDraft}>
              Auto-Draft TE/HI/EN <SimulatedBadge label="P2" />
            </Button>
          </div>
          <form onSubmit={handlePublishAnnouncement} className="space-y-2">
            <Input value={annTextEn} onChange={(e) => setAnnTextEn(e.target.value)} placeholder="English (NO names or phone numbers)" required />
            <Input value={annTextTe} onChange={(e) => setAnnTextTe(e.target.value)} placeholder="Telugu translation (తెలుగు)" />
            <Input value={annTextHi} onChange={(e) => setAnnTextHi(e.target.value)} placeholder="Hindi translation (हिन्दी)" />
            <Button type="submit" size="sm" variant="primary">Publish to Public Help Screens</Button>
          </form>
        </Card>
      </div>

      {/* Audit Log & Admin Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-indigo-700" />
              Searchable Audit & Suspicious-Access Log
            </h3>
            <Input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter action or actor..."
              className="w-48 py-1 text-xs"
            />
          </div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs">
            {filteredAudits.slice(0, 40).map((a) => (
              <div
                key={a.id}
                className={`p-2 rounded-lg border flex justify-between gap-2 ${
                  a.suspicious_flag
                    ? 'bg-red-100 border-red-400 text-red-950'
                    : a.denied
                    ? 'bg-amber-50 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <strong>{a.action}</strong> • {a.actor_name || a.actor_role}
                  {a.suspicious_flag && <span className="ml-2 px-1.5 py-0.5 rounded bg-red-700 text-white text-[10px] font-bold">SUSPICIOUS</span>}
                  {a.reason && <div className="text-[11px] opacity-80">{a.reason}</div>}
                </div>
                <span className="text-slate-500 whitespace-nowrap">{new Date(a.created_at).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-4">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-4 h-4 text-teal-700" />
            Reusable Event Config, Temp Camp & Scale Demo
          </h3>

          <div className="flex gap-2">
            <Input value={eventNameInput} onChange={(e) => setEventNameInput(e.target.value)} placeholder="Configurable Event Name" />
            <Button
              size="sm"
              disabled={user?.role !== 'admin'}
              onClick={async () => {
                if (!user) return;
                await hubFetch('/api/admin/event-config', { method: 'PUT', body: JSON.stringify({ name: eventNameInput }) }, user.id);
                await refreshData();
                addToast('Event configuration updated (reusable for any festival/rally/station)', 'success');
              }}
            >
              Save Event
            </Button>
          </div>

          <div className="flex gap-2">
            <Input value={tempCampName} onChange={(e) => setTempCampName(e.target.value)} placeholder="New Temporary Help Desk Name" />
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                if (!user || !tempCampName.trim()) return;
                await hubFetch('/api/helpdesks', { method: 'POST', body: JSON.stringify({ name: tempCampName }) }, user.id);
                setTempCampName('');
                await refreshData();
                addToast('Temporary help-desk camp deployed!', 'success');
              }}
            >
              <Plus className="w-4 h-4" /> Add Temp Camp
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <Button
              size="sm"
              variant="outline"
              disabled={user?.role !== 'admin'}
              onClick={async () => {
                if (!user) return;
                const res = await hubFetch<{ total_pilgrims: number }>(
                  '/api/admin/generate-bulk',
                  { method: 'POST', body: JSON.stringify({ count: 2000 }) },
                  user.id
                );
                await refreshData();
                addToast(`Generated 2,000 synthetic pilgrims (Total: ${res.total_pilgrims})`, 'success');
              }}
            >
              <Database className="w-4 h-4" /> Generate +2,000 Scale Dataset
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={user?.role !== 'admin'}
              onClick={async () => {
                if (!user) return;
                const res = await hubFetch<{ anonymized_count: number }>(
                  '/api/admin/anonymize-expired',
                  { method: 'POST', body: JSON.stringify({}) },
                  user.id
                );
                await refreshData();
                addToast(`Auto-expiry anonymization job ran (${res.anonymized_count} expired records scrubbed)`, 'info');
              }}
            >
              Run Auto-Expiry Anonymization
            </Button>
          </div>
        </Card>
      </div>

      {ASSISTANT_ENABLED && <AdminAssistantManager />}
    </div>
  );
}
