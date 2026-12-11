import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Lightbulb,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, KpiCard, Select } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import {
  fetchAdminKnowledge,
  fetchAssistantAnalytics,
  fetchFacilities,
  ignoreUnansweredGap,
  importKnowledgeCsv,
  reembedKnowledgeDoc,
  saveFacility,
  saveKnowledgeDoc,
} from '@/lib/assistant/client';
import type {
  AssistantAnalytics,
  AssistantUnansweredItem,
  FacilityStatus,
  FacilityType,
  KnowledgeDocument,
  OfficialInformationSource,
  PilgrimFacility,
} from '@/types/assistant';

const TOPICS = [
  'ghat_timing',
  'ritual_info',
  'lost_person',
  'emergency',
  'medical',
  'accessibility',
  'transport',
  'parking',
  'toilet',
  'water',
  'cloakroom',
  'food',
  'help_point',
  'other',
];

const FACILITY_TYPES: FacilityType[] = [
  'ghat',
  'toilet',
  'water',
  'medical',
  'help_point',
  'parking',
  'transport',
  'food',
  'police',
  'cloakroom',
];

export function AdminAssistantManager() {
  const { user, helpdesks, poles, addToast, refreshData } = useSangam();
  const [tab, setTab] = useState<'knowledge' | 'facilities' | 'analytics'>('knowledge');

  // Knowledge state
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [sources, setSources] = useState<OfficialInformationSource[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'verified' | 'expired'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resolvingGapId, setResolvingGapId] = useState<string | null>(null);
  const [topic, setTopic] = useState('ghat_timing');
  const [sourceId, setSourceId] = useState('src-demo-01');
  const [docStatus, setDocStatus] = useState<'draft' | 'verified' | 'expired'>('verified');
  const [validUntil, setValidUntil] = useState('2027-08-05');
  const [titleI18n, setTitleI18n] = useState<Record<string, string>>({ en: '', te: '', hi: '', or: '', ta: '' });
  const [bodyI18n, setBodyI18n] = useState<Record<string, string>>({ en: '', te: '', hi: '', or: '', ta: '' });
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('topic,title_en,body_en,title_hi,body_hi\ntransport,Battery Shuttle Timing,Electric buggies for elderly run 5 AM to 9 PM from Kotilingala P2.,बैटरी शटल समय,बुजुर्गों के लिए बैटरी कार सुबह 5 से रात 9 बजे तक चलती हैं।');

  // Facilities state
  const [facList, setFacList] = useState<PilgrimFacility[]>([]);
  const [facType, setFacType] = useState<FacilityType>('water');
  const [facNameEn, setFacNameEn] = useState('');
  const [facNameTe, setFacNameTe] = useState('');
  const [facNameHi, setFacNameHi] = useState('');
  const [facGhat, setFacGhat] = useState('Pushkar Ghat');
  const [facLat, setFacLat] = useState('17.0010');
  const [facLng, setFacLng] = useState('81.7708');
  const [facOpens, setFacOpens] = useState('04:00');
  const [facCloses, setFacCloses] = useState('22:00');
  const [facStatus, setFacStatus] = useState<FacilityStatus>('open');
  const [facDeskId, setFacDeskId] = useState('');
  const [facPoleId, setFacPoleId] = useState('');

  // Analytics & Knowledge Gaps
  const [analytics, setAnalytics] = useState<AssistantAnalytics | null>(null);
  const [unanswered, setUnanswered] = useState<AssistantUnansweredItem[]>([]);

  const isAdmin = user?.role === 'admin';
  const canReadAnalytics = Boolean(user && ['admin', 'police', 'helpdesk'].includes(user.role));

  const loadAll = useCallback(async () => {
    try {
      const [kRes, fRes] = await Promise.all([
        fetchAdminKnowledge(user?.id),
        fetchFacilities({}),
      ]);
      setDocs(kRes.documents || []);
      setSources(kRes.sources || []);
      setFacList(fRes.facilities || []);
      if (canReadAnalytics && user) {
        const aRes = await fetchAssistantAnalytics(user.id);
        setAnalytics(aRes.analytics);
        setUnanswered(aRes.unanswered || []);
      }
    } catch {
      // ignore if offline
    }
  }, [user, canReadAnalytics]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const resetDocForm = () => {
    setEditingId(null);
    setResolvingGapId(null);
    setTopic('ghat_timing');
    setSourceId(sources[0]?.id || 'src-demo-01');
    setDocStatus('verified');
    setValidUntil('2027-08-05');
    setTitleI18n({ en: '', te: '', hi: '', or: '', ta: '' });
    setBodyI18n({ en: '', te: '', hi: '', or: '', ta: '' });
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) {
      addToast('Admin role required to modify knowledge entries.', 'error');
      return;
    }
    if (!titleI18n.en.trim() || !bodyI18n.en.trim()) {
      addToast('English title and verified body are required.', 'error');
      return;
    }
    await saveKnowledgeDoc(
      {
        id: editingId || undefined,
        topic,
        source_id: sourceId,
        status: docStatus,
        valid_until: `${validUntil}T23:59:59Z`,
        title_i18n: {
          en: titleI18n.en,
          te: titleI18n.te || titleI18n.en,
          hi: titleI18n.hi || titleI18n.en,
          or: titleI18n.or || titleI18n.en,
          ta: titleI18n.ta || titleI18n.en,
        },
        body_i18n: {
          en: bodyI18n.en,
          te: bodyI18n.te || bodyI18n.en,
          hi: bodyI18n.hi || bodyI18n.en,
          or: bodyI18n.or || bodyI18n.en,
          ta: bodyI18n.ta || bodyI18n.en,
        },
        is_demo: false,
        resolved_unanswered_id: resolvingGapId || undefined,
      },
      user.id
    );
    addToast(
      resolvingGapId ? 'Verified answer saved & Knowledge Gap resolved!' : 'Knowledge document saved & audit-logged.',
      'success'
    );
    resetDocForm();
    await loadAll();
    await refreshData();
  };

  const handleCsvImport = async () => {
    if (!user || !isAdmin) return;
    const lines = csvText.trim().split(/\r?\n/);
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = cols[i] || '';
      });
      return obj;
    });
    const res = await importKnowledgeCsv(rows, user.id);
    addToast(`Imported ${res.imported_count} draft knowledge entries from CSV.`, 'success');
    setCsvOpen(false);
    await loadAll();
  };

  const handleAddFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) {
      addToast('Admin role required to create facilities.', 'error');
      return;
    }
    await saveFacility(
      {
        type: facType,
        name_i18n: {
          en: facNameEn,
          te: facNameTe || facNameEn,
          hi: facNameHi || facNameEn,
          or: facNameEn,
          ta: facNameEn,
        },
        ghat_name: facGhat,
        lat: Number(facLat),
        lng: Number(facLng),
        opens: facOpens,
        closes: facCloses,
        status: facStatus,
        linked_helpdesk_id: facDeskId || undefined,
        nearest_pole_id: facPoleId || undefined,
        is_demo: false,
      },
      user.id
    );
    addToast('Facility added & audit-logged.', 'success');
    setFacNameEn('');
    setFacNameTe('');
    setFacNameHi('');
    await loadAll();
    await refreshData();
  };

  const handleToggleFacilityStatus = async (fac: PilgrimFacility, nextStatus: FacilityStatus) => {
    if (!user) return;
    await saveFacility({ id: fac.id, status: nextStatus }, user.id);
    addToast(`${fac.name_i18n?.en} marked ${nextStatus.toUpperCase()}`, 'info');
    await loadAll();
    await refreshData();
  };

  const handlePrefillFromGap = (gap: AssistantUnansweredItem) => {
    setTab('knowledge');
    setResolvingGapId(gap.id);
    setEditingId(null);
    setDocStatus('verified');
    setTitleI18n({ en: gap.question_redacted.slice(0, 80), te: '', hi: '', or: '', ta: '' });
    setBodyI18n({
      en: '',
      te: gap.language === 'te' ? '' : '',
      hi: gap.language === 'hi' ? '' : '',
      or: '',
      ta: '',
    });
    addToast(`Prefilled Knowledge Editor for gap (${gap.language.toUpperCase()}). Add verified answer and Save.`, 'info');
  };

  const filteredDocs = docs.filter((d) => statusFilter === 'all' || d.status === statusFilter);

  return (
    <Card className="space-y-4 border-teal-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading font-bold text-lg text-teal-950 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-orange-600" />
            Voice Assistant Knowledge, Facilities & Analytics
          </h2>
          <p className="text-xs text-slate-600">
            Admin manages verified RAG knowledge, facility timings, and unanswered knowledge gaps. Police has read-only analytics access.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={tab === 'knowledge' ? 'primary' : 'outline'} onClick={() => setTab('knowledge')}>
            <BookOpenCheck className="w-4 h-4" /> Knowledge ({docs.length})
          </Button>
          <Button size="sm" variant={tab === 'facilities' ? 'primary' : 'outline'} onClick={() => setTab('facilities')}>
            <MapPin className="w-4 h-4" /> Facilities ({facList.length})
          </Button>
          <Button size="sm" variant={tab === 'analytics' ? 'primary' : 'outline'} onClick={() => setTab('analytics')}>
            <BarChart3 className="w-4 h-4" /> Analytics & Gaps ({unanswered.filter((u) => u.status === 'new').length})
          </Button>
        </div>
      </div>

      {/* TAB 1: KNOWLEDGE MANAGER */}
      {tab === 'knowledge' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveDoc} className="lg:col-span-5 space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                {resolvingGapId ? 'Resolve Knowledge Gap (Verified)' : editingId ? 'Edit Knowledge Entry' : 'Add Official Knowledge Entry'}
              </h3>
              <div className="flex gap-1.5">
                {isAdmin && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setCsvOpen(!csvOpen)}>
                    <FileSpreadsheet className="w-3.5 h-3.5" /> CSV Import
                  </Button>
                )}
                {(editingId || resolvingGapId) && (
                  <Button type="button" size="sm" variant="ghost" onClick={resetDocForm}>
                    Reset
                  </Button>
                )}
              </div>
            </div>

            {csvOpen && isAdmin && (
              <div className="p-3 rounded-xl bg-white border border-orange-200 space-y-2">
                <div className="text-xs font-semibold text-slate-700">Bulk CSV Import (imported as Draft for verification)</div>
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  rows={4}
                  className="w-full rounded-xl border border-slate-300 p-2 text-xs font-mono"
                />
                <Button type="button" size="sm" variant="secondary" onClick={handleCsvImport}>
                  Import CSV Rows
                </Button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Topic</label>
                <Select value={topic} onChange={(e) => setTopic(e.target.value)} className="text-xs py-2">
                  {TOPICS.map((tp) => (
                    <option key={tp} value={tp}>{tp}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Verification Status</label>
                <Select value={docStatus} onChange={(e) => setDocStatus(e.target.value as 'draft' | 'verified' | 'expired')} className="text-xs py-2">
                  <option value="draft">Draft (hidden from pilgrims)</option>
                  <option value="verified">Verified (live in RAG)</option>
                  <option value="expired">Expired (excluded)</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Official Source</label>
                <Select value={sourceId} onChange={(e) => setSourceId(e.target.value)} className="text-xs py-2">
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Valid Until</label>
                <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="text-xs py-2" />
              </div>
            </div>

            {(['en', 'te', 'hi', 'or', 'ta'] as const).map((langCode) => (
              <div key={langCode} className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <div className="text-[11px] font-bold uppercase text-teal-800">
                  {langCode === 'en' ? 'English (Required)' : langCode === 'te' ? 'Telugu (తెలుగు)' : langCode === 'hi' ? 'Hindi (हिन्दी)' : langCode === 'or' ? 'Odia (ଓଡ଼ିଆ)' : 'Tamil (தமிழ்)'}
                </div>
                <Input
                  value={titleI18n[langCode] || ''}
                  onChange={(e) => setTitleI18n((prev) => ({ ...prev, [langCode]: e.target.value }))}
                  placeholder={`Title (${langCode.toUpperCase()})`}
                  required={langCode === 'en'}
                  className="text-xs py-1.5"
                />
                <textarea
                  value={bodyI18n[langCode] || ''}
                  onChange={(e) => setBodyI18n((prev) => ({ ...prev, [langCode]: e.target.value }))}
                  placeholder={`Verified factual answer (${langCode.toUpperCase()})`}
                  required={langCode === 'en'}
                  rows={2}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            ))}

            <Button type="submit" variant="primary" className="w-full" disabled={!isAdmin}>
              <ShieldCheck className="w-4 h-4" />
              {isAdmin ? 'Save & Re-embed Entry' : 'Admin Role Required to Save'}
            </Button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(['all', 'verified', 'draft', 'expired'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      statusFilter === st ? 'bg-teal-800 text-white border-teal-800' : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {st.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredDocs.map((d) => (
                <div key={d.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">
                      [{d.topic}] {d.title_i18n?.en}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {d.is_demo && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">DEMO</span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          d.status === 'verified'
                            ? 'bg-emerald-100 text-emerald-800'
                            : d.status === 'draft'
                            ? 'bg-slate-200 text-slate-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {d.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <p className="text-slate-600 line-clamp-2">{d.body_i18n?.en}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                    <span>Valid until: {d.valid_until?.slice(0, 10) || '—'}</span>
                    {isAdmin && (
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(d.id);
                            setTopic(d.topic);
                            setSourceId(d.source_id || 'src-demo-01');
                            setDocStatus(d.status);
                            setValidUntil(d.valid_until?.slice(0, 10) || '2027-08-05');
                            setTitleI18n({ ...d.title_i18n });
                            setBodyI18n({ ...d.body_i18n });
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            if (!user) return;
                            const res = await reembedKnowledgeDoc(d.id, user.id);
                            addToast(res.embedded ? 'Gemini embedding updated!' : 'Metadata refreshed (set GEMINI_API_KEY for vector embeddings).', 'info');
                          }}
                        >
                          <RefreshCw className="w-3 h-3" /> Re-embed
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FACILITY MANAGER */}
      {tab === 'facilities' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleAddFacility} className="lg:col-span-4 space-y-2.5 p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-teal-700" /> Add Pilgrim Facility
            </h3>
            <Select value={facType} onChange={(e) => setFacType(e.target.value as FacilityType)} className="text-xs py-2">
              {FACILITY_TYPES.map((ft) => (
                <option key={ft} value={ft}>{ft.toUpperCase()}</option>
              ))}
            </Select>
            <Input value={facNameEn} onChange={(e) => setFacNameEn(e.target.value)} placeholder="Facility Name (English)" required className="text-xs py-2" />
            <Input value={facNameTe} onChange={(e) => setFacNameTe(e.target.value)} placeholder="Facility Name (Telugu)" className="text-xs py-2" />
            <Input value={facNameHi} onChange={(e) => setFacNameHi(e.target.value)} placeholder="Facility Name (Hindi)" className="text-xs py-2" />
            <Input value={facGhat} onChange={(e) => setFacGhat(e.target.value)} placeholder="Ghat / Sector Name" className="text-xs py-2" />
            <div className="grid grid-cols-2 gap-2">
              <Input value={facLat} onChange={(e) => setFacLat(e.target.value)} placeholder="Latitude" className="text-xs py-2" />
              <Input value={facLng} onChange={(e) => setFacLng(e.target.value)} placeholder="Longitude" className="text-xs py-2" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Input value={facOpens} onChange={(e) => setFacOpens(e.target.value)} placeholder="Opens" className="text-xs py-2" />
              <Input value={facCloses} onChange={(e) => setFacCloses(e.target.value)} placeholder="Closes" className="text-xs py-2" />
              <Select value={facStatus} onChange={(e) => setFacStatus(e.target.value as FacilityStatus)} className="text-xs py-2">
                <option value="open">Open</option>
                <option value="crowded">Crowded</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
            <Select value={facDeskId} onChange={(e) => setFacDeskId(e.target.value)} className="text-xs py-2">
              <option value="">Link to Helpdesk (optional)</option>
              {helpdesks.map((h) => (
                <option key={h.id} value={h.id}>{h.code} • {h.name}</option>
              ))}
            </Select>
            <Select value={facPoleId} onChange={(e) => setFacPoleId(e.target.value)} className="text-xs py-2">
              <option value="">Nearest Ghat Pole (optional)</option>
              {poles.map((p) => (
                <option key={p.id} value={p.id}>{p.pole_code} • {p.label}</option>
              ))}
            </Select>
            <Button type="submit" variant="primary" className="w-full" disabled={!isAdmin}>
              Save Facility
            </Button>
          </form>

          <div className="lg:col-span-8 space-y-2 max-h-[520px] overflow-y-auto">
            {facList.map((f) => (
              <div key={f.id} className="p-3 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-900">
                    [{f.type.toUpperCase()}] {f.name_i18n?.en}
                    {f.is_demo && <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px]">DEMO</span>}
                  </div>
                  <div className="text-slate-500">
                    {f.ghat_name} • Hours: {f.opens}-{f.closes} • ({f.lat.toFixed(4)}, {f.lng.toFixed(4)})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['open', 'crowded', 'closed'] as FacilityStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!user || !['admin', 'helpdesk', 'police'].includes(user.role)}
                      onClick={() => handleToggleFacilityStatus(f, st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        f.status === st
                          ? st === 'open'
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : st === 'crowded'
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-red-700 text-white border-red-700'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {st.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ANALYTICS & KNOWLEDGE GAPS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {analytics && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard tone="teal" label="Total Queries" value={analytics.total_queries} />
                <KpiCard tone="emerald" label="Deflection Rate" value={`${analytics.deflection_rate}%`} />
                <KpiCard tone="orange" label="Escalated to Human" value={analytics.escalated_count} />
                <KpiCard tone="sky" label="Avg Handover Time" value={`${analytics.avg_handover_secs}s`} />
                <KpiCard tone="indigo" label="Helpful Feedback" value={`${analytics.feedback_score_pct}%`} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-4 p-3.5 rounded-2xl border border-slate-200/85 bg-white space-y-2">
                  <div className="text-xs font-bold text-slate-800">AI Self-Service vs. Human Escalation</div>
                  <div className="relative">
                    <SafeChartContainer height={175}>
                      <PieChart>
                        <Pie
                          data={[
                            {
                              name: 'Self-Served (AI)',
                              value: Math.max(0, analytics.total_queries - analytics.escalated_count),
                              color: CHART_COLORS.emerald,
                            },
                            { name: 'Escalated', value: analytics.escalated_count, color: CHART_COLORS.saffron },
                          ]}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={64}
                          paddingAngle={3}
                          strokeWidth={0}
                        >
                          <Cell fill={CHART_COLORS.emerald} />
                          <Cell fill={CHART_COLORS.saffron} />
                        </Pie>
                        <Tooltip content={<ChartTooltip unit=" queries" />} />
                      </PieChart>
                    </SafeChartContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="font-heading text-lg font-extrabold text-slate-900 tabular-nums">
                        {analytics.deflection_rate}%
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">Deflected</span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 p-3.5 rounded-2xl border border-slate-200/85 bg-white space-y-2">
                  <div className="text-xs font-bold text-slate-800">Queries by Language</div>
                  <SafeChartContainer height={175}>
                    <BarChart data={analytics.by_language} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="language" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip unit=" queries" />} />
                      <Bar dataKey="count" name="Queries" fill={CHART_COLORS.teal} radius={[6, 6, 0, 0]} barSize={24} />
                    </BarChart>
                  </SafeChartContainer>
                </div>

                <div className="lg:col-span-4 p-3.5 rounded-2xl border border-slate-200/85 bg-white space-y-2">
                  <div className="text-xs font-bold text-slate-800">Top Pilgrim Intents</div>
                  <SafeChartContainer height={175}>
                    <BarChart data={analytics.top_intents} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="intent" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip unit=" queries" />} />
                      <Bar dataKey="count" name="Queries" fill={CHART_COLORS.saffron} radius={[6, 6, 0, 0]} barSize={22} />
                    </BarChart>
                  </SafeChartContainer>
                </div>
              </div>
            </>
          )}

          {/* Knowledge-Gap Loop */}
          <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50/50 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-amber-950 flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-700" />
                Knowledge-Gap Loop (Unanswered Questions → Admin To-Dos)
              </h3>
              <Button size="sm" variant="outline" onClick={loadAll}>
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </Button>
            </div>
            <div className="space-y-2">
              {unanswered.length === 0 ? (
                <div className="text-xs text-slate-500">No unanswered questions logged yet.</div>
              ) : (
                unanswered.map((gap) => (
                  <div key={gap.id} className="p-3 rounded-xl bg-white border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{gap.question_redacted}</div>
                      <div className="text-slate-500">
                        Lang: <strong>{gap.language.toUpperCase()}</strong> • Asked <strong>{gap.count}x</strong> • Status:{' '}
                        <span className="font-bold">{gap.status.toUpperCase()}</span>
                      </div>
                    </div>
                    {isAdmin && gap.status === 'new' && (
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="primary" onClick={() => handlePrefillFromGap(gap)}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Add Verified Answer
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            if (!user) return;
                            await ignoreUnansweredGap(gap.id, user.id);
                            await loadAll();
                          }}
                        >
                          Ignore
                        </Button>
                      </div>
                    )}
                    {gap.status === 'answered' && (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                        VERIFIED ANSWER ADDED
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
