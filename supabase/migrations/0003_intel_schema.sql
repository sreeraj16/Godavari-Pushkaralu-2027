-- ============================================================================
-- SANGAM EVENT INTELLIGENCE EXTENSION
-- Migration 0003: PostGIS, Extended Roles, Crowd/Incident/Ambulance/Traffic/Alert
-- Outbox & Benchmark Tables + RLS + Audit Triggers
-- Reuses existing: events, helpdesks, location_poles, volunteers, devices,
--                  audit_logs, missing_reports, pilgrim_facilities (medical)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "postgis";

-- Extend existing user_role enum without destructive changes
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'medical_team';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'traffic_officer';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'control_room';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'event_admin';

-- Helper functions for extended roles (cast ::text so safe in same transaction as ALTER TYPE ADD VALUE)
CREATE OR REPLACE FUNCTION is_control_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT current_user_role()::text IN (
    'helpdesk', 'police', 'admin', 'control_room', 'event_admin', 'medical_team', 'traffic_officer'
  );
$$;

CREATE OR REPLACE FUNCTION is_event_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT current_user_role()::text IN ('admin', 'event_admin');
$$;

-- ----------------------------------------------------------------------------
-- 1. MONITORING ZONES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS monitoring_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  ghat_ref TEXT NOT NULL,
  name TEXT NOT NULL,
  polygon geometry(Polygon, 4326) NOT NULL,
  capacity_estimate INTEGER NOT NULL DEFAULT 1000,
  calibration JSONB, -- null means uncalibrated (relative density only)
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_zones_geom ON monitoring_zones USING GIST (polygon);
CREATE INDEX IF NOT EXISTS idx_zones_event ON monitoring_zones(event_id);

-- ----------------------------------------------------------------------------
-- 2. EXTEND EXISTING DEVICES TABLE (cameras, edge_agents, gps_trackers)
-- ----------------------------------------------------------------------------
ALTER TABLE devices ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'helpdesk_tablet'
  CHECK (type IN ('helpdesk_tablet', 'camera', 'edge_agent', 'gps_tracker'));
ALTER TABLE devices ADD COLUMN IF NOT EXISTS zone_id UUID REFERENCES monitoring_zones(id) ON DELETE SET NULL;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'online'
  CHECK (status IN ('online', 'offline', 'degraded'));
ALTER TABLE devices ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE devices ADD COLUMN IF NOT EXISTS public_key TEXT;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS queue_depth INTEGER NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS model_status TEXT;

-- ----------------------------------------------------------------------------
-- 3. CROWD EVENTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crowd_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID NOT NULL REFERENCES monitoring_zones(id) ON DELETE CASCADE,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  people_count INTEGER NOT NULL DEFAULT 0,
  density_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  density_unit TEXT NOT NULL DEFAULT 'relative' CHECK (density_unit IN ('relative', 'per_sqm')),
  risk_level TEXT NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low', 'moderate', 'high', 'critical')),
  flow_direction TEXT DEFAULT 'stationary',
  flow_magnitude DOUBLE PRECISION NOT NULL DEFAULT 0,
  model_ref TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live', 'simulated', 'video_file')),
  correlation_id TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crowd_zone_ts ON crowd_events(zone_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_crowd_risk ON crowd_events(risk_level, ts DESC);

-- ----------------------------------------------------------------------------
-- 4. INCIDENTS, ASSIGNMENTS & UPDATES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'crowd_surge', 'medical', 'fire_hazard', 'missing_person_link',
    'traffic_blockage', 'water_rescue', 'sanitation_infrastructure', 'security'
  )),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  priority_score NUMERIC(6,2) NOT NULL DEFAULT 50.0,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN (
    'new', 'acknowledged', 'assigned', 'en_route', 'on_scene', 'resolved', 'escalated'
  )),
  location geography(Point, 4326) NOT NULL,
  location_label TEXT NOT NULL DEFAULT 'Pushkar Ghat',
  zone_id UUID REFERENCES monitoring_zones(id) ON DELETE SET NULL,
  reporter_ref TEXT,
  source TEXT NOT NULL CHECK (source IN ('human', 'crowd_engine', 'traffic_engine', 'assistant', 'sensor')),
  data_source_kind TEXT NOT NULL DEFAULT 'live' CHECK (data_source_kind IN ('live', 'simulated', 'historical')),
  auto_detected BOOLEAN NOT NULL DEFAULT false,
  human_confirmed BOOLEAN NOT NULL DEFAULT true,
  description TEXT NOT NULL,
  evidence_url TEXT,
  linked_case_ref UUID REFERENCES missing_reports(id) ON DELETE SET NULL,
  linked_escalation_id UUID REFERENCES assistant_escalations(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_incidents_geom ON incidents USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_incidents_status_prio ON incidents(status, priority_score DESC);

CREATE TABLE IF NOT EXISTS incident_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  assignee_type TEXT NOT NULL CHECK (assignee_type IN ('volunteer', 'helpdesk', 'ambulance', 'police')),
  assignee_id TEXT NOT NULL,
  assignee_name TEXT,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN (
    'pending_approval', 'assigned', 'acknowledged', 'en_route', 'on_scene', 'resolved'
  )),
  approved_by UUID REFERENCES auth.users(id),
  reasoning TEXT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ack_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_inc_assign_inc ON incident_assignments(incident_id);

CREATE TABLE IF NOT EXISTS incident_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  note TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inc_updates_inc ON incident_updates(incident_id, ts DESC);

-- ----------------------------------------------------------------------------
-- 5. AMBULANCES (Reusing pilgrim_facilities type='medical' via view)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ambulances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  callsign TEXT UNIQUE NOT NULL,
  capability TEXT NOT NULL DEFAULT 'basic' CHECK (capability IN ('basic', 'advanced')),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'dispatched', 'busy', 'offline')),
  location geography(Point, 4326) NOT NULL,
  last_gps_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL DEFAULT 'simulated' CHECK (source IN ('live', 'simulated')),
  assigned_incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_ambulances_geom ON ambulances USING GIST (location);

CREATE OR REPLACE VIEW medical_facilities AS
SELECT
  pf.id,
  pf.name_i18n->>'en' AS name,
  ST_SetSRID(ST_MakePoint(pf.lng, pf.lat), 4326)::geography AS location,
  pf.services AS capabilities,
  COALESCE((pf.accessibility->>'capacity')::INTEGER, 20) AS capacity,
  COALESCE(fos.status, 'open') AS status
FROM pilgrim_facilities pf
LEFT JOIN facility_operating_status fos ON fos.facility_id = pf.id
WHERE pf.type = 'medical';

-- ----------------------------------------------------------------------------
-- 6. ROADS & TRAFFIC EVENTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  geometry geometry(LineString, 4326) NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'congested', 'blocked', 'diversion')),
  status_source TEXT NOT NULL DEFAULT 'simulated' CHECK (status_source IN ('live', 'simulated', 'historical')),
  verified_by UUID REFERENCES auth.users(id),
  evidence_note TEXT,
  diversion_suggestion TEXT,
  diversion_approved BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_roads_geom ON roads USING GIST (geometry);

CREATE TABLE IF NOT EXISTS traffic_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  road_id UUID NOT NULL REFERENCES roads(id) ON DELETE CASCADE,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  vehicle_count INTEGER NOT NULL DEFAULT 0,
  avg_speed_est DOUBLE PRECISION, -- NULL when uncalibrated
  speed_unit TEXT NOT NULL DEFAULT 'relative_flow_uncalibrated',
  congestion_level TEXT NOT NULL DEFAULT 'low' CHECK (congestion_level IN ('low', 'moderate', 'high', 'gridlock')),
  source TEXT NOT NULL CHECK (source IN ('live', 'simulated', 'video_file')),
  confirmed_by UUID REFERENCES auth.users(id),
  is_demo BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_traffic_road_ts ON traffic_events(road_id, ts DESC);

-- ----------------------------------------------------------------------------
-- 7. ALERTS & DELIVERIES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'high', 'critical')),
  title_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  body_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  target_geom geometry(Point, 4326),
  target_roles TEXT[] NOT NULL DEFAULT ARRAY['control_room', 'police'],
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'escalated', 'resolved')),
  dedupe_key TEXT,
  critical BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alerts_status_crit ON alerts(status, critical, created_at DESC);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('dashboard', 'push', 'sms_simulated')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'acknowledged', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alert_deliv_alert ON alert_deliveries(alert_id, status);

-- ----------------------------------------------------------------------------
-- 8. TRANSACTIONAL OUTBOX & DEAD-LETTER QUEUE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'delivered', 'dead_letter')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_event_outbox_pending ON event_outbox(status, next_retry_at);

CREATE TABLE IF NOT EXISTS event_dead_letter (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_id UUID REFERENCES event_outbox(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  idempotency_key TEXT NOT NULL,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  failed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 9. MODEL REGISTRY & BENCHMARK RUNS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS model_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  version TEXT NOT NULL,
  task TEXT NOT NULL CHECK (task IN ('crowd_detection', 'traffic_detection', 'incident_triage')),
  runtime TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unavailable' CHECK (status IN ('ready', 'unavailable', 'experimental')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(model_name, version)
);

CREATE TABLE IF NOT EXISTS benchmark_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  version TEXT NOT NULL,
  input_res TEXT NOT NULL,
  precision TEXT NOT NULL,
  hardware TEXT NOT NULL,
  latency_ms_p50 DOUBLE PRECISION NOT NULL,
  latency_ms_p95 DOUBLE PRECISION NOT NULL,
  throughput_fps DOUBLE PRECISION NOT NULL,
  ram_mb DOUBLE PRECISION NOT NULL,
  model_size_mb DOUBLE PRECISION,
  metrics JSONB NOT NULL DEFAULT '{"accuracy_status":"not evaluated"}'::jsonb,
  measured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  dataset_ref TEXT NOT NULL
);

-- ----------------------------------------------------------------------------
-- AUDIT TRIGGERS (Reuse audit_logs table)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit_intel_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO audit_logs (
    actor_id, actor_role, action, target_table, target_id, metadata
  ) VALUES (
    auth.uid(),
    current_user_role(),
    TG_OP || '_' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    jsonb_build_object('ts', now())
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_incidents ON incidents;
CREATE TRIGGER trg_audit_incidents AFTER INSERT OR UPDATE ON incidents FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

DROP TRIGGER IF EXISTS trg_audit_assignments ON incident_assignments;
CREATE TRIGGER trg_audit_assignments AFTER INSERT OR UPDATE ON incident_assignments FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

DROP TRIGGER IF EXISTS trg_audit_roads ON roads;
CREATE TRIGGER trg_audit_roads AFTER UPDATE ON roads FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

DROP TRIGGER IF EXISTS trg_audit_alerts ON alerts;
CREATE TRIGGER trg_audit_alerts AFTER INSERT OR UPDATE ON alerts FOR EACH ROW EXECUTE FUNCTION audit_intel_changes();

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE monitoring_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE crowd_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE ambulances ENABLE ROW LEVEL SECURITY;
ALTER TABLE roads ENABLE ROW LEVEL SECURITY;
ALTER TABLE traffic_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_dead_letter ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE benchmark_runs ENABLE ROW LEVEL SECURITY;

-- Public / Pilgrim read limited to non-sensitive public safety data (roads, zones, public active alerts)
DROP POLICY IF EXISTS zones_public_read ON monitoring_zones;
CREATE POLICY zones_public_read ON monitoring_zones FOR SELECT USING (true);
DROP POLICY IF EXISTS zones_admin_all ON monitoring_zones;
CREATE POLICY zones_admin_all ON monitoring_zones FOR ALL USING (is_event_admin());

DROP POLICY IF EXISTS roads_public_read ON roads;
CREATE POLICY roads_public_read ON roads FOR SELECT USING (true);
DROP POLICY IF EXISTS roads_traffic_update ON roads;
CREATE POLICY roads_traffic_update ON roads FOR ALL USING (
  current_user_role()::text IN ('traffic_officer', 'control_room', 'police', 'admin', 'event_admin')
);

DROP POLICY IF EXISTS crowd_staff_read ON crowd_events;
CREATE POLICY crowd_staff_read ON crowd_events FOR SELECT USING (is_staff());
DROP POLICY IF EXISTS crowd_admin_write ON crowd_events;
CREATE POLICY crowd_admin_write ON crowd_events FOR ALL USING (is_control_staff());

DROP POLICY IF EXISTS incidents_staff_read ON incidents;
CREATE POLICY incidents_staff_read ON incidents FOR SELECT USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
);
DROP POLICY IF EXISTS incidents_staff_insert ON incidents;
CREATE POLICY incidents_staff_insert ON incidents FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS incidents_control_update ON incidents;
CREATE POLICY incidents_control_update ON incidents FOR UPDATE USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
);

DROP POLICY IF EXISTS inc_assign_staff ON incident_assignments;
CREATE POLICY inc_assign_staff ON incident_assignments FOR ALL USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
);
DROP POLICY IF EXISTS inc_updates_staff ON incident_updates;
CREATE POLICY inc_updates_staff ON incident_updates FOR ALL USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
);

DROP POLICY IF EXISTS ambulances_staff_read ON ambulances;
CREATE POLICY ambulances_staff_read ON ambulances FOR SELECT USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'control_room', 'event_admin')
);
DROP POLICY IF EXISTS ambulances_medical_write ON ambulances;
CREATE POLICY ambulances_medical_write ON ambulances FOR ALL USING (
  current_user_role()::text IN ('medical_team', 'control_room', 'police', 'admin', 'event_admin')
);

DROP POLICY IF EXISTS traffic_events_read ON traffic_events;
CREATE POLICY traffic_events_read ON traffic_events FOR SELECT USING (true);
DROP POLICY IF EXISTS traffic_events_write ON traffic_events;
CREATE POLICY traffic_events_write ON traffic_events FOR ALL USING (
  current_user_role()::text IN ('traffic_officer', 'control_room', 'police', 'admin', 'event_admin')
);

DROP POLICY IF EXISTS alerts_read ON alerts;
CREATE POLICY alerts_read ON alerts FOR SELECT USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
  OR 'pilgrim' = ANY(target_roles)
);
DROP POLICY IF EXISTS alerts_write ON alerts;
CREATE POLICY alerts_write ON alerts FOR ALL USING (is_control_staff());

DROP POLICY IF EXISTS alert_deliv_staff ON alert_deliveries;
CREATE POLICY alert_deliv_staff ON alert_deliveries FOR ALL USING (
  is_staff() OR current_user_role()::text IN ('medical_team', 'traffic_officer', 'control_room', 'event_admin')
);

DROP POLICY IF EXISTS outbox_control ON event_outbox;
CREATE POLICY outbox_control ON event_outbox FOR ALL USING (is_control_staff());
DROP POLICY IF EXISTS dlq_admin ON event_dead_letter;
CREATE POLICY dlq_admin ON event_dead_letter FOR ALL USING (is_event_admin() OR current_user_role()::text = 'control_room');

DROP POLICY IF EXISTS model_reg_read ON model_registry;
CREATE POLICY model_reg_read ON model_registry FOR SELECT USING (is_control_staff() OR is_staff());
DROP POLICY IF EXISTS model_reg_admin ON model_registry;
CREATE POLICY model_reg_admin ON model_registry FOR ALL USING (is_event_admin());

DROP POLICY IF EXISTS bench_read ON benchmark_runs;
CREATE POLICY bench_read ON benchmark_runs FOR SELECT USING (is_control_staff() OR is_staff());
DROP POLICY IF EXISTS bench_admin ON benchmark_runs;
CREATE POLICY bench_admin ON benchmark_runs FOR ALL USING (is_event_admin());
