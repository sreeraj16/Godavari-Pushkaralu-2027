-- ============================================================================
-- SANGAM: Missing Person & Child Reunification System
-- Full PostgreSQL + Supabase RLS Schema (21 core tables)
-- Godavari Pushkaralu 2027
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ----------------------------------------------------------------------------
-- ENUMS
-- ----------------------------------------------------------------------------
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('pilgrim', 'volunteer', 'helpdesk', 'police', 'admin'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE age_group_type AS ENUM ('child', 'adult', 'elderly'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE case_status AS ENUM ('missing', 'found', 'matched', 'verifying', 'reunited', 'closed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE priority_level AS ENUM ('normal', 'high', 'critical', 'golden_hour_escalated'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE escalation_tier AS ENUM ('local_desk', 'regional_coordinator', 'central_command', 'police'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE wristband_status AS ENUM ('active', 'revoked', 'expired'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE match_type AS ENUM ('exact_band', 'description_ranked', 'duplicate_candidate'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE match_status AS ENUM ('suggested', 'confirmed', 'rejected', 'merged'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE handover_method AS ENUM ('otp', 'qr_family_match', 'police_override'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE lost_item_status AS ENUM ('unclaimed', 'claimed', 'disposed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. EVENTS (Reusable event configuration)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_te TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  location_name TEXT NOT NULL,
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  auto_expiry_at TIMESTAMPTZ NOT NULL,
  supported_languages TEXT[] NOT NULL DEFAULT ARRAY['te', 'hi', 'en'],
  emergency_contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  escalation_rules JSONB NOT NULL DEFAULT '{
    "local_desk_mins": 0,
    "regional_coordinator_mins": 15,
    "central_command_mins": 30,
    "police_mins": 60
  }'::jsonb,
  safe_meeting_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. HELPDESKS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS helpdesks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_te TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  desk_type TEXT NOT NULL DEFAULT 'help_point', -- help_point | police | medical | temp_camp
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  sector TEXT NOT NULL,
  is_online BOOLEAN NOT NULL DEFAULT true,
  is_temporary BOOLEAN NOT NULL DEFAULT false,
  capacity_score INTEGER NOT NULL DEFAULT 10,
  active_cases_count INTEGER NOT NULL DEFAULT 0,
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_helpdesks_event ON helpdesks(event_id);

-- ----------------------------------------------------------------------------
-- 3. LOCATION POLES (Ghat pole & barricade QRs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS location_poles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pole_code TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  label_te TEXT NOT NULL,
  label_hi TEXT NOT NULL,
  sector TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  nearest_helpdesk_id UUID REFERENCES helpdesks(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_poles_code ON location_poles(pole_code);

-- ----------------------------------------------------------------------------
-- 4. VOLUNTEERS / STAFF PROFILES (Mapped to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS volunteers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL, -- maps to auth.users.id
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'volunteer',
  badge_id TEXT UNIQUE NOT NULL,
  team_name TEXT,
  assigned_helpdesk_id UUID REFERENCES helpdesks(id),
  languages TEXT[] NOT NULL DEFAULT ARRAY['te', 'en'],
  is_available BOOLEAN NOT NULL DEFAULT true,
  phone_masked TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_volunteers_user ON volunteers(user_id);
CREATE INDEX IF NOT EXISTS idx_volunteers_helpdesk ON volunteers(assigned_helpdesk_id);

-- ----------------------------------------------------------------------------
-- 5. FAMILIES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  family_code TEXT UNIQUE NOT NULL, -- e.g. FAM-2027-8841
  leader_name TEXT NOT NULL,
  guardian_phone TEXT NOT NULL, -- protected by RLS; never exposed to volunteers
  emergency_contact TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'te',
  safe_meeting_point TEXT,
  owner_user_id UUID, -- auth.users.id of guardian
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_families_owner ON families(owner_user_id);

-- ----------------------------------------------------------------------------
-- 6. PILGRIMS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pilgrims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  age INTEGER,
  age_group age_group_type NOT NULL DEFAULT 'adult',
  gender TEXT NOT NULL DEFAULT 'unspecified',
  preferred_language TEXT NOT NULL DEFAULT 'te',
  special_assistance TEXT,
  elderly_flag BOOLEAN NOT NULL DEFAULT false,
  medical_flags TEXT,
  guardian_phone TEXT,
  emergency_contact TEXT,
  photo_url TEXT,
  photo_consented BOOLEAN NOT NULL DEFAULT false,
  is_minor BOOLEAN NOT NULL DEFAULT false,
  owner_user_id UUID,
  auto_expiry_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days'),
  anonymized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pilgrims_family ON pilgrims(family_id);
CREATE INDEX IF NOT EXISTS idx_pilgrims_owner ON pilgrims(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_pilgrims_age_group ON pilgrims(age_group);

-- ----------------------------------------------------------------------------
-- 7. FAMILY MEMBERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS family_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  pilgrim_id UUID NOT NULL REFERENCES pilgrims(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'member', -- leader, child, parent, elder, spouse, group_member
  is_leader BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(family_id, pilgrim_id)
);

-- ----------------------------------------------------------------------------
-- 8. WRISTBANDS (Opaque token + Ed25519 signature, NO PII)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wristbands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pilgrim_id UUID NOT NULL REFERENCES pilgrims(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  token TEXT UNIQUE NOT NULL, -- opaque random token
  signature TEXT NOT NULL,    -- Ed25519 hex signature over token|event_id
  short_code TEXT UNIQUE NOT NULL, -- fallback printed code e.g. K7M-4Q2
  nfc_uid TEXT UNIQUE,
  status wristband_status NOT NULL DEFAULT 'active',
  issued_by UUID,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wristbands_token ON wristbands(token);
CREATE INDEX IF NOT EXISTS idx_wristbands_short_code ON wristbands(short_code);
CREATE INDEX IF NOT EXISTS idx_wristbands_pilgrim ON wristbands(pilgrim_id);

-- ----------------------------------------------------------------------------
-- 9. CONSENTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pilgrim_id UUID NOT NULL REFERENCES pilgrims(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE CASCADE,
  consent_version TEXT NOT NULL DEFAULT 'v1.0-pushkaralu-2027',
  share_basic_with_staff BOOLEAN NOT NULL DEFAULT true,
  share_photo BOOLEAN NOT NULL DEFAULT false,
  share_medical BOOLEAN NOT NULL DEFAULT false,
  auto_expiry_at TIMESTAMPTZ NOT NULL,
  consented_by_name TEXT NOT NULL,
  consented_by_user_id UUID,
  device_id TEXT,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. MISSING REPORTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS missing_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_code TEXT UNIQUE NOT NULL,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pilgrim_id UUID REFERENCES pilgrims(id) ON DELETE SET NULL,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  helpdesk_id UUID REFERENCES helpdesks(id),
  pole_id UUID REFERENCES location_poles(id),
  reported_by_user_id UUID,
  assigned_volunteer_id UUID REFERENCES volunteers(id),
  status case_status NOT NULL DEFAULT 'missing',
  priority priority_level NOT NULL DEFAULT 'high',
  escalation_tier escalation_tier NOT NULL DEFAULT 'local_desk',
  approx_age INTEGER,
  age_group age_group_type NOT NULL DEFAULT 'child',
  gender TEXT NOT NULL DEFAULT 'unspecified',
  clothing_text TEXT,
  clothing_colors TEXT[] DEFAULT ARRAY[]::TEXT[],
  clothing_normalized TEXT,
  identifying_marks TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'te',
  description TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_lat DOUBLE PRECISION,
  last_seen_lng DOUBLE PRECISION,
  last_seen_label TEXT,
  elderly_medical_flag BOOLEAN NOT NULL DEFAULT false,
  merged_into_id UUID REFERENCES missing_reports(id),
  idempotency_key UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL DEFAULT 'web',
  version INTEGER NOT NULL DEFAULT 1,
  conflict_flag BOOLEAN NOT NULL DEFAULT false,
  conflict_payload JSONB,
  escalated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_missing_status ON missing_reports(status);
CREATE INDEX IF NOT EXISTS idx_missing_helpdesk ON missing_reports(helpdesk_id);
CREATE INDEX IF NOT EXISTS idx_missing_created ON missing_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_missing_family ON missing_reports(family_id);

-- ----------------------------------------------------------------------------
-- 11. FOUND REPORTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS found_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT UNIQUE NOT NULL,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  wristband_id UUID REFERENCES wristbands(id),
  scanned_token TEXT,
  short_code_entered TEXT,
  pilgrim_id UUID REFERENCES pilgrims(id) ON DELETE SET NULL,
  helpdesk_id UUID REFERENCES helpdesks(id),
  pole_id UUID REFERENCES location_poles(id),
  reported_by_volunteer_id UUID REFERENCES volunteers(id),
  reported_by_user_id UUID,
  status case_status NOT NULL DEFAULT 'found',
  condition TEXT NOT NULL DEFAULT 'calm', -- calm | distressed | medical_needed | dehydrated
  approx_age INTEGER,
  age_group age_group_type NOT NULL DEFAULT 'child',
  gender TEXT NOT NULL DEFAULT 'unspecified',
  clothing_text TEXT,
  clothing_colors TEXT[] DEFAULT ARRAY[]::TEXT[],
  clothing_normalized TEXT,
  spoken_language TEXT DEFAULT 'te',
  description TEXT,
  photo_url TEXT,
  pictogram_responses JSONB DEFAULT '[]'::jsonb,
  found_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  found_lat DOUBLE PRECISION,
  found_lng DOUBLE PRECISION,
  found_label TEXT,
  merged_into_id UUID REFERENCES found_reports(id),
  idempotency_key UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL DEFAULT 'web',
  version INTEGER NOT NULL DEFAULT 1,
  conflict_flag BOOLEAN NOT NULL DEFAULT false,
  conflict_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_found_status ON found_reports(status);
CREATE INDEX IF NOT EXISTS idx_found_helpdesk ON found_reports(helpdesk_id);
CREATE INDEX IF NOT EXISTS idx_found_token ON found_reports(scanned_token);
CREATE INDEX IF NOT EXISTS idx_found_created ON found_reports(created_at DESC);

-- ----------------------------------------------------------------------------
-- 12. POTENTIAL MATCHES (Explainable ranking + duplicate candidates)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS potential_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  missing_report_id UUID NOT NULL REFERENCES missing_reports(id) ON DELETE CASCADE,
  found_report_id UUID REFERENCES found_reports(id) ON DELETE CASCADE,
  duplicate_missing_id UUID REFERENCES missing_reports(id) ON DELETE CASCADE,
  match_kind match_type NOT NULL DEFAULT 'description_ranked',
  score NUMERIC(4,3) NOT NULL DEFAULT 0.000,
  band_verified BOOLEAN NOT NULL DEFAULT false,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  differences JSONB NOT NULL DEFAULT '[]'::jsonb,
  status match_status NOT NULL DEFAULT 'suggested',
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_matches_missing ON potential_matches(missing_report_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON potential_matches(status);

-- ----------------------------------------------------------------------------
-- 13. REUNIFICATIONS (OTP + Two-Person Approval + Receipt)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reunifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  missing_report_id UUID NOT NULL REFERENCES missing_reports(id),
  found_report_id UUID REFERENCES found_reports(id),
  pilgrim_id UUID REFERENCES pilgrims(id),
  family_id UUID REFERENCES families(id),
  helpdesk_id UUID REFERENCES helpdesks(id),
  handover_method handover_method NOT NULL DEFAULT 'otp',
  otp_challenge_id UUID,
  requires_dual_approval BOOLEAN NOT NULL DEFAULT true,
  staff_approver_1_id UUID,
  staff_approver_1_name TEXT,
  approver_1_at TIMESTAMPTZ,
  staff_approver_2_id UUID,
  staff_approver_2_name TEXT,
  approver_2_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending_approval', -- pending_approval | completed | rejected
  receipt_code TEXT UNIQUE,
  receipt_payload JSONB,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reunifications_case ON reunifications(missing_report_id);

-- ----------------------------------------------------------------------------
-- 14. CASE UPDATES (Shared Timeline)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS case_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  missing_report_id UUID REFERENCES missing_reports(id) ON DELETE CASCADE,
  found_report_id UUID REFERENCES found_reports(id) ON DELETE CASCADE,
  helpdesk_id UUID REFERENCES helpdesks(id),
  actor_id UUID,
  actor_name TEXT,
  actor_role user_role,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  device_id TEXT DEFAULT 'web',
  idempotency_key UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_updates_missing ON case_updates(missing_report_id, created_at);

-- ----------------------------------------------------------------------------
-- 15. SYNC QUEUE (Server-side idempotency & conflict tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sync_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key UUID UNIQUE NOT NULL,
  device_id TEXT NOT NULL,
  helpdesk_id UUID REFERENCES helpdesks(id),
  entity_type TEXT NOT NULL,
  entity_id UUID,
  operation TEXT NOT NULL,
  payload JSONB NOT NULL,
  client_timestamp TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  conflict_detected BOOLEAN NOT NULL DEFAULT false,
  conflict_resolution TEXT
);
CREATE INDEX IF NOT EXISTS idx_sync_device ON sync_queue(device_id, server_received_at DESC);

-- ----------------------------------------------------------------------------
-- 16. DEVICES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT UNIQUE NOT NULL,
  device_name TEXT NOT NULL,
  helpdesk_id UUID REFERENCES helpdesks(id),
  assigned_user_id UUID,
  is_online BOOLEAN NOT NULL DEFAULT true,
  pending_queue_count INTEGER NOT NULL DEFAULT 0,
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 17. AUDIT LOGS (Sensitive access & suspicious activity flagging)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_role user_role,
  actor_name TEXT,
  action TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id UUID,
  pilgrim_id UUID,
  family_id UUID,
  sensitive_access BOOLEAN NOT NULL DEFAULT false,
  denied BOOLEAN NOT NULL DEFAULT false,
  suspicious_flag BOOLEAN NOT NULL DEFAULT false,
  reason TEXT,
  device_id TEXT DEFAULT 'web',
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_pilgrim ON audit_logs(pilgrim_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor_denied ON audit_logs(actor_id, denied, created_at DESC);

-- ----------------------------------------------------------------------------
-- 18. ANNOUNCEMENTS (Strictly anonymized public screen/PA messages)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  helpdesk_id UUID REFERENCES helpdesks(id),
  case_code TEXT,
  text_en TEXT NOT NULL,
  text_te TEXT NOT NULL,
  text_hi TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '6 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 19. NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  recipient_user_id UUID,
  recipient_family_id UUID REFERENCES families(id) ON DELETE CASCADE,
  helpdesk_id UUID REFERENCES helpdesks(id),
  channel TEXT NOT NULL DEFAULT 'in_app', -- in_app | sms_sim | masked_call_sim
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'te',
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 20. OTP CHALLENGES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pilgrim_id UUID REFERENCES pilgrims(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE CASCADE,
  missing_report_id UUID REFERENCES missing_reports(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL DEFAULT 'handover', -- handover | unlock_details
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '15 minutes'),
  verified_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 21. LOST ITEMS (P2 Module)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lost_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  helpdesk_id UUID REFERENCES helpdesks(id),
  item_category TEXT NOT NULL,
  description TEXT NOT NULL,
  color TEXT,
  found_label TEXT,
  status lost_item_status NOT NULL DEFAULT 'unclaimed',
  reported_by UUID,
  claimed_by_name TEXT,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- HELPER FUNCTIONS & TRIGGERS
-- ============================================================================
CREATE OR REPLACE FUNCTION current_user_role()
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (SELECT role FROM volunteers WHERE user_id = auth.uid() LIMIT 1),
    'pilgrim'::user_role
  );
$$;

CREATE OR REPLACE FUNCTION is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT current_user_role()::text IN ('volunteer', 'helpdesk', 'police', 'admin');
$$;

CREATE OR REPLACE FUNCTION is_senior_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT current_user_role()::text IN ('helpdesk', 'police', 'admin');
$$;

-- Flag repeated denied lookups automatically in audit_logs
CREATE OR REPLACE FUNCTION check_suspicious_access()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  recent_denials INTEGER;
BEGIN
  IF NEW.denied = true AND NEW.actor_id IS NOT NULL THEN
    SELECT COUNT(*) INTO recent_denials
    FROM audit_logs
    WHERE actor_id = NEW.actor_id
      AND denied = true
      AND created_at > now() - INTERVAL '10 minutes';
    IF recent_denials >= 2 THEN
      NEW.suspicious_flag := true;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_suspicious ON audit_logs;
CREATE TRIGGER trg_audit_suspicious
BEFORE INSERT ON audit_logs
FOR EACH ROW EXECUTE FUNCTION check_suspicious_access();

-- Auto-expiry anonymization job (run via pg_cron or Edge Function)
CREATE OR REPLACE FUNCTION anonymize_expired_pilgrims()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  affected INTEGER;
BEGIN
  UPDATE pilgrims
  SET
    full_name = 'ANONYMIZED-' || substring(id::text, 1, 8),
    guardian_phone = NULL,
    emergency_contact = NULL,
    photo_url = NULL,
    medical_flags = NULL,
    special_assistance = NULL,
    anonymized_at = now()
  WHERE auto_expiry_at <= now()
    AND anonymized_at IS NULL;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE helpdesks ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_poles ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE families ENABLE ROW LEVEL SECURITY;
ALTER TABLE pilgrims ENABLE ROW LEVEL SECURITY;
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE wristbands ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE missing_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE found_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE potential_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE reunifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE lost_items ENABLE ROW LEVEL SECURITY;

-- Public read-only tables (zero PII)
DROP POLICY IF EXISTS events_public_read ON events;
CREATE POLICY events_public_read ON events FOR SELECT USING (true);
DROP POLICY IF EXISTS events_admin_write ON events;
CREATE POLICY events_admin_write ON events FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS helpdesks_public_read ON helpdesks;
CREATE POLICY helpdesks_public_read ON helpdesks FOR SELECT USING (true);
DROP POLICY IF EXISTS helpdesks_staff_update ON helpdesks;
CREATE POLICY helpdesks_staff_update ON helpdesks FOR UPDATE USING (is_senior_staff());
DROP POLICY IF EXISTS helpdesks_admin_all ON helpdesks;
CREATE POLICY helpdesks_admin_all ON helpdesks FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS poles_public_read ON location_poles;
CREATE POLICY poles_public_read ON location_poles FOR SELECT USING (true);
DROP POLICY IF EXISTS poles_admin_all ON location_poles;
CREATE POLICY poles_admin_all ON location_poles FOR ALL USING (current_user_role()::text = 'admin');

-- Announcements: public read (strictly anonymized content), senior staff write
DROP POLICY IF EXISTS announcements_public_read ON announcements;
CREATE POLICY announcements_public_read ON announcements FOR SELECT USING (is_active = true);
DROP POLICY IF EXISTS announcements_staff_write ON announcements;
CREATE POLICY announcements_staff_write ON announcements FOR INSERT WITH CHECK (is_senior_staff());
DROP POLICY IF EXISTS announcements_staff_update ON announcements;
CREATE POLICY announcements_staff_update ON announcements FOR UPDATE USING (is_senior_staff());

-- Volunteers: staff can view roster; admin manages roles
DROP POLICY IF EXISTS volunteers_self_or_staff ON volunteers;
CREATE POLICY volunteers_self_or_staff ON volunteers FOR SELECT USING (user_id = auth.uid() OR is_staff());
DROP POLICY IF EXISTS volunteers_admin_all ON volunteers;
CREATE POLICY volunteers_admin_all ON volunteers FOR ALL USING (current_user_role()::text = 'admin');

-- Families: guardian owns their family; senior staff/police can view; volunteers blocked from raw family phone
DROP POLICY IF EXISTS families_owner_or_senior ON families;
CREATE POLICY families_owner_or_senior ON families FOR SELECT USING (
  owner_user_id = auth.uid() OR current_user_role()::text IN ('helpdesk', 'police', 'admin')
);
DROP POLICY IF EXISTS families_insert ON families;
CREATE POLICY families_insert ON families FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL
);
DROP POLICY IF EXISTS families_update ON families;
CREATE POLICY families_update ON families FOR UPDATE USING (
  owner_user_id = auth.uid() OR is_senior_staff()
);

-- Pilgrims: children & personal records NEVER publicly searchable.
-- Guardians see their own; staff see case-relevant access (UI + Edge Functions enforce masked phone).
DROP POLICY IF EXISTS pilgrims_select ON pilgrims;
CREATE POLICY pilgrims_select ON pilgrims FOR SELECT USING (
  owner_user_id = auth.uid() OR is_staff()
);
DROP POLICY IF EXISTS pilgrims_insert ON pilgrims;
CREATE POLICY pilgrims_insert ON pilgrims FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS pilgrims_update ON pilgrims;
CREATE POLICY pilgrims_update ON pilgrims FOR UPDATE USING (
  owner_user_id = auth.uid() OR is_senior_staff()
);

DROP POLICY IF EXISTS family_members_select ON family_members;
CREATE POLICY family_members_select ON family_members FOR SELECT USING (
  EXISTS (SELECT 1 FROM families f WHERE f.id = family_id AND (f.owner_user_id = auth.uid() OR is_staff()))
);
DROP POLICY IF EXISTS family_members_insert ON family_members;
CREATE POLICY family_members_insert ON family_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Wristbands: opaque tokens readable by owner or staff
DROP POLICY IF EXISTS wristbands_select ON wristbands;
CREATE POLICY wristbands_select ON wristbands FOR SELECT USING (
  is_staff() OR EXISTS (SELECT 1 FROM pilgrims p WHERE p.id = pilgrim_id AND p.owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS wristbands_insert ON wristbands;
CREATE POLICY wristbands_insert ON wristbands FOR INSERT WITH CHECK (is_staff() OR auth.uid() IS NOT NULL);

-- Consents
DROP POLICY IF EXISTS consents_select ON consents;
CREATE POLICY consents_select ON consents FOR SELECT USING (
  consented_by_user_id = auth.uid() OR is_senior_staff()
);
DROP POLICY IF EXISTS consents_insert ON consents;
CREATE POLICY consents_insert ON consents FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Missing Reports: guardians see their own family's reports; all staff see across help points
DROP POLICY IF EXISTS missing_select ON missing_reports;
CREATE POLICY missing_select ON missing_reports FOR SELECT USING (
  is_staff()
  OR reported_by_user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM families f WHERE f.id = family_id AND f.owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS missing_insert ON missing_reports;
CREATE POLICY missing_insert ON missing_reports FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS missing_update ON missing_reports;
CREATE POLICY missing_update ON missing_reports FOR UPDATE USING (is_staff());
-- Case cancellation / deletion restricted: only police/admin, never volunteers
DROP POLICY IF EXISTS missing_delete_restricted ON missing_reports;
CREATE POLICY missing_delete_restricted ON missing_reports FOR DELETE USING (
  current_user_role()::text IN ('police', 'admin')
);

-- Found Reports: staff read/write; guardians cannot browse random found children
DROP POLICY IF EXISTS found_select ON found_reports;
CREATE POLICY found_select ON found_reports FOR SELECT USING (is_staff());
DROP POLICY IF EXISTS found_insert ON found_reports;
CREATE POLICY found_insert ON found_reports FOR INSERT WITH CHECK (is_staff());
DROP POLICY IF EXISTS found_update ON found_reports;
CREATE POLICY found_update ON found_reports FOR UPDATE USING (is_staff());
DROP POLICY IF EXISTS found_delete_restricted ON found_reports;
CREATE POLICY found_delete_restricted ON found_reports FOR DELETE USING (
  current_user_role()::text IN ('police', 'admin')
);

-- Potential Matches: staff only (human verification required)
DROP POLICY IF EXISTS matches_staff_select ON potential_matches;
CREATE POLICY matches_staff_select ON potential_matches FOR SELECT USING (is_staff());
DROP POLICY IF EXISTS matches_staff_insert ON potential_matches;
CREATE POLICY matches_staff_insert ON potential_matches FOR INSERT WITH CHECK (is_staff());
DROP POLICY IF EXISTS matches_senior_update ON potential_matches;
CREATE POLICY matches_senior_update ON potential_matches FOR UPDATE USING (is_senior_staff());

-- Reunifications: staff + family owner read; senior staff execute
DROP POLICY IF EXISTS reunifications_select ON reunifications;
CREATE POLICY reunifications_select ON reunifications FOR SELECT USING (
  is_staff() OR EXISTS (SELECT 1 FROM families f WHERE f.id = family_id AND f.owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS reunifications_staff_write ON reunifications;
CREATE POLICY reunifications_staff_write ON reunifications FOR INSERT WITH CHECK (is_staff());
DROP POLICY IF EXISTS reunifications_senior_update ON reunifications;
CREATE POLICY reunifications_senior_update ON reunifications FOR UPDATE USING (is_senior_staff());

-- Case Updates (Timeline)
DROP POLICY IF EXISTS case_updates_select ON case_updates;
CREATE POLICY case_updates_select ON case_updates FOR SELECT USING (
  is_staff() OR EXISTS (
    SELECT 1 FROM missing_reports m
    JOIN families f ON f.id = m.family_id
    WHERE m.id = missing_report_id AND f.owner_user_id = auth.uid()
  )
);
DROP POLICY IF EXISTS case_updates_insert ON case_updates;
CREATE POLICY case_updates_insert ON case_updates FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Sync Queue & Devices: staff only
DROP POLICY IF EXISTS sync_queue_staff ON sync_queue;
CREATE POLICY sync_queue_staff ON sync_queue FOR ALL USING (is_staff());
DROP POLICY IF EXISTS devices_staff ON devices;
CREATE POLICY devices_staff ON devices FOR ALL USING (is_staff());

-- Audit Logs: guardians can see logs for their own pilgrim/family; police/admin see all; immutable (no update/delete)
DROP POLICY IF EXISTS audit_select ON audit_logs;
CREATE POLICY audit_select ON audit_logs FOR SELECT USING (
  current_user_role()::text IN ('police', 'admin')
  OR EXISTS (SELECT 1 FROM families f WHERE f.id = family_id AND f.owner_user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM pilgrims p WHERE p.id = pilgrim_id AND p.owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS audit_insert ON audit_logs;
CREATE POLICY audit_insert ON audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Notifications
DROP POLICY IF EXISTS notifications_select ON notifications;
CREATE POLICY notifications_select ON notifications FOR SELECT USING (
  recipient_user_id = auth.uid()
  OR is_staff()
  OR EXISTS (SELECT 1 FROM families f WHERE f.id = recipient_family_id AND f.owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS notifications_insert ON notifications;
CREATE POLICY notifications_insert ON notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- OTP Challenges: never directly readable by volunteers; handled via Edge Function or senior staff
DROP POLICY IF EXISTS otp_senior_only ON otp_challenges;
CREATE POLICY otp_senior_only ON otp_challenges FOR ALL USING (is_senior_staff());

-- Lost Items: staff & authenticated users
DROP POLICY IF EXISTS lost_items_read ON lost_items;
CREATE POLICY lost_items_read ON lost_items FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS lost_items_staff_write ON lost_items;
CREATE POLICY lost_items_staff_write ON lost_items FOR ALL USING (is_staff());
