import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Mic, MicOff, Plus, Trash2, Users, Volume2 } from 'lucide-react';
import { Button, Input, Select } from '@/components/ui/Primitives';
import { detectBrowserVoiceSupport } from '@/lib/assistant/config';
import {
  extractSpokenPhoneDigits,
  getVoiceCopy,
  parseSingleMemberVoice,
  parseVoiceFamilyPrompt,
  speakCalmly,
  startSingleSpeechRecognition,
  toUiLang,
} from '@/lib/assistant/voiceActions';
import type { VoiceFamilyDraft } from '@/portals/RegistrationPortal';
import type { AssistantLanguageCode } from '@/types/assistant';
import type { AgeGroup } from '@/types/sangam';

const DEFAULT_MEETING_POINTS = [
  'Pushkar Ghat Clock Tower Gate',
  'Kotilingala Temple Mandapam',
  'Kovvur Ferry Terminal Pavilion',
];

export function VoiceRegistrationWizard({
  lang,
  meetingPoints = DEFAULT_MEETING_POINTS,
  slowVoice = false,
  onApplyDraft,
  submitLabel,
}: {
  lang: AssistantLanguageCode;
  meetingPoints?: string[];
  slowVoice?: boolean;
  onApplyDraft: (draft: VoiceFamilyDraft) => void;
  submitLabel?: string;
}) {
  const copy = useMemo(() => getVoiceCopy(lang), [lang]);
  const voiceSupport = useMemo(() => detectBrowserVoiceSupport(lang), [lang]);

  const [mode, setMode] = useState<'guided' | 'quick'>('guided');
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [leaderName, setLeaderName] = useState('');
  const [phone, setPhone] = useState('');
  const [memberInput, setMemberInput] = useState('');
  const [extraMembers, setExtraMembers] = useState<VoiceFamilyDraft['members']>([]);
  const [meetingPoint, setMeetingPoint] = useState(meetingPoints[0] || DEFAULT_MEETING_POINTS[0]);
  const [quickText, setQuickText] = useState('');
  const [listeningField, setListeningField] = useState<'step1' | 'step2' | 'step3' | 'quick' | null>(null);
  const stopListenRef = useRef<(() => void) | null>(null);

  const safeMeetingOptions = meetingPoints.length > 0 ? meetingPoints : DEFAULT_MEETING_POINTS;

  const listenFor = (field: 'step1' | 'step2' | 'step3' | 'quick') => {
    if (listeningField === field && stopListenRef.current) {
      stopListenRef.current();
      stopListenRef.current = null;
      setListeningField(null);
      return;
    }

    setListeningField(field);
    const stop = startSingleSpeechRecognition(lang, {
      onResult: (transcript) => {
        setListeningField(null);
        if (field === 'step1') {
          const parsed = parseSingleMemberVoice(transcript, lang, true);
          setLeaderName(parsed?.full_name || transcript.trim());
        } else if (field === 'step2') {
          const digits = extractSpokenPhoneDigits(transcript);
          setPhone(digits || transcript.trim());
        } else if (field === 'step3') {
          // Support saying one person ("Sai age 6") or multiple ("Lakshmi 60, Sai 6")
          const multi = parseVoiceFamilyPrompt(transcript, lang);
          if (multi.members.length > 1) {
            setExtraMembers((prev) => [...prev, ...multi.members]);
          } else {
            const single = parseSingleMemberVoice(transcript, lang, false);
            if (single) setExtraMembers((prev) => [...prev, single]);
          }
          setMemberInput('');
        } else {
          setQuickText(transcript);
        }
      },
      onError: () => setListeningField(null),
      onEnd: () => setListeningField(null),
    });

    if (!stop) {
      setListeningField(null);
    } else {
      stopListenRef.current = stop;
    }
  };

  const addTypedMembers = () => {
    const raw = memberInput.trim();
    if (!raw) return;
    const parts = raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedList = parts
      .map((p) => parseSingleMemberVoice(p, lang, false))
      .filter((m): m is VoiceFamilyDraft['members'][number] => Boolean(m));
    if (parsedList.length > 0) {
      setExtraMembers((prev) => [...prev, ...parsedList]);
      setMemberInput('');
    }
  };

  const addQuickPresetMember = (ageGroup: AgeGroup) => {
    const uiLang = toUiLang(lang);
    const defaultAge = ageGroup === 'child' ? '7' : ageGroup === 'elderly' ? '65' : '32';
    const defaultName =
      ageGroup === 'child'
        ? `Child ${extraMembers.length + 1}`
        : ageGroup === 'elderly'
        ? `Elder ${extraMembers.length + 1}`
        : `Member ${extraMembers.length + 1}`;
    setExtraMembers((prev) => [
      ...prev,
      {
        full_name: defaultName,
        age: defaultAge,
        age_group: ageGroup,
        gender: ageGroup === 'elderly' ? 'female' : 'male',
        relationship: ageGroup === 'child' ? 'child' : 'member',
        preferred_language: uiLang,
        medical_flags: '',
      },
    ]);
  };

  const handleGuidedFinish = () => {
    const uiLang = toUiLang(lang);
    const cleanLeader = leaderName.trim() || 'Family Leader';
    const cleanPhone = phone.trim() ? (phone.trim().startsWith('+') ? phone.trim() : `+91${phone.replace(/\D/g, '').slice(-10)}`) : '+918688662320';
    const pendingExtra = memberInput.trim()
      ? memberInput
          .split(/[,;\n]+/)
          .map((s) => parseSingleMemberVoice(s.trim(), lang, false))
          .filter((m): m is VoiceFamilyDraft['members'][number] => Boolean(m))
      : [];
    const leaderMember: VoiceFamilyDraft['members'][number] = {
      full_name: cleanLeader,
      age: '38',
      age_group: 'adult',
      gender: 'male',
      relationship: 'leader',
      preferred_language: uiLang,
      medical_flags: '',
    };

    onApplyDraft({
      leaderName: cleanLeader,
      guardianPhone: cleanPhone,
      safeMeetingPoint: meetingPoint,
      preferredLanguage: uiLang,
      members: [leaderMember, ...extraMembers, ...pendingExtra],
    });
  };

  const loadSampleGuided = () => {
    const uiLang = toUiLang(lang);
    setLeaderName('Ramulu');
    setPhone('8688662320');
    setExtraMembers([
      {
        full_name: 'Lakshmi',
        age: '60',
        age_group: 'elderly',
        gender: 'female',
        relationship: 'member',
        preferred_language: uiLang,
        medical_flags: '',
      },
      {
        full_name: 'Sai',
        age: '6',
        age_group: 'child',
        gender: 'male',
        relationship: 'child',
        preferred_language: uiLang,
        medical_flags: '',
      },
    ]);
    setStep(4);
  };

  const stepPromptMap: Record<1 | 2 | 3 | 4, string> = {
    1: copy.step1Prompt,
    2: copy.step2Prompt,
    3: copy.step3Prompt,
    4: copy.step4Prompt,
  };

  const goStep = (next: 1 | 2 | 3 | 4) => {
    setStep(next);
    if (voiceSupport.ttsSupported) {
      speakCalmly(stepPromptMap[next], lang, slowVoice);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-teal-300 bg-teal-50/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-teal-950 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700" />
            {copy.wizardTitle}
          </h3>
          <p className="text-xs text-slate-700">{copy.wizardSub}</p>
        </div>

        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-teal-200">
          <button
            type="button"
            onClick={() => setMode('guided')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
              mode === 'guided' ? 'bg-teal-800 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {copy.guidedModeLabel}
          </button>
          <button
            type="button"
            onClick={() => setMode('quick')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
              mode === 'quick' ? 'bg-teal-800 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {copy.quickModeLabel}
          </button>
        </div>
      </div>

      {mode === 'guided' ? (
        <div className="space-y-3 bg-white rounded-2xl border border-teal-200 p-3.5">
          {/* 4-step progress pills */}
          <div className="grid grid-cols-4 gap-1.5">
            {([1, 2, 3, 4] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => goStep(s)}
                className={`py-2 px-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                  step === s
                    ? 'bg-orange-500 text-white border-orange-400 shadow-xs'
                    : step > s
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {s}. {s === 1 ? 'Name' : s === 2 ? 'Phone' : s === 3 ? 'Family' : 'Spot'}
              </button>
            ))}
          </div>

          {/* Step header + Hear Question button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-teal-800">
                {step === 1
                  ? copy.step1Label
                  : step === 2
                  ? copy.step2Label
                  : step === 3
                  ? copy.step3Label
                  : copy.step4Label}
              </div>
              <div className="text-base font-extrabold text-slate-950">{stepPromptMap[step]}</div>
            </div>
            <div className="flex gap-1.5">
              {voiceSupport.ttsSupported && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => speakCalmly(stepPromptMap[step], lang, slowVoice)}
                >
                  <Volume2 className="w-4 h-4 text-teal-700" />
                  {copy.hearQuestion}
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={loadSampleGuided}>
                {copy.useSampleBtn}
              </Button>
            </div>
          </div>

          {/* Step Body */}
          {step === 1 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={!voiceSupport.sttSupported}
                onClick={() => listenFor('step1')}
                className={`min-h-[48px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50 ${
                  listeningField === 'step1'
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-orange-600 hover:bg-orange-700 text-white'
                }`}
              >
                {listeningField === 'step1' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {listeningField === 'step1' ? copy.listeningShort : copy.speakAnswer}
              </button>
              <Input
                value={leaderName}
                onChange={(e) => setLeaderName(e.target.value)}
                placeholder={copy.step1Placeholder}
                className="min-h-[48px] text-base flex-1"
              />
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={!voiceSupport.sttSupported}
                onClick={() => listenFor('step2')}
                className={`min-h-[48px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50 ${
                  listeningField === 'step2'
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-orange-600 hover:bg-orange-700 text-white'
                }`}
              >
                {listeningField === 'step2' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {listeningField === 'step2' ? copy.listeningShort : copy.speakAnswer}
              </button>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={copy.step2Placeholder}
                className="min-h-[48px] text-base flex-1 font-mono"
              />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={!voiceSupport.sttSupported}
                  onClick={() => listenFor('step3')}
                  className={`min-h-[48px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50 ${
                    listeningField === 'step3'
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-orange-600 hover:bg-orange-700 text-white'
                  }`}
                >
                  {listeningField === 'step3' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {listeningField === 'step3' ? copy.listeningShort : copy.speakAnswer}
                </button>
                <Input
                  value={memberInput}
                  onChange={(e) => setMemberInput(e.target.value)}
                  placeholder={copy.step3Placeholder}
                  className="min-h-[48px] text-sm flex-1"
                />
                <Button type="button" variant="outline" onClick={addTypedMembers} className="min-h-[48px]">
                  <Plus className="w-4 h-4" />
                  {copy.addPersonBtn}
                </Button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => addQuickPresetMember('child')}
                  className="px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-300 text-sky-900 text-xs font-bold hover:bg-sky-100 cursor-pointer"
                >
                  + Child
                </button>
                <button
                  type="button"
                  onClick={() => addQuickPresetMember('adult')}
                  className="px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-300 text-teal-900 text-xs font-bold hover:bg-teal-100 cursor-pointer"
                >
                  + Adult
                </button>
                <button
                  type="button"
                  onClick={() => addQuickPresetMember('elderly')}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                >
                  + Elder
                </button>
              </div>

              {extraMembers.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {extraMembers.map((m, idx) => (
                    <span
                      key={`${m.full_name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-950"
                    >
                      {m.full_name} ({m.age}y, {m.age_group})
                      <button
                        type="button"
                        onClick={() => setExtraMembers((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 hover:text-red-800 cursor-pointer"
                        aria-label={`Remove ${m.full_name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-2">
              <Select
                aria-label="Safe Meeting Spot"
                value={meetingPoint}
                onChange={(e) => setMeetingPoint(e.target.value)}
                className="min-h-[48px] text-sm font-semibold"
              >
                {safeMeetingOptions.map((mp) => (
                  <option key={mp} value={mp}>
                    {mp}
                  </option>
                ))}
              </Select>
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-semibold flex flex-wrap items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Leader: <strong>{leaderName || 'Family Leader'}</strong> • Phone:{' '}
                  <strong>{phone || '+918688662320'}</strong> • Total Members:{' '}
                  <strong>{1 + extraMembers.length}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Step Footer Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={step === 1}
              onClick={() => goStep((step - 1) as 1 | 2 | 3 | 4)}
            >
              {copy.prevStep}
            </Button>

            {step < 4 ? (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => goStep((step + 1) as 1 | 2 | 3 | 4)}
                className="min-h-[44px] px-5 font-bold"
              >
                {copy.nextStep}
              </Button>
            ) : (
              <Button
                type="button"
                size="md"
                variant="secondary"
                onClick={handleGuidedFinish}
                className="min-h-[48px] px-5 font-extrabold"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitLabel || copy.fillFormBtn}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 bg-white rounded-2xl border border-teal-200 p-3.5">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!voiceSupport.sttSupported}
              onClick={() => listenFor('quick')}
            >
              <Mic className="w-4 h-4" />
              {listeningField === 'quick' ? copy.listeningShort : 'Speak Family Names & Ages'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setQuickText('Ramulu age 65, Lakshmi age 60, grandson Sai age 6, Pushkar Ghat phone 8688662320')
              }
            >
              Use Sample Voice Prompt
            </Button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Example: Ramulu age 65, Sai age 6, Pushkar Ghat, phone 8688662320"
              className="text-xs sm:text-sm"
            />
            <Button
              type="button"
              variant="secondary"
              disabled={!quickText.trim()}
              onClick={() => onApplyDraft(parseVoiceFamilyPrompt(quickText, lang))}
            >
              {submitLabel || 'Auto-Fill Registration Desk'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
