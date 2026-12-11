export type UserRole =
  | 'pilgrim'
  | 'volunteer'
  | 'helpdesk'
  | 'police'
  | 'admin'
  | 'medical_team'
  | 'traffic_officer'
  | 'control_room'
  | 'event_admin';
export type AgeGroup = 'child' | 'adult' | 'elderly';
export type CaseStatus = 'missing' | 'found' | 'matched' | 'verifying' | 'reunited' | 'closed';
export type PriorityLevel = 'normal' | 'high' | 'critical' | 'golden_hour_escalated';
export type EscalationTier = 'local_desk' | 'regional_coordinator' | 'central_command' | 'police';
export type LanguageCode = 'en' | 'te' | 'hi' | 'or' | 'ta' | 'kn' | 'bn';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  badge_id?: string;
  assigned_helpdesk_id?: string;
  family_id?: string;
  preferred_language: LanguageCode;
}

export interface EventConfig {
  id: string;
  slug: string;
  name: string;
  name_te: string;
  name_hi: string;
  location_name: string;
  start_date: string;
  end_date: string;
  auto_expiry_at: string;
  supported_languages: LanguageCode[];
  emergency_contacts: Array<{ label: string; phone: string }>;
  escalation_rules: {
    local_desk_mins: number;
    regional_coordinator_mins: number;
    central_command_mins: number;
    police_mins: number;
  };
  safe_meeting_points: Array<{
    id: string;
    name: string;
    name_te: string;
    name_hi: string;
    lat: number;
    lng: number;
  }>;
  is_active: boolean;
}

export interface Helpdesk {
  id: string;
  event_id: string;
  code: string;
  name: string;
  name_te: string;
  name_hi: string;
  desk_type: 'help_point' | 'police' | 'medical' | 'temp_camp';
  lat: number;
  lng: number;
  sector: string;
  is_online: boolean;
  is_temporary: boolean;
  capacity_score: number;
  active_cases_count: number;
  pending_queue_count?: number;
  last_heartbeat_at: string;
}

export interface LocationPole {
  id: string;
  event_id: string;
  pole_code: string;
  label: string;
  label_te: string;
  label_hi: string;
  sector: string;
  lat: number;
  lng: number;
  nearest_helpdesk_id: string;
}

export interface Volunteer {
  id: string;
  user_id: string;
  event_id: string;
  full_name: string;
  role: UserRole;
  badge_id: string;
  team_name?: string;
  assigned_helpdesk_id?: string;
  languages: LanguageCode[];
  is_available: boolean;
}

export interface Family {
  id: string;
  event_id: string;
  family_code: string;
  leader_name: string;
  guardian_phone?: string; // masked or omitted for volunteers
  guardian_phone_masked?: string;
  emergency_contact?: string;
  preferred_language: LanguageCode;
  safe_meeting_point?: string;
  owner_user_id?: string;
  created_at: string;
}

export interface Pilgrim {
  id: string;
  event_id: string;
  family_id?: string;
  full_name: string;
  age?: number;
  age_group: AgeGroup;
  gender: 'male' | 'female' | 'other' | 'unspecified';
  preferred_language: LanguageCode;
  special_assistance?: string;
  elderly_flag: boolean;
  medical_flags?: string;
  guardian_phone?: string;
  guardian_phone_masked?: string;
  emergency_contact?: string;
  photo_url?: string;
  photo_consented: boolean;
  is_minor: boolean;
  owner_user_id?: string;
  auto_expiry_at: string;
  anonymized_at?: string;
  created_at: string;
}

export interface FamilyMember {
  id: string;
  family_id: string;
  pilgrim_id: string;
  relationship: string;
  is_leader: boolean;
}

export interface Wristband {
  id: string;
  event_id: string;
  pilgrim_id: string;
  family_id?: string;
  token: string;
  signature: string;
  short_code: string;
  nfc_uid?: string;
  status: 'active' | 'revoked' | 'expired';
  expires_at?: string;
  revoked_at?: string;
  revoked_reason?: string;
  issued_at: string;
}

export interface ConsentRecord {
  id: string;
  pilgrim_id: string;
  family_id?: string;
  consent_version: string;
  share_basic_with_staff: boolean;
  share_photo: boolean;
  share_medical: boolean;
  auto_expiry_at: string;
  consented_by_name: string;
  consented_at: string;
}

export interface MissingReport {
  id: string;
  case_code: string;
  event_id: string;
  pilgrim_id?: string;
  family_id?: string;
  helpdesk_id?: string;
  pole_id?: string;
  reported_by_user_id?: string;
  assigned_volunteer_id?: string;
  status: CaseStatus;
  priority: PriorityLevel;
  escalation_tier: EscalationTier;
  approx_age?: number;
  age_group: AgeGroup;
  gender: string;
  clothing_text?: string;
  clothing_colors: string[];
  clothing_normalized?: string;
  identifying_marks?: string;
  preferred_language: LanguageCode;
  description?: string;
  last_seen_at: string;
  last_seen_lat?: number;
  last_seen_lng?: number;
  last_seen_label?: string;
  elderly_medical_flag: boolean;
  merged_into_id?: string;
  idempotency_key: string;
  device_id: string;
  version: number;
  conflict_flag: boolean;
  conflict_payload?: Record<string, unknown>;
  escalated_at?: string;
  followup_status?: string;
  last_followup_at?: string;
  resolved_at?: string;
  verification_method?: string;
  device_location_consent_a?: boolean;
  device_location_consent_b?: boolean;
  created_at: string;
  updated_at: string;
}

export interface FoundReport {
  id: string;
  report_code: string;
  event_id: string;
  wristband_id?: string;
  scanned_token?: string;
  short_code_entered?: string;
  pilgrim_id?: string;
  helpdesk_id?: string;
  pole_id?: string;
  reported_by_volunteer_id?: string;
  reported_by_user_id?: string;
  status: CaseStatus;
  condition: 'calm' | 'distressed' | 'medical_needed' | 'dehydrated';
  approx_age?: number;
  age_group: AgeGroup;
  gender: string;
  clothing_text?: string;
  clothing_colors: string[];
  clothing_normalized?: string;
  spoken_language?: LanguageCode;
  description?: string;
  photo_url?: string;
  pictogram_responses?: Array<{ key: string; label: string; timestamp: string }>;
  found_at: string;
  found_lat?: number;
  found_lng?: number;
  found_label?: string;
  merged_into_id?: string;
  idempotency_key: string;
  device_id: string;
  version: number;
  conflict_flag: boolean;
  conflict_payload?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface MatchEvidence {
  age: string;
  clothing: string;
  location: string;
  time_gap: string;
  gender: string;
  description: string;
  band_status: string;
}

export interface PotentialMatch {
  id: string;
  event_id: string;
  missing_report_id: string;
  found_report_id?: string;
  duplicate_missing_id?: string;
  match_kind: 'exact_band' | 'description_ranked' | 'duplicate_candidate';
  score: number;
  band_verified: boolean;
  evidence: MatchEvidence;
  differences: string[];
  status: 'suggested' | 'confirmed' | 'rejected' | 'merged';
  reviewed_by?: string;
  reviewed_at?: string;
  review_notes?: string;
  created_at: string;
}

export interface Reunification {
  id: string;
  event_id: string;
  missing_report_id: string;
  found_report_id?: string;
  pilgrim_id?: string;
  family_id?: string;
  helpdesk_id?: string;
  handover_method: 'otp' | 'qr_family_match' | 'police_override';
  otp_challenge_id?: string;
  guardian_id_type?: string;
  guardian_id_last4?: string;
  guardian_qr_verified?: boolean;
  requires_dual_approval: boolean;
  staff_approver_1_id?: string;
  staff_approver_1_name?: string;
  approver_1_at?: string;
  staff_approver_2_id?: string;
  staff_approver_2_name?: string;
  approver_2_at?: string;
  status: 'pending_approval' | 'completed' | 'rejected';
  receipt_code?: string;
  receipt_payload?: Record<string, unknown>;
  completed_at?: string;
  created_at: string;
}

export interface CaseUpdate {
  id: string;
  missing_report_id?: string;
  found_report_id?: string;
  helpdesk_id?: string;
  actor_id?: string;
  actor_name?: string;
  actor_role?: UserRole;
  event_type: string;
  summary: string;
  details?: Record<string, unknown>;
  device_id: string;
  idempotency_key: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id?: string;
  actor_role?: UserRole;
  actor_name?: string;
  action: string;
  target_table: string;
  target_id?: string;
  pilgrim_id?: string;
  family_id?: string;
  sensitive_access: boolean;
  denied: boolean;
  suspicious_flag: boolean;
  reason?: string;
  device_id: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface Announcement {
  id: string;
  event_id: string;
  helpdesk_id?: string;
  case_code?: string;
  age_group?: AgeGroup;
  text_en: string;
  text_te: string;
  text_hi: string;
  is_active: boolean;
  expires_at: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  event_id: string;
  recipient_user_id?: string;
  recipient_family_id?: string;
  helpdesk_id?: string;
  channel: 'in_app' | 'sms_sim' | 'masked_call_sim';
  title: string;
  body: string;
  language: LanguageCode;
  is_simulated: boolean;
  read_at?: string;
  created_at: string;
}

export interface LostItem {
  id: string;
  event_id: string;
  helpdesk_id?: string;
  item_category: string;
  description: string;
  color?: string;
  found_label?: string;
  status: 'unclaimed' | 'claimed' | 'disposed';
  reported_by?: string;
  claimed_by_name?: string;
  claimed_at?: string;
  created_at: string;
}

export interface OutboxItem {
  id: string;
  idempotency_key: string;
  device_id: string;
  helpdesk_id?: string;
  entity_type: 'missing_reports' | 'found_reports' | 'case_updates' | 'wristband_scans' | 'incidents';
  entity_id: string;
  operation: 'upsert' | 'status_update' | 'scan_resolve';
  payload: Record<string, unknown>;
  expected_version?: number;
  client_timestamp: string;
  synced: number; // 0 = pending, 1 = synced, 2 = conflict
  error_message?: string;
}

export interface CachedBandToken {
  token: string;
  short_code: string;
  pilgrim_id: string;
  family_id?: string;
  first_name_or_alias: string;
  age_group: AgeGroup;
  age?: number;
  gender: string;
  preferred_language: LanguageCode;
  elderly_flag: boolean;
  medical_flags?: string;
  encrypted_payload?: string;
  updated_at: string;
}
