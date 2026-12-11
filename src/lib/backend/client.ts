import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { offlineDb, obfuscateCachePayload } from '@/lib/db/dexie';
import { normalizeShortCode, verifyBandSignatureOffline } from '@/lib/crypto/ed25519';
import type {
  Announcement,
  AuditLog,
  AuthUser,
  CaseUpdate,
  EventConfig,
  Family,
  FoundReport,
  Helpdesk,
  LocationPole,
  LostItem,
  MissingReport,
  NotificationItem,
  OutboxItem,
  Pilgrim,
  PotentialMatch,
  Reunification,
  Volunteer,
  Wristband,
} from '@/types/sangam';

const HUB_URL = import.meta.env.VITE_LOCAL_HUB_URL || 'http://localhost:8787';
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '');
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (typeof __SUPABASE_KEY__ !== 'undefined' ? __SUPABASE_KEY__ : '');
const APP_MODE = import.meta.env.VITE_APP_MODE || 'auto';

export const isSupabaseConfigured =
  APP_MODE !== 'local' && Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

export function getDeviceId(): string {
  let id = localStorage.getItem('sangam_device_id');
  if (!id) {
    id = `dev-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('sangam_device_id', id);
  }
  return id;
}

export interface BootstrapPayload {
  events: EventConfig[];
  helpdesks: Helpdesk[];
  poles: LocationPole[];
  volunteers: Volunteer[];
  families: Family[];
  pilgrims: Pilgrim[];
  wristbands: Wristband[];
  missing_reports: MissingReport[];
  found_reports: FoundReport[];
  potential_matches: PotentialMatch[];
  reunifications: Reunification[];
  case_updates: CaseUpdate[];
  audit_logs: AuditLog[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  lost_items: LostItem[];
  public_key?: string;
  helpdesk_crowd_status?: Record<string, 'open' | 'crowded' | 'closed'>;
  stats?: {
    registered_count: number;
    active_cases_count: number;
    reunited_count: number;
  };
}

async function hubFetch<T>(path: string, options: RequestInit = {}, userId?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (userId) headers['x-sangam-user-id'] = userId;

  const res = await fetch(`${HUB_URL}${path}`, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status})`);
  }
  return json as T;
}

export async function fetchDemoUsers(): Promise<AuthUser[]> {
  try {
    const res = await hubFetch<{ users: AuthUser[] }>('/api/auth/users');
    return res.users;
  } catch {
    return [
      { id: 'user-pilgrim-01', email: 'guardian@pushkaralu.in', full_name: 'Srinivas Rao (Guardian)', role: 'pilgrim', family_id: 'fam-0001', preferred_language: 'te' },
      { id: 'user-volunteer-01', email: 'volunteer@pushkaralu.in', full_name: 'Anitha Devi (Volunteer - Ghat B)', role: 'volunteer', badge_id: 'VOL-204', assigned_helpdesk_id: '22222222-0001-0001-0001-000000000002', preferred_language: 'te' },
      { id: 'user-helpdesk-01', email: 'helpdesk@pushkaralu.in', full_name: 'Ramesh Babu (Help Desk Lead - Ghat A)', role: 'helpdesk', badge_id: 'HD-101', assigned_helpdesk_id: '22222222-0001-0001-0001-000000000001', preferred_language: 'te' },
      { id: 'user-police-01', email: 'police@pushkaralu.in', full_name: 'Inspector Kavitha Sharma (AP Police)', role: 'police', badge_id: 'POL-509', assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006', preferred_language: 'hi' },
      { id: 'user-admin-01', email: 'admin@pushkaralu.in', full_name: 'District Collectorate Admin', role: 'admin', badge_id: 'ADM-001', assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006', preferred_language: 'en' },
    ];
  }
}

export async function loginDemoUser(userId: string): Promise<{ user: AuthUser; public_key?: string }> {
  try {
    return await hubFetch<{ user: AuthUser; public_key?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  } catch {
    const users = await fetchDemoUsers();
    const user = users.find((u) => u.id === userId) || users[0];
    return { user };
  }
}

/**
 * Loads server data and caches minimal scoped records in Dexie IndexedDB
 * so offline scanning & lookups continue working seamlessly if Wi-Fi drops.
 */
export async function syncBootstrapToDexie(user?: AuthUser | null, isSimulatedOffline = false): Promise<BootstrapPayload> {
  if (!isSimulatedOffline && navigator.onLine) {
    try {
      const data = await hubFetch<BootstrapPayload>('/api/bootstrap', {}, user?.id);
      if (data.public_key) {
        localStorage.setItem('sangam_public_key', data.public_key);
      }
      if (data.helpdesk_crowd_status) {
        localStorage.setItem('sangam_helpdesk_crowd_status', JSON.stringify(data.helpdesk_crowd_status));
      }

      await offlineDb.transaction(
        'rw',
        [
          offlineDb.events,
          offlineDb.helpdesks,
          offlineDb.poles,
          offlineDb.volunteers,
          offlineDb.families,
          offlineDb.pilgrims,
          offlineDb.wristbands,
          offlineDb.missing_reports,
          offlineDb.found_reports,
          offlineDb.potential_matches,
          offlineDb.reunifications,
          offlineDb.case_updates,
          offlineDb.audit_logs,
          offlineDb.announcements,
          offlineDb.notifications,
          offlineDb.lost_items,
          offlineDb.token_cache,
        ],
        async () => {
          await offlineDb.events.bulkPut(data.events || []);
          await offlineDb.helpdesks.bulkPut(data.helpdesks || []);
          await offlineDb.poles.bulkPut(data.poles || []);
          if (user) {
            await offlineDb.volunteers.bulkPut(data.volunteers || []);
            await offlineDb.families.bulkPut(data.families || []);
            await offlineDb.pilgrims.bulkPut(data.pilgrims || []);
            await offlineDb.wristbands.bulkPut(data.wristbands || []);
            await offlineDb.missing_reports.bulkPut(data.missing_reports || []);
            await offlineDb.found_reports.bulkPut(data.found_reports || []);
            await offlineDb.potential_matches.bulkPut(data.potential_matches || []);
            await offlineDb.reunifications.bulkPut(data.reunifications || []);
            await offlineDb.case_updates.bulkPut(data.case_updates || []);
            await offlineDb.audit_logs.bulkPut(data.audit_logs || []);
            await offlineDb.notifications.bulkPut(data.notifications || []);
            await offlineDb.lost_items.bulkPut(data.lost_items || []);

            // Populate minimal encrypted token cache for offline staff band resolution
            if (user.role !== 'pilgrim') {
              const pilgrimMap = new Map((data.pilgrims || []).map((p) => [p.id, p]));
              const deviceSalt = getDeviceId();
              const caches = (data.wristbands || []).map((wb) => {
                const pil = pilgrimMap.get(wb.pilgrim_id);
                const minimal = {
                  pilgrim_id: wb.pilgrim_id,
                  family_id: wb.family_id,
                  first_name_or_alias: pil?.full_name.split(' ')[0] || 'Pilgrim',
                  age_group: pil?.age_group || 'adult',
                  age: pil?.age,
                  gender: pil?.gender || 'unspecified',
                  preferred_language: pil?.preferred_language || 'te',
                  elderly_flag: Boolean(pil?.elderly_flag),
                  medical_flags: pil?.medical_flags,
                };
                return {
                  token: wb.token,
                  short_code: wb.short_code,
                  ...minimal,
                  encrypted_payload: obfuscateCachePayload(minimal, deviceSalt),
                  updated_at: new Date().toISOString(),
                };
              });
              await offlineDb.token_cache.bulkPut(caches);
            }
          }
          await offlineDb.announcements.bulkPut(data.announcements || []);
        }
      );

      return data;
    } catch {
      // Fallback: if Supabase is configured (e.g. remote Vercel without local Camp-Hub),
      // sync public non-PII operational tables (events, helpdesks, poles, announcements)
      if (isSupabaseConfigured && supabase) {
        try {
          const [{ data: ev }, { data: hd }, { data: pl }, { data: an }] = await Promise.all([
            supabase.from('events').select('*').limit(5),
            supabase.from('helpdesks').select('*').limit(50),
            supabase.from('location_poles').select('*').limit(100),
            supabase.from('announcements').select('*').eq('is_active', true).limit(30),
          ]);
          if (ev?.length || hd?.length || pl?.length || an?.length) {
            await offlineDb.transaction(
              'rw',
              [offlineDb.events, offlineDb.helpdesks, offlineDb.poles, offlineDb.announcements],
              async () => {
                if (ev?.length) await offlineDb.events.bulkPut(ev as EventConfig[]);
                if (hd?.length) await offlineDb.helpdesks.bulkPut(hd as Helpdesk[]);
                if (pl?.length) await offlineDb.poles.bulkPut(pl as LocationPole[]);
                if (an?.length) await offlineDb.announcements.bulkPut(an as Announcement[]);
              }
            );
          }
        } catch {
          // Fall through to Dexie cache cleanly if Supabase tables aren't migrated yet
        }
      }
    }
  }

  // Offline read from IndexedDB
  const [
    events,
    helpdesks,
    poles,
    volunteers,
    families,
    pilgrims,
    wristbands,
    missing_reports,
    found_reports,
    potential_matches,
    reunifications,
    case_updates,
    audit_logs,
    announcements,
    notifications,
    lost_items,
  ] = await Promise.all([
    offlineDb.events.toArray(),
    offlineDb.helpdesks.toArray(),
    offlineDb.poles.toArray(),
    offlineDb.volunteers.toArray(),
    offlineDb.families.toArray(),
    offlineDb.pilgrims.toArray(),
    offlineDb.wristbands.toArray(),
    offlineDb.missing_reports.toArray(),
    offlineDb.found_reports.toArray(),
    offlineDb.potential_matches.toArray(),
    offlineDb.reunifications.toArray(),
    offlineDb.case_updates.toArray(),
    offlineDb.audit_logs.toArray(),
    offlineDb.announcements.toArray(),
    offlineDb.notifications.toArray(),
    offlineDb.lost_items.toArray(),
  ]);

  return {
    events,
    helpdesks,
    poles,
    volunteers,
    families,
    pilgrims,
    wristbands,
    missing_reports,
    found_reports,
    potential_matches,
    reunifications,
    case_updates,
    audit_logs,
    announcements,
    notifications,
    lost_items,
  };
}

export async function queueOutboxMutation(item: Omit<OutboxItem, 'id' | 'synced'>): Promise<OutboxItem> {
  const entry: OutboxItem = {
    ...item,
    id: crypto.randomUUID(),
    synced: 0,
  };
  await offlineDb.outbox.put(entry);
  return entry;
}

export async function flushOutbox(
  user: AuthUser,
  isSimulatedOffline = false
): Promise<{ syncedCount: number; conflictCount: number }> {
  if (isSimulatedOffline || !navigator.onLine) {
    return { syncedCount: 0, conflictCount: 0 };
  }
  const pending = await offlineDb.outbox.where('synced').equals(0).toArray();
  if (pending.length === 0) return { syncedCount: 0, conflictCount: 0 };

  const res = await hubFetch<{ results: Array<{ idempotency_key: string; status: string; conflict?: boolean }> }>(
    '/api/sync/batch',
    {
      method: 'POST',
      body: JSON.stringify({
        device_id: getDeviceId(),
        helpdesk_id: user.assigned_helpdesk_id,
        items: pending,
      }),
    },
    user.id
  );

  let syncedCount = 0;
  let conflictCount = 0;
  for (const r of res.results) {
    const match = pending.find((p) => p.idempotency_key === r.idempotency_key);
    if (!match) continue;
    if (r.conflict) {
      conflictCount++;
      await offlineDb.outbox.update(match.id, { synced: 2, error_message: 'Status conflict flagged for officer resolution' });
    } else {
      syncedCount++;
      await offlineDb.outbox.update(match.id, { synced: 1 });
    }
  }
  return { syncedCount, conflictCount };
}

export async function lookupWristbandOfflineOrOnline(
  query: { token?: string; event_id?: string; signature?: string; short_code?: string },
  user: AuthUser,
  isSimulatedOffline = false
): Promise<{
  signatureValid: boolean | null;
  cachedRecord?: {
    pilgrim_id: string;
    family_id?: string;
    first_name_or_alias: string;
    age_group: string;
    age?: number;
    gender: string;
    elderly_flag: boolean;
    medical_flags?: string;
  };
  offlineQueued?: boolean;
  error?: string;
}> {
  let signatureValid: boolean | null = null;
  if (query.token && query.event_id && query.signature) {
    const pubKey = localStorage.getItem('sangam_public_key') || undefined;
    signatureValid = await verifyBandSignatureOffline(query.token, query.event_id, query.signature, pubKey);
  }

  // Try online lookup if connected
  if (!isSimulatedOffline && navigator.onLine) {
    try {
      const res = await hubFetch<{ wristband: Wristband; pilgrim: Pilgrim | null; family: Family | null }>(
        '/api/wristbands/lookup',
        {
          method: 'POST',
          body: JSON.stringify({
            token: query.token,
            short_code: query.short_code ? normalizeShortCode(query.short_code) : undefined,
          }),
        },
        user.id
      );
      return {
        signatureValid: signatureValid ?? true,
        cachedRecord: res.pilgrim
          ? {
              pilgrim_id: res.pilgrim.id,
              family_id: res.pilgrim.family_id,
              first_name_or_alias: res.pilgrim.full_name,
              age_group: res.pilgrim.age_group,
              age: res.pilgrim.age,
              gender: res.pilgrim.gender,
              elderly_flag: res.pilgrim.elderly_flag,
              medical_flags: res.pilgrim.medical_flags,
            }
          : undefined,
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('Forbidden')) {
        return { signatureValid, error: err.message };
      }
    }
  }

  // Offline: check local minimal token cache
  const normalizedCode = query.short_code ? normalizeShortCode(query.short_code) : undefined;
  const cached = query.token
    ? await offlineDb.token_cache.get(query.token)
    : normalizedCode
    ? await offlineDb.token_cache.where('short_code').equals(normalizedCode).first()
    : undefined;

  if (cached) {
    return { signatureValid, cachedRecord: cached };
  }

  // Not cached locally: queue token scan in outbox to resolve after sync
  if (query.token || normalizedCode) {
    await queueOutboxMutation({
      idempotency_key: crypto.randomUUID(),
      device_id: getDeviceId(),
      helpdesk_id: user.assigned_helpdesk_id,
      entity_type: 'wristband_scans',
      entity_id: query.token || normalizedCode || crypto.randomUUID(),
      operation: 'scan_resolve',
      payload: { token: query.token, short_code: normalizedCode },
      client_timestamp: new Date().toISOString(),
    });
  }
  return { signatureValid, offlineQueued: true };
}

export { hubFetch };
