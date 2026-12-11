import type { LanguageCode, UserRole } from '@/types/sangam';

export interface FamilyQrToken {
  id: string;
  event_id: string;
  family_id: string;
  token: string;
  signature: string;
  short_code: string;
  status: 'active' | 'revoked' | 'expired';
  expires_at: string;
  revoked_at?: string;
  revoked_reason?: string;
  revoked_by?: string;
  issued_by?: string;
  issued_at: string;
}

export interface QrScanHistoryEntry {
  id: string;
  token_id: string;
  token_kind: 'family' | 'member';
  family_id?: string;
  pilgrim_id?: string;
  scanned_by?: string;
  scanner_name: string;
  scanner_role: UserRole | 'anon';
  device_id: string;
  scan_lat?: number;
  scan_lng?: number;
  location_label?: string;
  result: 'valid' | 'revoked' | 'expired' | 'invalid' | 'rate_limited' | 'denied';
  reason?: string;
  ts: string;
}

export type FollowupStatus = 'pending' | 'sent' | 'answered' | 'unanswered' | 'cancelled';

export interface FollowupSchedule {
  id: string;
  event_id: string;
  case_id: string;
  family_id?: string;
  attempt: number;
  due_at: string;
  interval_minutes: number;
  max_attempts: number;
  status: FollowupStatus;
  response_answer?: 'yes' | 'no' | null;
  response_token?: string;
  response_token_hash?: string;
  response_token_expires_at?: string;
  response_used_at?: string;
  channel: 'in_app' | 'whatsapp_sim' | 'sms_sim';
  delivery_status: 'pending' | 'sent' | 'delivered' | 'failed';
  delivery_attempts: number;
  next_retry_at?: string;
  preferred_language: LanguageCode;
  is_simulated: boolean;
  sent_at?: string;
  answered_at?: string;
  escalated_at?: string;
  created_at: string;
}

export type ProximityState = 'POSSIBLY_TOGETHER_VERIFY' | 'NOT_YET_VERIFIED' | 'INSUFFICIENT_DATA';

export interface CaseQrVerification {
  id: string;
  case_id: string;
  family_id: string;
  member_a_token_id?: string;
  member_b_token_id?: string;
  family_qr_token_id?: string;
  scanned_by: string;
  scanner_name: string;
  scan_lat_a?: number;
  scan_lng_a?: number;
  scan_lat_b?: number;
  scan_lng_b?: number;
  scan_distance_m?: number | null;
  device_lat_a?: number;
  device_lng_a?: number;
  device_ts_a?: string;
  device_lat_b?: number;
  device_lng_b?: number;
  device_ts_b?: string;
  device_distance_m?: number | null;
  proximity_status: ProximityState;
  proximity_source: 'scan_location' | 'device_location' | 'none';
  threshold_m: number;
  freshness_window_s: number;
  staff_confirmed: boolean;
  confirmed_by?: string;
  confirmed_at?: string;
  created_at: string;
}

export interface GpsObservationQueued {
  id: string;
  session_hash: string;
  lat: number;
  lng: number;
  accuracy_m: number;
  observed_at: string;
  consent_verified: boolean;
}

export interface CrowdCell {
  id: string;
  event_id: string;
  h3_index: string;
  resolution: number;
  center_lat: number;
  center_lng: number;
  boundary: Array<[number, number]>;
  zone_id?: string;
  window_start: string;
  window_end: string;
  device_count: number | null; // null when suppressed (< K)
  ema_density: number | null;
  suppressed: boolean;
  k_threshold: number;
  concentration_level: 'low' | 'moderate' | 'high' | 'critical' | 'suppressed' | 'insufficient_data';
  trend: 'rising' | 'steady' | 'falling' | 'insufficient_data';
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  freshness_seconds: number;
  source_label: 'live' | 'simulated' | 'historical';
  is_demo: boolean;
  updated_at: string;
}

export interface CrowdZoneFusionStat {
  id: string;
  event_id: string;
  zone_id: string;
  zone_name: string;
  window_end: string;
  cctv_estimate: number | null;
  cctv_source: 'live' | 'simulated' | 'unavailable';
  cctv_ts?: string;
  gps_device_count: number | null;
  gps_suppressed: boolean;
  gps_ts?: string;
  registration_count: number;
  adoption_ratio: number | null;
  fused_estimate: number | null;
  fused_confidence: 'high' | 'medium' | 'low' | 'not_fused_stale_or_missing';
  fused_freshness: string;
  adjacent_flows: Array<{ to_zone_id: string; to_zone_name: string; net_flow_trend: 'inflow' | 'outflow' | 'balanced'; magnitude: number }>;
  is_demo: boolean;
  updated_at: string;
}

export interface TranslationReviewEntry {
  namespace: string;
  key: string;
  lang: LanguageCode;
  english: string;
  value: string;
  status: 'needs_review' | 'reviewed';
  reviewer?: string;
  reviewed_at?: string;
}
