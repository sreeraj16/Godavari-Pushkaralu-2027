import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Droplets,
  ExternalLink,
  HeartHandshake,
  HelpCircle,
  Hospital,
  MapPin,
  Mic,
  MicOff,
  PhoneCall,
  QrCode,
  Radio,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select } from '@/components/ui/Primitives';
import {
  detectBrowserVoiceSupport,
  getBcp47ForLanguage,
  OPTIONAL_ASSISTANT_LANGUAGES,
  PRIMARY_ASSISTANT_LANGUAGES,
} from '@/lib/assistant/config';
import {
  fetchConversationState,
  sendAssistantFeedback,
  sendAssistantQuery,
  submitHelpdeskConsentDraft,
} from '@/lib/assistant/client';
import { ChannelSimulators } from '@/components/assistant/ChannelSimulators';
import type { PortalTab } from '@/components/layout/AppShell';
import type { AssistantLanguageCode, AssistantMessage, AssistantQueryResponse } from '@/types/assistant';

const QUICK_PROMPTS: Record<string, Record<AssistantLanguageCode, string>> = {
  water: {
    en: 'Where is the nearest drinking water point?',
    te: 'దగ్గరలో తాగునీరు ఎక్కడ ఉంది?',
    hi: 'नज़दीकी पीने का पानी कहाँ है?',
    or: 'ପାଖରେ ପାନୀୟ ଜଳ କେଉଁଠି ଅଛି?',
    ta: 'அருகில் குடிநீர் எங்கே உள்ளது?',
    kn: 'ಹತ್ತಿರದ ಕುಡಿಯುವ ನೀರು ಎಲ್ಲಿದೆ?',
    bn: 'কাছাকাছি পানীয় জল কোথায়?',
  },
  toilet: {
    en: 'Where is the nearest toilet?',
    te: 'దగ్గరలో మరుగుదొడ్డి ఎక్కడ ఉంది?',
    hi: 'नज़दीकी शौचालय कहाँ है?',
    or: 'ପାଖରେ ଶୌଚାଳୟ କେଉଁଠି ଅଛି?',
    ta: 'அருகில் கழிப்பறை எங்கே உள்ளது?',
    kn: 'ಹತ್ತಿರದ ಶೌಚಾಲಯ ಎಲ್ಲಿದೆ?',
    bn: 'কাছাকাছি শৌচাগার কোথায়?',
  },
  medical: {
    en: 'Where is the nearest medical camp?',
    te: 'దగ్గరలో వైద్య శిబిరం ఎక్కడ ఉంది?',
    hi: 'नज़दीकी चिकित्सा शिविर कहाँ है?',
    or: 'ପାଖରେ ଚିକିତ୍ସା ଶିବିର କେଉଁଠି ଅଛି?',
    ta: 'அருகில் மருத்துவ முகாம் எங்கே உள்ளது?',
    kn: 'ಹತ್ತಿರದ ವೈದ್ಯಕೀಯ ಶಿಬಿರ ಎಲ್ಲಿದೆ?',
    bn: 'কাছাকাছি চিকিৎসা শিবির কোথায়?',
  },
  ghat_timing: {
    en: 'What are the ghat bathing timings?',
    te: 'ఘాట్ స్నాన సమయాలు ఏమిటి?',
    hi: 'घाट स्नान का समय क्या है?',
    or: 'ଘାଟ ସ୍ନାନ ସମୟ କଣ?',
    ta: 'காட் நீராடல் நேரம் என்ன?',
    kn: 'ಘಾಟ್ ಸ್ನಾನದ ಸಮಯ ಏನು?',
    bn: 'ঘাট স্নানের সময় কখন?',
  },
  help_point: {
    en: 'Where is the nearest help desk?',
    te: 'దగ్గరలో సహాయ కేంద్రం ఎక్కడ ఉంది?',
    hi: 'नज़दीकी सहायता केंद्र कहाँ है?',
    or: 'ପାଖରେ ସହାୟତା କେନ୍ଦ୍ର କେଉଁଠି ଅଛି?',
    ta: 'அருகில் உதவி மையம் எங்கே உள்ளது?',
    kn: 'ಹತ್ತಿರದ ಸಹಾಯ ಕೇಂದ್ರ ಎಲ್ಲಿದೆ?',
    bn: 'কাছাকাছি সহায়তা কেন্দ্র কোথায়?',
  },
  parking: {
    en: 'Where are the parking areas?',
    te: 'పార్కింగ్ స్థలాలు ఎక్కడ ఉన్నాయి?',
    hi: 'पार्किंग क्षेत्र कहाँ हैं?',
    or: 'ପାର୍କିଂ ସ୍ଥାନ କେଉଁଠି ଅଛି?',
    ta: 'பார்க்கிங் இடங்கள் எங்கே உள்ளன?',
    kn: 'ಪಾರ್ಕಿಂಗ್ ಸ್ಥಳಗಳು ಎಲ್ಲಿವೆ?',
    bn: 'পার্কিং এলাকা কোথায়?',
  },
  lost_person: {
    en: 'My family member is lost near the ghat',
    te: 'నా కుటుంబ సభ్యులు ఘాట్ వద్ద కనిపించడం లేదు',
    hi: 'मेरा परिवार का सदस्य खो गया है',
    or: 'ମୋ ପରିବାର ସଦସ୍ୟ ହଜିଯାଇଛନ୍ତି',
    ta: 'என் குடும்ப உறுப்பினர் காணவில்லை',
    kn: 'ನನ್ನ ಕುಟುಂಬದವರು ಕಾಣೆಯಾಗಿದ್ದಾರೆ',
    bn: 'আমার পরিবারের সদস্য হারিয়ে গেছেন',
  },
  human_help: {
    en: 'I want to talk to a human volunteer',
    te: 'నేను వాలంటీర్‌తో మాట్లాడాలి',
    hi: 'मैं किसी व्यक्ति से बात करना चाहता हूँ',
    or: 'ମୁଁ ଜଣେ ସ୍ୱେଚ୍ଛାସେବୀଙ୍କ ସହ କଥା ହେବାକୁ ଚାହୁଁଛି',
    ta: 'நான் ஒரு தன்னார்வலரிடம் பேச வேண்டும்',
    kn: 'ನಾನು ಸ್ವಯಂಸೇವಕರೊಂದಿಗೆ ಮಾತನಾಡಬೇಕು',
    bn: 'আমি একজন স্বেচ্ছাসেবকের সাথে কথা বলতে চাই',
  },
};

export function AssistantPanel({
  onNavigate,
  initialFocusHuman = false,
}: {
  onNavigate: (tab: PortalTab) => void;
  initialFocusHuman?: boolean;
}) {
  const { t } = useTranslation();
  const {
    language,
    setLanguage,
    poles,
    activePoleCode,
    setActivePoleCode,
    isOffline,
    offlineFaqs,
    addToast,
  } = useSangam();

  const [assistantLang, setAssistantLang] = useState<AssistantLanguageCode>(language || 'te');
  const [showOptionalLangs, setShowOptionalLangs] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowVoice, setSlowVoice] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [hasEscalation, setHasEscalation] = useState(false);
  const [escalationStatus, setEscalationStatus] = useState<string | undefined>();
  const [consentCheckedByMsg, setConsentCheckedByMsg] = useState<Record<string, boolean>>({});
  const [consentSubmittedByMsg, setConsentSubmittedByMsg] = useState<Record<string, boolean>>({});
  const [feedbackSent, setFeedbackSent] = useState<Record<string, boolean>>({});
  const [showSimulators, setShowSimulators] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const voiceSupport = useMemo(() => detectBrowserVoiceSupport(assistantLang), [assistantLang]);
  const activePole = useMemo(
    () => poles.find((p) => p.pole_code === activePoleCode),
    [poles, activePoleCode]
  );

  // Keep UI language aligned for the 5 supported i18next locales
  const selectLanguage = (code: AssistantLanguageCode) => {
    setAssistantLang(code);
    if (['te', 'hi', 'or', 'ta', 'en'].includes(code)) {
      setLanguage(code);
    }
  };

  // Speak short calm reply
  const speakAnswer = useCallback(
    (text: string, langCode: AssistantLanguageCode, slow = slowVoice) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || langCode === 'or') return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = getBcp47ForLanguage(langCode);
      utter.rate = slow ? 0.8 : 1.0;
      window.speechSynthesis.speak(utter);
    },
    [slowVoice]
  );

  const handleAsk = useCallback(
    async (queryText: string, modality: 'text' | 'voice' = 'text') => {
      const trimmed = queryText.trim();
      if (!trimmed) return;

      const tempUserMsg: AssistantMessage = {
        id: `local-u-${Date.now()}`,
        conversation_id: conversationId || 'pending',
        role: 'user',
        modality,
        content_redacted: trimmed,
        detected_language: assistantLang,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
      setInput('');
      setLoading(true);

      try {
        const res: AssistantQueryResponse = await sendAssistantQuery({
          query: trimmed,
          channel: 'inapp',
          language: assistantLang,
          modality,
          conversation_id: conversationId,
          user_ref: 'inapp-pilgrim-session',
          location: activePoleCode ? { pole_code: activePoleCode, lat: activePole?.lat, lng: activePole?.lng, label: activePole?.label } : undefined,
          consent_given: true,
          isOffline,
        });

        if (res.conversation_id && res.conversation_id !== 'offline-local') {
          setConversationId(res.conversation_id);
        }
        if (res.escalated) {
          setHasEscalation(true);
          setEscalationStatus(res.escalation?.status || 'open');
        }
        setMessages((prev) => [...prev, res.message]);

        // Auto-speak if user asked by voice and TTS is supported
        if (modality === 'voice' && voiceSupport.ttsSupported) {
          speakAnswer(res.voice_summary || res.message.content_redacted, res.detected_language || assistantLang);
        }
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Assistant request failed', 'error');
      } finally {
        setLoading(false);
      }
    },
    [conversationId, assistantLang, activePoleCode, activePole, isOffline, voiceSupport.ttsSupported, speakAnswer, addToast]
  );

  useEffect(() => {
    if (initialFocusHuman && messages.length === 0) {
      handleAsk(QUICK_PROMPTS.human_help[assistantLang] || QUICK_PROMPTS.human_help.en, 'text');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocusHuman]);

  // Poll conversation for volunteer claim / reply when escalated
  useEffect(() => {
    if (!conversationId || isOffline || !hasEscalation) return;
    const timer = setInterval(async () => {
      try {
        const state = await fetchConversationState(conversationId);
        if (state.messages && state.messages.length > 0) {
          setMessages((prev) => {
            const knownIds = new Set(prev.map((m) => m.id));
            const additions = state.messages.filter((m) => !knownIds.has(m.id) && (m.role === 'human' || m.role === 'system'));
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
        if (state.escalation) {
          setEscalationStatus(state.escalation.status);
        }
      } catch {
        // ignore transient poll errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [conversationId, isOffline, hasEscalation]);

  const toggleMic = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec || !voiceSupport.sttSupported) {
      addToast(voiceSupport.reason || 'Voice input unavailable — use text or icon buttons below.', 'warning');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = getBcp47ForLanguage(assistantLang);
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recognitionRef.current = rec;
    setListening(true);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        handleAsk(transcript, 'voice');
      }
    };
    rec.onerror = () => {
      setListening(false);
      addToast('Could not hear voice clearly. Please type or tap an icon question below.', 'info');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleConsentHelpdeskDraft = async (msg: AssistantMessage) => {
    if (!consentCheckedByMsg[msg.id]) {
      addToast('Please tick the consent box first before asking the help desk.', 'warning');
      return;
    }
    const res = await submitHelpdeskConsentDraft({
      conversation_id: conversationId,
      language: assistantLang,
      location: activePoleCode ? { pole_code: activePoleCode, lat: activePole?.lat, lng: activePole?.lng } : undefined,
      summary: 'Pilgrim requested help desk assistance for a separated family member.',
    });
    setConsentSubmittedByMsg((prev) => ({ ...prev, [msg.id]: true }));
    setHasEscalation(true);
    setEscalationStatus('open');
    setMessages((prev) => [
      ...prev,
      {
        id: `sys-${Date.now()}`,
        conversation_id: conversationId || 'local',
        role: 'system',
        modality: 'text',
        content_redacted: res.message,
        created_at: new Date().toISOString(),
      },
    ]);
    addToast('Help desk notified (flagged: assistant-originated, needs human verification).', 'success');
  };

  const iconButtons = [
    { key: 'water', label: t('assistant.quick.water'), icon: <Droplets className="w-5 h-5 text-sky-600" /> },
    { key: 'toilet', label: t('assistant.quick.toilet'), icon: <MapPin className="w-5 h-5 text-purple-600" /> },
    { key: 'medical', label: t('assistant.quick.medical'), icon: <Hospital className="w-5 h-5 text-red-600" /> },
    { key: 'ghat_timing', label: t('assistant.quick.ghat_timing'), icon: <Clock className="w-5 h-5 text-orange-600" /> },
    { key: 'help_point', label: t('assistant.quick.help_point'), icon: <HeartHandshake className="w-5 h-5 text-teal-700" /> },
    { key: 'parking', label: t('assistant.quick.parking'), icon: <Car className="w-5 h-5 text-indigo-600" /> },
    { key: 'lost_person', label: t('assistant.quick.lost_person'), icon: <AlertTriangle className="w-5 h-5 text-amber-600" /> },
    { key: 'human_help', label: t('assistant.quick.human_help'), icon: <UserCheck className="w-5 h-5 text-emerald-700" /> },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Language Picker */}
      <Card className="bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-white border-teal-700 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 border border-orange-400/40 text-[11px] font-bold text-orange-200 mb-1">
              <Radio className="w-3.5 h-3.5 text-orange-400" />
              SANGAM MULTILINGUAL VOICE ASSISTANT
              {isOffline && (
                <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-extrabold">
                  {t('assistant.offlineBadge')} ({offlineFaqs.length})
                </span>
              )}
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-white">{t('assistant.talkTitle')}</h1>
            <p className="text-xs sm:text-sm text-teal-100">{t('assistant.talkSubtitle')}</p>
          </div>

          {/* Always-visible Talk to a Person + Find Facilities buttons */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="min-h-[48px] font-bold"
              onClick={() => handleAsk(QUICK_PROMPTS.human_help[assistantLang] || QUICK_PROMPTS.human_help.en, 'text')}
            >
              <UserCheck className="w-4 h-4" />
              {t('assistant.talkToPerson')}
            </Button>
            <Button
              variant="outline"
              className="min-h-[48px] bg-white/10 text-white border-white/30 hover:bg-white/20"
              onClick={() => onNavigate('facilities')}
            >
              <MapPin className="w-4 h-4" />
              {t('assistant.findFacilities')}
            </Button>
          </div>
        </div>

        {/* Large Native-Script Language Picker */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Select assistant language">
            {PRIMARY_ASSISTANT_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => selectLanguage(lang.code)}
                aria-pressed={assistantLang === lang.code}
                className={`min-h-[48px] px-4 py-2 rounded-2xl font-bold text-sm sm:text-base border transition cursor-pointer ${
                  assistantLang === lang.code
                    ? 'bg-orange-500 text-white border-orange-300 shadow-lg scale-[1.02]'
                    : 'bg-white/10 text-teal-50 border-white/20 hover:bg-white/20'
                }`}
              >
                {lang.nativeName}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowOptionalLangs((v) => !v)}
              className="min-h-[48px] px-3 py-2 rounded-2xl text-xs font-semibold bg-white/10 text-teal-100 border border-white/20 hover:bg-white/20 cursor-pointer"
            >
              {showOptionalLangs ? 'Less' : '+ More (ಕನ್ನಡ / বাংলা)'}
            </button>
          </div>

          {showOptionalLangs && (
            <div className="flex flex-wrap gap-2">
              {OPTIONAL_ASSISTANT_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => selectLanguage(lang.code)}
                  className={`min-h-[44px] px-3.5 py-1.5 rounded-xl font-bold text-sm border cursor-pointer ${
                    assistantLang === lang.code
                      ? 'bg-orange-500 text-white border-orange-300'
                      : 'bg-white/10 text-teal-100 border-white/20'
                  }`}
                >
                  {lang.nativeName} ({lang.englishName})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Pole QR Location Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-orange-200">
            <QrCode className="w-4 h-4 text-orange-400 shrink-0" />
            {activePole ? (
              <span>
                {t('assistant.poleLocationPrefix')}: <strong>{activePole.pole_code}</strong> ({activePole.label})
              </span>
            ) : (
              <span>Select a Ghat Pole QR to get exact walking distances:</span>
            )}
          </div>
          <Select
            aria-label="Ghat Pole QR Location"
            value={activePoleCode}
            onChange={(e) => setActivePoleCode(e.target.value)}
            className="w-full sm:w-64 min-h-[44px] text-xs bg-teal-950 text-white border-teal-600"
          >
            <option value="">Pushkar Ghat (Default)</option>
            {poles.map((p) => (
              <option key={p.id} value={p.pole_code}>
                {p.pole_code} • {p.label}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Voice Fallback Notice (e.g. Odia or unsupported browsers) */}
      {voiceSupport.reason && (
        <div
          role="status"
          className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs sm:text-sm text-amber-950 font-medium flex items-center gap-2"
        >
          <HelpCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{voiceSupport.reason}</span>
        </div>
      )}

      {/* Big Mic CTA + Text Input */}
      <Card className="space-y-4 border-orange-200">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={toggleMic}
            className={`min-h-[56px] px-6 py-3 rounded-2xl font-bold text-base flex items-center justify-center gap-2.5 shadow-md transition cursor-pointer ${
              listening
                ? 'bg-red-600 text-white animate-pulse'
                : voiceSupport.sttSupported
                ? 'bg-orange-600 hover:bg-orange-700 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {listening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            <span>{listening ? t('assistant.listening') : t('assistant.tapMic')}</span>
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(input, 'text');
            }}
            className="flex-1 flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('assistant.askPlaceholder')}
              className="min-h-[56px] text-base"
            />
            <Button type="submit" variant="primary" disabled={loading || !input.trim()} className="min-h-[56px] px-5">
              <Send className="w-5 h-5" />
              <span className="hidden sm:inline">{t('assistant.send')}</span>
            </Button>
          </form>
        </div>

        {/* Icon Quick-Questions (>= 48px touch targets) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {iconButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => handleAsk(QUICK_PROMPTS[btn.key][assistantLang] || QUICK_PROMPTS[btn.key].en, 'text')}
              className="min-h-[52px] p-3 rounded-2xl border border-slate-200 bg-[#fffbf5] hover:bg-orange-50 hover:border-orange-300 flex items-center gap-2.5 text-left text-xs sm:text-sm font-bold text-slate-900 transition cursor-pointer"
            >
              {btn.icon}
              <span>{btn.label}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Live Volunteer Helping Status */}
      {hasEscalation && (
        <div className="rounded-2xl bg-sky-50 border border-sky-300 px-4 py-3 text-xs sm:text-sm text-sky-950 font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-sky-700" />
            <span>
              {escalationStatus === 'claimed'
                ? t('assistant.volunteerHelping')
                : escalationStatus === 'resolved'
                ? 'Helpdesk resolved this query.'
                : 'Your request is in the Help Desk queue. A volunteer will reply here shortly.'}
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-sky-200 text-sky-900 text-[11px] font-bold uppercase">
            {escalationStatus || 'open'}
          </span>
        </div>
      )}

      {/* Conversation Transcript */}
      <Card className="space-y-3 border-teal-100">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <span className="text-sm font-bold text-slate-800">Conversation</span>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={slowVoice}
              onChange={(e) => setSlowVoice(e.target.checked)}
              className="rounded border-slate-300"
            />
            {t('assistant.slowSpeed')}
          </label>
        </div>

        {messages.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Tap the microphone, type a question, or tap any icon card above to ask SANGAM.
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`p-4 rounded-2xl space-y-2.5 ${
                  m.role === 'user'
                    ? 'bg-orange-50 border border-orange-200 ml-6 sm:ml-16'
                    : m.role === 'human'
                    ? 'bg-emerald-50 border-2 border-emerald-400 mr-6 sm:mr-16'
                    : m.role === 'system'
                    ? 'bg-amber-50 border border-amber-300 text-center'
                    : 'bg-teal-50/70 border border-teal-200 mr-4 sm:mr-12'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="uppercase tracking-wide text-slate-600">
                    {m.role === 'user'
                      ? 'Pilgrim'
                      : m.role === 'human'
                      ? 'SANGAM Helpdesk Volunteer'
                      : m.role === 'system'
                      ? 'SANGAM Notice'
                      : 'SANGAM Assistant'}
                    {m.detected_language ? ` • ${m.detected_language.toUpperCase()}` : ''}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {m.offline_answer && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-bold">
                        <WifiOff className="w-3 h-3" /> {t('assistant.offlineBadge')}
                      </span>
                    )}
                    {m.is_demo && m.role === 'assistant' && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                        {t('assistant.demoBadge')}
                      </span>
                    )}
                    {m.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => speakAnswer(m.voice_summary || m.content_redacted, m.detected_language || assistantLang)}
                        disabled={!voiceSupport.ttsSupported}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-teal-300 text-teal-900 hover:bg-teal-100 disabled:opacity-40 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> {t('assistant.replay')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-sm sm:text-base text-slate-900 whitespace-pre-line leading-relaxed">
                  {m.content_redacted}
                </div>

                {/* Emergency Numbers Box */}
                {m.emergency_numbers && m.emergency_numbers.length > 0 && (
                  <div className="p-3 rounded-xl bg-red-600 text-white flex flex-wrap items-center gap-2">
                    <PhoneCall className="w-5 h-5 shrink-0" />
                    <span className="font-bold text-xs sm:text-sm">Emergency Helplines:</span>
                    {m.emergency_numbers.map((num) => (
                      <a
                        key={num}
                        href={`tel:${num}`}
                        className="px-3 py-1 rounded-xl bg-white text-red-700 font-extrabold text-sm hover:bg-red-50"
                      >
                        Call {num}
                      </a>
                    ))}
                  </div>
                )}

                {/* Nearest Facilities Preview */}
                {m.facilities && m.facilities.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {m.facilities.map((fac) => (
                      <div key={fac.id} className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs space-y-1">
                        <div className="font-bold text-slate-900">
                          {fac.name_i18n?.[m.detected_language || assistantLang] || fac.name_i18n?.en}
                        </div>
                        <div className="text-slate-600">
                          {fac.distance_m}m • {fac.status.toUpperCase()} • {fac.opens}-{fac.closes}
                        </div>
                        <div className="flex gap-3 pt-0.5">
                          <button
                            type="button"
                            onClick={() => onNavigate('facilities')}
                            className="text-teal-800 font-bold hover:underline cursor-pointer"
                          >
                            View on Map
                          </button>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${fac.lat}&mlon=${fac.lng}#map=17/${fac.lat}/${fac.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-orange-700 font-bold hover:underline"
                          >
                            Directions <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Missing Person Consent Flow (NEVER auto-creates a missing case) */}
                {m.missing_person_guidance && !consentSubmittedByMsg[m.id] && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
                    <div className="font-bold text-amber-950">
                      Safety Note: No missing-person case is created automatically. If you want a human Help Desk volunteer to assist you:
                    </div>
                    <label className="flex items-start gap-2 cursor-pointer text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(consentCheckedByMsg[m.id])}
                        onChange={(e) =>
                          setConsentCheckedByMsg((prev) => ({ ...prev, [m.id]: e.target.checked }))
                        }
                        className="mt-0.5"
                      />
                      <span>
                        I consent to sending a draft assistance request to the nearest Help Desk (flagged: assistant-originated, needs human verification).
                      </span>
                    </label>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleConsentHelpdeskDraft(m)}
                      disabled={isOffline}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {t('assistant.askHelpdeskConsent')}
                    </Button>
                  </div>
                )}

                {/* Citations & Verified Date */}
                {m.citations && m.citations.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-[11px] text-teal-900">
                    {m.citations.map((c, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-teal-200 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        {c.source_name} • {t('assistant.verifiedOn')} {c.verified_at}
                      </span>
                    ))}
                  </div>
                )}

                {/* Feedback buttons */}
                {m.role === 'assistant' && !m.offline_answer && (
                  <div className="flex items-center gap-2 pt-1 text-xs text-slate-500">
                    {feedbackSent[m.id] ? (
                      <span className="text-emerald-700 font-semibold">Thank you for your feedback!</span>
                    ) : (
                      <>
                        <span>Helpful?</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await sendAssistantFeedback(m.id, true);
                            setFeedbackSent((prev) => ({ ...prev, [m.id]: true }));
                          }}
                          className="p-1.5 rounded-lg hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                          aria-label="Helpful"
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await sendAssistantFeedback(m.id, false);
                            setFeedbackSent((prev) => ({ ...prev, [m.id]: true }));
                          }}
                          className="p-1.5 rounded-lg hover:bg-red-100 text-red-700 cursor-pointer"
                          aria-label="Not helpful"
                        >
                          <ThumbsDown className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Simulators Toggle */}
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => setShowSimulators((v) => !v)}>
          {showSimulators ? 'Hide WhatsApp & Call Simulators' : 'Open WhatsApp & Phone Call Simulators (P1)'}
        </Button>
      </div>

      {showSimulators && <ChannelSimulators defaultLang={assistantLang} />}
    </div>
  );
}
