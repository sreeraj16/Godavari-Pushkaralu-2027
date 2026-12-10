import { getDeviceId, hubFetch, queueOutboxMutation } from '@/lib/backend/client';
import { offlineDb } from '@/lib/db/dexie';
import type { PilgrimFacility } from '@/types/assistant';
import type {
  AlertDelivery,
  AmbulanceRecommendation,
  AmbulanceUnit,
  BenchmarkRun,
  CrowdEvent,
  EdgeDevice,
  EventOutboxRow,
  Incident,
  IncidentAssignment,
  IncidentUpdate,
  IntelAlert,
  ModelRegistryEntry,
  MonitoringZone,
  RoadSegment,
  TrafficEvent,
} from '@/types/intel';

export interface IntelBootstrapPayload {
  monitoring_zones: MonitoringZone[];
  roads: RoadSegment[];
  ambulances: AmbulanceUnit[];
  incidents: Incident[];
  incident_assignments: IncidentAssignment[];
  incident_updates: IncidentUpdate[];
  crowd_events: CrowdEvent[];
  traffic_events: TrafficEvent[];
  alerts: IntelAlert[];
  alert_deliveries: AlertDelivery[];
  edge_devices: EdgeDevice[];
  model_registry: ModelRegistryEntry[];
  benchmark_runs: BenchmarkRun[];
  event_outbox: EventOutboxRow[];
  event_dead_letter: Array<Record<string, unknown>>;
  medical_facilities?: PilgrimFacility[];
  summary: {
    active_incidents: number;
    critical_alerts: number;
    high_risk_zones?: number;
    available_ambulances?: number;
    open_missing_cases: number;
  };
}

export async function fetchIntelBootstrap(userId?: string, isOffline = false): Promise<IntelBootstrapPayload> {
  if (!isOffline && navigator.onLine) {
    try {
      const data = await hubFetch<IntelBootstrapPayload>('/api/intel/bootstrap', {}, userId);
      await offlineDb.transaction('rw', [offlineDb.intel_incidents, offlineDb.intel_alerts], async () => {
        if (data.incidents?.length) await offlineDb.intel_incidents.bulkPut(data.incidents);
        if (data.alerts?.length) await offlineDb.intel_alerts.bulkPut(data.alerts);
      });
      return data;
    } catch {
      // fall back to Dexie
    }
  }

  const [incidents, alerts] = await Promise.all([
    offlineDb.intel_incidents.orderBy('created_at').reverse().toArray(),
    offlineDb.intel_alerts.orderBy('created_at').reverse().toArray(),
  ]);
  return {
    monitoring_zones: [],
    roads: [],
    ambulances: [],
    incidents,
    incident_assignments: [],
    incident_updates: [],
    crowd_events: [],
    traffic_events: [],
    alerts,
    alert_deliveries: [],
    edge_devices: [],
    model_registry: [],
    benchmark_runs: [],
    event_outbox: [],
    event_dead_letter: [],
    summary: {
      active_incidents: incidents.filter((i) => i.status !== 'resolved').length,
      critical_alerts: alerts.filter((a) => a.critical && a.status !== 'resolved').length,
      open_missing_cases: 0,
    },
  };
}

export async function reportIncidentOfflineOrOnline(
  input: Partial<Incident>,
  userId?: string,
  isOffline = false
): Promise<{ incident: Incident; queuedOffline: boolean }> {
  const nowIso = new Date().toISOString();
  if (isOffline || !navigator.onLine || !userId) {
    const localInc: Incident = {
      id: input.id || `inc-off-${crypto.randomUUID().slice(0, 8)}`,
      event_id: '11111111-1111-1111-1111-111111112027',
      code: `INC-${Math.floor(4000 + Math.random() * 5999)}`,
      category: input.category || 'medical',
      severity: input.severity || 'high',
      priority_score: 80,
      status: 'new',
      lat: Number(input.lat ?? 17.0005),
      lng: Number(input.lng ?? 81.7704),
      location_label: input.location_label || 'Field Offline Report',
      zone_id: input.zone_id,
      source: 'human',
      data_source_kind: 'live',
      auto_detected: false,
      human_confirmed: true,
      description: input.description || 'Field report',
      evidence_url: input.evidence_url,
      linked_case_ref: input.linked_case_ref,
      created_at: nowIso,
      updated_at: nowIso,
      is_demo: false,
    };
    await offlineDb.intel_incidents.put(localInc);
    await queueOutboxMutation({
      idempotency_key: crypto.randomUUID(),
      device_id: getDeviceId(),
      entity_type: 'incidents',
      entity_id: localInc.id,
      operation: 'upsert',
      payload: localInc as unknown as Record<string, unknown>,
      client_timestamp: nowIso,
    });
    return { incident: localInc, queuedOffline: true };
  }

  const res = await hubFetch<{ incident: Incident }>(
    '/api/intel/incidents',
    { method: 'POST', body: JSON.stringify(input) },
    userId
  );
  await offlineDb.intel_incidents.put(res.incident);
  return { incident: res.incident, queuedOffline: false };
}

export async function confirmAutoIncident(incidentId: string, userId: string) {
  return hubFetch<{ incident: Incident }>(
    `/api/intel/incidents/${incidentId}/confirm`,
    { method: 'POST', body: '{}' },
    userId
  );
}

export async function fetchIncidentRecommendations(incidentId: string, userId: string) {
  return hubFetch<{
    recommendations: Array<{
      assignee_type: 'volunteer' | 'helpdesk' | 'police';
      assignee_id: string;
      assignee_name: string;
      distance_m: number;
      score: number;
      reasoning: string;
    }>;
  }>(`/api/intel/incidents/${incidentId}/recommendations`, {}, userId);
}

export async function assignIncidentResponder(
  incidentId: string,
  payload: { assignee_type: string; assignee_id: string; assignee_name: string; reasoning?: string },
  userId: string
) {
  return hubFetch(`/api/intel/incidents/${incidentId}/assign`, { method: 'POST', body: JSON.stringify(payload) }, userId);
}

export async function updateIncidentStatus(incidentId: string, status: string, note: string, userId: string) {
  return hubFetch(`/api/intel/incidents/${incidentId}/status`, { method: 'PATCH', body: JSON.stringify({ status, note }) }, userId);
}

export async function createIntelAlertApi(payload: Record<string, unknown>, userId: string) {
  return hubFetch<{ deduplicated: boolean; alert: IntelAlert }>('/api/intel/alerts', { method: 'POST', body: JSON.stringify(payload) }, userId);
}

export async function ackIntelAlert(alertId: string, userId: string) {
  return hubFetch(`/api/intel/alerts/${alertId}/ack`, { method: 'POST', body: '{}' }, userId);
}

export async function escalateIntelAlert(alertId: string, userId: string) {
  return hubFetch(`/api/intel/alerts/${alertId}/escalate`, { method: 'POST', body: '{}' }, userId);
}

export async function fetchAmbulanceRecommendations(incidentId: string, userId: string) {
  return hubFetch<{ incident: Incident; recommendations: AmbulanceRecommendation[] }>(
    `/api/intel/ambulances/recommend/${incidentId}`,
    {},
    userId
  );
}

export async function dispatchAmbulanceHumanApproved(
  payload: { incident_id: string; ambulance_id: string; approved_by_human: boolean; reasoning?: string },
  userId: string
) {
  return hubFetch('/api/intel/ambulances/dispatch', { method: 'POST', body: JSON.stringify(payload) }, userId);
}

export async function stepAmbulanceSimApi(userId: string) {
  return hubFetch<{ ambulances: AmbulanceUnit[]; source: string }>(
    '/api/intel/ambulances/simulate-step',
    { method: 'POST', body: '{}' },
    userId
  );
}

export async function updateRoadStatusApi(
  roadId: string,
  patch: { status?: string; evidence_note?: string; confirmed_by_officer?: boolean; diversion_approved?: boolean; diversion_suggestion?: string },
  userId: string
) {
  return hubFetch<{ road: RoadSegment }>(`/api/intel/roads/${roadId}`, { method: 'PATCH', body: JSON.stringify(patch) }, userId);
}

export async function simulateCrowdSpikeApi(
  payload: { zone_id: string; people_count: number; flow_direction?: string },
  userId: string
) {
  return hubFetch<{ crowd_event: CrowdEvent; draft_incident: Incident | null }>(
    '/api/intel/crowd/simulate',
    { method: 'POST', body: JSON.stringify(payload) },
    userId
  );
}

export async function resetIntelDemoData(userId: string) {
  return hubFetch('/api/intel/demo-reset', { method: 'POST', body: '{}' }, userId);
}
