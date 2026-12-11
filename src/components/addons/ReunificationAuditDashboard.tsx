import React, { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, FileDown, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, Input, SectionHeader, Select, StatusChip } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { downloadPoliceExportPdf } from '@/lib/pdf/generators';
import type { CaseQrVerification, FollowupSchedule } from '@/types/addons';
import type { Helpdesk, MissingReport, Reunification } from '@/types/sangam';

export function mapToCanonicalCaseStatus(status: MissingReport['status']): 'OPEN' | 'PENDING_VERIFICATION' | 'RESOLVED' {
  if (status === 'verifying') return 'PENDING_VERIFICATION';
  if (status === 'reunited' || status === 'closed') return 'RESOLVED';
  return 'OPEN';
}

export function ReunificationAuditDashboard({
  missingReports,
  reunifications,
  followups,
  verifications,
  helpdesks,
  compact = false,
}: {
  missingReports: MissingReport[];
  reunifications: Reunification[];
  followups: FollowupSchedule[];
  verifications: CaseQrVerification[];
  helpdesks: Helpdesk[];
  compact?: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'PENDING_VERIFICATION' | 'RESOLVED'>('ALL');
  const [deskFilter, setDeskFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');

  const filteredCases = useMemo(() => {
    return missingReports.filter((c) => {
      const canonical = mapToCanonicalCaseStatus(c.status);
      if (statusFilter !== 'ALL' && canonical !== statusFilter) return false;
      if (deskFilter && c.helpdesk_id !== deskFilter) return false;
      if (dateFrom && c.created_at.slice(0, 10) < dateFrom) return false;
      return true;
    });
  }, [missingReports, statusFilter, deskFilter, dateFrom]);

  const totalCases = missingReports.length;
  const openCount = missingReports.filter((c) => mapToCanonicalCaseStatus(c.status) === 'OPEN').length;
  const pendingVerifCount = missingReports.filter((c) => mapToCanonicalCaseStatus(c.status) === 'PENDING_VERIFICATION').length;
  const resolvedCount = missingReports.filter((c) => mapToCanonicalCaseStatus(c.status) === 'RESOLVED').length;
  const awaitingResponse = followups.filter((f) => f.status === 'sent').length;
  const noResponse = followups.filter((f) => f.status === 'unanswered').length;

  const avgResolutionMins = useMemo(() => {
    const diffs = reunifications
      .filter((r) => r.completed_at)
      .map((r) => {
        const mr = missingReports.find((m) => m.id === r.missing_report_id);
        if (!mr) return null;
        return Math.max(1, Math.round((new Date(r.completed_at!).getTime() - new Date(mr.created_at).getTime()) / 60_000));
      })
      .filter((x): x is number => x != null);
    if (diffs.length === 0) return null;
    return Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length);
  }, [reunifications, missingReports]);

  const methodCounts = useMemo(() => {
    const out: Record<string, number> = { otp: 0, qr_family_match: 0, police_override: 0 };
    reunifications.forEach((r) => {
      out[r.handover_method] = (out[r.handover_method] || 0) + 1;
    });
    return out;
  }, [reunifications]);

  const statusChartData = useMemo(
    () =>
      [
        { name: 'Open', value: openCount, color: CHART_COLORS.saffron },
        { name: 'Pending Verif.', value: pendingVerifCount, color: CHART_COLORS.indigo },
        { name: 'Resolved', value: resolvedCount, color: CHART_COLORS.emerald },
      ].filter((d) => d.value > 0),
    [openCount, pendingVerifCount, resolvedCount]
  );

  const verificationOutcomeData = useMemo(
    () => [
      { label: 'OTP Handover', count: methodCounts.otp, color: CHART_COLORS.teal },
      { label: 'QR Family Match', count: methodCounts.qr_family_match, color: CHART_COLORS.sky },
      { label: 'Police Override', count: methodCounts.police_override, color: CHART_COLORS.indigo },
      { label: 'Awaiting Reply', count: awaitingResponse, color: CHART_COLORS.amber },
      { label: 'No Response', count: noResponse, color: CHART_COLORS.red },
    ],
    [methodCounts, awaitingResponse, noResponse]
  );

  const exportAuditCsv = () => {
    const header = ['case_code', 'canonical_status', 'raw_status', 'last_seen_label', 'verification_method', 'created_at', 'resolved_at'];
    const rows = filteredCases.map((c) => [
      c.case_code,
      mapToCanonicalCaseStatus(c.status),
      c.status,
      `"${(c.last_seen_label || '').replace(/"/g, '""')}"`,
      reunifications.find((r) => r.missing_report_id === c.id)?.handover_method || 'pending',
      c.created_at,
      reunifications.find((r) => r.missing_report_id === c.id)?.completed_at || '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `SANGAMA-Reunification-Audit-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="space-y-4 border-teal-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-teal-700" />
            Reunification Summary &amp; Audit
          </h3>
          <p className="text-xs text-slate-600">
            Open: {openCount} • Verifying: {pendingVerifCount} • Reunited: {resolvedCount} • Avg time:{' '}
            {avgResolutionMins != null ? `${avgResolutionMins} min` : 'No handovers yet'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={exportAuditCsv}>
            <FileDown className="w-3.5 h-3.5" /> Export Audit CSV
          </Button>
          {!compact && (
            <Button size="sm" variant="outline" onClick={() => downloadPoliceExportPdf(filteredCases)}>
              <FileDown className="w-3.5 h-3.5" /> Export Police PDF
            </Button>
          )}
        </div>
      </div>

      <div className={`grid grid-cols-2 ${compact ? 'sm:grid-cols-3' : 'sm:grid-cols-4 lg:grid-cols-7'} gap-2 text-center`}>
        {(compact
          ? [
              { label: 'Awaiting Reply', value: awaitingResponse, cls: 'bg-sky-50 border-sky-200 text-sky-900' },
              { label: 'No Response', value: noResponse, cls: 'bg-red-50 border-red-200 text-red-900' },
              { label: 'QR Checks', value: verifications.length, cls: 'bg-teal-50 border-teal-200 text-teal-900' },
            ]
          : [
              { label: 'Total Cases', value: totalCases, cls: 'bg-slate-50 border-slate-200' },
              { label: 'Active (OPEN)', value: openCount, cls: 'bg-orange-50 border-orange-200 text-orange-900' },
              { label: 'Pending Verif', value: pendingVerifCount, cls: 'bg-indigo-50 border-indigo-200 text-indigo-900' },
              { label: 'Resolved', value: resolvedCount, cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
              { label: 'Awaiting Reply', value: awaitingResponse, cls: 'bg-sky-50 border-sky-200 text-sky-900' },
              { label: 'No Response', value: noResponse, cls: 'bg-red-50 border-red-200 text-red-900' },
              { label: 'QR Checks', value: verifications.length, cls: 'bg-teal-50 border-teal-200 text-teal-900' },
            ]
        ).map((kpi) => (
          <div key={kpi.label} className={`p-2.5 rounded-xl border ${kpi.cls}`}>
            <div className="text-lg font-extrabold">{kpi.value}</div>
            <div className="text-[10px] font-bold uppercase tracking-wide">{kpi.label}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 p-3.5 rounded-2xl border border-slate-200/85 bg-slate-50/50 space-y-2">
          <div className="text-xs font-bold text-slate-800">Case Resolution Funnel</div>
          {statusChartData.length === 0 ? (
            <div className="h-[155px] flex items-center justify-center text-xs text-slate-400">No case data yet</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-2">
              <div className="relative">
                <SafeChartContainer height={155}>
                  <PieChart>
                    <Pie
                      data={statusChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {statusChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip unit=" cases" />} />
                  </PieChart>
                </SafeChartContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="font-heading text-lg font-extrabold text-slate-900 tabular-nums">{totalCases}</span>
                  <span className="text-[9px] font-bold uppercase text-slate-500">Total</span>
                </div>
              </div>
              <div className="space-y-1.5 text-xs">
                {statusChartData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/70">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                      {d.name}
                    </span>
                    <strong className="tabular-nums text-slate-900">{d.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 p-3.5 rounded-2xl border border-slate-200/85 bg-slate-50/50 space-y-2">
          <div className="text-xs font-bold text-slate-800">Handover Verification &amp; Follow-Up Breakdown</div>
          <SafeChartContainer height={155}>
            <BarChart data={verificationOutcomeData} margin={{ top: 6, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="count" name="Count" radius={[6, 6, 0, 0]} barSize={26}>
                {verificationOutcomeData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </SafeChartContainer>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-700">Verification Methods:</span>
          <span>OTP: <strong>{methodCounts.otp}</strong></span>
          <span>QR Family Match: <strong>{methodCounts.qr_family_match}</strong></span>
          <span>Police Override: <strong>{methodCounts.police_override}</strong></span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="w-44 py-1 text-xs">
            <option value="ALL">All Cases</option>
            <option value="OPEN">Open Cases</option>
            <option value="PENDING_VERIFICATION">Awaiting Staff Check</option>
            <option value="RESOLVED">Reunited / Closed</option>
          </Select>
          <Select value={deskFilter} onChange={(e) => setDeskFilter(e.target.value)} className="w-44 py-1 text-xs">
            <option value="">All Helpdesks</option>
            {helpdesks.map((h) => (
              <option key={h.id} value={h.id}>{h.code} — {h.name}</option>
            ))}
          </Select>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-36 py-1 text-xs" />
        </div>
      </div>

      <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
        {filteredCases.map((c) => {
          const fu = followups.find((f) => f.case_id === c.id);
          const reu = reunifications.find((r) => r.missing_report_id === c.id);
          return (
            <div key={c.id} className="p-2.5 rounded-xl border bg-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-slate-900">{c.case_code}</span> • {c.last_seen_label || 'Ghat'} •{' '}
                <span className="text-slate-500">Follow-up: {fu ? `${fu.status} (#${fu.attempt})` : 'none'}</span>
              </div>
              <div className="flex items-center gap-2">
                {reu && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                    <ShieldCheck className="w-3 h-3" /> {reu.handover_method}
                  </span>
                )}
                {!reu && c.status === 'verifying' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                    <Clock className="w-3 h-3" /> Staff Verify Required
                  </span>
                )}
                {reu?.status === 'completed' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                <StatusChip status={c.status} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
