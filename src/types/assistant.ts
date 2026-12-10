export type AssistantLanguageCode = 'te' | 'hi' | 'or' | 'ta' | 'en' | 'kn' | 'bn';
export type AssistantChannel = 'inapp' | 'whatsapp' | 'voice' | 'simulator';
export type AssistantIntent =
  | 'ghat_timing'
  | 'route'
  | 'help_point'
  | 'toilet'
  | 'water'
  | 'medical'
  | 'parking'
  | 'transport'
  | 'ritual_info'
  | 'lost_person'
  | 'emergency'
  | 'human_help'
  | 'other';

export type FacilityType =
  | 'ghat'
  | 'toilet'
  | 'water'
  | 'medical'
  | 'help_point'
  | 'parking'
  | 'transport'
  | 'food'
  | 'police'
  | 'cloakroom';

export type FacilityStatus = 'open' | 'closed' | 'crowded';

export interface SupportedLanguage {
  code: AssistantLanguageCode;
  native_name: string;
  english_name: string;
  tts_supported: boolean;
  stt_supported: boolean;
  enabled: boolean;
  sort_order: number;
}

export interface OfficialInformationSource {
  id: string;
  name: string;
  org: string;
  url_or_reference?: string;
  contact?: string;
  verified_by?: string;
  verified_at?: string;
  notes?: string;
  is_demo: boolean;
}

export interface KnowledgeDocument {
  id: string;
  event_id: string;
  topic: string;
  title_i18n: Record<string, string>;
  body_i18n: Record<string, string>;
  source_id?: string;
  status: 'draft' | 'verified' | 'expired';
  verified_by?: string;
  verified_at?: string;
  valid_until?: string;
  embedding?: number[];
  is_demo: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PilgrimFacility {
  id: string;
  event_id: string;
  type: FacilityType;
  name_i18n: Record<string, string>;
  lat: number;
  lng: number;
  ghat_name?: string;
  services: string[];
  accessibility: Record<string, boolean>;
  linked_helpdesk_id?: string;
  nearest_pole_id?: string;
  source_id?: string;
  is_demo: boolean;
  opens: string;
  closes: string;
  status: FacilityStatus;
  valid_until?: string;
  distance_m?: number;
}

export interface AssistantCitation {
  document_id: string;
  title: string;
  source_name: string;
  source_org: string;
  verified_at: string;
  is_demo: boolean;
}

export interface AssistantEscalation {
  id: string;
  conversation_id: string;
  reason:
    | 'low_confidence'
    | 'no_source'
    | 'expired_info'
    | 'user_requested'
    | 'emergency'
    | 'missing_person'
    | 'repeated_failure';
  priority: 'normal' | 'high' | 'critical';
  language: AssistantLanguageCode;
  summary: string;
  location_ref?: string;
  status: 'open' | 'claimed' | 'resolved';
  claimed_by?: string;
  claimed_by_name?: string;
  claimed_at?: string;
  resolved_at?: string;
  draft_assistance_flag?: string;
  callback_requested?: boolean;
  created_at: string;
}

export interface AssistantMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system' | 'human';
  modality: 'text' | 'voice';
  content_redacted: string;
  detected_language?: AssistantLanguageCode;
  intent?: AssistantIntent;
  confidence?: number;
  source_ids?: string[];
  citations?: AssistantCitation[];
  facilities?: PilgrimFacility[];
  emergency_numbers?: string[];
  escalated?: boolean;
  escalation_id?: string;
  missing_person_guidance?: boolean;
  offline_answer?: boolean;
  machine_translated?: boolean;
  voice_summary?: string;
  is_demo?: boolean;
  created_at: string;
}

export interface AssistantQueryResponse {
  conversation_id: string;
  message: AssistantMessage;
  escalation?: AssistantEscalation;
  detected_language: AssistantLanguageCode;
  intent: AssistantIntent;
  confidence: number;
  escalated: boolean;
  emergency_numbers?: string[];
  nearest_facilities?: PilgrimFacility[];
  citations?: AssistantCitation[];
  missing_person_guidance?: boolean;
  requires_consent_for_helpdesk_draft?: boolean;
  voice_summary?: string;
  is_demo: boolean;
}

export interface AssistantUnansweredItem {
  id: string;
  question_redacted: string;
  language: AssistantLanguageCode;
  count: number;
  status: 'new' | 'answered' | 'ignored';
  resolved_document_id?: string;
  last_asked_at: string;
  created_at: string;
}

export interface OfflineFaqEntry {
  id: string;
  topic: string;
  title_i18n: Record<string, string>;
  body_i18n: Record<string, string>;
  source_name: string;
  verified_at: string;
  is_demo: boolean;
}

export interface AssistantAnalytics {
  total_queries: number;
  answered_count: number;
  escalated_count: number;
  deflection_rate: number;
  avg_handover_secs: number;
  helpful_count: number;
  unhelpful_count: number;
  feedback_score_pct: number;
  by_language: Array<{ language: string; count: number }>;
  by_channel: Array<{ channel: string; count: number }>;
  top_intents: Array<{ intent: string; count: number }>;
}
