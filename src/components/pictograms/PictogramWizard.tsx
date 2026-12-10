import React, { useState } from 'react';
import { Volume2, Users, Droplets, Utensils, HeartPulse, HelpCircle, DoorOpen } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import type { LanguageCode } from '@/types/sangam';

export interface PictogramChoice {
  key: string;
  label: string;
  timestamp: string;
}

const PICTOGRAMS = [
  {
    key: 'family',
    icon: Users,
    color: 'bg-sky-100 border-sky-300 text-sky-900',
    en: 'Looking for my parents / family',
    te: 'నేను నా తల్లిదండ్రులను / కుటుంబాన్ని వెతుకుతున్నాను',
    hi: 'मैं अपने माता-पिता / परिवार को ढूँढ रहा हूँ',
  },
  {
    key: 'water',
    icon: Droplets,
    color: 'bg-cyan-100 border-cyan-300 text-cyan-900',
    en: 'I am thirsty / Need drinking water',
    te: 'నాకు దాహంగా ఉంది / మంచినీరు కావాలి',
    hi: 'मुझे प्यास लगी है / पीने का पानी चाहिए',
  },
  {
    key: 'food',
    icon: Utensils,
    color: 'bg-amber-100 border-amber-300 text-amber-900',
    en: 'I am hungry / Need food',
    te: 'నాకు ఆకలిగా ఉంది / ఆహారం కావాలి',
    hi: 'मुझे भूख लगी है / खाना चाहिए',
  },
  {
    key: 'pain',
    icon: HeartPulse,
    color: 'bg-red-100 border-red-300 text-red-900',
    en: 'I am hurt or feeling unwell',
    te: 'నాకు గాయమైంది లేదా ఆరోగ్యం బాగాలేదు',
    hi: 'मुझे चोट लगी है या तबीयत ठीक नहीं है',
  },
  {
    key: 'toilet',
    icon: DoorOpen,
    color: 'bg-emerald-100 border-emerald-300 text-emerald-900',
    en: 'Need washroom / toilet',
    te: 'నాకు వాష్‌రూమ్‌కు వెళ్ళాలి',
    hi: 'मुझे शौचालय जाना है',
  },
  {
    key: 'help',
    icon: HelpCircle,
    color: 'bg-orange-100 border-orange-300 text-orange-900',
    en: 'I am safe with volunteers here',
    te: 'నేను ఇక్కడ వాలంటీర్లతో సురక్షితంగా ఉన్నాను',
    hi: 'मैं यहाँ स्वयंसेवकों के साथ सुरक्षित हूँ',
  },
];

export function PictogramWizard({
  selected,
  onSelect,
}: {
  selected: PictogramChoice[];
  onSelect: (choices: PictogramChoice[]) => void;
}) {
  const { language, addToast } = useSangam();
  const [childLang, setChildLang] = useState<LanguageCode>('te');

  const speakPhrase = (text: string, lang: LanguageCode) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      window.speechSynthesis.speak(utter);
    } else {
      addToast(`TTS Display: ${text}`, 'info');
    }
  };

  const handleTap = (item: (typeof PICTOGRAMS)[number]) => {
    const safeLang = language === 'te' || language === 'hi' ? language : 'en';
    // Speaks in the volunteer's active UI language AND shows/plays calm message
    const volunteerPhrase = item[safeLang];
    speakPhrase(volunteerPhrase, safeLang);
    const exists = selected.some((s) => s.key === item.key);
    const next = exists
      ? selected.filter((s) => s.key !== item.key)
      : [...selected, { key: item.key, label: item.en, timestamp: new Date().toISOString() }];
    onSelect(next);
  };

  return (
    <div className="p-4 rounded-2xl border border-orange-200 bg-orange-50/50 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-sm text-slate-900 flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-orange-600" />
          Child Pictogram + Text-to-Speech Mode (No shared language needed)
        </div>
        <div className="flex items-center gap-1 text-xs">
          <span className="text-slate-600">Child prompt language:</span>
          {(['te', 'hi', 'en'] as LanguageCode[]).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setChildLang(l)}
              className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                childLang === l ? 'bg-teal-700 text-white' : 'bg-white border text-slate-700'
              }`}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {PICTOGRAMS.map((p) => {
          const Icon = p.icon;
          const isPicked = selected.some((s) => s.key === p.key);
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => handleTap(p)}
              className={`p-3 rounded-xl border-2 text-left transition flex flex-col gap-1.5 cursor-pointer ${p.color} ${
                isPicked ? 'ring-2 ring-teal-700 shadow' : 'opacity-90 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className="w-6 h-6" />
                <Volume2 className="w-4 h-4 opacity-70" />
              </div>
              <div className="font-bold text-xs sm:text-sm leading-snug">{p[childLang === 'te' || childLang === 'hi' ? childLang : 'en']}</div>
              <div className="text-[11px] opacity-80">Volunteer ({language.toUpperCase()}): {p[language === 'te' || language === 'hi' ? language : 'en']}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
