import type { AssistantLanguageCode } from '@/types/assistant';

export const ASSISTANT_ENABLED =
  import.meta.env.VITE_ASSISTANT_ENABLED === 'true' ||
  (typeof __ASSISTANT_ENABLED__ !== 'undefined' && __ASSISTANT_ENABLED__);

export const EMERGENCY_NUMBERS = (
  import.meta.env.VITE_EMERGENCY_NUMBERS || '112,108,100,1098'
)
  .split(',')
  .map((s: string) => s.trim())
  .filter(Boolean);

export const PRIMARY_ASSISTANT_LANGUAGES: Array<{
  code: AssistantLanguageCode;
  nativeName: string;
  englishName: string;
  bcp47: string;
  ttsLikely: boolean;
  sttLikely: boolean;
}> = [
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', bcp47: 'te-IN', ttsLikely: true, sttLikely: true },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', bcp47: 'hi-IN', ttsLikely: true, sttLikely: true },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', bcp47: 'or-IN', ttsLikely: false, sttLikely: false },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', bcp47: 'ta-IN', ttsLikely: true, sttLikely: true },
  { code: 'en', nativeName: 'English', englishName: 'English', bcp47: 'en-IN', ttsLikely: true, sttLikely: true },
];

export const OPTIONAL_ASSISTANT_LANGUAGES: Array<{
  code: AssistantLanguageCode;
  nativeName: string;
  englishName: string;
  bcp47: string;
}> = [
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', bcp47: 'kn-IN' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', bcp47: 'bn-IN' },
];

export function getBcp47ForLanguage(lang: AssistantLanguageCode): string {
  const found = [...PRIMARY_ASSISTANT_LANGUAGES, ...OPTIONAL_ASSISTANT_LANGUAGES].find((l) => l.code === lang);
  return found?.bcp47 || 'en-IN';
}

export function detectBrowserVoiceSupport(lang: AssistantLanguageCode): {
  sttSupported: boolean;
  ttsSupported: boolean;
  hasMatchingTtsVoice: boolean;
  reason?: string;
} {
  if (lang === 'or') {
    return {
      sttSupported: false,
      ttsSupported: false,
      hasMatchingTtsVoice: false,
      reason: 'Browser voice recognition and Odia voice synthesis are unavailable on most devices. Showing Odia text, icons & tap-to-ask cards.',
    };
  }
  if (typeof window === 'undefined') {
    return { sttSupported: false, ttsSupported: false, hasMatchingTtsVoice: false, reason: 'SSR environment' };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const sttApiAvailable = Boolean(SpeechRec);
  const ttsApiAvailable = 'speechSynthesis' in window;
  const bcp = getBcp47ForLanguage(lang).toLowerCase();
  const prefix = lang.toLowerCase();

  let hasMatchingTtsVoice = false;
  if (ttsApiAvailable) {
    const voices = window.speechSynthesis.getVoices() || [];
    hasMatchingTtsVoice =
      voices.length === 0
        ? true
        : voices.some((v) => v.lang.toLowerCase() === bcp || v.lang.toLowerCase().startsWith(`${prefix}-`) || v.lang.toLowerCase() === prefix);
  }

  const sttSupported = sttApiAvailable;
  const ttsSupported = ttsApiAvailable && hasMatchingTtsVoice;

  let reason: string | undefined;
  if (!sttApiAvailable) {
    reason = 'Microphone speech recognition is not supported in this browser. Use text input or icon quick-questions.';
  } else if (!ttsSupported) {
    reason = 'Spoken audio voice for this language is unavailable on this device. Text answers and icons remain active.';
  }

  return { sttSupported, ttsSupported, hasMatchingTtsVoice, reason };
}
