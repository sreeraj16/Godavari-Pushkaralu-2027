-- ============================================================================
-- SANGAM ADD-ON PACK: 4 FEATURES
-- Migration 0004: Family QR V2, Automated Follow-up & QR Verification,
-- GPS Crowd H3 Aggregation & Privacy, Multilingual Review Workflow
-- Reuses: events, families, pilgrims, family_members, wristbands,
--         missing_reports, reunifications, audit_logs, notifications,
--         monitoring_zones, crowd_events, alerts, alert_deliveries
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- ----------------------------------------------------------------------------
-- FEATURE 1: UNIFIED FAMILY QR, EXPIRY, REVOCATION & SCAN AUDIT LOG
-- ----------------------------------------------------------------------------
ALTER TABLE wristbands
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT '2027-08-05T23:59:59Z',
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revoked_reason TEXT,
  ADD COLUMN IF NOT EXISTS revoked_by UUID;

CREATE TABLE IF NOT EXISTS family_qr_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  family_id UUID NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  signature TEXT NOT NULL,
  short_code TEXT UNIQUE NOT NULL,
  status wristband_status NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT '2027-08-05T23:59:59Z',
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  revoked_by UUID,
  issued_by UUID,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_family_qr_family ON family_qr_tokens(family_id, status);
CREATE INDEX IF NOT EXISTS idx_family_qr_token ON family_qr_tokens(token);
CREATE INDEX IF NOT EXISTS idx_family_qr_code ON family_qr_tokens(short_code);

CREATE TABLE IF NOT EXISTS qr_scan_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id TEXT NOT NULL,
  token_kind TEXT NOT NULL CHECK (token_kind IN ('family', 'member')),
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  pilgrim_id UUID REFERENCES pilgrims(id) ON DELETE SET NULL,
  scanned_by UUID,
  scanner_name TEXT NOT NULL DEFAULT 'Staff',
  scanner_role TEXT NOT NULL DEFAULT 'volunteer',
  device_id TEXT NOT NULL DEFAULT 'web',
  scan_lat DOUBLE PRECISION,
  scan_lng DOUBLE PRECISION,
  location_label TEXT,
  result TEXT NOT NULL CHECK (result IN ('valid', 'revoked', 'expired', 'invalid', 'rate_limited', 'denied')),
  reason TEXT,
  ts TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_qr_scan_family_ts ON qr_scan_history(family_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_qr_scan_actor_ts ON qr_scan_history(scanned_by, result, ts DESC);

-- ----------------------------------------------------------------------------
-- FEATURE 2: FOLLOW-UP SCHEDULING & QR-BASED REUNIFICATION VERIFICATION
-- Reuses missing_reports.status (case_status enum):
--   OPEN = 'missing' | 'found' | 'matched'
--   PENDING_VERIFICATION = 'verifying'
--   RESOLVED = 'reunited' | 'closed'
-- ----------------------------------------------------------------------------
ALTER TABLE missing_reports
  ADD COLUMN IF NOT EXISTS reporter_phone_hash TEXT,
  ADD COLUMN IF NOT EXISTS followup_status TEXT DEFAULT 'scheduled',
  ADD COLUMN IF NOT EXISTS last_followup_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_method TEXT,
  ADD COLUMN IF NOT EXISTS device_location_consent_a BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS device_location_consent_b BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS device_location_a JSONB,
  ADD COLUMN IF NOT EXISTS device_location_b JSONB;

ALTER TABLE families
  ADD COLUMN IF NOT EXISTS location_sharing_consented BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS location_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS location_consent_withdrawn_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS followup_schedule (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES missing_reports(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  due_at TIMESTAMPTZ NOT NULL,
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  max_attempts INTEGER NOT NULL DEFAULT 4,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'answered', 'unanswered', 'cancelled')),
  response_answer TEXT CHECK (response_answer IN ('yes', 'no')),
  response_token_hash TEXT UNIQUE,
  response_token_expires_at TIMESTAMPTZ,
  response_used_at TIMESTAMPTZ,
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'whatsapp_sim', 'sms_sim')),
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed')),
  delivery_attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  preferred_language TEXT NOT NULL DEFAULT 'te',
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  sent_at TIMESTAMPTZ,
  answered_at TIMESTAMPTZ,
  escalated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(case_id, attempt)
);
CREATE INDEX IF NOT EXISTS idx_followup_due ON followup_schedule(status, due_at);
CREATE INDEX IF NOT EXISTS idx_followup_case ON followup_schedule(case_id, attempt DESC);

CREATE TABLE IF NOT EXISTS case_qr_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES missing_reports(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  member_a_token_id TEXT,
  member_b_token_id TEXT,
  family_qr_token_id TEXT,
  scanned_by UUID,
  scanner_name TEXT NOT NULL,
  scan_lat_a DOUBLE PRECISION,
  scan_lng_a DOUBLE PRECISION,
  scan_lat_b DOUBLE PRECISION,
  scan_lng_b DOUBLE PRECISION,
  scan_distance_m DOUBLE PRECISION,
  device_lat_a DOUBLE PRECISION,
  device_lng_a DOUBLE PRECISION,
  device_ts_a TIMESTAMPTZ,
  device_lat_b DOUBLE PRECISION,
  device_lng_b DOUBLE PRECISION,
  device_ts_b TIMESTAMPTZ,
  device_distance_m DOUBLE PRECISION,
  proximity_status TEXT NOT NULL DEFAULT 'INSUFFICIENT_DATA'
    CHECK (proximity_status IN ('POSSIBLY_TOGETHER_VERIFY', 'NOT_YET_VERIFIED', 'INSUFFICIENT_DATA')),
  proximity_source TEXT NOT NULL DEFAULT 'none'
    CHECK (proximity_source IN ('scan_location', 'device_location', 'none')),
  threshold_m INTEGER NOT NULL DEFAULT 100,
  freshness_window_s INTEGER NOT NULL DEFAULT 300,
  staff_confirmed BOOLEAN NOT NULL DEFAULT false,
  confirmed_by UUID,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_qr_verif_case ON case_qr_verifications(case_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- FEATURE 3: CONSENTED GPS CROWD OBSERVATIONS (NO PII) & H3 AGGREGATES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS location_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL, -- rotating anonymous session id; ZERO phone/name/family link
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geom geography(Point, 4326),
  accuracy_m DOUBLE PRECISION NOT NULL,
  h3_index TEXT NOT NULL,
  zone_id UUID REFERENCES monitoring_zones(id) ON DELETE SET NULL,
  consent_verified BOOLEAN NOT NULL DEFAULT true,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '24 hours'),
  is_demo BOOLEAN NOT NULL DEFAULT false
);

CREATE OR REPLACE FUNCTION set_location_obs_geom()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.geom := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326)::geography;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_location_obs_geom ON location_observations;
CREATE TRIGGER trg_location_obs_geom
BEFORE INSERT OR UPDATE ON location_observations
FOR EACH ROW EXECUTE FUNCTION set_location_obs_geom();
CREATE INDEX IF NOT EXISTS idx_loc_obs_geom ON location_observations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_loc_obs_time ON location_observations(observed_at DESC, h3_index);
CREATE INDEX IF NOT EXISTS idx_loc_obs_expires ON location_observations(expires_at);

CREATE TABLE IF NOT EXISTS crowd_cells (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  h3_index TEXT NOT NULL,
  resolution INTEGER NOT NULL DEFAULT 9,
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  boundary JSONB NOT NULL,
  zone_id UUID REFERENCES monitoring_zones(id) ON DELETE SET NULL,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  device_count INTEGER, -- NULL whenever suppressed = true (< K devices)
  ema_density DOUBLE PRECISION, -- NULL whenever suppressed = true
  suppressed BOOLEAN NOT NULL DEFAULT true,
  k_threshold INTEGER NOT NULL DEFAULT 5,
  concentration_level TEXT NOT NULL DEFAULT 'suppressed'
    CHECK (concentration_level IN ('low', 'moderate', 'high', 'critical', 'suppressed', 'insufficient_data')),
  trend TEXT NOT NULL DEFAULT 'steady' CHECK (trend IN ('rising', 'steady', 'falling', 'insufficient_data')),
  confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high', 'medium', 'low', 'insufficient')),
  freshness_seconds INTEGER NOT NULL DEFAULT 0,
  source_label TEXT NOT NULL DEFAULT 'live' CHECK (source_label IN ('live', 'simulated', 'historical')),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(h3_index, window_end)
);
CREATE INDEX IF NOT EXISTS idx_crowd_cells_window ON crowd_cells(window_end DESC, suppressed);
CREATE INDEX IF NOT EXISTS idx_crowd_cells_zone ON crowd_cells(zone_id, window_end DESC);

CREATE TABLE IF NOT EXISTS crowd_zone_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES monitoring_zones(id) ON DELETE CASCADE,
  window_end TIMESTAMPTZ NOT NULL,
  cctv_estimate INTEGER,
  cctv_source TEXT NOT NULL DEFAULT 'unavailable' CHECK (cctv_source IN ('live', 'simulated', 'unavailable')),
  cctv_ts TIMESTAMPTZ,
  gps_device_count INTEGER,
  gps_suppressed BOOLEAN NOT NULL DEFAULT false,
  gps_ts TIMESTAMPTZ,
  registration_count INTEGER NOT NULL DEFAULT 0,
  adoption_ratio DOUBLE PRECISION,
  fused_estimate INTEGER,
  fused_confidence TEXT NOT NULL DEFAULT 'not_fused_stale_or_missing',
  fused_freshness TEXT NOT NULL DEFAULT 'stale',
  adjacent_flows JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(zone_id, window_end)
);
CREATE INDEX IF NOT EXISTS idx_crowd_zone_stats_ts ON crowd_zone_stats(zone_id, window_end DESC);

-- Retention purge function for raw location observations (never keeps raw points past retention)
CREATE OR REPLACE FUNCTION purge_expired_location_observations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM location_observations WHERE expires_at <= now();
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- FEATURE 4: MULTILINGUAL TRANSLATION REVIEW WORKFLOW
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS i18n_translation_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace TEXT NOT NULL,
  key TEXT NOT NULL,
  lang TEXT NOT NULL,
  text_value TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'needs_review' CHECK (status IN ('needs_review', 'reviewed')),
  reviewer_name TEXT,
  reviewed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(namespace, key, lang)
);

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE family_qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_scan_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE followup_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_qr_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE crowd_cells ENABLE ROW LEVEL SECURITY;
ALTER TABLE crowd_zone_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE i18n_translation_reviews ENABLE ROW LEVEL SECURITY;

-- Family QR tokens: family owner or staff can read; senior staff / Edge Functions write
DROP POLICY IF EXISTS family_qr_read ON family_qr_tokens;
CREATE POLICY family_qr_read ON family_qr_tokens FOR SELECT USING (
  is_staff() OR family_id IN (SELECT id FROM families WHERE owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS family_qr_staff_write ON family_qr_tokens;
CREATE POLICY family_qr_staff_write ON family_qr_tokens FOR ALL USING (is_senior_staff());

-- Scan history: visible to family head (access log) and staff
DROP POLICY IF EXISTS qr_scan_history_read ON qr_scan_history;
CREATE POLICY qr_scan_history_read ON qr_scan_history FOR SELECT USING (
  is_staff() OR family_id IN (SELECT id FROM families WHERE owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS qr_scan_history_insert ON qr_scan_history;
CREATE POLICY qr_scan_history_insert ON qr_scan_history FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Follow-up schedule: staff + owning family can view; staff/Edge Functions write
DROP POLICY IF EXISTS followup_read ON followup_schedule;
CREATE POLICY followup_read ON followup_schedule FOR SELECT USING (
  is_staff() OR family_id IN (SELECT id FROM families WHERE owner_user_id = auth.uid())
);
DROP POLICY IF EXISTS followup_staff_write ON followup_schedule;
CREATE POLICY followup_staff_write ON followup_schedule FOR ALL USING (is_staff());

-- Case QR verifications: staff only
DROP POLICY IF EXISTS case_qr_verif_staff ON case_qr_verifications;
CREATE POLICY case_qr_verif_staff ON case_qr_verifications FOR ALL USING (is_staff());

-- Raw location observations: STRICT PRIVACY — NEVER readable by public, pilgrims, or even admins directly!
-- Only Edge Functions using service_role bypass RLS to run H3 aggregation and retention purge.
DROP POLICY IF EXISTS loc_obs_no_direct_read ON location_observations;
CREATE POLICY loc_obs_no_direct_read ON location_observations FOR SELECT USING (false);
DROP POLICY IF EXISTS loc_obs_consented_insert ON location_observations;
CREATE POLICY loc_obs_consented_insert ON location_observations FOR INSERT WITH CHECK (consent_verified = true);

-- Aggregated crowd cells & zone stats: staff / control room can read; admins/Edge Functions write
DROP POLICY IF EXISTS crowd_cells_staff_read ON crowd_cells;
CREATE POLICY crowd_cells_staff_read ON crowd_cells FOR SELECT USING (is_control_staff() OR is_staff());
DROP POLICY IF EXISTS crowd_cells_admin_write ON crowd_cells;
CREATE POLICY crowd_cells_admin_write ON crowd_cells FOR ALL USING (is_event_admin());

DROP POLICY IF EXISTS crowd_zone_stats_read ON crowd_zone_stats;
CREATE POLICY crowd_zone_stats_read ON crowd_zone_stats FOR SELECT USING (is_control_staff() OR is_staff());
DROP POLICY IF EXISTS crowd_zone_stats_write ON crowd_zone_stats;
CREATE POLICY crowd_zone_stats_write ON crowd_zone_stats FOR ALL USING (is_event_admin());

-- Translation reviews: public read, admin/event_admin write
DROP POLICY IF EXISTS i18n_reviews_read ON i18n_translation_reviews;
CREATE POLICY i18n_reviews_read ON i18n_translation_reviews FOR SELECT USING (true);
DROP POLICY IF EXISTS i18n_reviews_admin_write ON i18n_translation_reviews;
CREATE POLICY i18n_reviews_admin_write ON i18n_translation_reviews FOR ALL USING (is_event_admin());

-- Audit triggers on sensitive addon tables
DROP TRIGGER IF EXISTS trg_audit_family_qr ON family_qr_tokens;
CREATE TRIGGER trg_audit_family_qr AFTER INSERT OR UPDATE ON family_qr_tokens FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

DROP TRIGGER IF EXISTS trg_audit_case_verif ON case_qr_verifications;
CREATE TRIGGER trg_audit_case_verif AFTER INSERT OR UPDATE ON case_qr_verifications FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

DROP TRIGGER IF EXISTS trg_audit_followups ON followup_schedule;
CREATE TRIGGER trg_audit_followups AFTER UPDATE ON followup_schedule FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();
