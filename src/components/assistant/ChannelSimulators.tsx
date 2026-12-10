import React, { useEffect, useState } from 'react';
import {
  FlaskConical,
  MessageCircle,
  Mic,
  Phone,
  PhoneCall,
  PhoneOff,
  Send,
  Volume2,
} from 'lucide-react';
import { Button, Card, Input, SimulatedBadge } from '@/components/ui/Primitives';
import {
  fetchAssistantConfig,
  simulateVoiceWebhook,
  simulateWhatsAppWebhook,
} from '@/lib/assistant/client';
import { getBcp47ForLanguage, PRIMARY_ASSISTANT_LANGUAGES } from '@/lib/assistant/config';
import type { AssistantLanguageCode } from '@/types/assistant';

export function ChannelSimulators({ defaultLang = 'hi' }: { defaultLang?: AssistantLanguageCode }) {
  const [channelTab, setChannelTab] = useState<'whatsapp' | 'voice'>('whatsapp');
  const [twilioConfigured, setTwilioConfigured] = useState(false);

  // WhatsApp Simulator state
  const [waLang, setWaLang] = useState<AssistantLanguageCode>(defaultLang);
  const [waInput, setWaInput] = useState('');
  const [waConvId, setWaConvId] = useState<string | undefined>();
  const [waLog, setWaLog] = useState<Array<{ role: 'user' | 'bot'; modality: 'text' | 'voice'; text: string; meta?: string }>>([
    {
      role: 'bot',
      modality: 'text',
      text: 'Namaste! Welcome to SANGAM WhatsApp Help (Simulated). Send a text or voice note in తెలుగు, हिन्दी, ଓଡ଼ିଆ, தமிழ், or English.',
    },
  ]);

  // Phone Call Simulator state
  const [callActive, setCallActive] = useState(false);
  const [callLang, setCallLang] = useState<AssistantLanguageCode>(defaultLang);
  const [callConvId, setCallConvId] = useState<string | undefined>();
  const [callSpeech, setCallSpeech] = useState('');
  const [callLog, setCallLog] = useState<Array<{ role: 'caller' | 'ivr'; text: string }>>([]);

  useEffect(() => {
    fetchAssistantConfig()
      .then((cfg) => setTwilioConfigured(cfg.twilio_configured))
      .catch(() => {});
  }, []);

  const speakText = (text: string, lang: AssistantLanguageCode) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || lang === 'or') return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getBcp47ForLanguage(lang);
    window.speechSynthesis.speak(u);
  };

  const handleSendWhatsApp = async (modality: 'text' | 'voice', overrideText?: string) => {
    const text = (overrideText ?? waInput).trim();
    if (!text) return;
    setWaLog((prev) => [...prev, { role: 'user', modality, text }]);
    if (!overrideText) setWaInput('');

    const res = await simulateWhatsAppWebhook({
      from: 'whatsapp:+919848000000',
      text,
      modality,
      language: waLang,
      conversation_id: waConvId,
    });
    setWaConvId(res.assistant.conversation_id);
    setWaLog((prev) => [
      ...prev,
      {
        role: 'bot',
        modality,
        text: res.reply,
        meta: `Intent: ${res.assistant.intent} • Lang: ${res.assistant.detected_language.toUpperCase()} • ${res.simulated ? 'SIMULATED' : 'TWILIO'}`,
      },
    ]);
  };

  const handleStartCall = async () => {
    setCallActive(true);
    setCallLog([]);
    const res = await simulateVoiceWebhook({ from: '+919848000001', language: callLang });
    const greeting = res.greeting || 'Welcome to SANGAM helpline. Speak your question or press 0 for a human.';
    setCallLog([{ role: 'ivr', text: greeting }]);
    speakText(greeting, 'en');
  };

  const handleCallDigitOrSpeech = async (opts: { digits?: string; speech?: string }) => {
    const label = opts.digits ? `Pressed key: ${opts.digits}` : opts.speech || '';
    if (!label) return;
    setCallLog((prev) => [...prev, { role: 'caller', text: label }]);
    if (!opts.digits) setCallSpeech('');

    const res = await simulateVoiceWebhook({
      from: '+919848000001',
      digits: opts.digits,
      speech: opts.speech,
      language: callLang,
      conversation_id: callConvId,
    });
    if (res.assistant?.conversation_id) setCallConvId(res.assistant.conversation_id);
    const reply = res.spoken_reply || 'Connecting you to a volunteer.';
    const replyLang = res.assistant?.detected_language || callLang;
    setCallLog((prev) => [...prev, { role: 'ivr', text: reply }]);
    speakText(reply, replyLang);
  };

  return (
    <Card className="space-y-4 border-amber-300 bg-amber-50/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-amber-700" />
          <div>
            <div className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              External Channel Simulators
              <SimulatedBadge label={twilioConfigured ? 'TWILIO LIVE + SIM' : 'SIMULATED (NO TWILIO CREDS)'} />
            </div>
            <p className="text-xs text-slate-600">
              Calls the exact same shared SANGAM assistant pipeline & webhook endpoints (`/api/webhooks/whatsapp` & `/api/webhooks/voice`).
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={channelTab === 'whatsapp' ? 'primary' : 'outline'} onClick={() => setChannelTab('whatsapp')}>
            <MessageCircle className="w-4 h-4" /> WHATSAPP SIMULATOR
          </Button>
          <Button size="sm" variant={channelTab === 'voice' ? 'primary' : 'outline'} onClick={() => setChannelTab('voice')}>
            <PhoneCall className="w-4 h-4" /> CALL SIMULATOR
          </Button>
        </div>
      </div>

      {channelTab === 'whatsapp' && (
        <div className="rounded-2xl border border-emerald-300 bg-white overflow-hidden">
          <div className="bg-emerald-800 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <MessageCircle className="w-4 h-4" />
              WHATSAPP SIMULATOR (Twilio Sandbox / Meta Cloud Compatible)
            </div>
            <div className="flex gap-1">
              {PRIMARY_ASSISTANT_LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setWaLang(l.code)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                    waLang === l.code ? 'bg-orange-500 text-white' : 'bg-emerald-700 text-emerald-100'
                  }`}
                >
                  {l.nativeName}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 space-y-2 max-h-64 overflow-y-auto bg-[#efeae2]">
            {waLog.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-[85%] rounded-xl px-3 py-2 text-xs shadow-xs ${
                  m.role === 'user' ? 'ml-auto bg-emerald-100 text-slate-900' : 'mr-auto bg-white text-slate-900'
                }`}
              >
                {m.modality === 'voice' && (
                  <div className="text-[10px] font-bold text-teal-800 mb-0.5 flex items-center gap-1">
                    <Mic className="w-3 h-3" /> Voice Note
                  </div>
                )}
                <div className="whitespace-pre-line">{m.text}</div>
                {m.meta && <div className="text-[10px] text-slate-500 mt-1">{m.meta}</div>}
              </div>
            ))}
          </div>

          <div className="p-3 bg-white border-t border-slate-200 flex flex-wrap gap-2">
            <Input
              value={waInput}
              onChange={(e) => setWaInput(e.target.value)}
              placeholder="Type a simulated WhatsApp message..."
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendWhatsApp('text');
              }}
              className="flex-1 min-w-[200px]"
            />
            <Button size="sm" variant="primary" onClick={() => handleSendWhatsApp('text')}>
              <Send className="w-3.5 h-3.5" /> Send Text
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                handleSendWhatsApp(
                  'voice',
                  waInput.trim() || (waLang === 'hi' ? 'नज़दीकी मेडिकल कैंप कहाँ है?' : 'Where is the nearest medical camp?')
                )
              }
            >
              <Mic className="w-3.5 h-3.5" /> Sim Voice Note
            </Button>
          </div>
        </div>
      )}

      {channelTab === 'voice' && (
        <div className="rounded-2xl border border-slate-300 bg-white overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <PhoneCall className="w-4 h-4 text-emerald-400" />
              PHONE CALL SIMULATOR (Twilio Voice &lt;Gather&gt; / &lt;Say&gt;)
            </div>
            <div className="flex items-center gap-2">
              {PRIMARY_ASSISTANT_LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setCallLang(l.code)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                    callLang === l.code ? 'bg-orange-500 text-white' : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {l.nativeName}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Dial Pad */}
            <div className="md:col-span-4 space-y-2.5">
              <div className="flex gap-2">
                {!callActive ? (
                  <Button variant="primary" className="w-full min-h-[44px]" onClick={handleStartCall}>
                    <Phone className="w-4 h-4" /> Start Helpline Call
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    className="w-full min-h-[44px]"
                    onClick={() => {
                      setCallActive(false);
                      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
                    }}
                  >
                    <PhoneOff className="w-4 h-4" /> End Call
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!callActive}
                    onClick={() => handleCallDigitOrSpeech({ digits: d })}
                    className={`min-h-[44px] rounded-xl font-bold text-sm border cursor-pointer disabled:opacity-40 ${
                      d === '0'
                        ? 'bg-orange-100 border-orange-400 text-orange-950'
                        : 'bg-slate-50 border-slate-200 text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {d === '0' ? '0 (Human)' : d}
                  </button>
                ))}
              </div>
            </div>

            {/* Spoken Transcript & Speech Input */}
            <div className="md:col-span-8 flex flex-col justify-between space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 min-h-[180px] max-h-56 overflow-y-auto space-y-2 text-xs">
                {callLog.length === 0 ? (
                  <div className="text-slate-500 text-center py-8">Click "Start Helpline Call" to hear the Twilio Voice IVR greeting.</div>
                ) : (
                  callLog.map((c, idx) => (
                    <div
                      key={idx}
                      className={`p-2 rounded-lg ${
                        c.role === 'ivr' ? 'bg-teal-50 border border-teal-200 text-teal-950' : 'bg-white border border-slate-200 text-slate-900 text-right'
                      }`}
                    >
                      <span className="font-bold uppercase text-[10px] mr-1.5">{c.role === 'ivr' ? 'SANGAM IVR:' : 'CALLER:'}</span>
                      <span>{c.text}</span>
                      {c.role === 'ivr' && (
                        <button
                          type="button"
                          onClick={() => speakText(c.text, callLang)}
                          className="ml-2 inline-flex items-center text-teal-700 hover:underline cursor-pointer"
                          title="Replay spoken answer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  value={callSpeech}
                  onChange={(e) => setCallSpeech(e.target.value)}
                  placeholder="Speak or type caller utterance..."
                  disabled={!callActive}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && callSpeech.trim()) handleCallDigitOrSpeech({ speech: callSpeech.trim() });
                  }}
                />
                <Button
                  variant="secondary"
                  disabled={!callActive || !callSpeech.trim()}
                  onClick={() => handleCallDigitOrSpeech({ speech: callSpeech.trim() })}
                >
                  <Mic className="w-4 h-4" /> Speak
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
