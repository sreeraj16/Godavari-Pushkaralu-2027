import type { UserRole } from './sangam';

export type DataSourceKind = 'live' | 'simulated' | 'historical';

export interface SharedEventContract<T = Record<string, unknown>> {
  event_id: string; // UUID
  event_type: string;
  source: DataSourceKind | 'video_file' | 'human' | 'crowd_engine' | 'traffic_engine' | 'assistant' | 'sensor';
  timestamp: string;
  ghat_id: string;
  zone_id?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: string;
  correlation_id: string;
  schema_version: 1;
  payload: T;
}

export interface MonitoringZone {
  id: string;
  event_id: string;
  ghat_ref: string;
  name: string;
  polygon: Array<[number, number]>; // [lat, lng] coordinates
  capacity_estimate: number;
  calibration?: { area_sqm?: number; px_per_meter?: number } | null;
  is_demo: boolean;
}

export interface EdgeDevice {
  id: string;
  device_id: string;
  device_name: string;
  type: 'helpdesk_tablet' | 'camera' | 'edge_agent' | 'gps_tracker';
  zone_id?: string;
  status: 'online' | 'offline' | 'degraded';
  queue_depth?: number;
  model_status?: string;
  last_seen: string;
  public_key?: string;
}

export interface CrowdEvent {
  id: string;
  zone_id: string;
  ts: string;
  people_count: number;
  density_value: number;
  density_unit: 'relative' | 'per_sqm';
  risk_level: 'low' | 'moderate' | 'high' | 'critical';
  flow_direction: string;
  flow_magnitude: number;
  model_ref: string;
  source: 'live' | 'simulated' | 'video_file';
  correlation_id: string;
  is_demo: boolean;
}

export type IncidentCategory =
  | 'crowd_surge'
  | 'medical'
  | 'fire_hazard'
  | 'missing_person_link'
  | 'traffic_blockage'
  | 'water_rescue'
  | 'sanitation_infrastructure'
  | 'security';

export type IncidentStatus =
  | 'new'
  | 'acknowledged'
  | 'assigned'
  | 'en_route'
  | 'on_scene'
  | 'resolved'
  | 'escalated';

export interface Incident {
  id: string;
  event_id: string;
  code: string;
  category: IncidentCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  priority_score: number;
  status: IncidentStatus;
  lat: number;
  lng: number;
  location_label: string;
  zone_id?: string;
  reporter_ref?: string;
  source: 'human' | 'crowd_engine' | 'traffic_engine' | 'assistant' | 'sensor';
  data_source_kind: DataSourceKind;
  auto_detected: boolean;
  human_confirmed: boolean;
  description: string;
  evidence_url?: string;
  linked_case_ref?: string;
  linked_escalation_id?: string;
  created_at: string;
  updated_at: string;
  is_demo: boolean;
}

export interface IncidentAssignment {
  id: string;
  incident_id: string;
  assignee_type: 'volunteer' | 'helpdesk' | 'ambulance' | 'police';
  assignee_id: string;
  assignee_name?: string;
  status: 'pending_approval' | 'assigned' | 'acknowledged' | 'en_route' | 'on_scene' | 'resolved';
  assigned_at: string;
  ack_at?: string;
  resolved_at?: string;
  approved_by?: string;
  reasoning?: string;
}

export interface IncidentUpdate {
  id: string;
  incident_id: string;
  actor: string;
  action: string;
  note: string;
  ts: string;
}

export interface AmbulanceUnit {
  id: string;
  callsign: string;
  capability: 'basic' | 'advanced';
  status: 'available' | 'dispatched' | 'busy' | 'offline';
  lat: number;
  lng: number;
  last_gps_at: string;
  source: 'live' | 'simulated';
  assigned_incident_id?: string;
  is_demo: boolean;
}

export interface AmbulanceRouteOption {
  route_id: string;
  waypoints: Array<[number, number]>;
  distance_m: number;
  eta_seconds: number;
  road_names: string[];
  avoids_blocked: boolean;
  penalized_congested: boolean;
  routing_engine: 'osrm' | 'dijkstra_local';
}

export interface AmbulanceRecommendation {
  ambulance: AmbulanceUnit;
  capability_match: boolean;
  eta_seconds: number;
  distance_m: number;
  score: number;
  reasoning: string;
  primary_route: AmbulanceRouteOption;
  alternative_routes: AmbulanceRouteOption[];
  target_hospital?: { id: string; name: string; lat: number; lng: number; distance_m: number };
}

export interface RoadSegment {
  id: string;
  event_id: string;
  name: string;
  geometry: Array<[number, number]>;
  status: 'open' | 'congested' | 'blocked' | 'diversion';
  status_source: DataSourceKind;
  verified_by?: string;
  evidence_note?: string;
  diversion_suggestion?: string;
  diversion_approved?: boolean;
  is_demo: boolean;
}

export interface TrafficEvent {
  id: string;
  road_id: string;
  ts: string;
  vehicle_count: number;
  avg_speed_est: number | null;
  speed_unit: 'kmph_calibrated' | 'relative_flow_uncalibrated';
  congestion_level: 'low' | 'moderate' | 'high' | 'gridlock';
  source: 'live' | 'simulated' | 'video_file';
  confirmed_by?: string;
  is_demo: boolean;
}

export interface IntelAlert {
  id: string;
  event_id: string;
  type: string;
  severity: 'info' | 'warning' | 'high' | 'critical';
  title_i18n: { en: string; te: string; hi: string };
  body_i18n: { en: string; te: string; hi: string };
  target_geom?: { lat: number; lng: number; radius_m: number; label: string };
  target_roles: UserRole[];
  status: 'active' | 'acknowledged' | 'escalated' | 'resolved';
  dedupe_key?: string;
  critical: boolean;
  created_by: string;
  created_at: string;
  is_demo: boolean;
}

export interface AlertDelivery {
  id: string;
  alert_id: string;
  recipient_id: string;
  channel: 'dashboard' | 'push' | 'sms_simulated';
  status: 'pending' | 'sent' | 'delivered' | 'acknowledged' | 'failed';
  attempts: number;
  next_retry_at?: string;
  acknowledged_at?: string;
}

export interface EventOutboxRow {
  id: string;
  event_type: string;
  payload: SharedEventContract;
  idempotency_key: string;
  status: 'pending' | 'processing' | 'delivered' | 'dead_letter';
  attempts: number;
  next_retry_at: string;
  last_error?: string;
  created_at: string;
}

export interface ModelRegistryEntry {
  id: string;
  model_name: string;
  version: string;
  task: 'crowd_detection' | 'traffic_detection' | 'incident_triage';
  runtime: string;
  status: 'ready' | 'unavailable' | 'experimental';
  notes: string;
}

export interface BenchmarkRun {
  id: string;
  model_name: string;
  version: string;
  input_res: string;
  precision: string;
  hardware: string;
  latency_ms_p50: number;
  latency_ms_p95: number;
  throughput_fps: number;
  ram_mb: number;
  model_size_mb?: number;
  metrics: {
    accuracy_status: string; // e.g. 'not evaluated' unless labelled dataset provided
    [key: string]: unknown;
  };
  measured_at: string;
  dataset_ref: string;
}
