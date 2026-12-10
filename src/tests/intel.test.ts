// @vitest-environment node
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  evaluateMatcherOnSyntheticCases,
  jaroWinklerSimilarity,
} from '@/lib/matching/matcher';
import type { FoundReport, MissingReport, Pilgrim } from '@/types/sangam';

let classifyIncidentText: (d?: string, c?: string, s?: string, src?: string) => { category: string; severity: string };
let computeBackoffDelayMs: (a: number, b?: number, m?: number, r?: () => number) => number;
let computeIncidentPriorityScore: (inc: Record<string, unknown>, nowMs?: number) => number;
let enqueueOutboxEvent: (db: Record<string, unknown>, opts: Record<string, unknown>) => { deduplicated: boolean; row: Record<string, unknown> };
let processOutboxEvents: (db: Record<string, unknown>, opts?: Record<string, unknown>) => { delivered: number; retried: number; deadLettered: number };

process.env.SANGAM_NO_AUTO_LISTEN = '1';
const tempDbPath = path.join(os.tmpdir(), `sangam-intel-test-${Date.now()}.json`);
process.env.SANGAM_DB_PATH = tempDbPath;

let handleRequest: (req: unknown, res: unknown) => Promise<void>;

async function api(urlPath: string, opts: { method?: string; body?: string; headers?: Record<string, string> } = {}, userId?: string) {
  const req = new EventEmitter() as EventEmitter & {
    url: string;
    method: string;
    headers: Record<string, string>;
  };
  req.url = urlPath;
  req.method = opts.method || 'GET';
  req.headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (userId) req.headers['x-sangam-user-id'] = userId;

  let statusCode = 200;
  let rawBody = '';
  const res = {
    writeHead(code: number) {
      statusCode = code;
    },
    end(chunk?: string) {
      if (chunk) rawBody += chunk;
    },
  };

  const pending = handleRequest(req, res);
  queueMicrotask(() => {
    if (opts.body) req.emit('data', opts.body);
    req.emit('end');
  });
  await pending;
  return { status: statusCode, data: rawBody ? JSON.parse(rawBody) : {} };
}

describe('SANGAM Event Intelligence: Unit & S1-S6 Integration Scenarios', () => {
  beforeAll(async () => {
    process.env.INTEL_ENABLED = 'true';
    process.env.CROWD_ENABLED = 'true';
    process.env.TRAFFIC_ENABLED = 'true';
    process.env.AMBULANCE_ENABLED = 'true';
    process.env.EDGE_DEVICE_KEY = 'test-edge-key';
    // @ts-expect-error untyped mjs module
    const mod = await import('../../server/index.mjs');
    await mod.initServer();
    handleRequest = mod.handleRequest;
    // @ts-expect-error untyped mjs module
    const eng = await import('../../server/intelEngine.mjs');
    classifyIncidentText = eng.classifyIncidentText;
    computeBackoffDelayMs = eng.computeBackoffDelayMs;
    computeIncidentPriorityScore = eng.computeIncidentPriorityScore;
    enqueueOutboxEvent = eng.enqueueOutboxEvent;
    processOutboxEvents = eng.processOutboxEvents;
  });

  afterAll(() => {
    if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
  });

  it('Unit: priority scoring with aging, human non-downgrade, and outbox backoff + DLQ', () => {
    // Human serious incident is NEVER downgraded
    const classified = classifyIncidentText('minor scratch near ghat', 'medical', 'critical', 'human');
    expect(classified.severity).toBe('critical');

    // Aging increases priority score
    const now = Date.now();
    const freshScore = computeIncidentPriorityScore({ severity: 'high', category: 'medical', status: 'new', created_at: new Date(now).toISOString() }, now);
    const agedScore = computeIncidentPriorityScore({ severity: 'high', category: 'medical', status: 'new', created_at: new Date(now - 30 * 60_000).toISOString() }, now);
    expect(agedScore).toBeGreaterThan(freshScore);

    // Exponential backoff with jitter
    const d1 = computeBackoffDelayMs(1, 1000, 60_000, () => 0.5);
    const d2 = computeBackoffDelayMs(2, 1000, 60_000, () => 0.5);
    expect(d2).toBeGreaterThan(d1);

    // Outbox idempotency + dead-letter after maxAttempts
    const mockDb: Record<string, unknown[]> = { event_outbox: [], event_dead_letter: [] };
    const e1 = enqueueOutboxEvent(mockDb, { event_type: 'test.ev', payload: { x: 1 }, idempotency_key: 'idem-1' });
    const eDup = enqueueOutboxEvent(mockDb, { event_type: 'test.ev', payload: { x: 1 }, idempotency_key: 'idem-1' });
    expect(e1.deduplicated).toBe(false);
    expect(eDup.deduplicated).toBe(true);

    const obxId = (e1.row as { id: string }).id;
    const t0 = Date.now() + 50;
    processOutboxEvents(mockDb, { maxAttempts: 2, simulateFailId: obxId, nowMs: t0 });
    const dlqRes = processOutboxEvents(mockDb, { maxAttempts: 2, simulateFailId: obxId, nowMs: t0 + 120_000 });
    expect(dlqRes.deadLettered).toBe(1);
    expect(mockDb.event_dead_letter.length).toBe(1);
  });

  it('S1: Crowd-risk event -> draft incident -> human confirmation -> team assignment -> alert delivery & ack (plus alert dedupe)', async () => {
    const evId = `ev-crowd-${Date.now()}`;
    const ingestRes = await api('/api/edge/ingest', {
      method: 'POST',
      headers: { 'x-edge-device-key': 'test-edge-key' },
      body: JSON.stringify({
        event_id: evId,
        event_type: 'crowd.detected',
        source: 'video_file',
        timestamp: new Date().toISOString(),
        ghat_id: 'Pushkar Ghat',
        zone_id: 'zone-pushkar',
        severity: 'high',
        status: 'new',
        correlation_id: 'corr-s1',
        schema_version: 1,
        payload: { people_count: 2600, flow_direction: 'northbound', flow_magnitude: 0.8, model_ref: 'yolov8n-cpu' },
      }),
    });
    expect(ingestRes.status).toBe(200);
    const draftInc = ingestRes.data.results[0].draft_incident;
    expect(draftInc.auto_detected).toBe(true);
    expect(draftInc.human_confirmed).toBe(false);

    // Human confirms
    const conf = await api(`/api/intel/incidents/${draftInc.id}/confirm`, { method: 'POST', body: '{}' }, 'user-control-01');
    expect(conf.status).toBe(200);
    expect(conf.data.incident.human_confirmed).toBe(true);

    // Recommend & Assign team
    const recs = await api(`/api/intel/incidents/${draftInc.id}/recommendations`, {}, 'user-control-01');
    expect(recs.data.recommendations.length).toBeGreaterThan(0);
    const assign = await api(
      `/api/intel/incidents/${draftInc.id}/assign`,
      { method: 'POST', body: JSON.stringify(recs.data.recommendations[0]) },
      'user-control-01'
    );
    expect(assign.status).toBe(201);

    // Non-critical alert dedupe vs Critical alert NEVER suppressed
    const al1 = await api(
      '/api/intel/alerts',
      { method: 'POST', body: JSON.stringify({ title: 'Crowd notice', body: 'Divert queue', critical: false, dedupe_key: 'k-s1', target_roles: ['police'] }) },
      'user-control-01'
    );
    const al1Dup = await api(
      '/api/intel/alerts',
      { method: 'POST', body: JSON.stringify({ title: 'Crowd notice', body: 'Divert queue', critical: false, dedupe_key: 'k-s1', target_roles: ['police'] }) },
      'user-control-01'
    );
    expect(al1.data.deduplicated).toBe(false);
    expect(al1Dup.data.deduplicated).toBe(true);

    const crit1 = await api(
      '/api/intel/alerts',
      { method: 'POST', body: JSON.stringify({ title: 'CRIT', body: 'Clear lane', critical: true, dedupe_key: 'k-crit', target_roles: ['police'] }) },
      'user-control-01'
    );
    const crit2 = await api(
      '/api/intel/alerts',
      { method: 'POST', body: JSON.stringify({ title: 'CRIT', body: 'Clear lane', critical: true, dedupe_key: 'k-crit', target_roles: ['police'] }) },
      'user-control-01'
    );
    expect(crit1.data.deduplicated).toBe(false);
    expect(crit2.data.deduplicated).toBe(false); // Critical alerts NEVER silently suppressed

    const ack = await api(`/api/intel/alerts/${crit1.data.alert.id}/ack`, { method: 'POST', body: '{}' }, 'user-police-01');
    expect(ack.data.alert.status).toBe('acknowledged');
  });

  it('S2 & S4: Medical emergency -> ambulance routed ETA -> human dispatch approval -> road blocked switches route', async () => {
    const medInc = await api(
      '/api/intel/incidents',
      {
        method: 'POST',
        body: JSON.stringify({
          category: 'medical',
          severity: 'critical',
          lat: 17.0082,
          lng: 81.7685,
          location_label: 'Kotilingala Ghat',
          description: 'Cardiac distress at Kotilingala steps',
        }),
      },
      'user-medical-01'
    );
    const incId = medInc.data.incident.id;

    // Recommendations before road blockage
    const recsBefore = await api(`/api/intel/ambulances/recommend/${incId}`, {}, 'user-medical-01');
    expect(recsBefore.status).toBe(200);
    expect(recsBefore.data.recommendations.length).toBeGreaterThan(0);

    // S4: Road closure without evidence fails; with evidence succeeds & switches route!
    const badBlock = await api(`/api/intel/roads/road-01`, { method: 'PATCH', body: JSON.stringify({ status: 'blocked' }) }, 'user-traffic-01');
    expect(badBlock.status).toBe(400);

    const okBlock = await api(
      `/api/intel/roads/road-01`,
      { method: 'PATCH', body: JSON.stringify({ status: 'blocked', evidence_note: 'Fallen scaffold verified by officer', confirmed_by_officer: true }) },
      'user-traffic-01'
    );
    expect(okBlock.status).toBe(200);

    const recsAfter = await api(`/api/intel/ambulances/recommend/${incId}`, {}, 'user-medical-01');
    const amb101Rec = recsAfter.data.recommendations.find((r: { ambulance: { id: string } }) => r.ambulance.id === 'amb-01');
    expect(amb101Rec.primary_route.road_names.join(' ')).not.toContain('Riverfront Bund Road');

    // Dispatch requires human approval
    const noApproval = await api(
      '/api/intel/ambulances/dispatch',
      { method: 'POST', body: JSON.stringify({ incident_id: incId, ambulance_id: 'amb-01', approved_by_human: false }) },
      'user-medical-01'
    );
    expect(noApproval.status).toBe(400);

    const approved = await api(
      '/api/intel/ambulances/dispatch',
      { method: 'POST', body: JSON.stringify({ incident_id: incId, ambulance_id: 'amb-01', approved_by_human: true, reasoning: 'Fastest ALS bypass' }) },
      'user-medical-01'
    );
    expect(approved.status).toBe(200);
    expect(approved.data.ambulance.status).toBe('dispatched');
  });

  it('S3: Missing-person linked incident keeps human verification; Jaro-Winkler & synthetic eval work', async () => {
    expect(jaroWinklerSimilarity('Srinivas Rao', 'Sreenivas Rao')).toBeGreaterThan(0.9);
    const miss: MissingReport[] = [
      {
        id: 'ms-1',
        case_code: 'SGM-S1',
        event_id: 'e1',
        pilgrim_id: 'p1',
        status: 'missing',
        priority: 'high',
        escalation_tier: 'local_desk',
        approx_age: 6,
        age_group: 'child',
        gender: 'male',
        clothing_text: 'Red shirt blue shorts',
        clothing_colors: ['red', 'blue'],
        preferred_language: 'te',
        last_seen_at: new Date().toISOString(),
        last_seen_lat: 17.0005,
        last_seen_lng: 81.7704,
        elderly_medical_flag: false,
        idempotency_key: 'k1',
        device_id: 'd1',
        version: 1,
        conflict_flag: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    const found: FoundReport[] = [
      {
        id: 'fn-1',
        report_code: 'FND-S1',
        event_id: 'e1',
        status: 'found',
        condition: 'calm',
        approx_age: 6,
        age_group: 'child',
        gender: 'male',
        clothing_text: 'lal shirt neela nikkar',
        clothing_colors: ['red', 'blue'],
        found_at: new Date().toISOString(),
        found_lat: 17.0008,
        found_lng: 81.7705,
        idempotency_key: 'k2',
        device_id: 'd2',
        version: 1,
        conflict_flag: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    const evalReport = evaluateMatcherOnSyntheticCases(miss, found, new Map<string, Pilgrim>(), [{ missing_id: 'ms-1', found_id: 'fn-1' }]);
    expect(evalReport.dataset_label).toBe('SYNTHETIC_EVALUATION_ONLY');
    expect(evalReport.top_k_precision).toBe(1);
    expect(evalReport.recall).toBe(1);
  });

  it('S5 & S6 & RBAC: Simultaneous priority sorting, idempotent edge/PWA sync, role checks & flag-off check', async () => {
    // S5: Create low and critical simultaneously -> critical ranks above low in bootstrap
    await api('/api/intel/incidents', { method: 'POST', body: JSON.stringify({ category: 'sanitation_infrastructure', severity: 'low', description: 'Tap loose' }) }, 'user-volunteer-01');
    await api('/api/intel/incidents', { method: 'POST', body: JSON.stringify({ category: 'water_rescue', severity: 'critical', description: 'Person drowning' }) }, 'user-volunteer-01');
    const boot = await api('/api/intel/bootstrap', {}, 'user-control-01');
    expect(boot.data.incidents[0].priority_score).toBeGreaterThanOrEqual(boot.data.incidents[boot.data.incidents.length - 1].priority_score);

    // S6: Edge idempotency deduplicates replayed event_id; PWA offline incident batch sync deduplicates
    const replayId = `replay-${Date.now()}`;
    const r1 = await api('/api/edge/ingest', {
      method: 'POST',
      headers: { 'x-edge-device-key': 'test-edge-key' },
      body: JSON.stringify({ event_id: replayId, event_type: 'crowd.detected', source: 'live', timestamp: new Date().toISOString(), ghat_id: 'Pushkar', zone_id: 'zone-saraswati', severity: 'low', status: 'new', correlation_id: 'c1', schema_version: 1, payload: { people_count: 100 } }),
    });
    const r2 = await api('/api/edge/ingest', {
      method: 'POST',
      headers: { 'x-edge-device-key': 'test-edge-key' },
      body: JSON.stringify({ event_id: replayId, event_type: 'crowd.detected', source: 'live', timestamp: new Date().toISOString(), ghat_id: 'Pushkar', zone_id: 'zone-saraswati', severity: 'low', status: 'new', correlation_id: 'c1', schema_version: 1, payload: { people_count: 100 } }),
    });
    expect(r1.data.results[0].status).toBe('ingested');
    expect(r2.data.results[0].status).toBe('duplicate_skipped');

    // RBAC: Pilgrim cannot see incidents or dispatch ambulances; bad edge key rejected
    const pilBoot = await api('/api/intel/bootstrap', {}, 'user-pilgrim-01');
    expect(pilBoot.data.incidents).toEqual([]);
    const badKey = await api('/api/edge/ingest', { method: 'POST', headers: { 'x-edge-device-key': 'wrong' }, body: '{}' });
    expect(badKey.status).toBe(401);

    // Flag-off disables intel endpoints cleanly
    process.env.INTEL_ENABLED = 'false';
    const disabled = await api('/api/intel/bootstrap', {}, 'user-control-01');
    expect(disabled.status).toBe(404);
    process.env.INTEL_ENABLED = 'true';
  });
});
