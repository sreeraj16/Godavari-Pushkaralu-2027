import * as ed from '@noble/ed25519';

/**
 * Offline Ed25519 signature verification module.
 * IMPORTANT: Only the PUBLIC key is embedded here. Private signing keys live
 * exclusively on the server (Edge Functions / Local Camp Hub).
 */

export const DEFAULT_PUBLIC_KEY_HEX =
  import.meta.env?.VITE_BAND_PUBLIC_KEY ||
  'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a';

export interface BandQrPayload {
  v: 1;
  kind?: 'member' | 'family';
  t: string; // opaque random token
  e: string; // event_id
  s: string; // Ed25519 signature hex
  c?: string; // printed short_code fallback e.g. K7M-4Q2 or FXX-XXX
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function encodeBandQrPayload(payload: BandQrPayload): string {
  const prefix = payload.kind === 'family' ? 'SANGAMF1' : 'SANGAM1';
  return `${prefix}:${payload.t}:${payload.e}:${payload.s}:${payload.c ?? ''}`;
}

export function encodeFamilyQrPayload(payload: BandQrPayload): string {
  return encodeBandQrPayload({ ...payload, kind: 'family' });
}

export function parseBandQrPayload(raw: string): BandQrPayload | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('SANGAM1:') || trimmed.startsWith('SANGAMF1:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 4 && parts[1] && parts[2] && parts[3]) {
      return {
        v: 1,
        kind: trimmed.startsWith('SANGAMF1:') ? 'family' : 'member',
        t: parts[1],
        e: parts[2],
        s: parts[3],
        c: parts[4] || undefined,
      };
    }
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && parsed.t && parsed.e && parsed.s) {
      return { v: 1, t: parsed.t, e: parsed.e, s: parsed.s, c: parsed.c };
    }
  } catch {
    // not JSON
  }
  return null;
}

/**
 * Verifies a wristband token + signature OFFLINE using @noble/ed25519.
 * Never relies on browser-native SubtleCrypto Ed25519.
 */
export async function verifyBandSignatureOffline(
  token: string,
  eventId: string,
  signatureHex: string,
  publicKeyHex: string = DEFAULT_PUBLIC_KEY_HEX
): Promise<boolean> {
  try {
    if (!token || !eventId || !signatureHex || signatureHex.length !== 128) {
      return false;
    }
    const message = new TextEncoder().encode(`${token}|${eventId}`);
    const sigBytes = hexToBytes(signatureHex);
    const pubBytes = hexToBytes(publicKeyHex);
    return await ed.verifyAsync(sigBytes, message, pubBytes);
  } catch {
    return false;
  }
}

export function normalizeShortCode(input: string): string {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return input.toUpperCase().trim();
}
