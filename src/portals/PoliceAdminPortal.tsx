import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  CheckCircle2,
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
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, KpiCard, SectionHeader, Select, SimulatedBadge, StatusChip } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { LiveGhatMap } from '@/components/map/LiveGhatMap';
import { hubFetch } from '@/lib/backend/client';
import { downloadPoliceExportCsv, downloadPoliceExportPdf } from '@/lib/pdf/generators';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { FOLLOWUP_ENABLED, I18N_V2 } from '@/lib/addons/config';
import { AdminAssistantManager } from '@/components/assistant/AdminAssistantManager';
import { ReunificationAuditDashboard } from '@/components/addons/ReunificationAuditDashboard';
import { TranslationReviewPanel } from '@/components/addons/TranslationReviewPanel';
import type { EscalationTier } from '@/types/sangam';

type CommandSubTab = 'cases' | 'audit' | 'alerts' | 'assistant' | 'i18n';

const PA_PRESETS = [
  {
    label: 'Heavy Crowd — Next Ghat',
    en: 'Attention pilgrims: Pushkar Ghat is very crowded. Please walk to Saraswati Ghat or Kotilingala Ghat where queues are shorter.',
    te: 'యాత్రికులకు గమనిక: పుష్కర్ ఘాట్ వద్ద రద్దీ ఎక్కువగా ఉంది. దయచేసి సరస్వతి ఘాట్ లేదా కోటిలింగాల ఘాట్‌కు వెళ్లండి.',
    hi: 'तीर्थयात्रियों से निवेदन है: पुष्कर घाट पर बहुत भीड़ है। कृपया सरस्वती घाट या कोटिलिंगाला घाट जाएं।',
  },
  {
    label: 'Lost Person Found Safe',
    en: 'Attention: A lost family member is safe at Help Point A. Please contact any Help Desk volunteer with your Family Card.',
    te: 'గమనిక: తప్పిపోయిన యాత్రికులు సహాయ కేంద్రం A వద్ద సురక్షితంగా ఉన్నారు. మీ ఫ్యామిలీ కార్డుతో సిబ్బందిని కలవండి.',
    hi: 'ध्यान दें: एक बिछड़े हुए यात्री सहायता केंद्र A पर सुरक्षित हैं। कृपया अपने फ़ैमिली कार्ड के साथ सहायता केंद्र आएं।',
  },
  {
    label: 'Free Water & First Aid',
    en: 'Free drinking water, shaded rest tents, and 24-hour medical aid are open beside Help Point A, C, and D.',
    te: 'సహాయ కేంద్రం A, C, D పక్కన ఉచిత తాగునీరు, విశ్రాంతి టెంట్లు మరియు వైద్య సహాయం అందుబాటులో ఉన్నాయి.',
    hi: 'सहायता केंद्र A, C और D के पास निःशुल्क पीने का पानी, विश्राम स्थल और चिकित्सा सहायता उपलब्ध है।',
  },
];

export function PoliceAdminPortal({ onOpenControlRoom }: { onOpenControlRoom?: () => void }) {
  const {
    user,
    events,
    helpdesks,
    volunteers,
    families,
    pilgrims,
    missingReports,
    reunifications,
    followupSchedules,
    caseQrVerifications,
    translationReviews,
    auditLogs,
    addToast,
    refreshData,
  } = useSangam();

  const isPoliceRole = user?.role === 'police';
  const isAdminRole = user?.role === 'admin';
  const isEventAdminRole = user?.role === 'event_admin';

  const defaultSubTab: CommandSubTab = isAdminRole && ASSISTANT_ENABLED
    ? 'assistant'
    : isEventAdminRole
    ? 'audit'
    : 'cases';

  const [subTab, setSubTab] = useState<CommandSubTab>(defaultSubTab);

  React.useEffect(() => {
    if (user?.role === 'admin' && ASSISTANT_ENABLED) {
      setSubTab('assistant');
    } else if (user?.role === 'event_admin') {
      setSubTab('audit');
    } else {
      setSubTab('cases');
    }
  }, [user?.id, user?.role]);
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

  // Case pipeline status distribution for visual donut chart
  const caseStatusData = useMemo(() => {
    const counts = {
      missing: missingReports.filter((m) => m.status === 'missing').length,
      found: missingReports.filter((m) => m.status === 'found').length,
      matched: missingReports.filter((m) => m.status === 'matched').length,
      verifying: missingReports.filter((m) => m.status === 'verifying').length,
      reunited: missingReports.filter((m) => m.status === 'reunited' || m.status === 'closed').length,
    };
    return [
      { name: 'Missing', value: counts.missing, color: CHART_COLORS.red },
      { name: 'Found', value: counts.found, color: CHART_COLORS.amber },
      { name: 'Matched', value: counts.matched, color: CHART_COLORS.sky },
      { name: 'Verifying', value: counts.verifying, color: CHART_COLORS.indigo },
      { name: 'Reunited', value: counts.reunited, color: CHART_COLORS.emerald },
    ].filter((d) => d.value > 0);
  }, [missingReports]);

  // Golden-hour urgency bucket breakdown for active cases
  const goldenHourData = useMemo(() => {
    const buckets = [
      { bucket: '< 15m', count: 0, color: CHART_COLORS.emerald },
      { bucket: '15–30m', count: 0, color: CHART_COLORS.amber },
      { bucket: '30–60m', count: 0, color: CHART_COLORS.saffron },
      { bucket: '60m+', count: 0, color: CHART_COLORS.red },
    ];
    activeMissing.forEach((c) => {
      const mins = Math.max(0, Math.floor((Date.now() - new Date(c.created_at).getTime()) / 60000));
      if (mins >= 60) buckets[3].count += 1;
      else if (mins >= 30) buckets[2].count += 1;
      else if (mins >= 15) buckets[1].count += 1;
      else buckets[0].count += 1;
    });
    return buckets;
  }, [activeMissing]);

  // Age-Group vulnerability breakdown for Event Admin & Police
  const ageVulnerabilityData = useMemo(
    () => [
      {
        group: 'Children',
        active: activeMissing.filter((m) => m.age_group === 'child').length,
        reunited: reunitedCases.filter((m) => m.age_group === 'child').length,
      },
      {
        group: 'Elderly',
        active: activeMissing.filter((m) => m.age_group === 'elderly').length,
        reunited: reunitedCases.filter((m) => m.age_group === 'elderly').length,
      },
      {
        group: 'Adults',
        active: activeMissing.filter((m) => m.age_group === 'adult').length,
        reunited: reunitedCases.filter((m) => m.age_group === 'adult').length,
      },
    ],
    [activeMissing, reunitedCases]
  );

  // Translation review status chart for Admin i18n governance
  const i18nCoverageData = useMemo(() => {
    const langs = ['te', 'hi', 'ta', 'kn', 'or'];
    return langs.map((code) => ({
      lang: code.toUpperCase(),
      reviewed: translationReviews.filter((r) => r.lang === code && r.status === 'reviewed').length,
      needsReview: translationReviews.filter((r) => r.lang === code && r.status !== 'reviewed').length,
    }));
  }, [translationReviews]);

  // Audit security summary for audit tab chart
  const auditSummaryData = useMemo(() => {
    const normal = auditLogs.filter((a) => !a.suspicious_flag && !a.denied).length;
    const denied = auditLogs.filter((a) => a.denied && !a.suspicious_flag).length;
    const suspicious = auditLogs.filter((a) => a.suspicious_flag).length;
    return [
      { category: 'Authorized', count: normal, color: CHART_COLORS.teal },
      { category: 'Denied', count: denied, color: CHART_COLORS.amber },
      { category: 'Suspicious', count: suspicious, color: CHART_COLORS.red },
    ];
  }, [auditLogs]);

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
    setAnnTextEn('Attention: An unaccompanied pilgrim is safe with SANGAMA volunteers. Guardians please verify identity with your Family Card at the nearest Help Point.');
    setAnnTextTe('గమనిక: ఒక యాత్రికుడు సంగం వాలంటీర్ల వద్ద సురక్షితంగా ఉన్నారు. కుటుంబ సభ్యులు సమీప సహాయ కేంద్రంలో మీ ఫ్యామిలీ కార్డుతో గుర్తింపు నిర్ధారించండి.');
    setAnnTextHi('ध्यान दें: एक तीर्थयात्री संगम स्वयंसेवकों के पास सुरक्षित हैं। परिवार के सदस्य निकटतम सहायता केंद्र पर अपने फ़ैमिली कार्ड से पहचान सत्यापित करें।');
  };

  const filteredAudits = auditLogs.filter(
    (a) =>
      !auditSearch.trim() ||
      a.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
      (a.actor_name || '').toLowerCase().includes(auditSearch.toLowerCase())
  );

  const roleCommandBanner = isPoliceRole
    ? {
        badge: 'AP POLICE COMMAND',
        title: `${user?.full_name || 'Police Command'} — Law Enforcement & Golden-Hour Watch`,
        desc: 'Live GIS case tracking, golden-hour escalations, suspicious-access security logs, and official Police PDF/CSV exports.',
        tone: 'border-indigo-300 bg-indigo-50/50',
      }
    : isAdminRole
    ? {
        badge: 'COLLECTORATE GOVERNANCE',
        title: `${user?.full_name || 'District Collectorate Admin'} — AI Knowledge, Facilities & Compliance`,
        desc: 'Verified RAG knowledge base, Knowledge-Gap resolution loop, multilingual translation approvals, and auto-expiry governance.',
        tone: 'border-teal-300 bg-teal-50/50',
      }
    : isEventAdminRole
    ? {
        badge: 'EVENT ADMINISTRATOR',
        title: `${user?.full_name || 'Event Administrator'} — Festival Executive Overview`,
        desc: 'End-to-end reunification KPIs, temporary help-camp deployment, help-desk load balancing, and demographic risk analytics.',
        tone: 'border-orange-300 bg-orange-50/50',
      }
    : {
        badge: 'COMMAND CENTER',
        title: `${user?.full_name || 'Operations Command'}`,
        desc: 'Operational coordination, case escalations, and public safety alerts.',
        tone: 'border-slate-300 bg-slate-50',
      };

  const commandTabs: Array<[CommandSubTab, string]> = isAdminRole
    ? [
        ...(ASSISTANT_ENABLED ? [['assistant', '1. AI Knowledge & Analytics'] as [CommandSubTab, string]] : []),
        ...(I18N_V2 ? [['i18n', '2. Language Review'] as [CommandSubTab, string]] : []),
        ['audit', '3. Reunification Audit & Access Log'],
        ['cases', '4. Cases & GIS Map'],
        ['alerts', '5. Event Setup & Scale'],
      ]
    : isEventAdminRole
    ? [
        ['audit', '1. Executive Reunification Audit'],
        ['cases', '2. Cases, Demographics & GIS Map'],
        ['alerts', '3. Temp Camps, PA Alerts & Setup'],
        ...(ASSISTANT_ENABLED ? [['assistant', '4. Assistant Analytics'] as [CommandSubTab, string]] : []),
        ...(I18N_V2 ? [['i18n', '5. Language Review'] as [CommandSubTab, string]] : []),
      ]
    : isPoliceRole
    ? [
        ['cases', '1. Cases, Escalations & GIS Map'],
        ['audit', '2. Security Audit & Reunifications'],
        ['alerts', '3. Public PA Alerts'],
      ]
    : [
        ['cases', '1. Cases & GIS Map'],
        ['audit', '2. Reunification Audit & Access Log'],
        ['alerts', '3. PA Alerts & Event Setup'],
        ...(ASSISTANT_ENABLED ? [['assistant', '4. Voice Help & Facilities'] as [CommandSubTab, string]] : []),
        ...(I18N_V2 ? [['i18n', '5. Language Review'] as [CommandSubTab, string]] : []),
      ];

  return (
    <div className="space-y-6">
      {/* Role-Specific Command Header Banner */}
      <Card className={`${roleCommandBanner.tone} py-3.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-extrabold tracking-wider uppercase mb-1">
              {roleCommandBanner.badge}
            </span>
            <h1 className="font-heading text-lg sm:text-xl font-extrabold text-slate-950">{roleCommandBanner.title}</h1>
            <p className="text-xs text-slate-700">{roleCommandBanner.desc}</p>
          </div>
          {user?.badge_id && (
            <span className="px-3 py-1 rounded-full bg-white border border-slate-300 font-mono text-xs font-bold text-slate-800">
              {user.badge_id}
            </span>
          )}
        </div>
      </Card>

      {/* KPI Header */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          tone="red"
          label="Active Missing Cases"
          value={activeMissing.length}
          subtext={`${activeMissing.filter((m) => m.age_group === 'child' || m.elderly_medical_flag).length} high-priority child/elder`}
          icon={<AlertOctagon className="w-4 h-4" />}
        />
        <KpiCard
          tone="emerald"
          label="Reunited Cases"
          value={reunitedCases.length}
          subtext={
            missingReports.length > 0
              ? `${Math.round((reunitedCases.length / missingReports.length) * 100)}% of total logged cases`
              : 'Ready for operations'
          }
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KpiCard
          tone="teal"
          label="Registered Pilgrims"
          value={pilgrims.length}
          subtext={`Across ${families.length} registered families`}
          icon={<Users className="w-4 h-4" />}
        />
        <KpiCard
          tone="amber"
          label="Suspicious Access Flags"
          value={suspiciousAudits.length}
          subtext={`${auditLogs.length} total audited events`}
          icon={<ShieldAlert className="w-4 h-4" />}
        />
      </div>

      {/* Single Command Header & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {commandTabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                subTab === id
                  ? 'bg-teal-800 text-white border-teal-800 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {onOpenControlRoom && (
          <Button size="sm" variant="outline" onClick={onOpenControlRoom}>
            <Activity className="w-4 h-4 text-orange-600" />
            Open Crowd &amp; Ambulance Control
          </Button>
        )}
      </div>

      {subTab === 'cases' && (
        <>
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

          {/* Executive Case Analytics Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-4 space-y-3">
              <SectionHeader
                icon={<BarChart3 className="w-4 h-4 text-teal-700" />}
                title="Case Pipeline Status"
                subtitle="Visual breakdown of all logged cases"
              />
              {caseStatusData.length === 0 ? (
                <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed">
                  No cases logged yet
                </div>
              ) : (
                <div className="relative">
                  <SafeChartContainer height={190}>
                    <PieChart>
                      <Pie
                        data={caseStatusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {caseStatusData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </SafeChartContainer>
                  <div className="flex flex-wrap justify-center gap-2.5 text-[11px] text-slate-600 pt-1">
                    {caseStatusData.map((d) => (
                      <span key={d.name} className="inline-flex items-center gap-1 font-medium">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        {d.name}: <strong className="tabular-nums text-slate-900">{d.value}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <Card className="lg:col-span-4 space-y-3">
              <SectionHeader
                icon={<Clock className="w-4 h-4 text-red-600" />}
                title="Golden-Hour Urgency"
                subtitle="Active missing cases by elapsed time tier"
              />
              <SafeChartContainer height={210}>
                <BarChart data={goldenHourData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip unit=" cases" />} />
                  <Bar dataKey="count" name="Active Cases" radius={[6, 6, 0, 0]} barSize={28}>
                    {goldenHourData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </SafeChartContainer>
            </Card>

            <Card className="lg:col-span-4 space-y-3">
              <SectionHeader
                icon={<Activity className="w-4 h-4 text-teal-700" />}
                title="Help-Desk Workload"
                subtitle="Active cases vs. volunteer staff capacity"
                action={<SimulatedBadge label="P2 Balance" />}
              />
              <SafeChartContainer height={190}>
                <BarChart data={deskChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="cases" fill={CHART_COLORS.teal} name="Active Cases" radius={[5, 5, 0, 0]} barSize={14} />
                  <Bar dataKey="capacity" fill={CHART_COLORS.saffronLight} name="Staff Capacity" radius={[5, 5, 0, 0]} barSize={14} />
                </BarChart>
              </SafeChartContainer>
              <div className="text-[11px] bg-teal-50/80 border border-teal-200/80 px-2.5 py-2 rounded-xl text-teal-900">
                <strong>Balance Tip:</strong> Route overflow volunteers from low-load desks to Pushkar Ghat Sector 1.
              </div>
            </Card>
          </div>

          {/* Golden-Hour Escalation Queue */}
          <Card className="space-y-3">
            <SectionHeader
              icon={<Clock className="w-4 h-4 text-red-600" />}
              title="Golden-Hour Countdown & Escalation Queue"
              subtitle="Click any case row to highlight its location on the GIS Command Map above"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
              {missingReports.map((c) => {
                const { mins, autoTier } = getGoldenHourInfo(c.created_at);
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCaseId(c.id)}
                    className={`p-3.5 rounded-xl border space-y-2 text-xs cursor-pointer transition ${
                      selectedCaseId === c.id
                        ? 'border-teal-600 bg-teal-50/40 shadow-xs'
                        : 'border-slate-200 bg-slate-50/60 hover:border-teal-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {c.case_code} • {c.age_group.toUpperCase()}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={`font-mono font-bold tabular-nums ${mins >= 30 ? 'text-red-700' : 'text-amber-700'}`}>
                          ⏱ {mins}m elapsed
                        </span>
                        <StatusChip status={c.status} />
                      </div>
                    </div>
                    <div className="text-slate-600">
                      Tier: <strong>{c.escalation_tier}</strong> (Rule suggests: {autoTier}) • {c.last_seen_label}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Select
                        value={c.assigned_volunteer_id || ''}
                        onChange={(e) => handleAssignVolunteer(c.id, e.target.value)}
                        className="w-44 py-1 text-xs"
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

          {/* Family Linked Cases */}
          <Card className="space-y-3">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-teal-700" />
              Family Reunification Graph (Linked Cases)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto text-xs">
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
        </>
      )}

      {subTab === 'audit' && (
        <div className="space-y-5">
          {/* Executive Vulnerability & Resolution Breakdown Graph */}
          <Card className="space-y-2.5">
            <SectionHeader
              icon={<Users className="w-4 h-4 text-orange-600" />}
              title="Vulnerability & Age-Group Case Distribution"
              subtitle="Active missing vs. safely reunited pilgrims across Child, Elderly, and Adult groups"
            />
            <SafeChartContainer height={175}>
              <BarChart data={ageVulnerabilityData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="group" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip unit=" cases" />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="active" name="Active Missing" fill={CHART_COLORS.saffron} radius={[6, 6, 0, 0]} barSize={26} />
                <Bar dataKey="reunited" name="Safely Reunited" fill={CHART_COLORS.emerald} radius={[6, 6, 0, 0]} barSize={26} />
              </BarChart>
            </SafeChartContainer>
          </Card>

          {FOLLOWUP_ENABLED && (
            <ReunificationAuditDashboard
              missingReports={missingReports}
              reunifications={reunifications}
              followups={followupSchedules}
              verifications={caseQrVerifications}
              helpdesks={helpdesks}
              compact
            />
          )}

          <Card className="space-y-4">
            <SectionHeader
              icon={<ShieldAlert className="w-4 h-4 text-indigo-700" />}
              title="Searchable Audit & Suspicious-Access Log"
              subtitle="Real-time security posture across all role actions and lookups"
              action={
                <Input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter action or actor..."
                  className="w-full sm:w-56 py-1.5 text-xs"
                />
              }
            />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-4 p-3 rounded-xl bg-slate-50/80 border border-slate-200/80">
                <div className="text-xs font-bold text-slate-700 mb-2">Access Event Posture</div>
                <SafeChartContainer height={150}>
                  <BarChart data={auditSummaryData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip unit=" events" />} />
                    <Bar dataKey="count" name="Events" radius={[6, 6, 0, 0]} barSize={28}>
                      {auditSummaryData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </SafeChartContainer>
              </div>
              <div className="lg:col-span-8 space-y-1.5 max-h-64 overflow-y-auto text-xs pr-1">
                {filteredAudits.slice(0, 40).map((a) => (
                  <div
                    key={a.id}
                    className={`p-2.5 rounded-xl border flex justify-between gap-2 ${
                      a.suspicious_flag
                        ? 'bg-red-50 border-red-300 text-red-950'
                        : a.denied
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-slate-50/80 border-slate-200/80'
                    }`}
                  >
                    <div>
                      <strong>{a.action}</strong> • {a.actor_name || a.actor_role}
                      {a.suspicious_flag && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-red-700 text-white text-[10px] font-bold">SUSPICIOUS</span>
                      )}
                      {a.reason && <div className="text-[11px] opacity-80">{a.reason}</div>}
                    </div>
                    <span className="text-slate-500 whitespace-nowrap font-mono tabular-nums">{new Date(a.created_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}

      {subTab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-orange-600" />
                Anonymized PA Announcement Publisher
              </h3>
              <Button size="sm" variant="outline" onClick={generateMultilingualDraft}>
                Auto-Draft TE/HI/EN <SimulatedBadge label="P2" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PA_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setAnnTextEn(p.en);
                    setAnnTextTe(p.te);
                    setAnnTextHi(p.hi);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[11px] font-bold text-orange-900 cursor-pointer"
                >
                  + {p.label}
                </button>
              ))}
            </div>
            <form onSubmit={handlePublishAnnouncement} className="space-y-2">
              <Input value={annTextEn} onChange={(e) => setAnnTextEn(e.target.value)} placeholder="English (NO names or phone numbers)" required />
              <Input value={annTextTe} onChange={(e) => setAnnTextTe(e.target.value)} placeholder="Telugu translation (తెలుగు)" />
              <Input value={annTextHi} onChange={(e) => setAnnTextHi(e.target.value)} placeholder="Hindi translation (हिन्दी)" />
              <Button type="submit" size="sm" variant="primary">Publish to Public Help Screens</Button>
            </form>
          </Card>

          <Card className="space-y-4">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-teal-700" />
              Reusable Event Config, Temp Camp &amp; Scale Demo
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
      )}

      {subTab === 'assistant' && ASSISTANT_ENABLED && <AdminAssistantManager />}

      {subTab === 'i18n' && I18N_V2 && (
        <div className="space-y-5">
          <Card className="space-y-2.5">
            <SectionHeader
              icon={<BarChart3 className="w-4 h-4 text-indigo-700" />}
              title="Multilingual Translation Review Coverage"
              subtitle="Approved native-speaker strings vs. entries awaiting review across Indian languages"
            />
            <SafeChartContainer height={170}>
              <BarChart data={i18nCoverageData} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="lang" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip unit=" keys" />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="reviewed" name="Reviewed" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} barSize={20} />
                <Bar dataKey="needsReview" name="Needs Review" fill={CHART_COLORS.amber} radius={[5, 5, 0, 0]} barSize={20} />
              </BarChart>
            </SafeChartContainer>
          </Card>
          <TranslationReviewPanel
            user={user}
            reviews={translationReviews}
            onUpdated={refreshData}
            addToast={addToast}
          />
        </div>
      )}
    </div>
  );
}
