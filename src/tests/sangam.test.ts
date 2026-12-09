import { describe, expect, it } from 'vitest';
import * as ed from '@noble/ed25519';
import {
  DEFAULT_PUBLIC_KEY_HEX,
  encodeBandQrPayload,
  normalizeShortCode,
  parseBandQrPayload,
  verifyBandSignatureOffline,
} from '@/lib/crypto/ed25519';
import {
  computeMatchCandidates,
  detectDuplicateMissingReports,
  normalizeClothingText,
} from '@/lib/matching/matcher';
import type { FoundReport, MissingReport, Pilgrim } from '@/types/sangam';

const TEST_PRIVATE_KEY = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const EVENT_ID = '11111111-1111-1111-1111-111111112027';

describe('1. Offline Ed25519 Wristband Signature Verification', () => {
  it('signs on server and verifies offline with public key only (no PII in payload)', async () => {
    const token = 'opaque_tok_98123abc';
    const msg = new TextEncoder().encode(`${token}|${EVENT_ID}`);
    const sigBytes = await ed.signAsync(msg, TEST_PRIVATE_KEY);
    const sigHex = Array.from(sigBytes, (b) => b.toString(16).padStart(2, '0')).join('');

    const qrString = encodeBandQrPayload({ v: 1, t: token, e: EVENT_ID, s: sigHex, c: 'K7M-4Q2' });
    expect(qrString).not.toContain('phone');
    expect(qrString).not.toContain('Srinivas');

    const parsed = parseBandQrPayload(qrString);
    expect(parsed?.t).toBe(token);
    expect(parsed?.c).toBe('K7M-4Q2');

    const valid = await verifyBandSignatureOffline(parsed!.t, parsed!.e, parsed!.s, DEFAULT_PUBLIC_KEY_HEX);
    expect(valid).toBe(true);

    // Tampered token must fail verification
    const tampered = await verifyBandSignatureOffline('tampered_token', parsed!.e, parsed!.s, DEFAULT_PUBLIC_KEY_HEX);
    expect(tampered).toBe(false);
  });

  it('normalizes printed fallback short codes', () => {
    expect(normalizeShortCode('k7m4q2')).toBe('K7M-4Q2');
    expect(normalizeShortCode(' k7m-4q2 ')).toBe('K7M-4Q2');
  });
});

describe('2. Cross-Language Matching, Explainability & Duplicate Detection', () => {
  it('normalizes Telugu, Hindi, and English clothing/color terms to match cross-lingually', () => {
    const en = normalizeClothingText('Red shirt and blue shorts');
    const hi = normalizeClothingText('lal shirt aur neela nikkar');
    const te = normalizeClothingText('ఎరుపు చొక్కా మరియు నీలం నిక్కరు');
    expect(en).toEqual(expect.arrayContaining(['red', 'shirt', 'blue', 'shorts']));
    expect(hi).toEqual(expect.arrayContaining(['red', 'shirt', 'blue', 'shorts']));
    expect(te).toEqual(expect.arrayContaining(['red', 'shirt', 'blue', 'shorts']));
  });

  it('produces explainable evidence and never auto-reunifies', () => {
    const pil: Pilgrim = {
      id: 'pil-1',
      event_id: EVENT_ID,
      full_name: 'Teja Rao',
      age: 7,
      age_group: 'child',
      gender: 'male',
      preferred_language: 'te',
      elderly_flag: false,
      photo_consented: false,
      is_minor: true,
      auto_expiry_at: '2027-08-05T23:59:59Z',
      created_at: new Date().toISOString(),
    };
    const miss: MissingReport = {
      id: 'm1',
      case_code: 'SGM-100',
      event_id: EVENT_ID,
      pilgrim_id: 'pil-1',
      status: 'missing',
      priority: 'high',
      escalation_tier: 'local_desk',
      approx_age: 7,
      age_group: 'child',
      gender: 'male',
      clothing_text: 'ఎరుపు చొక్కా నీలం నిక్కరు',
      clothing_colors: ['red', 'blue'],
      preferred_language: 'te',
      last_seen_at: new Date(Date.now() - 12 * 60000).toISOString(),
      last_seen_lat: 17.0005,
      last_seen_lng: 81.7704,
      elderly_medical_flag: false,
      idempotency_key: 'k1',
      device_id: 'd1',
      version: 1,
      conflict_flag: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const foundNoBand: FoundReport = {
      id: 'f1',
      report_code: 'FND-200',
      event_id: EVENT_ID,
      status: 'found',
      condition: 'calm',
      approx_age: 7,
      age_group: 'child',
      gender: 'male',
      clothing_text: 'lal shirt aur neela nikkar',
      clothing_colors: ['red', 'blue'],
      found_at: new Date().toISOString(),
      found_lat: 17.003,
      found_lng: 81.7704,
      idempotency_key: 'k2',
      device_id: 'd2',
      version: 1,
      conflict_flag: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const matches = computeMatchCandidates([miss], [foundNoBand], new Map([['pil-1', pil]]));
    expect(matches.length).toBe(1);
    expect(matches[0].status).toBe('suggested'); // Never auto-reunified!
    expect(matches[0].evidence.clothing).toContain('match');
    expect(matches[0].evidence.location).toContain('distance:');
    expect(matches[0].differences).toContain('Found report is a temporary no-band record');
  });

  it('detects duplicate missing reports across help points', () => {
    const base: MissingReport = {
      id: 'm-a',
      case_code: 'SGM-A',
      event_id: EVENT_ID,
      pilgrim_id: 'pil-9',
      family_id: 'fam-9',
      helpdesk_id: 'hp-a',
      status: 'missing',
      priority: 'high',
      escalation_tier: 'local_desk',
      approx_age: 5,
      age_group: 'child',
      gender: 'female',
      clothing_text: 'Pink frock',
      clothing_colors: ['pink'],
      preferred_language: 'te',
      last_seen_at: new Date().toISOString(),
      last_seen_lat: 17.0005,
      last_seen_lng: 81.7704,
      elderly_medical_flag: false,
      idempotency_key: 'ka',
      device_id: 'da',
      version: 1,
      conflict_flag: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const dup: MissingReport = {
      ...base,
      id: 'm-b',
      case_code: 'SGM-B',
      helpdesk_id: 'hp-b',
      idempotency_key: 'kb',
      device_id: 'db',
    };

    const dups = detectDuplicateMissingReports([base, dup], new Map());
    expect(dups.length).toBe(1);
    expect(dups[0].match_kind).toBe('duplicate_candidate');
    expect(dups[0].score).toBeGreaterThanOrEqual(0.7);
  });
});
