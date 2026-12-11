import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.resolve(__dirname, '../src/i18n/locales');
const targetLanguages = ['te', 'hi', 'ta', 'kn', 'or'];

function flattenKeys(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v, next));
    } else {
      out[next] = String(v ?? '');
    }
  }
  return out;
}

function extractPlaceholders(str) {
  return Array.from(str.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g), (m) => m[1]).sort();
}

export function validateAllI18nLocales() {
  const enPath = path.join(localesDir, 'en', 'messages.json');
  const enFlat = flattenKeys(JSON.parse(fs.readFileSync(enPath, 'utf8')));
  const enKeys = Object.keys(enFlat);
  const errors = [];

  for (const lang of targetLanguages) {
    const langPath = path.join(localesDir, lang, 'messages.json');
    if (!fs.existsSync(langPath)) {
      errors.push(`[${lang}] Missing locale file ${langPath}`);
      continue;
    }
    const langFlat = flattenKeys(JSON.parse(fs.readFileSync(langPath, 'utf8')));
    for (const k of enKeys) {
      if (!(k in langFlat)) {
        errors.push(`[${lang}] Missing key: ${k}`);
        continue;
      }
      if (!langFlat[k].trim()) {
        errors.push(`[${lang}] Empty translation for key: ${k}`);
      }
      const enVars = extractPlaceholders(enFlat[k]);
      const targetVars = extractPlaceholders(langFlat[k]);
      if (JSON.stringify(enVars) !== JSON.stringify(targetVars)) {
        errors.push(`[${lang}] Placeholder mismatch for ${k}: expected [${enVars.join(',')}], got [${targetVars.join(',')}]`);
      }
    }
    for (const k of Object.keys(langFlat)) {
      if (!(k in enFlat)) {
        errors.push(`[${lang}] Extra unmapped key: ${k}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, checkedLanguages: ['en', ...targetLanguages], totalKeysPerLang: enKeys.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const res = validateAllI18nLocales();
  console.log(`i18n validation: checked ${res.checkedLanguages.join(', ')} (${res.totalKeysPerLang} keys each)`);
  if (!res.ok) {
    res.errors.forEach((e) => console.error('ERROR:', e));
    process.exit(1);
  }
  console.log('All i18n keys, placeholders, and namespaces passed.');
}
