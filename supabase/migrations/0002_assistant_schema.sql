-- ============================================================================
-- SANGAM VOICE ASSISTANT: Multilingual Pilgrim Information Module
-- Migration 0002: pgvector, 10 assistant tables, indexes, RLS & audit triggers
-- Reuses existing: events, helpdesks, location_poles, volunteers, audit_logs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "vector";

-- ----------------------------------------------------------------------------
-- 1. SUPPORTED LANGUAGES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS supported_languages (
  code TEXT PRIMARY KEY, -- te, hi, or, ta, en, kn, bn
  native_name TEXT NOT NULL,
  english_name TEXT NOT NULL,
  tts_supported BOOLEAN NOT NULL DEFAULT true,
  stt_supported BOOLEAN NOT NULL DEFAULT true,
  enabled BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. OFFICIAL INFORMATION SOURCES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS official_information_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  org TEXT NOT NULL,
  url_or_reference TEXT,
  contact TEXT,
  verified_by UUID REFERENCES auth.users(id),
  verified_at TIMESTAMPTZ,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. KNOWLEDGE DOCUMENTS (Verified multilingual RAG store)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  title_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  body_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_id UUID REFERENCES official_information_sources(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified', 'expired')),
  verified_by UUID REFERENCES auth.users(id),
  verified_at TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  embedding vector(768),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_event_status ON knowledge_documents(event_id, status, valid_until);
CREATE INDEX IF NOT EXISTS idx_knowledge_topic ON knowledge_documents(topic);
-- IVFFlat / HNSW index on embedding for fast similarity search
CREATE INDEX IF NOT EXISTS idx_knowledge_embedding ON knowledge_documents USING hnsw (embedding vector_cosine_ops);

-- ----------------------------------------------------------------------------
-- 4. PILGRIM FACILITIES (Linked to existing helpdesks & location_poles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pilgrim_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'ghat', 'toilet', 'water', 'medical', 'help_point',
    'parking', 'transport', 'food', 'police', 'cloakroom'
  )),
  name_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  ghat_name TEXT,
  services JSONB NOT NULL DEFAULT '[]'::jsonb,
  accessibility JSONB NOT NULL DEFAULT '{}'::jsonb,
  linked_helpdesk_id UUID REFERENCES helpdesks(id) ON DELETE SET NULL,
  nearest_pole_id UUID REFERENCES location_poles(id) ON DELETE SET NULL,
  source_id UUID REFERENCES official_information_sources(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_facilities_event_type ON pilgrim_facilities(event_id, type);
CREATE INDEX IF NOT EXISTS idx_facilities_geo ON pilgrim_facilities(lat, lng);
CREATE INDEX IF NOT EXISTS idx_facilities_helpdesk ON pilgrim_facilities(linked_helpdesk_id);

-- ----------------------------------------------------------------------------
-- 5. FACILITY OPERATING STATUS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facility_operating_status (
  facility_id UUID PRIMARY KEY REFERENCES pilgrim_facilities(id) ON DELETE CASCADE,
  opens TEXT NOT NULL DEFAULT '04:00',
  closes TEXT NOT NULL DEFAULT '22:00',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'crowded')),
  valid_until TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 6. ASSISTANT CONVERSATIONS (Hashed user ref, zero PII)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assistant_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL CHECK (channel IN ('inapp', 'whatsapp', 'voice', 'simulator')),
  language TEXT NOT NULL DEFAULT 'en',
  user_ref_hash TEXT,
  location_ref TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'escalated', 'resolved', 'closed')),
  consent_given BOOLEAN NOT NULL DEFAULT false,
  auto_expiry_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days')
);

CREATE INDEX IF NOT EXISTS idx_asst_conv_last_active ON assistant_conversations(last_active DESC);
CREATE INDEX IF NOT EXISTS idx_asst_conv_channel ON assistant_conversations(channel, status);

-- ----------------------------------------------------------------------------
-- 7. ASSISTANT MESSAGES (Redacted content only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assistant_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'human')),
  modality TEXT NOT NULL DEFAULT 'text' CHECK (modality IN ('text', 'voice')),
  content_redacted TEXT NOT NULL,
  detected_language TEXT,
  intent TEXT,
  confidence NUMERIC(4,3),
  source_ids UUID[] DEFAULT ARRAY[]::UUID[],
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_asst_msg_conv_created ON assistant_messages(conversation_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 8. ASSISTANT ESCALATIONS (Human handover queue in Volunteer/Helpdesk portal)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assistant_escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN (
    'low_confidence', 'no_source', 'expired_info', 'user_requested',
    'emergency', 'missing_person', 'repeated_failure'
  )),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'critical')),
  language TEXT NOT NULL DEFAULT 'en',
  summary TEXT NOT NULL,
  location_ref TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'claimed', 'resolved')),
  claimed_by UUID REFERENCES volunteers(id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  draft_assistance_flag TEXT, -- e.g. 'assistant-originated, needs human verification'
  callback_requested BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_asst_esc_status ON assistant_escalations(status, priority, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. ASSISTANT FEEDBACK
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assistant_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES assistant_messages(id) ON DELETE CASCADE,
  helpful BOOLEAN NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 10. ASSISTANT UNANSWERED (Knowledge-gap loop)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assistant_unanswered (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_redacted TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'answered', 'ignored')),
  resolved_document_id UUID REFERENCES knowledge_documents(id) ON DELETE SET NULL,
  last_asked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_asst_unanswered_status ON assistant_unanswered(status, count DESC);

-- ----------------------------------------------------------------------------
-- VECTOR MATCH RPC FUNCTION (Verified & unexpired documents only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION match_knowledge_documents(
  query_embedding vector(768),
  match_count INTEGER DEFAULT 5,
  target_event_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  topic TEXT,
  title_i18n JSONB,
  body_i18n JSONB,
  source_id UUID,
  source_name TEXT,
  source_org TEXT,
  verified_at TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  is_demo BOOLEAN,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    kd.id,
    kd.topic,
    kd.title_i18n,
    kd.body_i18n,
    kd.source_id,
    ois.name AS source_name,
    ois.org AS source_org,
    kd.verified_at,
    kd.valid_until,
    kd.is_demo,
    1 - (kd.embedding <=> query_embedding) AS similarity
  FROM knowledge_documents kd
  LEFT JOIN official_information_sources ois ON ois.id = kd.source_id
  WHERE kd.status = 'verified'
    AND (kd.valid_until IS NULL OR kd.valid_until > now())
    AND (target_event_id IS NULL OR kd.event_id = target_event_id)
    AND kd.embedding IS NOT NULL
  ORDER BY kd.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- ----------------------------------------------------------------------------
-- AUDIT TRIGGERS (Reuse audit_logs table)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit_assistant_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role user_role;
BEGIN
  v_role := current_user_role();
  INSERT INTO audit_logs (
    actor_id,
    actor_role,
    action,
    target_table,
    target_id,
    metadata
  ) VALUES (
    auth.uid(),
    v_role,
    TG_OP || '_' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    jsonb_build_object(
      'status', CASE WHEN TG_TABLE_NAME = 'knowledge_documents' THEN NEW.status ELSE NEW.status END
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_knowledge_changes ON knowledge_documents;
CREATE TRIGGER trg_audit_knowledge_changes
AFTER INSERT OR UPDATE ON knowledge_documents
FOR EACH ROW EXECUTE FUNCTION audit_assistant_changes();

DROP TRIGGER IF EXISTS trg_audit_escalation_changes ON assistant_escalations;
CREATE TRIGGER trg_audit_escalation_changes
AFTER INSERT OR UPDATE ON assistant_escalations
FOR EACH ROW EXECUTE FUNCTION audit_assistant_changes();

-- ----------------------------------------------------------------------------
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE supported_languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE official_information_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE pilgrim_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE facility_operating_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_escalations ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_unanswered ENABLE ROW LEVEL SECURITY;

-- Public reads: ONLY enabled languages, verified+unexpired knowledge, sources, and facilities
DROP POLICY IF EXISTS lang_public_read ON supported_languages;
CREATE POLICY lang_public_read ON supported_languages
  FOR SELECT USING (enabled = true);
DROP POLICY IF EXISTS lang_admin_all ON supported_languages;
CREATE POLICY lang_admin_all ON supported_languages
  FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS sources_public_read ON official_information_sources;
CREATE POLICY sources_public_read ON official_information_sources
  FOR SELECT USING (true);
DROP POLICY IF EXISTS sources_admin_all ON official_information_sources;
CREATE POLICY sources_admin_all ON official_information_sources
  FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS knowledge_public_verified_read ON knowledge_documents;
CREATE POLICY knowledge_public_verified_read ON knowledge_documents
  FOR SELECT USING (
    (status = 'verified' AND (valid_until IS NULL OR valid_until > now()))
    OR current_user_role()::text IN ('admin', 'police')
  );
DROP POLICY IF EXISTS knowledge_admin_all ON knowledge_documents;
CREATE POLICY knowledge_admin_all ON knowledge_documents
  FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS facilities_public_read ON pilgrim_facilities;
CREATE POLICY facilities_public_read ON pilgrim_facilities
  FOR SELECT USING (true);
DROP POLICY IF EXISTS facilities_admin_all ON pilgrim_facilities;
CREATE POLICY facilities_admin_all ON pilgrim_facilities
  FOR ALL USING (current_user_role()::text = 'admin');

DROP POLICY IF EXISTS facility_status_public_read ON facility_operating_status;
CREATE POLICY facility_status_public_read ON facility_operating_status
  FOR SELECT USING (
    valid_until IS NULL OR valid_until > now() OR is_staff()
  );
DROP POLICY IF EXISTS facility_status_staff_write ON facility_operating_status;
CREATE POLICY facility_status_staff_write ON facility_operating_status
  FOR ALL USING (current_user_role()::text IN ('helpdesk', 'admin', 'police'));

-- Conversations & messages: Edge Functions use service role; staff/police/admin can view
-- Anonymous users cannot browse other users' conversations directly
DROP POLICY IF EXISTS asst_conv_staff_read ON assistant_conversations;
CREATE POLICY asst_conv_staff_read ON assistant_conversations
  FOR SELECT USING (is_staff());
DROP POLICY IF EXISTS asst_msg_staff_read ON assistant_messages;
CREATE POLICY asst_msg_staff_read ON assistant_messages
  FOR SELECT USING (is_staff());

-- Escalations: volunteers/helpdesk/police/admin see and claim/resolve queue
DROP POLICY IF EXISTS asst_esc_staff_read ON assistant_escalations;
CREATE POLICY asst_esc_staff_read ON assistant_escalations
  FOR SELECT USING (is_staff());
DROP POLICY IF EXISTS asst_esc_staff_update ON assistant_escalations;
CREATE POLICY asst_esc_staff_update ON assistant_escalations
  FOR UPDATE USING (current_user_role()::text IN ('volunteer', 'helpdesk', 'police', 'admin'));

-- Feedback: anyone can insert feedback for a message; staff/police/admin can read
DROP POLICY IF EXISTS asst_feedback_insert ON assistant_feedback;
CREATE POLICY asst_feedback_insert ON assistant_feedback
  FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS asst_feedback_staff_read ON assistant_feedback;
CREATE POLICY asst_feedback_staff_read ON assistant_feedback
  FOR SELECT USING (is_staff());

-- Unanswered questions (Knowledge gaps): admin manages; police read-only analytics
DROP POLICY IF EXISTS asst_unanswered_read ON assistant_unanswered;
CREATE POLICY asst_unanswered_read ON assistant_unanswered
  FOR SELECT USING (current_user_role()::text IN ('admin', 'police', 'helpdesk'));
DROP POLICY IF EXISTS asst_unanswered_admin_write ON assistant_unanswered;
CREATE POLICY asst_unanswered_admin_write ON assistant_unanswered
  FOR ALL USING (current_user_role()::text = 'admin');
