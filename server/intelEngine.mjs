import crypto from 'node:crypto';
import { haversineMeters } from './assistantPipeline.mjs';

const SEVERITY_WEIGHTS = { low: 20, medium: 45, high: 75, critical: 98 };
const CATEGORY_BONUS = {
  water_rescue: 18,
  fire_hazard: 16,
  medical: 15,
  crowd_surge: 14,
  missing_person_link: 12,
  security: 10,
  traffic_blockage: 6,
  sanitation_infrastructure: 3,
};

export function validateSharedEvent(ev) {
  if (!ev || typeof ev !== 'object') return { ok: false, error: 'Invalid event payload' };
  if (ev.schema_version !== 1) return { ok: false, error: 'Unsupported schema_version (expected 1)' };
  if (!ev.event_id || !ev.event_type || !ev.timestamp || !ev.ghat_id || !ev.correlation_id) {
    return { ok: false, error: 'Missing required SharedEventContract fields (event_id, event_type, timestamp, ghat_id, correlation_id)' };
  }
  return { ok: true };
}

export function buildSharedEvent({ event_type, source, ghat_id = 'Pushkar Ghat', zone_id, severity = 'medium', status = 'new', correlation_id, payload = {} }) {
  return {
    event_id: crypto.randomUUID(),
    event_type,
    source,
    timestamp: new Date().toISOString(),
    ghat_id,
    zone_id,
    severity,
    status,
    correlation_id: correlation_id || crypto.randomUUID(),
    schema_version: 1,
    payload,
  };
}

// ============================================================================
// TRANSACTIONAL OUTBOX + EXPONENTIAL BACKOFF WITH JITTER + DEAD LETTER
// ============================================================================
export function enqueueOutboxEvent(db, { event_type, payload, idempotency_key }) {
  if (!db.event_outbox) db.event_outbox = [];
  const key = idempotency_key || payload?.event_id || crypto.randomUUID();
  const existing = db.event_outbox.find((o) => o.idempotency_key === key);
  if (existing) {
    return { deduplicated: true, row: existing };
  }
  const row = {
    id: `obx-${crypto.randomUUID().slice(0, 8)}`,
    event_type,
    payload,
    idempotency_key: key,
    status: 'pending',
    attempts: 0,
    next_retry_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  };
  db.event_outbox.unshift(row);
  return { deduplicated: false, row };
}

export function computeBackoffDelayMs(attempts, baseMs = 1000, maxMs = 60_000, rng = Math.random) {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempts));
  const jitter = Math.round(exp * 0.25 * rng());
  return exp + jitter;
}

export function processOutboxEvents(db, { maxAttempts = 4, simulateFailId, nowMs = Date.now(), rng = Math.random } = {}) {
  if (!db.event_outbox) db.event_outbox = [];
  if (!db.event_dead_letter) db.event_dead_letter = [];

  let delivered = 0;
  let retried = 0;
  let deadLettered = 0;

  for (const item of db.event_outbox) {
    if (item.status !== 'pending') continue;
    if (new Date(item.next_retry_at).getTime() > nowMs) continue;

    item.attempts += 1;
    if (simulateFailId && item.id === simulateFailId) {
      item.last_error = 'Simulated downstream delivery timeout';
      if (item.attempts >= maxAttempts) {
        item.status = 'dead_letter';
        db.event_dead_letter.unshift({
          id: `dlq-${crypto.randomUUID().slice(0, 8)}`,
          outbox_id: item.id,
          event_type: item.event_type,
          payload: item.payload,
          idempotency_key: item.idempotency_key,
          error_message: item.last_error,
          attempts: item.attempts,
          failed_at: new Date(nowMs).toISOString(),
        });
        deadLettered++;
      } else {
        const delayMs = computeBackoffDelayMs(item.attempts, 1000, 60_000, rng);
        item.next_retry_at = new Date(nowMs + delayMs).toISOString();
        retried++;
      }
      continue;
    }

    item.status = 'delivered';
    delivered++;
  }

  return { delivered, retried, deadLettered };
}

// ============================================================================
// RULE-BASED INCIDENT CLASSIFIER + PRIORITY SCORING WITH AGING
// ============================================================================
export function classifyIncidentText(description = '', requestedCategory, requestedSeverity, source = 'human') {
  const text = description.toLowerCase();
  let category = requestedCategory || 'security';
  if (!requestedCategory) {
    if (/(drown|river|water|lifeguard|slip|boat|మునిగి|डूब)/i.test(text)) category = 'water_rescue';
    else if (/(fire|smoke|gas|cylinder|electric|short\s*circuit|burn|అగ్ని|आग)/i.test(text)) category = 'fire_hazard';
    else if (/(chest\s*pain|heart|ambulance|faint|unconscious|bleeding|medical|dehydrat|fever|వైద్య|चिकित्सा)/i.test(text)) category = 'medical';
    else if (/(crowd|surge|stampede|crush|bottleneck|overcrowd|రద్దీ|भीड़)/i.test(text)) category = 'crowd_surge';
    else if (/(missing|lost\s*child|separated|tappipoy|తప్పిపో|खो)/i.test(text)) category = 'missing_person_link';
    else if (/(traffic|road|block|jam|vehicle|bus|parking|ట్రాఫిక్|जाम)/i.test(text)) category = 'traffic_blockage';
    else if (/(toilet|water\s*valve|tap|drain|sanitation|garbage|మరుగుదొడ్డి|शौचालय)/i.test(text)) category = 'sanitation_infrastructure';
  }

  let ruleSeverity = 'medium';
  if (/(critical|unconscious|chest\s*pain|drown|stampede|fire|bleeding|severe)/i.test(text) || category === 'water_rescue' || category === 'fire_hazard') {
    ruleSeverity = 'critical';
  } else if (/(high|urgent|crowd\s*risk|dehydrat|block|lost\s*child|missing)/i.test(text)) {
    ruleSeverity = 'high';
  } else if (/(minor|refill|clean|repaired|low)/i.test(text)) {
    ruleSeverity = 'low';
  }

  // Non-negotiable safety rule: Human-reported serious incidents are NEVER downgraded by an AI/rule score
  const rank = { low: 1, medium: 2, high: 3, critical: 4 };
  let finalSeverity = requestedSeverity || ruleSeverity;
  if (source === 'human' && requestedSeverity && rank[requestedSeverity] >= 3) {
    finalSeverity = requestedSeverity;
  } else if (requestedSeverity && rank[ruleSeverity] > rank[requestedSeverity]) {
    finalSeverity = ruleSeverity;
  }

  return { category, severity: finalSeverity };
}

export function computeIncidentPriorityScore(incident, nowMs = Date.now()) {
  const sevScore = SEVERITY_WEIGHTS[incident.severity] ?? 45;
  const catBonus = CATEGORY_BONUS[incident.category] ?? 5;
  const ageMins = Math.max(0, (nowMs - new Date(incident.created_at || nowMs).getTime()) / 60_000);
  // Aging factor: +0.5 pt per minute open up to +25 pts (resolved incidents don't escalate)
  const agingBonus = incident.status === 'resolved' ? 0 : Math.min(25, ageMins * 0.5);
  return Number((sevScore + catBonus + agingBonus).toFixed(2));
}

export function createIncidentRecord(db, input, actorName = 'System', helpers = {}) {
  if (!db.incidents) db.incidents = [];
  if (!db.incident_updates) db.incident_updates = [];

  const nowIso = new Date().toISOString();
  const source = input.source || 'human';
  const { category, severity } = classifyIncidentText(
    input.description || '',
    input.category,
    input.severity,
    source
  );
  const autoDetected = Boolean(input.auto_detected ?? (source === 'crowd_engine' || source === 'traffic_engine'));
  const incident = {
    id: input.id || `inc-${crypto.randomUUID().slice(0, 8)}`,
    event_id: input.event_id || '11111111-1111-1111-1111-111111112027',
    code: input.code || `INC-${Math.floor(3000 + Math.random() * 6999)}`,
    category,
    severity,
    priority_score: 0,
    status: input.status || 'new',
    lat: Number(input.lat ?? 17.0005),
    lng: Number(input.lng ?? 81.7704),
    location_label: input.location_label || 'Pushkar Ghat',
    zone_id: input.zone_id,
    reporter_ref: input.reporter_ref || actorName,
    source,
    data_source_kind: input.data_source_kind || (source === 'human' ? 'live' : 'simulated'),
    auto_detected: autoDetected,
    human_confirmed: input.human_confirmed ?? !autoDetected,
    description: autoDetected && !String(input.description || '').includes('auto-detected')
      ? `${input.description || category} (auto-detected, needs human confirmation)`
      : input.description || category,
    evidence_url: input.evidence_url,
    linked_case_ref: input.linked_case_ref,
    linked_escalation_id: input.linked_escalation_id,
    created_at: nowIso,
    updated_at: nowIso,
    is_demo: Boolean(input.is_demo ?? false),
  };
  incident.priority_score = computeIncidentPriorityScore(incident);

  db.incidents.unshift(incident);
  db.incident_updates.unshift({
    id: `iupd-${crypto.randomUUID().slice(0, 8)}`,
    incident_id: incident.id,
    actor: actorName,
    action: 'incident_created',
    note: `Reported via ${source} (${incident.severity.toUpperCase()}): ${incident.description}`,
    ts: nowIso,
  });

  const shared = buildSharedEvent({
    event_type: 'incident.created',
    source: incident.source,
    ghat_id: incident.location_label,
    zone_id: incident.zone_id,
    severity: incident.severity,
    status: incident.status,
    payload: { incident_id: incident.id, code: incident.code, category: incident.category },
  });
  enqueueOutboxEvent(db, { event_type: shared.event_type, payload: shared, idempotency_key: shared.event_id });

  if (helpers.logAudit) {
    helpers.logAudit({
      action: 'incident_created',
      target_table: 'incidents',
      target_id: incident.id,
      metadata: { category: incident.category, severity: incident.severity, auto_detected: incident.auto_detected },
    });
  }
  return incident;
}

export function recommendIncidentAssignee(db, incident) {
  const recs = [];
  // Volunteers
  for (const v of db.volunteers || []) {
    if (!v.is_available) continue;
    const desk = (db.helpdesks || []).find((h) => h.id === v.assigned_helpdesk_id);
    const dist = desk ? haversineMeters(incident.lat, incident.lng, desk.lat, desk.lng) : 1200;
    const typeMatch = incident.category === 'security' ? v.role === 'police' : true;
    recs.push({
      assignee_type: v.role === 'police' ? 'police' : 'volunteer',
      assignee_id: v.id,
      assignee_name: `${v.full_name} (${v.badge_id})`,
      distance_m: dist,
      score: Number((100 - dist / 40 + (typeMatch ? 15 : 0)).toFixed(1)),
      reasoning: `Available ${v.role} at ${desk?.code || 'field'} (~${dist}m away)`,
    });
  }
  // Helpdesks
  for (const h of db.helpdesks || []) {
    if (!h.is_online) continue;
    const dist = haversineMeters(incident.lat, incident.lng, h.lat, h.lng);
    recs.push({
      assignee_type: h.desk_type === 'police' ? 'police' : 'helpdesk',
      assignee_id: h.id,
      assignee_name: `${h.code}: ${h.name}`,
      distance_m: dist,
      score: Number((95 - dist / 40 - (h.active_cases_count || 0) * 2).toFixed(1)),
      reasoning: `Online ${h.desk_type} (${dist}m away, active load: ${h.active_cases_count})`,
    });
  }
  return recs.sort((a, b) => b.score - a.score).slice(0, 4);
}

// ============================================================================
// ALERT ENGINE (Critical alerts NEVER silently suppressed; backoff retries)
// ============================================================================
export function createIntelAlert(db, input, actorName = 'Control Room', helpers = {}) {
  if (!db.alerts) db.alerts = [];
  if (!db.alert_deliveries) db.alert_deliveries = [];

  const critical = Boolean(input.critical || input.severity === 'critical');
  const nowIso = new Date().toISOString();

  // Duplicate suppression ONLY for non-critical alerts within 10 minutes
  if (!critical && input.dedupe_key) {
    const tenMinsAgo = Date.now() - 10 * 60_000;
    const dup = db.alerts.find(
      (a) =>
        !a.critical &&
        a.dedupe_key === input.dedupe_key &&
        a.status !== 'resolved' &&
        new Date(a.created_at).getTime() >= tenMinsAgo
    );
    if (dup) {
      return { deduplicated: true, alert: dup, deliveries: [] };
    }
  }

  const alert = {
    id: `alert-${crypto.randomUUID().slice(0, 8)}`,
    event_id: input.event_id || '11111111-1111-1111-1111-111111112027',
    type: input.type || 'operational_alert',
    severity: critical ? 'critical' : input.severity || 'warning',
    title_i18n: input.title_i18n || { en: input.title || 'SANGAMA Alert', te: input.title || 'సంగమ హెచ్చరిక', hi: input.title || 'संगमा अलर्ट' },
    body_i18n: input.body_i18n || { en: input.body || '', te: input.body || '', hi: input.body || '' },
    target_geom: input.target_geom,
    target_roles: Array.isArray(input.target_roles) && input.target_roles.length > 0 ? input.target_roles : ['control_room', 'police'],
    status: 'active',
    dedupe_key: input.dedupe_key,
    critical,
    created_by: actorName,
    created_at: nowIso,
    is_demo: Boolean(input.is_demo ?? false),
  };
  db.alerts.unshift(alert);

  const deliveries = [];
  const smsConfigured = Boolean(process.env.SMS_GATEWAY_URL && process.env.SMS_GATEWAY_KEY);
  for (const role of alert.target_roles) {
    const dashDeliv = {
      id: `adel-${crypto.randomUUID().slice(0, 8)}`,
      alert_id: alert.id,
      recipient_id: `role:${role}`,
      channel: 'dashboard',
      status: 'delivered',
      attempts: 1,
    };
    const smsDeliv = {
      id: `adel-${crypto.randomUUID().slice(0, 8)}`,
      alert_id: alert.id,
      recipient_id: `role:${role}`,
      channel: 'sms_simulated',
      status: smsConfigured ? 'sent' : 'delivered',
      attempts: 1,
    };
    db.alert_deliveries.unshift(dashDeliv, smsDeliv);
    deliveries.push(dashDeliv, smsDeliv);
  }

  const shared = buildSharedEvent({
    event_type: 'alert.created',
    source: 'human',
    severity: critical ? 'critical' : alert.severity === 'info' ? 'low' : alert.severity === 'warning' ? 'medium' : 'high',
    status: alert.status,
    payload: { alert_id: alert.id, critical, target_roles: alert.target_roles },
  });
  enqueueOutboxEvent(db, { event_type: shared.event_type, payload: shared, idempotency_key: shared.event_id });

  if (helpers.logAudit) {
    helpers.logAudit({
      action: 'alert_created',
      target_table: 'alerts',
      target_id: alert.id,
      metadata: { critical, severity: alert.severity, target_roles: alert.target_roles },
    });
  }
  return { deduplicated: false, alert, deliveries };
}

// ============================================================================
// ROAD-NETWORK ROUTING (Dijkstra on road graph + OSRM option) & AMBULANCE DISPATCH
// ============================================================================
const NODE_COORDS = {
  pushkar: [17.0005, 81.7704],
  kotilingala: [17.0082, 81.7685],
  saraswati: [16.9965, 81.7732],
  markandeya: [16.9922, 81.7760],
  kovvur: [17.0088, 81.7515],
  dowleswaram: [16.9825, 81.7845],
};

function nearestGraphNode(lat, lng) {
  let bestNode = 'pushkar';
  let bestDist = Infinity;
  for (const [node, [nLat, nLng]] of Object.entries(NODE_COORDS)) {
    const d = haversineMeters(lat, lng, nLat, nLng);
    if (d < bestDist) {
      bestDist = d;
      bestNode = node;
    }
  }
  return { node: bestNode, connectorMeters: bestDist };
}

function dijkstraPath(roads, startNode, endNode, { excludeRoadIds = new Set() } = {}) {
  const adj = new Map();
  for (const n of Object.keys(NODE_COORDS)) adj.set(n, []);

  for (const r of roads) {
    if (excludeRoadIds.has(r.id)) continue;
    if (r.status === 'blocked') continue; // Confirmed blocked roads are excluded
    const baseSpeedMps = ((r.base_speed_kmph || 30) * 1000) / 3600;
    const congestionFactor = r.status === 'congested' ? 3.2 : r.status === 'diversion' ? 1.5 : 1.0;
    const travelSec = (r.length_m / baseSpeedMps) * congestionFactor;
    adj.get(r.from_node)?.push({ to: r.to_node, road: r, travelSec });
    adj.get(r.to_node)?.push({ to: r.from_node, road: r, travelSec });
  }

  const dist = new Map([[startNode, 0]]);
  const prev = new Map();
  const visited = new Set();

  while (true) {
    let cur = null;
    let curCost = Infinity;
    for (const [n, c] of dist.entries()) {
      if (!visited.has(n) && c < curCost) {
        cur = n;
        curCost = c;
      }
    }
    if (!cur || cur === endNode) break;
    visited.add(cur);

    for (const edge of adj.get(cur) || []) {
      const alt = curCost + edge.travelSec;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { from: cur, road: edge.road });
      }
    }
  }

  if (!dist.has(endNode)) return null;
  const pathRoads = [];
  const waypoints = [];
  let cursor = endNode;
  while (cursor !== startNode) {
    const step = prev.get(cursor);
    if (!step) break;
    pathRoads.unshift(step.road);
    waypoints.unshift(NODE_COORDS[cursor]);
    cursor = step.from;
  }
  waypoints.unshift(NODE_COORDS[startNode]);
  const distance_m = pathRoads.reduce((s, r) => s + r.length_m, 0);
  return {
    eta_seconds: Math.round(dist.get(endNode)),
    distance_m,
    road_names: pathRoads.map((r) => r.name),
    road_ids: pathRoads.map((r) => r.id),
    waypoints,
    penalized_congested: pathRoads.some((r) => r.status === 'congested'),
  };
}

export function computeRoadNetworkRoutes(roads, fromLat, fromLng, toLat, toLng) {
  const start = nearestGraphNode(fromLat, fromLng);
  const end = nearestGraphNode(toLat, toLng);
  const connectorSec = Math.round((start.connectorMeters + end.connectorMeters) / 6.5);

  const primaryGraph = dijkstraPath(roads, start.node, end.node);
  if (!primaryGraph) {
    const straight = haversineMeters(fromLat, fromLng, toLat, toLng);
    return {
      primary_route: {
        route_id: 'fallback-direct',
        waypoints: [[fromLat, fromLng], [toLat, toLng]],
        distance_m: straight,
        eta_seconds: Math.max(60, Math.round(straight / 5)),
        road_names: ['Direct approach (all primary corridors blocked)'],
        avoids_blocked: true,
        penalized_congested: false,
        routing_engine: 'dijkstra_local',
      },
      alternative_routes: [],
    };
  }

  const primaryRoute = {
    route_id: 'route-primary',
    waypoints: [[fromLat, fromLng], ...primaryGraph.waypoints, [toLat, toLng]],
    distance_m: primaryGraph.distance_m + start.connectorMeters + end.connectorMeters,
    eta_seconds: Math.max(45, primaryGraph.eta_seconds + connectorSec),
    road_names: primaryGraph.road_names.length > 0 ? primaryGraph.road_names : ['Local sector access'],
    avoids_blocked: true,
    penalized_congested: primaryGraph.penalized_congested,
    routing_engine: 'dijkstra_local',
  };

  // Compute K alternative routes by excluding one road from primary path
  const alternatives = [];
  for (const rid of primaryGraph.road_ids.slice(0, 2)) {
    const altGraph = dijkstraPath(roads, start.node, end.node, { excludeRoadIds: new Set([rid]) });
    if (altGraph) {
      alternatives.push({
        route_id: `route-alt-${rid}`,
        waypoints: [[fromLat, fromLng], ...altGraph.waypoints, [toLat, toLng]],
        distance_m: altGraph.distance_m + start.connectorMeters + end.connectorMeters,
        eta_seconds: Math.max(45, altGraph.eta_seconds + connectorSec),
        road_names: altGraph.road_names,
        avoids_blocked: true,
        penalized_congested: altGraph.penalized_congested,
        routing_engine: 'dijkstra_local',
      });
    }
  }

  return { primary_route: primaryRoute, alternative_routes: alternatives };
}

export function rankAmbulancesForIncident(db, incident) {
  const roads = db.roads || [];
  const requiresAdvanced = incident.severity === 'critical' || incident.category === 'water_rescue';
  const medFacs = (db.pilgrim_facilities || []).filter((f) => f.type === 'medical');

  let targetHospital = undefined;
  if (medFacs.length > 0) {
    const sortedMed = medFacs
      .map((f) => ({
        id: f.id,
        name: f.name_i18n?.en || f.ghat_name,
        lat: f.lat,
        lng: f.lng,
        distance_m: haversineMeters(incident.lat, incident.lng, f.lat, f.lng),
      }))
      .sort((a, b) => a.distance_m - b.distance_m);
    targetHospital = sortedMed[0];
  }

  const recs = [];
  for (const amb of db.ambulances || []) {
    if (amb.status === 'offline') continue;
    const { primary_route, alternative_routes } = computeRoadNetworkRoutes(
      roads,
      amb.lat,
      amb.lng,
      incident.lat,
      incident.lng
    );
    const capMatch = !requiresAdvanced || amb.capability === 'advanced';
    const availBonus = amb.status === 'available' ? 35 : -30;
    const capBonus = capMatch ? 25 : -10;
    const etaPenalty = primary_route.eta_seconds / 10;
    const score = Number((100 + availBonus + capBonus - etaPenalty).toFixed(1));

    const reasoning = [
      `Road ETA: ${Math.round(primary_route.eta_seconds / 60)} min (${primary_route.eta_seconds}s, ${primary_route.distance_m}m)`,
      `Via: ${primary_route.road_names.join(' -> ')}`,
      `Capability: ${amb.capability.toUpperCase()} (${capMatch ? 'matches severity' : 'basic only'})`,
      `Status: ${amb.status.toUpperCase()}`,
    ].join(' • ');

    recs.push({
      ambulance: amb,
      capability_match: capMatch,
      eta_seconds: primary_route.eta_seconds,
      distance_m: primary_route.distance_m,
      score,
      reasoning,
      primary_route,
      alternative_routes,
      target_hospital: targetHospital,
    });
  }

  return recs.sort((a, b) => b.score - a.score);
}

export function stepAmbulanceSimulator(db) {
  const nowIso = new Date().toISOString();
  for (const amb of db.ambulances || []) {
    if (amb.source !== 'simulated') continue;
    if (amb.status === 'dispatched' && amb.assigned_incident_id) {
      const inc = (db.incidents || []).find((i) => i.id === amb.assigned_incident_id);
      if (inc) {
        // Move 35% closer toward incident coordinates
        amb.lat = Number((amb.lat + (inc.lat - amb.lat) * 0.35).toFixed(5));
        amb.lng = Number((amb.lng + (inc.lng - amb.lng) * 0.35).toFixed(5));
        amb.last_gps_at = nowIso;
        continue;
      }
    }
    // Gentle idle patrol jitter around Pushkar/Kotilingala
    if (amb.status === 'available') {
      amb.lat = Number((amb.lat + (Math.random() - 0.5) * 0.0004).toFixed(5));
      amb.lng = Number((amb.lng + (Math.random() - 0.5) * 0.0004).toFixed(5));
      amb.last_gps_at = nowIso;
    }
  }
  return db.ambulances;
}

// ============================================================================
// CROWD & TRAFFIC INGESTION
// ============================================================================
export function ingestCrowdEvent(db, input, helpers = {}) {
  if (!db.crowd_events) db.crowd_events = [];
  const zone = (db.monitoring_zones || []).find((z) => z.id === input.zone_id);
  if (!zone) throw new Error(`Unknown zone_id: ${input.zone_id}`);

  const count = Number(input.people_count ?? 0);
  const hasCal = Boolean(zone.calibration?.area_sqm);
  const densityValue = hasCal
    ? Number((count / zone.calibration.area_sqm).toFixed(3))
    : Number((count / Math.max(1, zone.capacity_estimate)).toFixed(3));
  const densityUnit = hasCal ? 'per_sqm' : 'relative';

  // Configurable risk thresholds (ratio of capacity or calibrated density)
  const capRatio = count / Math.max(1, zone.capacity_estimate);
  let riskLevel = input.risk_level;
  if (!riskLevel) {
    riskLevel =
      capRatio >= 0.9 || (hasCal && densityValue >= 2.0)
        ? 'critical'
        : capRatio >= 0.7 || (hasCal && densityValue >= 1.2)
        ? 'high'
        : capRatio >= 0.4
        ? 'moderate'
        : 'low';
  }

  const crowdEvent = {
    id: `ce-${crypto.randomUUID().slice(0, 8)}`,
    zone_id: zone.id,
    ts: input.ts || new Date().toISOString(),
    people_count: count,
    density_value: densityValue,
    density_unit: densityUnit,
    risk_level: riskLevel,
    flow_direction: input.flow_direction || 'stationary',
    flow_magnitude: Number(input.flow_magnitude ?? 0),
    model_ref: input.model_ref || 'yolov8n-cpu',
    source: input.source || 'live',
    correlation_id: input.correlation_id || crypto.randomUUID(),
    is_demo: Boolean(input.is_demo ?? false),
  };
  db.crowd_events.unshift(crowdEvent);
  if (db.crowd_events.length > 500) db.crowd_events.length = 500;

  let draftIncident = null;
  if (riskLevel === 'high' || riskLevel === 'critical') {
    const center = zone.polygon?.[0] || [17.0005, 81.7704];
    draftIncident = createIncidentRecord(
      db,
      {
        category: 'crowd_surge',
        severity: riskLevel === 'critical' ? 'critical' : 'high',
        lat: center[0],
        lng: center[1],
        location_label: zone.ghat_ref,
        zone_id: zone.id,
        source: 'crowd_engine',
        data_source_kind: crowdEvent.source === 'simulated' ? 'simulated' : 'live',
        auto_detected: true,
        human_confirmed: false,
        description: `Crowd risk: ${zone.name} (${count} detected, ${densityValue} ${densityUnit}${hasCal ? '' : ' [uncalibrated]'}) — auto-detected, needs human confirmation`,
      },
      'Crowd Risk Engine',
      helpers
    );
  }

  return { crowd_event: crowdEvent, draft_incident: draftIncident };
}

export function ingestTrafficEvent(db, input) {
  if (!db.traffic_events) db.traffic_events = [];
  const road = (db.roads || []).find((r) => r.id === input.road_id);
  if (!road) throw new Error(`Unknown road_id: ${input.road_id}`);

  const count = Number(input.vehicle_count ?? 0);
  const calibrated = Boolean(input.calibrated);
  const avgSpeedEst = calibrated && input.avg_speed_est != null ? Number(input.avg_speed_est) : null;
  const speedUnit = calibrated && avgSpeedEst != null ? 'kmph_calibrated' : 'relative_flow_uncalibrated';
  const congestion =
    input.congestion_level ||
    (count >= 80 ? 'gridlock' : count >= 50 ? 'high' : count >= 25 ? 'moderate' : 'low');

  const te = {
    id: `te-${crypto.randomUUID().slice(0, 8)}`,
    road_id: road.id,
    ts: input.ts || new Date().toISOString(),
    vehicle_count: count,
    avg_speed_est: avgSpeedEst,
    speed_unit: speedUnit,
    congestion_level: congestion,
    source: input.source || 'live',
    is_demo: Boolean(input.is_demo ?? false),
  };
  db.traffic_events.unshift(te);

  // SAFETY RULE: Never infer road closure from low speed alone!
  // Only mark road congested/blocked when confirmed by an authorized Traffic Officer.
  return { traffic_event: te };
}
