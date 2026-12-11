import Dexie, { type Table } from 'dexie';
import type {
  Announcement,
  AuditLog,
  CachedBandToken,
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
import type { OfflineFaqEntry, PilgrimFacility, SupportedLanguage } from '@/types/assistant';
import type { Incident, IntelAlert } from '@/types/intel';
import type {
  CrowdCell,
  FamilyQrToken,
  FollowupSchedule,
  GpsObservationQueued,
  QrScanHistoryEntry,
} from '@/types/addons';

/**
 * SANGAM Offline-First IndexedDB Store (Dexie).
 * Stores:
 * - Minimal encrypted/scoped token-to-record cache for offline band identification
 * - Local outbox queue with UUID idempotency keys & version checks
 * - Offline-created missing/found reports & case timelines
 */
export class SangamOfflineDB extends Dexie {
  events!: Table<EventConfig, string>;
  helpdesks!: Table<Helpdesk, string>;
  poles!: Table<LocationPole, string>;
  volunteers!: Table<Volunteer, string>;
  families!: Table<Family, string>;
  pilgrims!: Table<Pilgrim, string>;
  wristbands!: Table<Wristband, string>;
  missing_reports!: Table<MissingReport, string>;
  found_reports!: Table<FoundReport, string>;
  potential_matches!: Table<PotentialMatch, string>;
  reunifications!: Table<Reunification, string>;
  case_updates!: Table<CaseUpdate, string>;
  audit_logs!: Table<AuditLog, string>;
  announcements!: Table<Announcement, string>;
  notifications!: Table<NotificationItem, string>;
  lost_items!: Table<LostItem, string>;
  token_cache!: Table<CachedBandToken, string>;
  outbox!: Table<OutboxItem, string>;
  offline_faqs!: Table<OfflineFaqEntry, string>;
  pilgrim_facilities!: Table<PilgrimFacility, string>;
  supported_languages!: Table<SupportedLanguage, string>;
  intel_incidents!: Table<Incident, string>;
  intel_alerts!: Table<IntelAlert, string>;
  family_qr_tokens!: Table<FamilyQrToken, string>;
  qr_scan_history!: Table<QrScanHistoryEntry, string>;
  followup_schedules!: Table<FollowupSchedule, string>;
  gps_outbox!: Table<GpsObservationQueued, string>;
  crowd_cells!: Table<CrowdCell, string>;

  constructor() {
    super('sangam_pushkaralu_2027');
    this.version(1).stores({
      events: 'id, slug',
      helpdesks: 'id, code, event_id',
      poles: 'id, pole_code, nearest_helpdesk_id',
      volunteers: 'id, user_id, role, assigned_helpdesk_id',
      families: 'id, family_code, owner_user_id',
      pilgrims: 'id, family_id, age_group, elderly_flag',
      wristbands: 'id, token, short_code, pilgrim_id, family_id',
      missing_reports: 'id, case_code, status, helpdesk_id, family_id, pilgrim_id, created_at',
      found_reports: 'id, report_code, status, helpdesk_id, scanned_token, pilgrim_id, created_at',
      potential_matches: 'id, missing_report_id, found_report_id, status, match_kind',
      reunifications: 'id, missing_report_id, status, receipt_code',
      case_updates: 'id, missing_report_id, found_report_id, created_at',
      audit_logs: 'id, pilgrim_id, family_id, denied, suspicious_flag, created_at',
      announcements: 'id, helpdesk_id, is_active, created_at',
      notifications: 'id, recipient_family_id, helpdesk_id, created_at',
      lost_items: 'id, helpdesk_id, status, created_at',
      token_cache: 'token, short_code, pilgrim_id',
      outbox: 'id, idempotency_key, synced, entity_type, client_timestamp',
    });
    this.version(2).stores({
      offline_faqs: 'id, topic',
      pilgrim_facilities: 'id, type, ghat_name, linked_helpdesk_id',
      supported_languages: 'code, enabled',
    });
    this.version(3).stores({
      intel_incidents: 'id, code, category, severity, status, created_at',
      intel_alerts: 'id, severity, status, critical, created_at',
    });
    this.version(4).stores({
      family_qr_tokens: 'id, family_id, token, short_code, status',
      qr_scan_history: 'id, token_id, family_id, ts',
      followup_schedules: 'id, case_id, family_id, status, due_at',
      gps_outbox: 'id, session_hash, observed_at',
      crowd_cells: 'id, h3_index, zone_id, window_end, suppressed',
    });
  }
}

export const offlineDb = new SangamOfflineDB();

// Simple XOR + Base64 obfuscation for minimal cached token records on staff devices
// (ensures casual inspection of IndexedDB doesn't reveal plaintext health flags).
export function obfuscateCachePayload(obj: Record<string, unknown>, deviceSalt: string): string {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  const key = new TextEncoder().encode(deviceSalt || 'sangam-device-cache');
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ key[i % key.length];
  }
  let bin = '';
  out.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin);
}

export function deobfuscateCachePayload<T = Record<string, unknown>>(encoded: string, deviceSalt: string): T | null {
  try {
    const bin = atob(encoded);
    const key = new TextEncoder().encode(deviceSalt || 'sangam-device-cache');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) ^ key[i % key.length];
    }
    return JSON.parse(new TextDecoder().decode(out)) as T;
  } catch {
    return null;
  }
}
