import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HeartPulse,
  Mic,
  Nfc,
  PhoneCall,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select, SimulatedBadge } from '@/components/ui/Primitives';
import { BandQrPreview } from '@/components/qr/QrTools';
import { hubFetch } from '@/lib/backend/client';
import { downloadFamilyPassPdf, downloadWristbandPdf } from '@/lib/pdf/generators';
import { offlineDb } from '@/lib/db/dexie';
import { FAMILY_QR_V2 } from '@/lib/addons/config';
import { UnifiedFamilyQrCard } from '@/components/addons/FamilyQrPanel';
import { VoiceRegistrationWizard } from '@/components/assistant/VoiceRegistrationWizard';
import { getVoiceCopy, speakCalmly } from '@/lib/assistant/voiceActions';
import type { FamilyQrToken } from '@/types/addons';
import type { AssistantLanguageCode } from '@/types/assistant';
import type { AgeGroup, Family, LanguageCode, Pilgrim, Wristband } from '@/types/sangam';

interface DraftMember {
  full_name: string;
  age: string;
  age_group: AgeGroup;
  gender: 'male' | 'female' | 'other';
  relationship: string;
  preferred_language: LanguageCode;
  medical_flags: string;
}

export interface VoiceFamilyDraft {
  leaderName: string;
  guardianPhone?: string;
  safeMeetingPoint?: string;
  preferredLanguage?: LanguageCode;
  members: DraftMember[];
}

export function RegistrationPortal({
  voicePrefill,
  onConsumedPrefill,
  openVoiceNonce,
}: {
  voicePrefill?: VoiceFamilyDraft | null;
  onConsumedPrefill?: () => void;
  openVoiceNonce?: number;
} = {}) {
  const { t } = useTranslation();
  const { user, signInAs, events, language, addToast, refreshData, kioskMode, isOffline } = useSangam();

  const [elderlySimple, setElderlySimple] = useState(false);
  const [voiceAppliedNote, setVoiceAppliedNote] = useState(false);
  const [leaderName, setLeaderName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+918688662320');
  const [emergencyPhone, setEmergencyPhone] = useState('+918688662320');
  const [safeMeetingPoint, setSafeMeetingPoint] = useState(
    events[0]?.safe_meeting_points[0]?.name || 'Pushkar Ghat Clock Tower Gate'
  );
  const [members, setMembers] = useState<DraftMember[]>([
    { full_name: '', age: '34', age_group: 'adult', gender: 'male', relationship: 'leader', preferred_language: language, medical_flags: '' },
    { full_name: '', age: '6', age_group: 'child', gender: 'male', relationship: 'child', preferred_language: language, medical_flags: '' },
  ]);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [sharePhoto, setSharePhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [issuedResult, setIssuedResult] = useState<{
    family: Family;
    pilgrims: Pilgrim[];
    wristbands: Wristband[];
    family_qr?: FamilyQrToken;
  } | null>(null);
  const [csvText, setCsvText] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const [showVoiceWizard, setShowVoiceWizard] = useState(false);
  const [emergencyCallTip, setEmergencyCallTip] = useState<{ phone: string; title: string; message: string } | null>(null);

  const assistantLang = (language || 'en') as AssistantLanguageCode;
  const voiceCopy = getVoiceCopy(assistantLang);

  const applyDraft = (draft: VoiceFamilyDraft) => {
    if (draft.leaderName) setLeaderName(draft.leaderName);
    if (draft.guardianPhone) setGuardianPhone(draft.guardianPhone);
    if (draft.safeMeetingPoint) setSafeMeetingPoint(draft.safeMeetingPoint);
    if (draft.members && draft.members.length > 0) {
      setMembers(draft.members);
    }
    setVoiceAppliedNote(true);
    setShowVoiceWizard(false);
    addToast('Voice-guided family details filled! Review consent and tap Save Family.', 'success');
  };

  useEffect(() => {
    if (!voicePrefill) return;
    applyDraft(voicePrefill);
    onConsumedPrefill?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voicePrefill]);

  useEffect(() => {
    if (openVoiceNonce && openVoiceNonce > 0) {
      setShowVoiceWizard(true);
    }
  }, [openVoiceNonce]);

  const expiryDate = events[0]?.auto_expiry_at?.slice(0, 10) || '2027-08-05';

  const addMember = () => {
    setMembers((prev) => [
      ...prev,
      { full_name: '', age: '30', age_group: 'adult', gender: 'female', relationship: 'member', preferred_language: language, medical_flags: '' },
    ]);
  };

  const updateMember = (idx: number, patch: Partial<DraftMember>) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const removeMember = (idx: number) => {
    if (members.length <= 1) return;
    setMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentAccepted) {
      addToast('Please review and accept the consent & auto-expiry policy first.', 'error');
      return;
    }
    if (isOffline) {
      addToast('New Ed25519 wristband signing requires connectivity to the Signing Server / Help Desk Hub.', 'warning');
      return;
    }

    const activeUser = user;
    if (!activeUser) {
      await signInAs('user-pilgrim-01');
    }
    const actorId = activeUser?.id || 'user-pilgrim-01';

    const cleanMembers = members.filter((m) => m.full_name.trim());
    if (!leaderName.trim() || cleanMembers.length === 0) {
      addToast('Enter leader name and at least one member name.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await hubFetch<{ family: Family; pilgrims: Pilgrim[]; wristbands: Wristband[]; family_qr?: FamilyQrToken }>(
        '/api/families/register',
        {
          method: 'POST',
          body: JSON.stringify({
            family: {
              leader_name: leaderName,
              guardian_phone: guardianPhone,
              emergency_contact: emergencyPhone,
              preferred_language: language,
              safe_meeting_point: safeMeetingPoint,
            },
            members: cleanMembers.map((m) => ({
              ...m,
              age: Number(m.age) || 30,
            })),
            consent: {
              accepted: true,
              share_photo: sharePhoto,
              share_medical: true,
            },
          }),
        },
        actorId
      );

      await offlineDb.families.put(res.family);
      await offlineDb.pilgrims.bulkPut(res.pilgrims);
      await offlineDb.wristbands.bulkPut(res.wristbands);
      if (res.family_qr) await offlineDb.family_qr_tokens.put(res.family_qr);
      setIssuedResult(res);
      await refreshData();
      addToast(`Family ${res.family.family_code} registered! Scroll down to view your Family Card & wristbands.`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Registration failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkCsvUpload = async () => {
    const lines = csvText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      addToast('Paste CSV lines: name,age,age_group,gender,language', 'error');
      return;
    }
    const parsed: DraftMember[] = lines
      .filter((l) => !l.toLowerCase().startsWith('name,'))
      .map((line, idx) => {
        const [full_name, age = '35', age_group = 'adult', gender = 'male', preferred_language = 'te'] = line
          .split(',')
          .map((s) => s.trim());
        return {
          full_name: full_name || `Tour Pilgrim ${idx + 1}`,
          age,
          age_group: (['child', 'adult', 'elderly'].includes(age_group) ? age_group : 'adult') as AgeGroup,
          gender: (['male', 'female', 'other'].includes(gender) ? gender : 'male') as 'male' | 'female' | 'other',
          relationship: idx === 0 ? 'leader' : 'group_member',
          preferred_language: (['te', 'hi', 'en'].includes(preferred_language) ? preferred_language : 'te') as LanguageCode,
          medical_flags: '',
        };
      });
    setMembers(parsed);
    if (!leaderName && parsed[0]) setLeaderName(parsed[0].full_name);
    setShowCsv(false);
    addToast(`Loaded ${parsed.length} tour/bus group members from CSV. Review consent and submit.`, 'success');
  };

  return (
    <div className={`space-y-6 ${elderlySimple ? 'text-lg' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-teal-950">{t('reg.title')}</h1>
          <p className="text-xs sm:text-sm text-slate-600">
            {kioskMode
              ? 'Self-Service Kiosk — Register your group and collect wristbands at Counter 1.'
              : 'Register your family once to receive a Family QR and member wristbands.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={elderlySimple ? 'secondary' : 'outline'} size="sm" onClick={() => setElderlySimple(!elderlySimple)}>
            {t('reg.elderlySimple')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowCsv(!showCsv)}>
            <FileSpreadsheet className="w-4 h-4" />
            {t('reg.bulkCsv')}
          </Button>
        </div>
      </div>

      {/* Built-in Voice Assistant Bar (Voice Registration + Call Police 100 / Call Ambulance 108) */}
      <Card className="border-2 border-orange-200 bg-gradient-to-r from-orange-50/70 via-white to-teal-50/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="font-heading font-extrabold text-sm sm:text-base text-teal-950 flex items-center gap-2">
              <Mic className="w-4 h-4 text-orange-600" />
              {voiceCopy.voiceHelperTitle}
            </div>
            <p className="text-xs text-slate-700">{voiceCopy.voiceHelperSub}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={showVoiceWizard ? 'secondary' : 'primary'}
              onClick={() => {
                const next = !showVoiceWizard;
                setShowVoiceWizard(next);
                if (next) speakCalmly(voiceCopy.registerSpeak, assistantLang);
              }}
              className="min-h-[42px]"
            >
              <Mic className="w-4 h-4" />
              {showVoiceWizard ? 'Hide Voice Registration' : voiceCopy.registerTitle}
            </Button>
            <button
              type="button"
              onClick={() => {
                speakCalmly(voiceCopy.policeSpeak, assistantLang);
                setEmergencyCallTip({
                  phone: '100',
                  title: voiceCopy.policeTitle,
                  message: voiceCopy.policeSpeak,
                });
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              {voiceCopy.policeTitle}
            </button>
            <button
              type="button"
              onClick={() => {
                speakCalmly(voiceCopy.ambulanceSpeak, assistantLang);
                setEmergencyCallTip({
                  phone: '108',
                  title: voiceCopy.ambulanceTitle,
                  message: voiceCopy.ambulanceSpeak,
                });
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <HeartPulse className="w-4 h-4" />
              {voiceCopy.ambulanceTitle}
            </button>
          </div>
        </div>

        {emergencyCallTip && (
          <div className="rounded-xl border-2 border-red-400 bg-red-50 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-sm font-extrabold text-red-950">{emergencyCallTip.title}</div>
              <div className="text-xs text-red-900">{emergencyCallTip.message}</div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`tel:${emergencyCallTip.phone}`}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm"
              >
                <PhoneCall className="w-4 h-4" />
                {voiceCopy.tapToCallNow}: {emergencyCallTip.phone}
              </a>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => speakCalmly(emergencyCallTip.message, assistantLang)}
              >
                <Volume2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {showVoiceWizard && (
          <VoiceRegistrationWizard
            lang={assistantLang}
            meetingPoints={(events[0]?.safe_meeting_points || []).map((s) => s.name)}
            onApplyDraft={applyDraft}
            submitLabel={voiceCopy.fillFormBtn}
          />
        )}
      </Card>

      {/* Clean 3-Step Registration Flow Strip */}
      {voiceAppliedNote && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-950 flex items-center gap-2">
          <Mic className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Voice-First Guided Onboarding applied — review member details below, check consent, and print wristbands.</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { num: '01', label: 'Family & Safe Spot', active: !issuedResult },
          { num: '02', label: `Members (${members.length})`, active: members.some((m) => m.full_name.trim()) },
          { num: '03', label: 'Consent & Signed QR', active: Boolean(issuedResult) || consentAccepted },
        ].map((st) => (
          <div
            key={st.num}
            className={`px-3 py-2.5 rounded-xl border text-xs flex items-center gap-2 transition ${
              st.active ? 'bg-teal-50/80 border-teal-300 text-teal-950' : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-lg font-mono font-bold text-[11px] flex items-center justify-center shrink-0 ${
                st.active ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {st.num}
            </span>
            <span className="font-bold truncate">{st.label}</span>
          </div>
        ))}
      </div>

      {showCsv && (
        <Card className="space-y-3 border-teal-200 bg-teal-50/40">
          <div className="text-sm font-bold text-teal-900">Bus / Tour Group CSV Bulk Import</div>
          <p className="text-xs text-slate-600">Format: <code>name,age,age_group(child|adult|elderly),gender,language(te|hi|en)</code></p>
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={'Venkatesh Naidu,42,adult,male,te\nPadma Naidu,38,adult,female,te\nKarthik Naidu,6,child,male,te\nSubba Rao Naidu,69,elderly,male,te'}
            className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono bg-white"
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleBulkCsvUpload}>Import Members into Form</Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setCsvText(
                  'Venkatesh Naidu,42,adult,male,te\nPadma Naidu,38,adult,female,te\nKarthik Naidu,6,child,male,te\nSubba Rao Naidu,69,elderly,male,te'
                )
              }
            >
              Load Sample Bus Group
            </Button>
          </div>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Card className="space-y-4">
          <h2 className="font-bold text-slate-900">1. Family / Group Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('reg.leaderName')}</label>
              <Input
                required
                value={leaderName}
                onChange={(e) => {
                  setLeaderName(e.target.value);
                  if (!members[0].full_name) updateMember(0, { full_name: e.target.value });
                }}
                placeholder="e.g. Srinivas Rao"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('reg.guardianPhone')}</label>
              <Input required value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('reg.emergencyPhone')}</label>
              <Input value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('reg.safeMeetingPoint')}</label>
              <Select value={safeMeetingPoint} onChange={(e) => setSafeMeetingPoint(e.target.value)}>
                {(events[0]?.safe_meeting_points || []).map((smp) => (
                  <option key={smp.id} value={smp.name}>
                    {smp.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">2. Members ({members.length})</h2>
            <Button type="button" size="sm" variant="outline" onClick={addMember}>
              <Plus className="w-4 h-4" />
              {t('reg.addMember')}
            </Button>
          </div>

          <div className="space-y-3">
            {members.map((m, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('reg.fullName')}</label>
                  <Input
                    required
                    value={m.full_name}
                    onChange={(e) => updateMember(idx, { full_name: e.target.value })}
                    placeholder={`Member ${idx + 1} name`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('reg.age')}</label>
                  <Input
                    type="number"
                    min={0}
                    max={110}
                    value={m.age}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateMember(idx, {
                        age: e.target.value,
                        age_group: val < 15 ? 'child' : val >= 60 ? 'elderly' : 'adult',
                      });
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('reg.ageGroup')}</label>
                  <Select
                    value={m.age_group}
                    onChange={(e) => updateMember(idx, { age_group: e.target.value as AgeGroup })}
                  >
                    <option value="child">Child</option>
                    <option value="adult">Adult</option>
                    <option value="elderly">Elderly</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t('reg.gender')}</label>
                  <Select
                    value={m.gender}
                    onChange={(e) => updateMember(idx, { gender: e.target.value as 'male' | 'female' | 'other' })}
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">{t('reg.medicalFlags')}</label>
                    <Input
                      value={m.medical_flags}
                      onChange={(e) => updateMember(idx, { medical_flags: e.target.value })}
                      placeholder="Optional"
                    />
                  </div>
                  {members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMember(idx)}
                      className="p-2.5 text-red-600 hover:bg-red-50 rounded-xl cursor-pointer"
                      aria-label="Remove member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Consent Screen */}
        <Card className="border-orange-200 bg-orange-50/60 space-y-3">
          <div className="flex items-center gap-2 font-bold text-orange-950">
            <ShieldCheck className="w-5 h-5 text-orange-600" />
            {t('reg.consentTitle')}
          </div>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {t('reg.consentText', { date: expiryDate })}
          </p>
          <label className="flex items-start gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-1 w-4 h-4 accent-teal-700"
            />
            <span>{t('reg.consentCheckbox')}</span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sharePhoto}
              onChange={(e) => setSharePhoto(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-teal-700"
            />
            <span>{t('reg.sharePhotoCheckbox')}</span>
          </label>

          <div className="pt-2">
            <Button type="submit" size="lg" disabled={submitting} className="w-full sm:w-auto">
              <UserPlus className="w-5 h-5" />
              {submitting ? t('common.loading') : t('reg.submitBtn')}
            </Button>
          </div>
        </Card>
      </form>

      {/* Issued Signed Wristbands & Family Pass PDF */}
      {issuedResult && (
        <Card className="border-emerald-300 bg-emerald-50/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-lg">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              Family Pass Issued: {issuedResult.family.family_code}
            </div>
            <Button
              variant="primary"
              onClick={() => downloadFamilyPassPdf(issuedResult.family, issuedResult.pilgrims, issuedResult.wristbands, issuedResult.family_qr)}
            >
              <Download className="w-4 h-4" />
              {t('reg.downloadPass')}
            </Button>
          </div>

          {FAMILY_QR_V2 && issuedResult.family_qr && (
            <UnifiedFamilyQrCard
              family={issuedResult.family}
              familyQr={issuedResult.family_qr}
              pilgrims={issuedResult.pilgrims}
              wristbands={issuedResult.wristbands}
            />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {issuedResult.pilgrims.map((p) => {
              const wb = issuedResult.wristbands.find((w) => w.pilgrim_id === p.id);
              if (!wb) return null;
              return (
                <div key={p.id} className="p-3 bg-white rounded-2xl border border-emerald-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-900">{p.full_name}</div>
                      <div className="text-xs text-slate-500">
                        {p.age_group.toUpperCase()} • {p.age} yrs • {p.gender}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => downloadWristbandPdf(p, wb, issuedResult.family)}>
                        <Download className="w-3.5 h-3.5" />
                        Band PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          addToast(`NFC NDEF payload written for ${wb.short_code} (simulated NFC writer)`, 'info')
                        }
                      >
                        <Nfc className="w-3.5 h-3.5" />
                        <SimulatedBadge label="NFC" />
                      </Button>
                    </div>
                  </div>
                  <BandQrPreview wristband={wb} />
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
