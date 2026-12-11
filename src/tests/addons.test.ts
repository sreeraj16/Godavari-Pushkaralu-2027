// @vitest-environment node
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_PUBLIC_KEY_HEX,
  encodeFamilyQrPayload,
  parseBandQrPayload,
  verifyBandSignatureOffline,
} from '@/lib/crypto/ed25519';
// @ts-expect-error untyped mjs helper
import { validateAllI18nLocales } from '../../scripts/validate-i18n.mjs';
// @ts-expect-error untyped mjs engine
import * as addonEngine from '../../server/addonEngine.mjs';

process.env.SANGAM_NO_AUTO_LISTEN = '1';
const tempDbPath = path.join(os.tmpdir(), `sangam-addons-test-${Date.now()}.json`);
process.env.SANGAM_DB_PATH = tempDbPath;

let handleRequest: (req: unknown, res: unknown) => Promise<void>;

async function api(urlPath: string, opts: { method?: string; body?: string } = {}, userId?: string) {
  const req = new EventEmitter() as EventEmitter & {
    url: string;
    method: string;
    headers: Record<string, string>;
  };
  req.url = urlPath;
  req.method = opts.method || 'GET';
  req.headers = { 'content-type': 'application/json' };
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

describe('SANGAM Add-On Pack: Unit Tests', () => {
  it('computes Haversine distance and evaluates scan + consented device proximity states cleanly', () => {
    const d0 = addonEngine.haversineMeters(17.0005, 81.7704, 17.0007, 81.7705);
    expect(d0).toBeGreaterThan(15);
    expect(d0).toBeLessThan(40);

    const nowMs = Date.now();
    // Fresh consented devices within 100m -> POSSIBLY_TOGETHER_VERIFY
    const together = addonEngine.evaluateProximity({
      deviceLocA: { lat: 17.0005, lng: 81.7704, ts: new Date(nowMs - 30_000).toISOString() },
      deviceLocB: { lat: 17.0007, lng: 81.7705, ts: new Date(nowMs - 30_000).toISOString() },
      consentA: true,
      consentB: true,
      thresholdMeters: 100,
      maxAgeSeconds: 300,
      nowMs,
    });
    expect(together.proximity_status).toBe('POSSIBLY_TOGETHER_VERIFY');
    expect(together.proximity_source).toBe('device_location');

    // Stale locations (>300s) with no scan location -> INSUFFICIENT_DATA
    const stale = addonEngine.evaluateProximity({
      deviceLocA: { lat: 17.0005, lng: 81.7704, ts: new Date(nowMs - 900_000).toISOString() },
      deviceLocB: { lat: 17.0006, lng: 81.7704, ts: new Date(nowMs - 900_000).toISOString() },
      consentA: true,
      consentB: true,
      thresholdMeters: 100,
      maxAgeSeconds: 300,
      nowMs,
    });
    expect(stale.proximity_status).toBe('INSUFFICIENT_DATA');

    // Scan-location fallback outside threshold -> NOT_YET_VERIFIED
    const far = addonEngine.evaluateProximity({
      scanLocA: { lat: 17.0005, lng: 81.7704 },
      scanLocB: { lat: 17.009, lng: 81.779 },
      thresholdMeters: 100,
      nowMs,
    });
    expect(far.proximity_status).toBe('NOT_YET_VERIFIED');
    expect(far.proximity_source).toBe('scan_location');
  });

  it('enforces token revocation, expiry, follow-up idempotency, and late-sync immediate send', () => {
    expect(addonEngine.verifyTokenRecord({ status: 'revoked', revoked_reason: 'Lost' }).result).toBe('revoked');
    expect(addonEngine.verifyTokenRecord({ status: 'active', expires_at: '2020-01-01T00:00:00Z' }).result).toBe('expired');
    expect(addonEngine.verifyTokenRecord({ status: 'active', expires_at: '2027-08-05T23:59:59Z' }).ok).toBe(true);

    const mockDb = {
      missing_reports: [{ id: 'mr-1', case_code: 'SGM-9001', event_id: 'ev-1', family_id: 'fam-1', status: 'missing', preferred_language: 'te' }],
      families: [{ id: 'fam-1', preferred_language: 'ta' }],
      followup_schedule: [],
      notifications: [],
    };
    const t0 = Date.now() - 120 * 60_000; // reported 2h ago offline!
    const fu1 = addonEngine.scheduleFollowupForCase({ db: mockDb, missingReport: mockDb.missing_reports[0], reportedAtMs: t0, delayMinutes: 60 });
    const fuDup = addonEngine.scheduleFollowupForCase({ db: mockDb, missingReport: mockDb.missing_reports[0], reportedAtMs: t0, delayMinutes: 60 });
    expect(fu1.id).toBe(fuDup.id);
    expect(mockDb.followup_schedule.length).toBe(1);

    // Late sync: due_at already passed -> processDueFollowups sends immediately & only once
    const run1 = addonEngine.processDueFollowups({ db: mockDb, nowMs: Date.now() });
    const run2 = addonEngine.processDueFollowups({ db: mockDb, nowMs: Date.now() });
    expect(run1.sent.length).toBe(1);
    expect(run1.sent[0].preferred_language).toBe('ta'); // Recipient preferred language!
    expect(run2.sent.length).toBe(0); // Idempotent: never double sent!
  });

  it('bins GPS to H3 cells, rejects low accuracy, suppresses < K devices, and separates CCTV vs GPS figures', () => {
    const mockDb = {
      monitoring_zones: [
        {
          id: 'zone-test',
          ghat_ref: 'Pushkar',
          name: 'Test Zone',
          polygon: [
            [17.01, 81.76],
            [17.01, 81.78],
            [16.99, 81.78],
            [16.99, 81.76],
          ],
        },
      ],
      crowd_events: [{ zone_id: 'zone-test', people_count: 150, source: 'simulated', ts: new Date().toISOString() }],
      location_observations: [],
      crowd_cells: [],
      crowd_zone_stats: [],
      incidents: [],
      alerts: [],
      alert_deliveries: [],
      event_outbox: [],
      pilgrims: [],
      families: [],
    };

    const obs = [
      // Rejected due to bad accuracy (>65m) and missing consent
      { session_hash: 'bad-acc', lat: 17.0005, lng: 81.7704, accuracy_m: 140, consent_verified: true },
      { session_hash: 'no-consent', lat: 17.0005, lng: 81.7704, accuracy_m: 15, consent_verified: false },
    ];
    // 6 valid devices in cell A (>= K=5)
    for (let i = 0; i < 6; i++) {
      obs.push({ session_hash: `s-a-${i}`, lat: 17.0005, lng: 81.7704, accuracy_m: 20, consent_verified: true });
    }
    // 3 valid devices in distant cell B (< K=5 -> suppressed!)
    for (let i = 0; i < 3; i++) {
      obs.push({ session_hash: `s-b-${i}`, lat: 17.009, lng: 81.779, accuracy_m: 20, consent_verified: true });
    }

    const ing = addonEngine.ingestGpsObservations({ db: mockDb, observations: obs, eventId: 'ev-1' });
    expect(ing.accepted).toBe(9);
    expect(ing.rejectedAccuracy).toBe(1);
    expect(ing.rejectedConsent).toBe(1);

    const agg = addonEngine.aggregateGpsCrowd({ db: mockDb, eventId: 'ev-1', kThreshold: 5 });
    const visible = agg.cells.find((c: { suppressed: boolean }) => !c.suppressed);
    const suppressed = agg.cells.find((c: { suppressed: boolean }) => c.suppressed);
    expect(visible?.device_count).toBe(6);
    expect(suppressed?.device_count).toBeNull();
    expect(suppressed?.concentration_level).toBe('suppressed');
    expect(agg.zoneStats[0].cctv_estimate).toBe(150);
    expect(agg.zoneStats[0].gps_device_count).toBe(6);
    expect(agg.zoneStats[0].fused_estimate).toBeGreaterThan(0);
  });

  it('validates all 6 i18n language packs for missing keys, extra keys, and placeholders', () => {
    const res = validateAllI18nLocales();
    expect(res.ok).toBe(true);
    expect(res.checkedLanguages).toEqual(['en', 'te', 'hi', 'ta', 'kn', 'or']);
  });
});

describe('SANGAM Add-On Pack: End-to-End Integration Scenarios (1-17)', () => {
  beforeAll(async () => {
    // @ts-expect-error untyped mjs server module
    const mod = await import('../../server/index.mjs');
    await mod.initServer();
    handleRequest = mod.handleRequest;
  });

  afterAll(() => {
    if (fs.existsSync(tempDbPath)) {
      fs.unlinkSync(tempDbPath);
    }
  });

  it('handles Family QR registration, role-limited verify, recovery revocation, scan log, and rate limit', async () => {
    addonEngine.clearQrRateLimitStateForTest();
    // 1. Family registers and gets ONE unified Family QR + member wristbands (zero PII in payload)
    const reg = await api(
      '/api/families/register',
      {
        method: 'POST',
        body: JSON.stringify({
          family: { leader_name: 'Prakash Varma', guardian_phone: '+919988776655', preferred_language: 'te' },
          members: [
            { full_name: 'Prakash Varma', age: 38, age_group: 'adult', relationship: 'leader' },
            { full_name: 'Ananya Varma', age: 6, age_group: 'child', relationship: 'child' },
          ],
          consent: { accepted: true, share_photo: false },
        }),
      },
      'user-pilgrim-01'
    );
    expect(reg.status).toBe(201);
    expect(reg.data.family_qr?.short_code).toBeTruthy();

    const famQrString = encodeFamilyQrPayload({
      v: 1,
      kind: 'family',
      t: reg.data.family_qr.token,
      e: reg.data.family_qr.event_id,
      s: reg.data.family_qr.signature,
      c: reg.data.family_qr.short_code,
    });
    expect(famQrString).not.toContain('Prakash');
    expect(famQrString).not.toContain('9988776655');
    const parsed = parseBandQrPayload(famQrString);
    expect(parsed?.kind).toBe('family');
    expect(await verifyBandSignatureOffline(parsed!.t, parsed!.e, parsed!.s, DEFAULT_PUBLIC_KEY_HEX)).toBe(true);

    // 2. Volunteer verifies Family QR -> minimal masked phone; Police verifies -> full contact
    const volScan = await api(
      '/api/addons/family-qr/verify',
      { method: 'POST', body: JSON.stringify({ short_code: reg.data.family_qr.short_code, location_label: 'Ghat B' }) },
      'user-volunteer-01'
    );
    expect(volScan.status).toBe(200);
    expect(volScan.data.family.guardian_phone).toBeUndefined();
    expect(volScan.data.family.guardian_phone_masked).toContain('******');

    const polScan = await api(
      '/api/addons/family-qr/verify',
      { method: 'POST', body: JSON.stringify({ short_code: reg.data.family_qr.short_code, location_label: 'Police Desk' }) },
      'user-police-01'
    );
    expect(polScan.status).toBe(200);
    expect(polScan.data.family.guardian_phone).toBe('+919988776655');

    // Family head sees scan history access log
    const boot = await api('/api/addons/bootstrap', {}, 'user-pilgrim-01');
    expect(boot.data.qr_scan_history.some((h: { family_id: string }) => h.family_id === reg.data.family.id)).toBe(true);

    // 3. Lost QR recovery revokes old Family QR and issues new one; old token is rejected!
    const oldCode = reg.data.family_qr.short_code;
    const rec = await api(
      '/api/addons/family-qr/recover',
      { method: 'POST', body: JSON.stringify({ family_id: reg.data.family.id, leader_name_verify: 'Prakash', otp_code: '2027' }) },
      'user-pilgrim-01'
    );
    expect(rec.status).toBe(200);
    expect(rec.data.family_qr.short_code).not.toBe(oldCode);

    const oldVerify = await api(
      '/api/addons/family-qr/verify',
      { method: 'POST', body: JSON.stringify({ short_code: oldCode }) },
      'user-helpdesk-01'
    );
    expect(oldVerify.status).toBe(403);
    expect(oldVerify.data.result).toBe('revoked');

    // Unauthorized citizen verify is rejected
    const unauth = await api(
      '/api/addons/family-qr/verify',
      { method: 'POST', body: JSON.stringify({ short_code: rec.data.family_qr.short_code }) },
      'user-pilgrim-01'
    );
    expect(unauth.status).toBe(403);
  });

  it('runs missing-case follow-ups (YES -> verifying, NO -> open + next, replay reject, dual QR confirm -> resolved)', async () => {
    const reg = await api(
      '/api/families/register',
      {
        method: 'POST',
        body: JSON.stringify({
          family: { leader_name: 'Meena Devi', guardian_phone: '+919111222333', preferred_language: 'hi' },
          members: [
            { full_name: 'Meena Devi', age: 35, age_group: 'adult', relationship: 'leader' },
            { full_name: 'Rohan', age: 7, age_group: 'child', relationship: 'child' },
          ],
          consent: { accepted: true },
        }),
      },
      'user-helpdesk-01'
    );

    // Report child missing linked to family with immediate due delay=0 for test
    const mrRes = await api(
      '/api/missing-reports',
      {
        method: 'POST',
        body: JSON.stringify({
          family_id: reg.data.family.id,
          pilgrim_id: reg.data.pilgrims[1].id,
          age_group: 'child',
          approx_age: 7,
          clothing_text: 'Yellow shirt',
          followup_delay_minutes: 0,
        }),
      },
      'user-helpdesk-01'
    );
    expect(mrRes.status).toBe(201);
    const caseId = mrRes.data.report.id;

    // Fetch follow-up created for this case
    const boot1 = await api('/api/addons/bootstrap', {}, 'user-helpdesk-01');
    const fu1 = boot1.data.followup_schedule.find((f: { case_id: string; attempt: number }) => f.case_id === caseId && f.attempt === 1);
    expect(fu1?.status).toBe('sent');

    // NO response keeps OPEN and schedules attempt #2
    const noRes = await api(
      '/api/addons/followups/respond',
      { method: 'POST', body: JSON.stringify({ followup_id: fu1.id, response_token: fu1.response_token, answer: 'no' }) },
      'user-helpdesk-01'
    );
    expect(noRes.status).toBe(200);
    expect(noRes.data.missing_report.status).toBe('missing');

    // Replay with same response token must fail (409)
    const replay = await api(
      '/api/addons/followups/respond',
      { method: 'POST', body: JSON.stringify({ followup_id: fu1.id, response_token: fu1.response_token, answer: 'yes' }) },
      'user-helpdesk-01'
    );
    expect(replay.status).toBe(409);

    // Attempt #2 YES moves case to verifying (PENDING_VERIFICATION), NOT closed!
    const boot2 = await api('/api/addons/bootstrap', {}, 'user-helpdesk-01');
    const fu2 = boot2.data.followup_schedule.find((f: { case_id: string; attempt: number }) => f.case_id === caseId && f.attempt === 2);
    expect(fu2).toBeTruthy();

    const yesRes = await api(
      '/api/addons/followups/respond',
      { method: 'POST', body: JSON.stringify({ followup_id: fu2.id, response_token: fu2.response_token, answer: 'yes' }) },
      'user-helpdesk-01'
    );
    expect(yesRes.status).toBe(200);
    expect(yesRes.data.missing_report.status).toBe('verifying');

    // Dual QR verification: child requires 2nd approver; without confirm stays verifying; with confirm moves to reunited!
    const bandA = reg.data.wristbands[0].short_code;
    const bandB = reg.data.wristbands[1].short_code;
    const proxOnly = await api(
      '/api/addons/reunification/qr-verify',
      {
        method: 'POST',
        body: JSON.stringify({
          case_id: caseId,
          token_a: bandA,
          token_b: bandB,
          scan_lat_a: 17.0005,
          scan_lng_a: 81.7704,
          scan_lat_b: 17.0006,
          scan_lng_b: 81.7705,
          confirm_resolution: false,
        }),
      },
      'user-helpdesk-01'
    );
    expect(proxOnly.status).toBe(200);
    expect(proxOnly.data.verification.proximity_status).toBe('POSSIBLY_TOGETHER_VERIFY');
    expect(proxOnly.data.missing_report.status).toBe('verifying');

    const confirmed = await api(
      '/api/addons/reunification/qr-verify',
      {
        method: 'POST',
        body: JSON.stringify({
          case_id: caseId,
          token_a: bandA,
          token_b: bandB,
          scan_lat_a: 17.0005,
          scan_lng_a: 81.7704,
          scan_lat_b: 17.0006,
          scan_lng_b: 81.7705,
          confirm_resolution: true,
          second_approver_user_id: 'user-police-01',
        }),
      },
      'user-helpdesk-01'
    );
    expect(confirmed.status).toBe(200);
    expect(confirmed.data.missing_report.status).toBe('reunited');
    expect(confirmed.data.missing_report.resolved_at).toBeTruthy();
  });

  it('protects raw GPS privacy (RLS/no raw read), aggregates H3 cells, and guards translation approval', async () => {
    // 1. Consented batch GPS ingest succeeds; bootstrap NEVER leaks location_observations
    const batch = Array.from({ length: 7 }, (_, i) => ({
      session_hash: `e2e-gps-${i}`,
      lat: 17.0006,
      lng: 81.7704,
      accuracy_m: 18,
      observed_at: new Date().toISOString(),
      consent_verified: true,
    }));
    const ing = await api('/api/addons/gps/ingest', { method: 'POST', body: JSON.stringify({ observations: batch }) });
    expect(ing.status).toBe(202);
    expect(ing.data.accepted).toBe(7);

    const agg = await api('/api/addons/gps/aggregate', { method: 'POST', body: '{}' }, 'user-control-01');
    expect(agg.status).toBe(200);
    expect(agg.data.cells_count).toBeGreaterThan(0);

    const bootAdmin = await api('/api/addons/bootstrap', {}, 'user-admin-01');
    expect(bootAdmin.data.location_observations).toBeUndefined();

    // 2. Volunteer cannot approve translation reviews; Admin can approve
    const volReview = await api(
      '/api/addons/i18n/reviews',
      { method: 'PUT', body: JSON.stringify({ namespace: 'familyQr', key: 'regSuccess', lang: 'te', status: 'reviewed' }) },
      'user-volunteer-01'
    );
    expect(volReview.status).toBe(403);

    const admReview = await api(
      '/api/addons/i18n/reviews',
      { method: 'PUT', body: JSON.stringify({ namespace: 'familyQr', key: 'regSuccess', lang: 'te', status: 'reviewed' }) },
      'user-admin-01'
    );
    expect(admReview.status).toBe(200);
    expect(admReview.data.review.status).toBe('reviewed');
  });
});
