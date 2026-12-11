import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button, Card, Input, Select, SimulatedBadge, StatusChip } from '@/components/ui/Primitives';
import {
  respondToFollowupApi,
  runDueFollowupsApi,
  setLocationConsentApi,
  verifyReunificationQrApi,
} from '@/lib/addons/client';
import type { CaseQrVerification, FollowupSchedule, ProximityState } from '@/types/addons';
import type { AuthUser, Helpdesk, LanguageCode, MissingReport, Wristband } from '@/types/sangam';

const PROMPT_TEXT: Partial<Record<LanguageCode, { q: string; yes: string; no: string }>> = {
  en: { q: 'Have you reunited with your missing family member?', yes: 'YES, we have reunited', no: 'NO, not yet' },
  te: { q: 'మీ కుటుంబ సభ్యుడితో మీరు మళ్ళీ కలిశారా?', yes: 'అవును, మేము కలిశాము', no: 'లేదు, ఇంకా లేదు' },
  hi: { q: 'क्या आप अपने परिवार के सदस्य से फिर से मिल गए हैं?', yes: 'हाँ, हम मिल गए हैं', no: 'नहीं, अभी नहीं' },
  ta: { q: 'உங்கள் குடும்ப உறுப்பினருடன் மீண்டும் இணைந்துவிட்டீர்களா?', yes: 'ஆம், இணைந்துவிட்டோம்', no: 'இல்லை, இன்னும் இல்லை' },
  kn: { q: 'ನಿಮ್ಮ ಕುಟುಂಬದ ಸದಸ್ಯರೊಂದಿಗೆ ನೀವು ಮತ್ತೆ ಸೇರಿದ್ದೀರಾ?', yes: 'ಹೌದು, ನಾವು ಸೇರಿದ್ದೇವೆ', no: 'ಇಲ್ಲ, ಇನ್ನೂ ಇಲ್ಲ' },
  or: { q: 'ଆପଣ ଆପଣଙ୍କ ପରିବାର ସଦସ୍ୟଙ୍କ ସହ ପୁଣି ମିଶିଲେ କି?', yes: 'ହଁ, ଆମେ ମିଶିଲୁ', no: 'ନା, ଏପର୍ଯ୍ୟନ୍ତ ନୁହେଁ' },
};

export function FamilyFollowupPromptCard({
  user,
  familyId,
  language,
  followups,
  missingReports,
  onUpdated,
  addToast,
}: {
  user: AuthUser | null;
  familyId?: string;
  language: LanguageCode;
  followups: FollowupSchedule[];
  missingReports: MissingReport[];
  onUpdated: () => Promise<void>;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const activeFollowups = followups.filter(
    (f) => (!familyId || f.family_id === familyId) && (f.status === 'sent' || f.status === 'pending')
  );

  const handleRespond = async (fu: FollowupSchedule, answer: 'yes' | 'no') => {
    setBusyId(fu.id);
    try {
      await respondToFollowupApi(
        { followup_id: fu.id, response_token: fu.response_token, answer },
        user?.id
      );
      await onUpdated();
      addToast(
        answer === 'yes'
          ? 'Saved YES — Staff at the Help Desk will check once before closing the case.'
          : 'Saved NO — Our helpers are still searching for your family member.',
        answer === 'yes' ? 'success' : 'warning'
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Follow-up response failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCaseLocationConsent = async (caseId: string, consented: boolean) => {
    try {
      let lat = 17.0005;
      let lng = 81.7704;
      if (consented && typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              lat = pos.coords.latitude;
              lng = pos.coords.longitude;
              resolve();
            },
            () => resolve(),
            { timeout: 2500 }
          );
        });
      }
      await setLocationConsentApi({ case_id: caseId, family_id: familyId, consented, slot: 'a', lat, lng }, user?.id);
      await onUpdated();
      addToast(consented ? 'Voluntary proximity location sharing enabled.' : 'Location sharing withdrawn.', 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Consent update failed', 'error');
    }
  };

  if (activeFollowups.length === 0) return null;

  return (
    <Card className="border-indigo-300 bg-indigo-50/50 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="font-bold text-indigo-950 flex items-center gap-2 text-sm">
          <BellRing className="w-4 h-4 text-indigo-700" />
          Family Check-In ({activeFollowups.length})
        </div>
        <SimulatedBadge label="App + SMS/WhatsApp Sim" />
      </div>
      <div className="space-y-2.5">
        {activeFollowups.map((fu) => {
          const mr = missingReports.find((m) => m.id === fu.case_id);
          const lang = (fu.preferred_language || language || 'te') as LanguageCode;
          const copy = PROMPT_TEXT[lang] ?? PROMPT_TEXT.en!;
          return (
            <div key={fu.id} className="p-3 rounded-xl bg-white border border-indigo-200 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Case {mr?.case_code || fu.case_id} • Check-in #{fu.attempt}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-900">{copy.q}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busyId === fu.id} onClick={() => handleRespond(fu, 'yes')}>
                  <CheckCircle2 className="w-4 h-4" /> {copy.yes}
                </Button>
                <Button size="sm" variant="outline" disabled={busyId === fu.id} onClick={() => handleRespond(fu, 'no')}>
                  <XCircle className="w-4 h-4 text-orange-600" /> {copy.no}
                </Button>
                {mr && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleToggleCaseLocationConsent(mr.id, !mr.device_location_consent_a)}
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    {mr.device_location_consent_a ? 'Stop Sharing Location' : 'Share My Location (Optional)'}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function ProximityBadge({ status }: { status: ProximityState }) {
  const map: Record<ProximityState, { label: string; cls: string }> = {
    POSSIBLY_TOGETHER_VERIFY: {
      label: 'POSSIBLY TOGETHER - VERIFY',
      cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    },
    NOT_YET_VERIFIED: {
      label: 'NOT YET VERIFIED',
      cls: 'bg-amber-100 text-amber-900 border-amber-300',
    },
    INSUFFICIENT_DATA: {
      label: 'INSUFFICIENT DATA',
      cls: 'bg-slate-200 text-slate-800 border-slate-300',
    },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function StaffFollowupAndQrVerifyPanel({
  user,
  demoUsers,
  missingReports,
  wristbands,
  helpdesks,
  followups,
  verifications,
  onUpdated,
  addToast,
}: {
  user: AuthUser | null;
  demoUsers: AuthUser[];
  missingReports: MissingReport[];
  wristbands: Wristband[];
  helpdesks: Helpdesk[];
  followups: FollowupSchedule[];
  verifications: CaseQrVerification[];
  onUpdated: () => Promise<void>;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const activeCases = missingReports.filter((m) => m.status !== 'reunited' && m.status !== 'closed');
  const [selectedCaseId, setSelectedCaseId] = useState(activeCases[0]?.id || '');
  const [tokenA, setTokenA] = useState('');
  const [tokenB, setTokenB] = useState('');
  const [scanLatA, setScanLatA] = useState('17.0005');
  const [scanLngA, setScanLngA] = useState('81.7704');
  const [scanLatB, setScanLatB] = useState('17.0007');
  const [scanLngB, setScanLngB] = useState('81.7705');
  const [secondApproverId, setSecondApproverId] = useState('user-police-01');
  const [latestVerif, setLatestVerif] = useState<CaseQrVerification | null>(verifications[0] || null);
  const [runningWorker, setRunningWorker] = useState(false);

  const selectedCase = missingReports.find((m) => m.id === selectedCaseId) || activeCases[0];

  const autofillCaseCodes = (mr?: MissingReport) => {
    if (!mr) return;
    const famBands = wristbands.filter((w) => w.family_id === mr.family_id && w.status === 'active');
    if (famBands[0]) setTokenA(famBands[0].short_code);
    if (famBands[1]) setTokenB(famBands[1].short_code);
  };

  const handleRunDueFollowups = async () => {
    if (!user) return;
    setRunningWorker(true);
    try {
      const res = await runDueFollowupsApi(user.id);
      await onUpdated();
      addToast(`Follow-up worker ran: ${res.sent_count} sent, ${res.escalated_count} unanswered/escalated.`, 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Worker run failed', 'error');
    } finally {
      setRunningWorker(false);
    }
  };

  const handleQrVerify = async (confirmResolution: boolean) => {
    if (!user || !selectedCase) return;
    try {
      const res = await verifyReunificationQrApi(
        {
          case_id: selectedCase.id,
          token_a: tokenA.trim(),
          token_b: tokenB.trim(),
          scan_lat_a: Number(scanLatA),
          scan_lng_a: Number(scanLngA),
          scan_lat_b: Number(scanLatB),
          scan_lng_b: Number(scanLngB),
          confirm_resolution: confirmResolution,
          second_approver_user_id: secondApproverId,
        },
        user.id
      );
      setLatestVerif(res.verification);
      await onUpdated();
      addToast(
        confirmResolution
          ? `Case ${selectedCase.case_code} verified & RESOLVED via QR match!`
          : `Proximity evaluated: ${res.verification.proximity_status} (case stays in PENDING_VERIFICATION until confirmed)`,
        confirmResolution ? 'success' : 'info'
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'QR verification failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <Card className="space-y-3 border-indigo-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Clock className="w-4 h-4 text-indigo-700" />
              Scheduled Follow-Ups ({followups.length})
            </h3>
            <p className="text-xs text-slate-500">
              Send check-ins and track replies.
            </p>
          </div>
          <Button size="sm" variant="outline" disabled={runningWorker} onClick={handleRunDueFollowups}>
            <RefreshCw className="w-3.5 h-3.5" /> Run Due Follow-ups Now
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
          {followups.slice(0, 8).map((fu) => {
            const mr = missingReports.find((m) => m.id === fu.case_id);
            return (
              <div key={fu.id} className="p-2.5 rounded-xl border bg-slate-50 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    {mr?.case_code || fu.case_id} • Attempt #{fu.attempt} ({fu.preferred_language.toUpperCase()})
                  </div>
                  <div className="text-slate-600">
                    Due: {new Date(fu.due_at).toLocaleTimeString()} • Channel: {fu.channel}{' '}
                    {fu.is_simulated && <SimulatedBadge />}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full font-bold uppercase text-[10px] bg-white border">
                  {fu.status}{fu.response_answer ? ` (${fu.response_answer.toUpperCase()})` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="space-y-4 border-emerald-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-emerald-700" />
              Reunification QR &amp; Proximity Verification
            </h3>
            <p className="text-xs text-slate-600">
              Scan both QRs to check if members are together. Staff confirmation closes the case.
            </p>
          </div>
          {selectedCase && <StatusChip status={selectedCase.status} />}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Active / Pending Verification Case</label>
            <Select
              value={selectedCase?.id || ''}
              onChange={(e) => {
                setSelectedCaseId(e.target.value);
                autofillCaseCodes(missingReports.find((m) => m.id === e.target.value));
              }}
            >
              {activeCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.case_code} ({c.status.toUpperCase()}) • {c.last_seen_label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Member A / Family QR Code</label>
            <Input value={tokenA} onChange={(e) => setTokenA(e.target.value)} placeholder="Short code or token A" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Member B QR Code</label>
            <Input value={tokenB} onChange={(e) => setTokenB(e.target.value)} placeholder="Short code or token B" />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div>
            <label className="block text-slate-600 mb-1">Scan A Lat</label>
            <Input value={scanLatA} onChange={(e) => setScanLatA(e.target.value)} />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Scan A Lng</label>
            <Input value={scanLngA} onChange={(e) => setScanLngA(e.target.value)} />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Scan B Lat</label>
            <Input value={scanLatB} onChange={(e) => setScanLatB(e.target.value)} />
          </div>
          <div>
            <label className="block text-slate-600 mb-1">Scan B Lng</label>
            <Input value={scanLngB} onChange={(e) => setScanLngB(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={secondApproverId}
            onChange={(e) => setSecondApproverId(e.target.value)}
            className="w-60 text-xs py-1.5"
          >
            {demoUsers
              .filter((u) => u.role !== 'pilgrim' && u.id !== user?.id)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  2nd Staff Approver: {u.full_name}
                </option>
              ))}
          </Select>
          <Button size="sm" variant="outline" onClick={() => handleQrVerify(false)}>
            <MapPin className="w-4 h-4" /> Check Family QR &amp; Proximity Only
          </Button>
          <Button size="sm" onClick={() => handleQrVerify(true)}>
            <ShieldCheck className="w-4 h-4" /> Staff Confirm &amp; Resolve Case
          </Button>
        </div>

        {latestVerif && (
          <div className="p-3 rounded-xl bg-slate-50 border space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ProximityBadge status={latestVerif.proximity_status} />
              <span className="text-slate-600">
                Source: <strong>{latestVerif.proximity_source}</strong> • Threshold: {latestVerif.threshold_m}m
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-slate-700">
              <div>Scan Distance: <strong>{latestVerif.scan_distance_m != null ? `${latestVerif.scan_distance_m} m` : 'N/A'}</strong></div>
              <div>Device Distance: <strong>{latestVerif.device_distance_m != null ? `${latestVerif.device_distance_m} m` : 'INSUFFICIENT / NO CONSENT'}</strong></div>
              <div>Staff Confirmed: <strong>{latestVerif.staff_confirmed ? 'YES (Resolved)' : 'NO (Manual Check Required)'}</strong></div>
            </div>
            {helpdesks[0] && (
              <div className="text-[11px] text-amber-800 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                GPS proximity never closes a case automatically; human verification remains mandatory.
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
