import { hubFetch } from '@/lib/backend/client';
import { verifyBandSignatureOffline } from '@/lib/crypto/ed25519';
import { offlineDb } from '@/lib/db/dexie';
import type {
  CaseQrVerification,
  CrowdCell,
  CrowdZoneFusionStat,
  FamilyQrToken,
  FollowupSchedule,
  GpsObservationQueued,
  QrScanHistoryEntry,
  TranslationReviewEntry,
} from '@/types/addons';
import type { LanguageCode, Pilgrim, Wristband } from '@/types/sangam';

export interface AddonsBootstrapPayload {
  family_qr_tokens: FamilyQrToken[];
  qr_scan_history: QrScanHistoryEntry[];
  followup_schedule: FollowupSchedule[];
  case_qr_verifications: CaseQrVerification[];
  crowd_cells: CrowdCell[];
  crowd_zone_stats: CrowdZoneFusionStat[];
  i18n_translation_reviews: TranslationReviewEntry[];
}

export async function fetchAddonsBootstrap(userId?: string, isOffline = false): Promise<AddonsBootstrapPayload> {
  if (!isOffline && navigator.onLine) {
    try {
      const res = await hubFetch<AddonsBootstrapPayload>('/api/addons/bootstrap', {}, userId);
      await offlineDb.transaction(
        'rw',
        [offlineDb.family_qr_tokens, offlineDb.qr_scan_history, offlineDb.followup_schedules, offlineDb.crowd_cells],
        async () => {
          if (res.family_qr_tokens?.length) await offlineDb.family_qr_tokens.bulkPut(res.family_qr_tokens);
          if (res.qr_scan_history?.length) await offlineDb.qr_scan_history.bulkPut(res.qr_scan_history);
          if (res.followup_schedule?.length) await offlineDb.followup_schedules.bulkPut(res.followup_schedule);
          if (res.crowd_cells?.length) await offlineDb.crowd_cells.bulkPut(res.crowd_cells);
        }
      );
      return res;
    } catch {
      // Fall back to Dexie offline store
    }
  }

  const [family_qr_tokens, qr_scan_history, followup_schedule, crowd_cells] = await Promise.all([
    offlineDb.family_qr_tokens.toArray(),
    offlineDb.qr_scan_history.orderBy('ts').reverse().toArray(),
    offlineDb.followup_schedules.toArray(),
    offlineDb.crowd_cells.toArray(),
  ]);
  return {
    family_qr_tokens,
    qr_scan_history,
    followup_schedule,
    case_qr_verifications: [],
    crowd_cells,
    crowd_zone_stats: [],
    i18n_translation_reviews: [],
  };
}

export async function verifyFamilyOrMemberQrApi(
  query: {
    token?: string;
    event_id?: string;
    signature?: string;
    short_code?: string;
    scan_lat?: number;
    scan_lng?: number;
    location_label?: string;
  },
  userId?: string,
  isOffline = false
) {
  const offlineValid =
    query.token && query.event_id && query.signature
      ? await verifyBandSignatureOffline(
          query.token,
          query.event_id,
          query.signature,
          localStorage.getItem('sangam_public_key') || undefined
        )
      : null;

  if (!isOffline && navigator.onLine && userId) {
    try {
      const online = await hubFetch<{
        result: string;
        token_kind: 'family' | 'member';
        family: Record<string, unknown>;
        members: Array<Record<string, unknown>>;
        family_qr: { id: string; short_code: string; status: string; expires_at: string } | null;
      }>('/api/addons/family-qr/verify', { method: 'POST', body: JSON.stringify(query) }, userId);
      return { ...online, offlineMode: false, signatureValid: offlineValid ?? true };
    } catch (err) {
      if (offlineValid === false) throw err;
      throw err;
    }
  }

  // Offline verification via Ed25519 public key + Dexie cache
  const code = query.short_code?.toUpperCase().trim();
  const fqr = (await offlineDb.family_qr_tokens.toArray()).find(
    (t) => (query.token && t.token === query.token) || (code && t.short_code === code)
  );
  const wb = !fqr
    ? (await offlineDb.wristbands.toArray()).find(
        (w) => (query.token && w.token === query.token) || (code && w.short_code === code)
      )
    : undefined;
  const target = fqr || wb;

  if (!target) {
    throw new Error('QR token or short code not found in offline cache');
  }
  if (target.status === 'revoked' || target.revoked_at) {
    throw new Error('Token is REVOKED and rejected offline');
  }
  if (target.status === 'expired' || (target.expires_at && new Date(target.expires_at).getTime() <= Date.now())) {
    throw new Error('Token has EXPIRED and is rejected offline');
  }

  const fam = await offlineDb.families.get(target.family_id || '');
  const members = fam
    ? await offlineDb.pilgrims.where('family_id').equals(fam.id).toArray()
    : [];

  return {
    result: 'valid',
    token_kind: fqr ? ('family' as const) : ('member' as const),
    offlineMode: true,
    signatureValid: offlineValid ?? true,
    family: (fam || { family_code: 'CACHED-FAMILY', leader_name: 'Cached Guardian' }) as Record<string, unknown>,
    members: members.map((m) => ({
      id: m.id,
      full_name: m.full_name.split(' ')[0],
      age: m.age,
      age_group: m.age_group,
      preferred_language: m.preferred_language,
    })),
    family_qr: fqr || null,
  };
}

export async function recoverFamilyQrApi(
  payload: {
    family_id: string;
    leader_name_verify?: string;
    otp_code: string;
    challenge_id?: string;
    target_pilgrim_id?: string;
    reason?: string;
  },
  userId: string
) {
  return hubFetch<{ family_qr: FamilyQrToken | null; wristband: Wristband | null }>(
    '/api/addons/family-qr/recover',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function manageFamilyMemberApi(
  payload: {
    family_id: string;
    action: 'add' | 'remove';
    pilgrim_id?: string;
    member?: Record<string, unknown>;
  },
  userId: string
) {
  return hubFetch<{ pilgrim?: Pilgrim; wristband?: Wristband; removed?: boolean }>(
    '/api/addons/families/members',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function runDueFollowupsApi(userId: string, nowMs?: number) {
  return hubFetch<{ sent_count: number; escalated_count: number }>(
    '/api/addons/followups/run',
    { method: 'POST', body: JSON.stringify({ now_ms: nowMs }) },
    userId
  );
}

export async function respondToFollowupApi(
  payload: { followup_id?: string; response_token?: string; answer: 'yes' | 'no' },
  userId?: string
) {
  return hubFetch<{ followup: FollowupSchedule; missing_report: Record<string, unknown> }>(
    '/api/addons/followups/respond',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function verifyReunificationQrApi(
  payload: {
    case_id: string;
    token_a: string;
    token_b: string;
    scan_lat_a?: number;
    scan_lng_a?: number;
    scan_lat_b?: number;
    scan_lng_b?: number;
    confirm_resolution?: boolean;
    second_approver_user_id?: string;
  },
  userId: string
) {
  return hubFetch<{ verification: CaseQrVerification; missing_report: Record<string, unknown> }>(
    '/api/addons/reunification/qr-verify',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function setLocationConsentApi(
  payload: { family_id?: string; case_id?: string; consented: boolean; slot?: 'a' | 'b'; lat?: number; lng?: number },
  userId?: string
) {
  return hubFetch<{ consented: boolean }>(
    '/api/addons/location-consent',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function queueOrSendGpsObservation(obs: GpsObservationQueued, isOffline = false) {
  if (!obs.consent_verified) return { queued: 0, sent: 0 };
  if (isOffline || !navigator.onLine) {
    await offlineDb.gps_outbox.put(obs);
    return { queued: 1, sent: 0 };
  }
  try {
    const pending = await offlineDb.gps_outbox.toArray();
    const batch = [...pending, obs];
    await hubFetch('/api/addons/gps/ingest', {
      method: 'POST',
      body: JSON.stringify({ observations: batch }),
    });
    if (pending.length > 0) await offlineDb.gps_outbox.clear();
    return { queued: 0, sent: batch.length };
  } catch {
    await offlineDb.gps_outbox.put(obs);
    return { queued: 1, sent: 0 };
  }
}

export async function flushGpsOutbox(isOffline = false) {
  if (isOffline || !navigator.onLine) return 0;
  const pending = await offlineDb.gps_outbox.toArray();
  if (pending.length === 0) return 0;
  // Drop stale observations older than 1 hour before syncing
  const fresh = pending.filter((p) => Date.now() - new Date(p.observed_at).getTime() <= 3600_000);
  if (fresh.length > 0) {
    await hubFetch('/api/addons/gps/ingest', {
      method: 'POST',
      body: JSON.stringify({ observations: fresh }),
    });
  }
  await offlineDb.gps_outbox.clear();
  return fresh.length;
}

export async function triggerGpsAggregationApi(userId: string) {
  return hubFetch<{ purged: number; cells_count: number; cells: CrowdCell[]; zoneStats: CrowdZoneFusionStat[] }>(
    '/api/addons/gps/aggregate',
    { method: 'POST', body: '{}' },
    userId
  );
}

export async function updateTranslationReviewApi(
  payload: { namespace: string; key: string; lang: LanguageCode; value?: string; status?: 'needs_review' | 'reviewed' },
  userId: string
) {
  return hubFetch<{ review: TranslationReviewEntry }>(
    '/api/addons/i18n/reviews',
    { method: 'PUT', body: JSON.stringify(payload) },
    userId
  );
}
