import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  FileDown,
  GitMerge,
  HeartPulse,
  Lock,
  Mic,
  PackageSearch,
  PhoneCall,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, KpiCard, SectionHeader, Select, SimulatedBadge, StatusChip } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer } from '@/components/ui/Charts';
import { BandScannerPanel } from '@/components/qr/QrTools';
import { PictogramWizard, type PictogramChoice } from '@/components/pictograms/PictogramWizard';
import { hubFetch, lookupWristbandOfflineOrOnline } from '@/lib/backend/client';
import { normalizeClothingText } from '@/lib/matching/matcher';
import { downloadReunificationReceiptPdf } from '@/lib/pdf/generators';
import { offlineDb } from '@/lib/db/dexie';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED } from '@/lib/intel/config';
import { FAMILY_QR_V2, FOLLOWUP_ENABLED } from '@/lib/addons/config';
import { StaffFamilyQrVerifier } from '@/components/addons/FamilyQrPanel';
import { StaffFollowupAndQrVerifyPanel } from '@/components/addons/FollowupAndVerificationPanel';
import { VolunteerEscalationQueue } from '@/components/assistant/VolunteerEscalationQueue';
import { FieldIncidentPanel } from '@/components/intel/FieldIncidentPanel';
import type { AgeGroup, CaseUpdate, MissingReport, PotentialMatch, Reunification } from '@/types/sangam';

type SubTab = 'intake' | 'matching' | 'handover' | 'network' | 'escalations' | 'field_intel';

/**
 * Simple deterministic NLP extractor for volunteer confirmation (P2).
 */
function extractFieldsFromText(text: string): {
  approx_age?: number;
  age_group?: AgeGroup;
  gender?: string;
  clothing_text?: string;
} {
  const ageMatch = text.match(/(\d{1,2})\s*(?:year|yr|yrs|saal|వయసు|साल)/i);
  const age = ageMatch ? Number(ageMatch[1]) : undefined;
  const lower = text.toLowerCase();
  const gender = /\b(boy|male|man|ladka|బాలుడు|लड़का)\b/i.test(lower)
    ? 'male'
    : /\b(girl|female|woman|ladki|బాలిక|लड़की)\b/i.test(lower)
    ? 'female'
    : undefined;
  const age_group: AgeGroup | undefined =
    age != null ? (age < 15 ? 'child' : age >= 60 ? 'elderly' : 'adult') : undefined;
  const clothTokens = normalizeClothingText(text);
  return {
    approx_age: age,
    age_group,
    gender,
    clothing_text: clothTokens.length > 0 ? clothTokens.join(' ') : undefined,
  };
}

export function VolunteerHelpdeskPortal() {
  const { t } = useTranslation();
  const {
    user,
    demoUsers,
    helpdesks,
    poles,
    pilgrims,
    wristbands,
    followupSchedules,
    caseQrVerifications,
    missingReports,
    foundReports,
    potentialMatches,
    reunifications,
    caseUpdates,
    lostItems,
    outbox,
    isOffline,
    addToast,
    refreshData,
    syncNow,
    recomputeMatches,
    createMissingReport,
    createFoundReport,
  } = useSangam();

  const [subTab, setSubTab] = useState<SubTab>('intake');
  const [selectedDeskId, setSelectedDeskId] = useState(user?.assigned_helpdesk_id || helpdesks[0]?.id || '');
  const [selectedPoleCode, setSelectedPoleCode] = useState('');

  // Found report form
  const [scanResult, setScanResult] = useState<{
    signatureValid: boolean | null;
    token?: string;
    short_code?: string;
    pilgrim_id?: string;
    family_id?: string;
    alias?: string;
    medical_flags?: string;
    elderly_flag?: boolean;
    offlineQueued?: boolean;
  } | null>(null);
  const [foundAge, setFoundAge] = useState('7');
  const [foundAgeGroup, setFoundAgeGroup] = useState<AgeGroup>('child');
  const [foundGender, setFoundGender] = useState('male');
  const [foundClothing, setFoundClothing] = useState('Red t-shirt and blue shorts');
  const [foundCondition, setFoundCondition] = useState<'calm' | 'distressed' | 'medical_needed' | 'dehydrated'>('calm');
  const [foundDesc, setFoundDesc] = useState('');
  const [foundPhotoUrl, setFoundPhotoUrl] = useState<string | undefined>();
  const [pictograms, setPictograms] = useState<PictogramChoice[]>([]);

  // Missing report walk-in form
  const [missAge, setMissAge] = useState('7');
  const [missGender, setMissGender] = useState('male');
  const [missClothing, setMissClothing] = useState('');
  const [missDesc, setMissDesc] = useState('');

  // P2 Voice & NLP
  const [voiceDraft, setVoiceDraft] = useState('');
  const [listening, setListening] = useState(false);

  // Handover OTP & Guardian ID/QR Verification state
  const [activeCaseId, setActiveCaseId] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpHint, setOtpHint] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [guardianIdType, setGuardianIdType] = useState<'Family QR Match' | 'Aadhaar Last-4' | 'Govt Photo ID'>('Family QR Match');
  const [guardianIdLast4, setGuardianIdLast4] = useState('');
  const [guardianQrMatched, setGuardianQrMatched] = useState(false);
  const [secondApproverId, setSecondApproverId] = useState('user-police-01');

  // P2 Lost Items
  const [lostDesc, setLostDesc] = useState('');
  const [lostCat, setLostCat] = useState('Bag / Purse');

  const isSenior = Boolean(user && ['helpdesk', 'police', 'admin'].includes(user.role));
  const pendingOutbox = outbox.filter((o) => o.synced === 0);
  const conflictRecords = missingReports.filter((m) => m.conflict_flag);

  const elderlyMedicalCases = useMemo(
    () => missingReports.filter((m) => (m.elderly_medical_flag || m.age_group === 'elderly') && m.status !== 'reunited' && m.status !== 'closed'),
    [missingReports]
  );

  const handleBandResolved = async (res: {
    token?: string;
    event_id?: string;
    signature?: string;
    short_code?: string;
  }) => {
    if (!user) return;
    const lookup = await lookupWristbandOfflineOrOnline(res, user, isOffline);
    if (lookup.error) {
      addToast(lookup.error, 'error');
      return;
    }
    setScanResult({
      signatureValid: lookup.signatureValid,
      token: res.token,
      short_code: res.short_code,
      pilgrim_id: lookup.cachedRecord?.pilgrim_id,
      family_id: lookup.cachedRecord?.family_id,
      alias: lookup.cachedRecord?.first_name_or_alias,
      medical_flags: lookup.cachedRecord?.medical_flags,
      elderly_flag: lookup.cachedRecord?.elderly_flag,
      offlineQueued: lookup.offlineQueued,
    });
    if (lookup.cachedRecord) {
      if (lookup.cachedRecord.age) setFoundAge(String(lookup.cachedRecord.age));
      setFoundAgeGroup(lookup.cachedRecord.age_group as AgeGroup);
      setFoundGender(lookup.cachedRecord.gender || 'unspecified');
      addToast(
        `Band verified (${lookup.signatureValid ? 'Ed25519 OK' : 'Short Code'}) → ${lookup.cachedRecord.first_name_or_alias}`,
        'success'
      );
    } else if (lookup.offlineQueued) {
      addToast('Token not cached offline — scan stored in Outbox to resolve on sync.', 'warning');
    } else {
      addToast('Wristband not found in registry.', 'error');
    }
  };

  const handlePoleApply = (code: string) => {
    setSelectedPoleCode(code);
    const pole = poles.find((p) => p.pole_code === code);
    if (pole?.nearest_helpdesk_id) {
      setSelectedDeskId(pole.nearest_helpdesk_id);
      addToast(`Location autofilled from ${pole.pole_code}: ${pole.label}`, 'info');
    }
  };

  const handleSubmitFound = async (e: React.FormEvent) => {
    e.preventDefault();
    const pole = poles.find((p) => p.pole_code === selectedPoleCode);
    const desk = helpdesks.find((h) => h.id === selectedDeskId) || helpdesks[1];
    await createFoundReport({
      scanned_token: scanResult?.token,
      short_code_entered: scanResult?.short_code,
      pilgrim_id: scanResult?.pilgrim_id,
      helpdesk_id: desk?.id,
      pole_id: pole?.id,
      approx_age: Number(foundAge) || undefined,
      age_group: foundAgeGroup,
      gender: foundGender,
      clothing_text: foundClothing,
      clothing_normalized: normalizeClothingText(foundClothing).join(' '),
      condition: foundCondition,
      description: foundDesc,
      photo_url: foundPhotoUrl,
      pictogram_responses: pictograms,
      found_lat: pole?.lat || desk?.lat,
      found_lng: pole?.lng || desk?.lng,
      found_label: pole ? pole.label : desk?.name,
    });
    await recomputeMatches();
    setScanResult(null);
    setFoundDesc('');
    setFoundPhotoUrl(undefined);
    setPictograms([]);
  };

  const handleWalkinMissing = async (e: React.FormEvent) => {
    e.preventDefault();
    const pole = poles.find((p) => p.pole_code === selectedPoleCode);
    const desk = helpdesks.find((h) => h.id === selectedDeskId) || helpdesks[0];
    await createMissingReport({
      helpdesk_id: desk?.id,
      pole_id: pole?.id,
      approx_age: Number(missAge) || undefined,
      age_group: Number(missAge) < 15 ? 'child' : Number(missAge) >= 60 ? 'elderly' : 'adult',
      gender: missGender,
      clothing_text: missClothing,
      clothing_normalized: normalizeClothingText(missClothing).join(' '),
      description: missDesc,
      last_seen_lat: pole?.lat || desk?.lat,
      last_seen_lng: pole?.lng || desk?.lng,
      last_seen_label: pole ? pole.label : desk?.name,
    });
    await recomputeMatches();
    setMissClothing('');
    setMissDesc('');
  };

  const handleVoiceReport = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      addToast('Browser SpeechRecognition unavailable — type description below and click Extract Fields.', 'info');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    setListening(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const transcript = ev.results[0][0].transcript;
      setVoiceDraft(transcript);
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const applyNlpExtraction = () => {
    const ext = extractFieldsFromText(voiceDraft);
    if (ext.approx_age) setFoundAge(String(ext.approx_age));
    if (ext.age_group) setFoundAgeGroup(ext.age_group);
    if (ext.gender) setFoundGender(ext.gender);
    if (ext.clothing_text) setFoundClothing(ext.clothing_text);
    setFoundDesc(voiceDraft);
    addToast('Extracted fields populated — please verify before submitting.', 'success');
  };

  const handleReviewMatch = async (match: PotentialMatch, decision: 'confirm' | 'reject') => {
    if (!user || !isSenior) {
      addToast('Officer (Help Desk, Police, or Admin) role required to confirm matches.', 'error');
      return;
    }
    if (isOffline) {
      addToast('Match confirmation requires online sync to alert the guardian.', 'warning');
      return;
    }
    try {
      await hubFetch(
        `/api/matches/${match.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, notes: `Verified by ${user.full_name}` }),
        },
        user.id
      );
      await refreshData();
      addToast(
        decision === 'confirm'
          ? 'Match confirmed! Guardian notified. Proceed to OTP Handover.'
          : 'Match suggestion rejected.',
        decision === 'confirm' ? 'success' : 'info'
      );
      if (decision === 'confirm') {
        setActiveCaseId(match.missing_report_id);
        setSubTab('handover');
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Review failed', 'error');
    }
  };

  const handleMergeDuplicate = async (dupMatch: PotentialMatch) => {
    if (!user || !isSenior || !dupMatch.duplicate_missing_id) return;
    try {
      await hubFetch(
        '/api/cases/merge',
        {
          method: 'POST',
          body: JSON.stringify({
            primary_id: dupMatch.missing_report_id,
            duplicate_id: dupMatch.duplicate_missing_id,
            reason: 'Confirmed duplicate report across help points',
          }),
        },
        user.id
      );
      await offlineDb.potential_matches.update(dupMatch.id, { status: 'merged' });
      await refreshData();
      addToast('Duplicate cases merged with full timeline history preserved.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Merge failed', 'error');
    }
  };

  const handleMaskedContact = async (familyId?: string, pilgrimId?: string, channel: 'sms' | 'call' = 'call') => {
    if (!user || !familyId) return;
    try {
      const res = await hubFetch<{ maskedPhone: string }>(
        '/api/masked-contact',
        {
          method: 'POST',
          body: JSON.stringify({
            family_id: familyId,
            pilgrim_id: pilgrimId,
            channel,
            message: 'SANGAMA Help Desk has an urgent update about your family member.',
          }),
        },
        user.id
      );
      addToast(`Masked ${channel} bridge initiated to ${res.maskedPhone} (SIMULATED, logged in audit)`, 'success');
      await refreshData();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Masked contact failed', 'error');
    }
  };

  const handleSendOtp = async (mr: MissingReport) => {
    if (!user || !isSenior) {
      addToast('Help Desk / Police / Admin role required for OTP handover.', 'error');
      return;
    }
    try {
      const res = await hubFetch<{ challenge_id: string; demo_hint_in_guardian_inbox: string }>(
        '/api/otp/create',
        {
          method: 'POST',
          body: JSON.stringify({
            pilgrim_id: mr.pilgrim_id,
            family_id: mr.family_id,
            missing_report_id: mr.id,
            purpose: 'handover',
          }),
        },
        user.id
      );
      setOtpChallengeId(res.challenge_id);
      setOtpHint(res.demo_hint_in_guardian_inbox);
      setOtpVerified(false);
      addToast('OTP sent to Guardian via Simulated SMS.', 'success');
      await refreshData();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'OTP creation failed', 'error');
    }
  };

  const handleVerifyOtp = async () => {
    if (!user || !otpChallengeId) return;
    try {
      await hubFetch(
        '/api/otp/verify',
        {
          method: 'POST',
          body: JSON.stringify({ challenge_id: otpChallengeId, code: otpInput }),
        },
        user.id
      );
      setOtpVerified(true);
      addToast('Guardian OTP verified! Proceed with staff sign-off.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Invalid OTP', 'error');
    }
  };

  const handleApproveHandover = async (mr: MissingReport, slot: 1 | 2) => {
    if (!user) return;
    if (!otpVerified && !guardianQrMatched && !guardianIdLast4.trim()) {
      addToast('Verify Guardian OTP, Family QR Match, or enter Guardian ID last-4 digits before handover approval.', 'warning');
      return;
    }
    const matched = potentialMatches.find((m) => m.missing_report_id === mr.id && m.status === 'confirmed');
    try {
      const res = await hubFetch<{ reunification: Reunification }>(
        '/api/reunifications/approve',
        {
          method: 'POST',
          body: JSON.stringify({
            missing_report_id: mr.id,
            found_report_id: matched?.found_report_id,
            pilgrim_id: mr.pilgrim_id,
            family_id: mr.family_id,
            helpdesk_id: selectedDeskId,
            handover_method: otpVerified ? 'otp' : 'qr_family_match',
            otp_challenge_id: otpChallengeId || undefined,
            guardian_id_type: guardianIdType,
            guardian_id_last4: guardianIdLast4.trim() || undefined,
            guardian_qr_verified: guardianQrMatched,
            approver_slot: slot,
            second_approver_user_id: slot === 2 ? secondApproverId : undefined,
          }),
        },
        user.id
      );
      await refreshData();
      addToast(
        res.reunification.status === 'completed'
          ? `Reunification COMPLETED! Receipt ${res.reunification.receipt_code} ready.`
          : 'Approver 1 signed off. Awaiting distinct Approver 2 sign-off.',
        'success'
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Approval error', 'error');
    }
  };

  const activeCase = missingReports.find((m) => m.id === activeCaseId) || missingReports.find((m) => m.status === 'matched' || m.status === 'verifying') || missingReports[0];
  const activeReunification = activeCase ? reunifications.find((r) => r.missing_report_id === activeCase.id) : undefined;
  const activeTimeline: CaseUpdate[] = activeCase ? caseUpdates.filter((u) => u.missing_report_id === activeCase.id) : [];

  const isFieldVolunteer = user?.role === 'volunteer';
  const activeMissingCount = missingReports.filter((m) => m.status !== 'reunited' && m.status !== 'closed').length;
  const suggestedMatchesCount = potentialMatches.filter((m) => m.status === 'suggested').length;
  const outboxStats = useMemo(
    () =>
      [
        { name: 'Synced', value: outbox.filter((o) => o.synced === 1).length, color: CHART_COLORS.emerald },
        { name: 'Pending', value: outbox.filter((o) => o.synced === 0).length, color: CHART_COLORS.amber },
        { name: 'Conflict', value: outbox.filter((o) => o.synced === 2).length, color: CHART_COLORS.red },
      ].filter((d) => d.value > 0),
    [outbox]
  );

  const intakeByAgeData = useMemo(
    () => [
      {
        group: 'Child',
        missing: missingReports.filter((m) => m.age_group === 'child' && m.status !== 'closed').length,
        found: foundReports.filter((f) => f.age_group === 'child').length,
      },
      {
        group: 'Adult',
        missing: missingReports.filter((m) => m.age_group === 'adult' && m.status !== 'closed').length,
        found: foundReports.filter((f) => f.age_group === 'adult').length,
      },
      {
        group: 'Elderly',
        missing: missingReports.filter((m) => m.age_group === 'elderly' && m.status !== 'closed').length,
        found: foundReports.filter((f) => f.age_group === 'elderly').length,
      },
    ],
    [missingReports, foundReports]
  );

  React.useEffect(() => {
    setSelectedDeskId(user?.assigned_helpdesk_id || helpdesks[0]?.id || '');
    if (user?.role === 'volunteer') {
      setSubTab((prev) => (prev === 'matching' || prev === 'handover' ? 'intake' : prev));
    } else if (user?.role === 'helpdesk') {
      setSubTab((prev) => (prev === 'intake' && suggestedMatchesCount > 0 ? 'matching' : prev));
    }
  }, [user?.id, user?.role, user?.assigned_helpdesk_id, helpdesks, suggestedMatchesCount]);

  const volunteerTabs: Array<[SubTab, string]> = isFieldVolunteer
    ? [
        ['intake', '1. Field Scan & Intake'],
        ...(ASSISTANT_ENABLED ? [['escalations', '2. Pilgrim Voice Queries'] as [SubTab, string]] : []),
        ...(INTEL_ENABLED ? [['field_intel', '3. Field Incidents'] as [SubTab, string]] : []),
        ['network', `4. Booth Sync (${pendingOutbox.length})`],
      ]
    : [
        ['intake', '1. Scan & Intake'],
        ['matching', `2. Match & Conflicts (${suggestedMatchesCount})`],
        ['handover', '3. OTP Handover & Receipt'],
        ['network', `4. Network Health (${pendingOutbox.length} queued)`],
        ...(ASSISTANT_ENABLED ? [['escalations', '5. Assistant Queries'] as [SubTab, string]] : []),
        ...(INTEL_ENABLED ? [['field_intel', '6. Field Incidents'] as [SubTab, string]] : []),
      ];

  return (
    <div className="space-y-5">
      {/* Role-Specific Station Banner */}
      <Card className={isFieldVolunteer ? 'border-orange-300 bg-orange-50/50 py-3.5' : 'border-teal-300 bg-teal-50/50 py-3.5'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-teal-900">
              {isFieldVolunteer ? 'Field Volunteer Station (Ghat B)' : 'Senior Help Desk Lead Station (Officer)'}
            </div>
            <h1 className="font-heading text-lg sm:text-xl font-extrabold text-slate-950">
              {user?.full_name || 'Help Desk Operations'}
            </h1>
            <p className="text-xs text-slate-700">
              {isFieldVolunteer
                ? 'Focused on QR/NFC wristband scanning, Found/Missing walk-in intake, voice query replies & field incident reporting.'
                : 'Authorized for cross-lingual match confirmation, duplicate merge, Guardian OTP / QR handover verification & official PDF receipts.'}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-white border border-slate-300 text-xs font-bold text-slate-800">
            {user?.badge_id || 'STAFF'}
          </span>
        </div>
      </Card>

      {/* Staff Operational KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          tone="red"
          label="Active Missing"
          value={activeMissingCount}
          subtext={`${elderlyMedicalCases.length} elderly/medical priority`}
          icon={<AlertCircle className="w-4 h-4" />}
        />
        <KpiCard
          tone="amber"
          label="Found Reports"
          value={foundReports.length}
          subtext="Logged by ghat volunteers"
          icon={<UserCheck className="w-4 h-4" />}
        />
        <KpiCard
          tone="sky"
          label="Match Suggestions"
          value={suggestedMatchesCount}
          subtext={isFieldVolunteer ? 'Escalated to Help Desk Lead' : 'Awaiting your confirmation'}
          icon={<GitMerge className="w-4 h-4" />}
        />
        <KpiCard
          tone={pendingOutbox.length > 0 ? 'orange' : 'emerald'}
          label="Offline Sync Queue"
          value={pendingOutbox.length}
          subtext={isOffline ? 'Buffering locally (Offline)' : 'Connected to LAN Hub'}
          icon={isOffline ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
        />
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {volunteerTabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                subTab === id ? 'bg-teal-800 text-white border-teal-800' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">My Desk:</span>
          <Select value={selectedDeskId} onChange={(e) => setSelectedDeskId(e.target.value)} className="w-52 py-1.5 text-xs">
            {helpdesks.map((h) => (
              <option key={h.id} value={h.id}>{h.code}: {h.name}</option>
            ))}
          </Select>
        </div>
      </div>

      {/* TAB 1: INTAKE & SCANNING */}
      {subTab === 'intake' && (
        <div className="space-y-5">
          {/* Intake by Age Group Graph for Instant Booth Overview */}
          <Card className="space-y-2">
            <SectionHeader
              icon={<BarChart3 className="w-4 h-4 text-teal-700" />}
              title="Booth Intake Breakdown by Age Group"
              subtitle="Live comparison of reported missing vs. found pilgrims across age brackets"
            />
            <SafeChartContainer height={150}>
              <BarChart data={intakeByAgeData} margin={{ top: 6, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="group" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="missing" name="Missing Reports" fill={CHART_COLORS.red} radius={[5, 5, 0, 0]} barSize={22} />
                <Bar dataKey="found" name="Found Reports" fill={CHART_COLORS.teal} radius={[5, 5, 0, 0]} barSize={22} />
              </BarChart>
            </SafeChartContainer>
          </Card>

          {/* Elderly & Medical Priority Queue */}
          {elderlyMedicalCases.length > 0 && (
            <Card className="border-red-200 bg-red-50/50 space-y-2">
              <div className="font-bold text-sm text-red-900 flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-red-600" />
                Elderly & Medical Flag Priority Queue ({elderlyMedicalCases.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {elderlyMedicalCases.map((c) => {
                  const pil = pilgrims.find((p) => p.id === c.pilgrim_id);
                  return (
                    <div key={c.id} className="p-2.5 bg-white rounded-xl border border-red-200 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{c.case_code} • {c.last_seen_label}</div>
                        <div className="text-red-700 font-medium">{pil?.medical_flags || 'Elderly priority assistance'}</div>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => handleMaskedContact(c.family_id, c.pilgrim_id, 'call')}>
                        <PhoneCall className="w-3.5 h-3.5" />
                        Masked Call
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Location Pole QR Autofill */}
          {FAMILY_QR_V2 && (
            <StaffFamilyQrVerifier user={user} isOffline={isOffline} addToast={addToast} />
          )}
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-orange-600" />
                {t('reports.poleScanBtn')} (Autofills exact ghat coordinates & nearest desk)
              </div>
              <Select
                value={selectedPoleCode}
                onChange={(e) => handlePoleApply(e.target.value)}
                className="w-64 text-xs py-1.5"
              >
                <option value="">-- Simulate Ghat Pole QR Scan --</option>
                {poles.map((p) => (
                  <option key={p.id} value={p.pole_code}>
                    {p.pole_code} • {p.label}
                  </option>
                ))}
              </Select>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Found Person + Wristband Scan + Pictogram */}
            <Card className="space-y-4">
              <h2 className="font-bold text-slate-900">{t('reports.foundTitle')}</h2>
              <BandScannerPanel onResolved={handleBandResolved} />

              {scanResult && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900">
                      {scanResult.alias ? `Band Linked: ${scanResult.alias}` : 'Scan Logged'}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {scanResult.signatureValid ? 'Ed25519 Signature Validated Offline' : 'Short-Code Lookup'}
                    </span>
                  </div>
                  {scanResult.medical_flags && (
                    <div className="text-red-700 font-semibold">Medical Alert: {scanResult.medical_flags}</div>
                  )}
                  {scanResult.family_id && (
                    <Button size="sm" variant="outline" onClick={() => handleMaskedContact(scanResult.family_id, scanResult.pilgrim_id, 'call')}>
                      <PhoneCall className="w-3.5 h-3.5" />
                      Emergency Contact Recovery (Masked) <SimulatedBadge />
                    </Button>
                  )}
                </div>
              )}

              {/* P2 Voice + NLP Extraction */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                    Voice & NLP Field Extraction (Volunteer confirms fields) <SimulatedBadge label="P2" />
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={handleVoiceReport}>
                    <Mic className="w-3.5 h-3.5" />
                    {listening ? 'Listening...' : 'Voice Input'}
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={voiceDraft}
                    onChange={(e) => setVoiceDraft(e.target.value)}
                    placeholder='e.g. "7 year old boy wearing red shirt and blue shorts near Kotilingala"'
                    className="text-xs"
                  />
                  <Button type="button" size="sm" variant="secondary" onClick={applyNlpExtraction}>
                    Extract
                  </Button>
                </div>
              </div>

              <form onSubmit={handleSubmitFound} className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Approx Age</label>
                    <Input type="number" value={foundAge} onChange={(e) => setFoundAge(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Age Group</label>
                    <Select value={foundAgeGroup} onChange={(e) => setFoundAgeGroup(e.target.value as AgeGroup)}>
                      <option value="child">Child</option>
                      <option value="adult">Adult</option>
                      <option value="elderly">Elderly</option>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Gender</label>
                    <Select value={foundGender} onChange={(e) => setFoundGender(e.target.value)}>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="unspecified">Unspecified</option>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Condition</label>
                    <Select value={foundCondition} onChange={(e) => setFoundCondition(e.target.value as typeof foundCondition)}>
                      <option value="calm">Calm</option>
                      <option value="distressed">Distressed</option>
                      <option value="dehydrated">Dehydrated</option>
                      <option value="medical_needed">Medical Needed</option>
                    </Select>
                  </div>
                </div>
                <Input
                  value={foundClothing}
                  onChange={(e) => setFoundClothing(e.target.value)}
                  placeholder="Clothing (TE/HI/EN supported e.g. lal shirt, ఎరుపు చొక్కా)"
                  required
                />
                <Input
                  value={foundDesc}
                  onChange={(e) => setFoundDesc(e.target.value)}
                  placeholder="Found notes (e.g. No wristband, found near prasad counter)"
                />
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                  <label className="font-semibold">Optional Staff-Only Reference Photo (never public):</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setFoundPhotoUrl(String(reader.result));
                      reader.readAsDataURL(file);
                    }}
                    className="text-xs"
                  />
                </div>
                <PictogramWizard selected={pictograms} onSelect={setPictograms} />
                <Button type="submit" variant="primary" className="w-full">
                  Save Found Report {isOffline ? '(Offline Outbox)' : '& Run Matching'}
                </Button>
              </form>
            </Card>

            {/* Walk-In Missing Report + P2 SMS Sim & Lost Items */}
            <div className="space-y-5">
              <Card className="space-y-3">
                <h2 className="font-bold text-slate-900">Walk-in Missing Report at Help Point</h2>
                <form onSubmit={handleWalkinMissing} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="number" value={missAge} onChange={(e) => setMissAge(e.target.value)} placeholder="Approx age" />
                    <Select value={missGender} onChange={(e) => setMissGender(e.target.value)}>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </Select>
                  </div>
                  <Input
                    required
                    value={missClothing}
                    onChange={(e) => setMissClothing(e.target.value)}
                    placeholder="Clothing (e.g. Red shirt, yellow saree)"
                  />
                  <Input
                    value={missDesc}
                    onChange={(e) => setMissDesc(e.target.value)}
                    placeholder="Last seen details & identifying marks"
                  />
                  <Button type="submit" variant="secondary" className="w-full">
                    Log Missing Report {isOffline ? '(Offline)' : ''}
                  </Button>
                </form>

                <div className="pt-3 border-t flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      if (!user) return;
                      await hubFetch(
                        '/api/sms-webhook',
                        {
                          method: 'POST',
                          body: JSON.stringify({
                            From: '+918688662320',
                            Body: 'Child missing near Pushkar Ghat wearing yellow shirt',
                            helpdesk_id: selectedDeskId,
                          }),
                        },
                        user.id
                      );
                      await refreshData();
                      addToast('Simulated Twilio SMS webhook created a missing report!', 'info');
                    }}
                  >
                    Simulate SMS Intake <SimulatedBadge label="P2" />
                  </Button>
                </div>
              </Card>

              {/* P2 Lost Items Module */}
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <PackageSearch className="w-4 h-4 text-teal-700" />
                    Lost Items Desk
                  </h3>
                  <SimulatedBadge label="P2" />
                </div>
                <div className="flex gap-2">
                  <Select value={lostCat} onChange={(e) => setLostCat(e.target.value)} className="w-40 text-xs">
                    <option>Bag / Purse</option>
                    <option>Phone / Wallet</option>
                    <option>Slippers / Stick</option>
                  </Select>
                  <Input value={lostDesc} onChange={(e) => setLostDesc(e.target.value)} placeholder="Item description" className="text-xs" />
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (!user || !lostDesc.trim()) return;
                      await hubFetch(
                        '/api/lost-items',
                        {
                          method: 'POST',
                          body: JSON.stringify({ item_category: lostCat, description: lostDesc, helpdesk_id: selectedDeskId }),
                        },
                        user.id
                      );
                      setLostDesc('');
                      await refreshData();
                      addToast('Lost item logged', 'success');
                    }}
                  >
                    Add
                  </Button>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto text-xs">
                  {lostItems.map((it) => (
                    <div key={it.id} className="p-2 rounded-lg bg-slate-50 border flex items-center justify-between">
                      <span><strong>{it.item_category}:</strong> {it.description}</span>
                      {it.status === 'unclaimed' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            if (!user) return;
                            await hubFetch(`/api/lost-items/${it.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'claimed' }) }, user.id);
                            await refreshData();
                          }}
                        >
                          Mark Claimed
                        </Button>
                      ) : (
                        <span className="text-emerald-700 font-bold">CLAIMED</span>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MATCHING & CONFLICTS */}
      {subTab === 'matching' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-medium text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              {t('matching.noAutoNotice')}
            </div>
            <Button size="sm" onClick={recomputeMatches}>
              <RefreshCw className="w-4 h-4" />
              {t('matching.runEngine')}
            </Button>
          </div>

          {/* Sync Status Conflicts */}
          {conflictRecords.length > 0 && (
            <Card className="border-red-300 bg-red-50 space-y-3">
              <div className="font-bold text-red-900 flex items-center gap-2">
                <AlertCircle className="w-5 h-5" />
                Preserved Sync Status Conflicts ({conflictRecords.length})
              </div>
              {conflictRecords.map((c) => (
                <div key={c.id} className="p-3 bg-white rounded-xl border border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold">{c.case_code} — Current: {c.status}</div>
                    <div className="text-slate-600">
                      Incoming offline update from {(c.conflict_payload?.incoming_device as string) || 'device'} at{' '}
                      {(c.conflict_payload?.incoming_timestamp as string) || '-'}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (!user) return;
                        await hubFetch('/api/conflicts/resolve', {
                          method: 'POST',
                          body: JSON.stringify({ entity_type: 'missing_reports', entity_id: c.id, resolution: 'keep_server' }),
                        }, user.id);
                        await refreshData();
                      }}
                    >
                      Keep Server Status
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        if (!user) return;
                        await hubFetch('/api/conflicts/resolve', {
                          method: 'POST',
                          body: JSON.stringify({ entity_type: 'missing_reports', entity_id: c.id, resolution: 'accept_incoming' }),
                        }, user.id);
                        await refreshData();
                      }}
                    >
                      Accept Incoming
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          )}

          {/* Ranked Match Suggestions & Duplicate Merge */}
          <div className="grid grid-cols-1 gap-4">
            {potentialMatches.length === 0 ? (
              <Card className="text-sm text-slate-500 text-center py-8">{t('common.empty')}</Card>
            ) : (
              potentialMatches.map((m) => {
                const mr = missingReports.find((x) => x.id === m.missing_report_id);
                const fr = foundReports.find((x) => x.id === m.found_report_id);
                const dup = missingReports.find((x) => x.id === m.duplicate_missing_id);
                return (
                  <Card key={m.id} className="space-y-3 border-teal-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-100 text-teal-900">
                          {m.match_kind === 'exact_band'
                            ? 'EXACT WRISTBAND LINK'
                            : m.match_kind === 'duplicate_candidate'
                            ? 'DUPLICATE CASE CANDIDATE'
                            : 'WEIGHTED SUGGESTION'}
                        </span>
                        <span className="font-bold text-slate-900">
                          {mr?.case_code || m.missing_report_id} ↔ {fr?.report_code || dup?.case_code || '-'}
                        </span>
                      </div>
                      <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded bg-slate-100">
                        Status: {m.status}
                      </span>
                    </div>

                    {/* Explainable Per-Factor Evidence (NEVER a bare percentage!) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Age:</strong> {m.evidence.age}</div>
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Clothing:</strong> {m.evidence.clothing}</div>
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Location:</strong> {m.evidence.location}</div>
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Time Gap:</strong> {m.evidence.time_gap}</div>
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Gender:</strong> {m.evidence.gender}</div>
                      <div className="p-2 rounded-lg bg-slate-50 border"><strong>Description:</strong> {m.evidence.description}</div>
                      <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 sm:col-span-2">
                        <strong>Band Status:</strong> {m.evidence.band_status}
                      </div>
                    </div>

                    {m.differences.length > 0 && (
                      <div className="text-xs text-red-700 bg-red-50 px-3 py-1.5 rounded-lg">
                        <strong>Differences noted:</strong> {m.differences.join(' • ')}
                      </div>
                    )}

                    {m.status === 'suggested' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {m.match_kind === 'duplicate_candidate' ? (
                          <Button size="sm" variant="secondary" onClick={() => handleMergeDuplicate(m)} disabled={!isSenior}>
                            <GitMerge className="w-4 h-4" />
                            {t('matching.mergeDuplicate')}
                          </Button>
                        ) : (
                          <>
                            <Button size="sm" variant="primary" onClick={() => handleReviewMatch(m, 'confirm')} disabled={!isSenior}>
                              <CheckCircle2 className="w-4 h-4" />
                              {t('matching.confirmMatch')}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => handleReviewMatch(m, 'reject')} disabled={!isSenior}>
                              {t('matching.rejectMatch')}
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OTP HANDOVER & RECEIPT */}
      {subTab === 'handover' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="space-y-4">
            <h2 className="font-bold text-slate-900">{t('handover.title')}</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Select Case for Handover</label>
              <Select value={activeCase?.id || ''} onChange={(e) => setActiveCaseId(e.target.value)}>
                {missingReports.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.case_code} ({m.status.toUpperCase()}) — {m.last_seen_label}
                  </option>
                ))}
              </Select>
            </div>

            {activeCase && (
              <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{activeCase.case_code} • {activeCase.age_group.toUpperCase()}</span>
                  <StatusChip status={activeCase.status} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleSendOtp(activeCase)} disabled={!isSenior}>
                    {t('handover.sendOtp')} <SimulatedBadge />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleMaskedContact(activeCase.family_id, activeCase.pilgrim_id, 'call')}
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    {t('handover.maskedCall')} <SimulatedBadge />
                  </Button>
                </div>

                {otpChallengeId && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                    <div>Simulated SMS delivered to Guardian inbox. Demo code for testing: <strong className="font-mono">{otpHint}</strong></div>
                    <div className="flex gap-2">
                      <Input value={otpInput} onChange={(e) => setOtpInput(e.target.value)} placeholder="Enter 6-digit OTP" />
                      <Button size="sm" onClick={handleVerifyOtp}>{t('handover.verifyOtp')}</Button>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t space-y-2.5">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-orange-600" />
                    Guardian ID Capture / Family QR Match (Required Before Closing)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Select
                      value={guardianIdType}
                      onChange={(e) => setGuardianIdType(e.target.value as typeof guardianIdType)}
                      className="text-xs py-1.5"
                    >
                      <option value="Family QR Match">Family QR Match</option>
                      <option value="Aadhaar Last-4">Aadhaar Last-4</option>
                      <option value="Govt Photo ID">Govt Photo ID</option>
                    </Select>
                    <Input
                      value={guardianIdLast4}
                      onChange={(e) => setGuardianIdLast4(e.target.value)}
                      placeholder="Last 4 digits / Ref (if ID)"
                      className="text-xs py-1.5"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant={guardianQrMatched ? 'primary' : 'outline'}
                      onClick={() => {
                        setGuardianQrMatched(true);
                        addToast('Guardian Family QR / ID proof verified for handover.', 'success');
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {guardianQrMatched ? 'QR / ID Verified' : 'Verify Family QR'}
                    </Button>
                  </div>
                </div>

                <div className="pt-2 border-t space-y-2">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-700" />
                    Two-Person Staff Approval (Mandatory for Children & Elderly)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={activeReunification?.staff_approver_1_id ? 'outline' : 'primary'}
                      onClick={() => handleApproveHandover(activeCase, 1)}
                    >
                      {activeReunification?.staff_approver_1_name
                        ? `Approver 1: ${activeReunification.staff_approver_1_name}`
                        : t('handover.approver1')}
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={secondApproverId}
                      onChange={(e) => setSecondApproverId(e.target.value)}
                      className="w-56 text-xs py-1.5"
                    >
                      {demoUsers
                        .filter((u) => u.role !== 'pilgrim' && u.id !== user?.id)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            2nd Officer: {u.full_name}
                          </option>
                        ))}
                    </Select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleApproveHandover(activeCase, 2)}
                      disabled={!activeReunification?.staff_approver_1_id}
                    >
                      {t('handover.approver2')}
                    </Button>
                  </div>
                </div>

                {activeReunification?.status === 'completed' && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 flex items-center justify-between">
                    <div className="text-xs text-emerald-950">
                      <div className="font-bold">REUNIFIED • Receipt: {activeReunification.receipt_code}</div>
                      <div>Approvers: {activeReunification.staff_approver_1_name} & {activeReunification.staff_approver_2_name}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const deskName = helpdesks.find((h) => h.id === activeCase.helpdesk_id)?.name || 'Help Point';
                        downloadReunificationReceiptPdf(activeReunification, activeCase, deskName);
                      }}
                    >
                      <FileDown className="w-4 h-4" />
                      {t('handover.downloadReceipt')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Unified Case Timeline */}
          <Card className="space-y-3">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-teal-700" />
              Shared Case Timeline ({activeCase?.case_code || '-'})
            </h3>
            {activeTimeline.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">{t('common.empty')}</div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto">
                {activeTimeline.map((u) => (
                  <div key={u.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>{u.event_type.toUpperCase()}</span>
                      <span className="text-slate-400">{new Date(u.created_at).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-slate-700">{u.summary}</div>
                    <div className="text-[11px] text-slate-500">Actor: {u.actor_name || u.actor_role} • Device: {u.device_id}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          {FOLLOWUP_ENABLED && (
            <div className="lg:col-span-2">
              <StaffFollowupAndQrVerifyPanel
                user={user}
                demoUsers={demoUsers}
                missingReports={missingReports}
                wristbands={wristbands}
                helpdesks={helpdesks}
                followups={followupSchedules}
                verifications={caseQrVerifications}
                onUpdated={refreshData}
                addToast={addToast}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 4: NETWORK HEALTH & SYNC STATUS */}
      {subTab === 'network' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900">Sync &amp; Connection Status</h2>
              <p className="text-xs text-slate-600">
                Offline records sync automatically when internet returns.
              </p>
            </div>
            <Button onClick={syncNow} disabled={isOffline || pendingOutbox.length === 0}>
              <RefreshCw className="w-4 h-4" />
              Flush Outbox ({pendingOutbox.length})
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-5 space-y-2.5">
              <SectionHeader
                icon={<BarChart3 className="w-4 h-4 text-teal-700" />}
                title="Outbox Sync Health"
                subtitle="Local IndexedDB queue status across shifts"
              />
              {outboxStats.length === 0 ? (
                <div className="h-[150px] flex items-center justify-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed">
                  All devices synced — no queued records.
                </div>
              ) : (
                <SafeChartContainer height={150}>
                  <PieChart>
                    <Pie
                      data={outboxStats}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={36}
                      outerRadius={56}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {outboxStats.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip unit=" items" />} />
                  </PieChart>
                </SafeChartContainer>
              )}
              <div className="flex flex-wrap justify-center gap-3 text-[11px] text-slate-600">
                {outboxStats.map((d) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}: <strong className="tabular-nums text-slate-900">{d.value}</strong>
                  </span>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-7 space-y-2.5">
              <SectionHeader
                icon={<Wifi className="w-4 h-4 text-emerald-700" />}
                title="Help Desk Sync Latency & Load"
                subtitle="Pending queue count per Help Point"
                action={<SimulatedBadge label="P2 LAN Hub" />}
              />
              <SafeChartContainer height={165}>
                <BarChart
                  data={helpdesks.map((hd) => ({
                    code: hd.code,
                    queued: pendingOutbox.filter((o) => o.helpdesk_id === hd.id).length,
                    capacity: hd.capacity_score || 10,
                  }))}
                  margin={{ top: 6, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="capacity" name="Desk Capacity" fill="#cbd5e1" radius={[5, 5, 0, 0]} barSize={16} />
                  <Bar dataKey="queued" name="Pending Sync" fill={CHART_COLORS.saffron} radius={[5, 5, 0, 0]} barSize={16} />
                </BarChart>
              </SafeChartContainer>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {helpdesks.map((hd) => {
              const deskPending = pendingOutbox.filter((o) => o.helpdesk_id === hd.id).length;
              const effectiveOnline = hd.is_online && !(isOffline && hd.id === selectedDeskId);
              return (
                <Card key={hd.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{hd.code}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                        effectiveOnline && deskPending === 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {effectiveOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                      {effectiveOnline ? (deskPending > 0 ? 'SYNCING' : 'ONLINE') : 'OFFLINE'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 font-medium">{hd.name}</div>
                  <div className="text-[11px] text-slate-500 flex justify-between pt-1 border-t">
                    <span>Pending queue: <strong>{deskPending}</strong></span>
                    <span>Last sync: {new Date(hd.last_heartbeat_at).toLocaleTimeString()}</span>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm text-slate-900">Camp-Local LAN Sync Hub (Node Server)</div>
              <SimulatedBadge label="P2 LAN Hub" />
            </div>
            <p className="text-xs text-slate-600">
              Running locally on <code>http://localhost:8787</code> with idempotency keys, version-conflict preservation, and Ed25519 private signing key isolation.
            </p>
            {outbox.length > 0 && (
              <div className="space-y-1.5 pt-2 max-h-48 overflow-y-auto text-xs">
                {outbox.slice(0, 10).map((o) => (
                  <div key={o.id} className="p-2 rounded-lg bg-slate-50 border flex justify-between">
                    <span className="font-mono">{o.entity_type} • {o.operation} ({o.idempotency_key.slice(0, 8)})</span>
                    <span className={`font-bold ${o.synced === 1 ? 'text-emerald-700' : o.synced === 2 ? 'text-red-700' : 'text-amber-700'}`}>
                      {o.synced === 1 ? 'SYNCED' : o.synced === 2 ? 'CONFLICT' : 'PENDING'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: ASSISTANT QUERIES & HANDOVER QUEUE */}
      {ASSISTANT_ENABLED && subTab === 'escalations' && <VolunteerEscalationQueue />}

      {/* TAB 6: FIELD INCIDENTS (OFFLINE PWA) */}
      {INTEL_ENABLED && subTab === 'field_intel' && <FieldIncidentPanel />}
    </div>
  );
}
