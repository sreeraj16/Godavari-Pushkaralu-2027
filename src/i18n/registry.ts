import type { LanguageCode } from '@/types/sangam';

export interface LanguageRegistryEntry {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  bcp47: string;
  scriptFont: string;
  ttsSupported: boolean;
}

/**
 * Extensible Language Registry.
 * Adding a new language only requires adding a locale JSON folder under src/i18n/locales/<code>/
 * and appending an entry here.
 */
export const I18N_LANGUAGE_REGISTRY: LanguageRegistryEntry[] = [
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', bcp47: 'te-IN', scriptFont: 'Noto Sans Telugu', ttsSupported: true },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', bcp47: 'hi-IN', scriptFont: 'Noto Sans Devanagari', ttsSupported: true },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', bcp47: 'ta-IN', scriptFont: 'Noto Sans Tamil', ttsSupported: true },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', bcp47: 'kn-IN', scriptFont: 'Noto Sans Kannada', ttsSupported: true },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', bcp47: 'or-IN', scriptFont: 'Noto Sans Oriya', ttsSupported: false },
  { code: 'en', nativeName: 'English', englishName: 'English', bcp47: 'en-IN', scriptFont: 'Inter', ttsSupported: true },
];

export const I18N_NAMESPACES = [
  'common',
  'registration',
  'familyQr',
  'missing',
  'reunification',
  'crowd',
  'emergency',
  'ambulance',
  'traffic',
  'helpdesk',
  'dashboard',
  'settings',
] as const;

export function getBcp47Locale(lang: LanguageCode | string): string {
  return I18N_LANGUAGE_REGISTRY.find((l) => l.code === lang)?.bcp47 || 'en-IN';
}

export function formatLocaleNumber(value: number, lang: LanguageCode | string): string {
  try {
    return new Intl.NumberFormat(getBcp47Locale(lang)).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocaleDateTime(iso: string | Date, lang: LanguageCode | string): string {
  try {
    const d = typeof iso === 'string' ? new Date(iso) : iso;
    return new Intl.DateTimeFormat(getBcp47Locale(lang), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return String(iso);
  }
}
