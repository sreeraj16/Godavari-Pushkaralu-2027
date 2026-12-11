import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardPlus,
  HeartPulse,
  Mic,
  MicOff,
  PhoneCall,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button } from '@/components/ui/Primitives';
import { sendAssistantQuery } from '@/lib/assistant/client';
import { detectBrowserVoiceSupport, PRIMARY_ASSISTANT_LANGUAGES } from '@/lib/assistant/config';
import {
  detectVoiceQuickAction,
  getVoiceCopy,
  speakCalmly,
  startSingleSpeechRecognition,
  stopSpeaking,
  type VoiceEmergencyActionId,
  type VoiceEmergencyBannerState,
} from '@/lib/assistant/voiceActions';
import type { PortalTab } from '@/components/layout/AppShell';
import type { AssistantLanguageCode } from '@/types/assistant';

export function QuickVoiceOverlay({
  onNavigate,
  onOpenVoiceRegistration,
}: {
  onNavigate: (tab: PortalTab) => void;
  onOpenVoiceRegistration?: () => void;
}) {
  const { language, setLanguage, activePoleCode, poles, isOffline, addToast } = useSangam();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<AssistantLanguageCode>(language || 'te');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replyText, setReplyText] = useState<string>('');
  const [activeCall, setActiveCall] = useState<VoiceEmergencyBannerState | null>(null);
  const stopListenRef = useRef<(() => void) | null>(null);

  const copy = useMemo(() => getVoiceCopy(lang), [lang]);
  const voiceSupport = useMemo(() => detectBrowserVoiceSupport(lang), [lang]);
  const activePole = useMemo(() => poles.find((p) => p.pole_code === activePoleCode), [poles, activePoleCode]);

  const changeLang = (code: AssistantLanguageCode) => {
    setLang(code);
    if (['te', 'hi', 'or', 'ta', 'kn', 'en'].includes(code)) {
      setLanguage(code);
    }
  };

  const triggerEmergencyAction = async (actionId: VoiceEmergencyActionId) => {
    const config: Record<VoiceEmergencyActionId, VoiceEmergencyBannerState & { query?: string }> = {
      call_police: {
        actionId: 'call_police',
        phone: '100',
        title: copy.policeTitle,
        subtitle: copy.policeSub,
        spokenMessage: copy.policeSpeak,
        query: copy.policeQuery,
      },
      call_ambulance: {
        actionId: 'call_ambulance',
        phone: '108',
        title: copy.ambulanceTitle,
        subtitle: copy.ambulanceSub,
        spokenMessage: copy.ambulanceSpeak,
        query: copy.ambulanceQuery,
      },
      call_child_help: {
        actionId: 'call_child_help',
        phone: '1098',
        title: copy.childHelpTitle,
        subtitle: copy.childHelpSub,
        spokenMessage: copy.childHelpSpeak,
      },
    };

    const selected = config[actionId];
    setActiveCall(selected);
    setReplyText(selected.spokenMessage);
    speakCalmly(selected.spokenMessage, lang);

    if (selected.query) {
      try {
        await sendAssistantQuery({
          query: selected.query,
          channel: 'inapp',
          language: lang,
          modality: 'voice',
          user_ref: 'quick-voice-overlay',
          location: activePoleCode
            ? { pole_code: activePoleCode, lat: activePole?.lat, lng: activePole?.lng, label: activePole?.label }
            : undefined,
          consent_given: true,
          isOffline,
        });
      } catch {
        // Keep immediate call banner visible even if network call fails
      }
    }
  };

  const handleSpokenCommand = async (transcript: string) => {
    const quick = detectVoiceQuickAction(transcript);
    if (quick === 'call_police' || quick === 'call_ambulance' || quick === 'call_child_help') {
      await triggerEmergencyAction(quick);
      return;
    }
    if (quick === 'register_family') {
      speakCalmly(copy.registerSpeak, lang);
      setOpen(false);
      if (onOpenVoiceRegistration) {
        onOpenVoiceRegistration();
      } else {
        onNavigate('register');
      }
      return;
    }

    setBusy(true);
    setActiveCall(null);
    try {
      const res = await sendAssistantQuery({
        query: transcript,
        channel: 'inapp',
        language: lang,
        modality: 'voice',
        user_ref: 'quick-voice-overlay',
        location: activePoleCode
          ? { pole_code: activePoleCode, lat: activePole?.lat, lng: activePole?.lng, label: activePole?.label }
          : undefined,
        consent_given: true,
        isOffline,
      });
      const text = res.voice_summary || res.message.content_redacted;
      setReplyText(text);
      speakCalmly(text, res.detected_language || lang);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not answer right now', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleMic = () => {
    if (listening && stopListenRef.current) {
      stopListenRef.current();
      stopListenRef.current = null;
      setListening(false);
      return;
    }

    if (!voiceSupport.sttSupported) {
      addToast(voiceSupport.reason || 'Voice input unavailable — tap any option below.', 'warning');
      return;
    }

    setListening(true);
    const stop = startSingleSpeechRecognition(lang, {
      onResult: (transcript) => {
        setListening(false);
        handleSpokenCommand(transcript);
      },
      onError: () => {
        setListening(false);
        addToast('Could not hear clearly. Please tap a big button below.', 'info');
      },
      onEnd: () => setListening(false),
    });

    if (!stop) {
      setListening(false);
    } else {
      stopListenRef.current = stop;
    }
  };

  return (
    <>
      {/* Floating Quick Voice Assistant Launcher (Desktop/Tablet/Kiosk) */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={copy.voiceHelperTitle}
        className="hidden md:flex fixed bottom-5 left-5 z-40 items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-700 hover:to-red-700 text-white font-extrabold text-sm shadow-2xl border-2 border-white/90 cursor-pointer transition hover:scale-[1.03]"
      >
        <Mic className="w-5 h-5" />
        <span>{copy.voiceHelperTitle}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={copy.voiceHelperTitle}
        >
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border-2 border-orange-300 overflow-hidden max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-teal-950 via-teal-900 to-teal-800 text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-orange-300">
                  <Sparkles className="w-4 h-4" /> SANGAMA VOICE HELPER
                </div>
                <h2 className="font-heading text-lg sm:text-xl font-extrabold">{copy.voiceHelperTitle}</h2>
                <p className="text-xs text-teal-100">{copy.voiceHelperSub}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setOpen(false);
                }}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label={copy.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Language Pills + Hear Options */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {PRIMARY_ASSISTANT_LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => changeLang(l.code)}
                      className={`min-h-[38px] px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer ${
                        lang === l.code
                          ? 'bg-orange-500 text-white border-orange-400'
                          : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {l.nativeName}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {voiceSupport.ttsSupported && (
                    <Button type="button" size="sm" variant="outline" onClick={() => speakCalmly(copy.allOptionsSpoken, lang)}>
                      <Volume2 className="w-4 h-4 text-teal-700" />
                      {copy.hearAllOptions}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" onClick={stopSpeaking}>
                    <VolumeX className="w-4 h-4" />
                    {copy.stopVoice}
                  </Button>
                </div>
              </div>

              {/* Big Speak Mic Button */}
              <button
                type="button"
                onClick={toggleMic}
                className={`w-full min-h-[64px] px-5 py-3 rounded-2xl font-extrabold text-base flex items-center justify-center gap-3 shadow-md cursor-pointer transition ${
                  listening
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-700 hover:to-orange-600 text-white'
                }`}
              >
                {listening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                <span>{listening ? copy.listeningShort : copy.speakAnswer}</span>
              </button>
              <div className="text-center text-xs font-semibold text-slate-600">{copy.voiceExamples}</div>

              {/* Active Direct Call Banner */}
              {activeCall && (
                <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm sm:text-base font-extrabold text-red-950">{activeCall.title}</div>
                      <p className="text-xs sm:text-sm text-red-900 mt-0.5">{activeCall.spokenMessage}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveCall(null)}
                      className="text-xs font-bold text-red-700 hover:underline cursor-pointer"
                    >
                      {copy.close}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`tel:${activeCall.phone}`}
                      className="flex-1 min-w-[200px] min-h-[56px] px-5 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-lg"
                    >
                      <PhoneCall className="w-5 h-5" />
                      {copy.tapToCallNow}: {activeCall.phone}
                    </a>
                    {voiceSupport.ttsSupported && (
                      <Button type="button" variant="outline" onClick={() => speakCalmly(activeCall.spokenMessage, lang)}>
                        <Volume2 className="w-4 h-4" />
                        {copy.hearQuestion}
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Big 4 Universal Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => triggerEmergencyAction('call_police')}
                  className="min-h-[72px] p-3.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-left flex items-center gap-3 shadow-md cursor-pointer transition"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base">{copy.policeTitle}</div>
                    <div className="text-xs text-red-100">{copy.policeSub}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => triggerEmergencyAction('call_ambulance')}
                  className="min-h-[72px] p-3.5 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white text-left flex items-center gap-3 shadow-md cursor-pointer transition"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <HeartPulse className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base">{copy.ambulanceTitle}</div>
                    <div className="text-xs text-orange-100">{copy.ambulanceSub}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => triggerEmergencyAction('call_child_help')}
                  className="min-h-[72px] p-3.5 rounded-2xl bg-teal-800 hover:bg-teal-900 text-white text-left flex items-center gap-3 shadow-md cursor-pointer transition"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <PhoneCall className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base">{copy.childHelpTitle}</div>
                    <div className="text-xs text-teal-100">{copy.childHelpSub}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    speakCalmly(copy.registerSpeak, lang);
                    setOpen(false);
                    if (onOpenVoiceRegistration) {
                      onOpenVoiceRegistration();
                    } else {
                      onNavigate('register');
                    }
                  }}
                  className="min-h-[72px] p-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-left flex items-center gap-3 shadow-md cursor-pointer transition"
                >
                  <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <ClipboardPlus className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base">{copy.registerTitle}</div>
                    <div className="text-xs text-emerald-100">{copy.registerSub}</div>
                  </div>
                </button>
              </div>

              {/* Spoken / Text Reply Box */}
              {(busy || replyText) && !activeCall && (
                <div className="rounded-2xl bg-teal-50 border border-teal-200 p-3.5 text-sm text-teal-950 font-medium">
                  {busy ? 'Finding verified answer...' : replyText}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('assistant');
                  }}
                >
                  {copy.openFullAssistant}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
