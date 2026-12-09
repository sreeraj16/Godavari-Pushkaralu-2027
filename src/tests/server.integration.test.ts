// @vitest-environment node
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyBandSignatureOffline } from '@/lib/crypto/ed25519';

process.env.SANGAM_NO_AUTO_LISTEN = '1';
const tempDbPath = path.join(os.tmpdir(), `sangam-test-${Date.now()}.json`);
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

describe('3. Permissions, Sync Conflicts, OTP Handover & Dual Approval Integration', () => {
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

  it('enforces RBAC: unauthenticated/pilgrims cannot search children or delete cases, and flags suspicious lookups', async () => {
    const pub = await api('/api/bootstrap');
    expect(pub.status).toBe(200);
    expect(pub.data.pilgrims).toEqual([]);
    expect(pub.data.missing_reports).toEqual([]);

    // Repeated denied wristband lookups trigger suspicious_flag on the 3rd attempt
    const r1 = await api('/api/wristbands/lookup', { method: 'POST', body: JSON.stringify({ short_code: 'AAA-111' }) }, 'user-pilgrim-01');
    expect(r1.status).toBe(403);
    const r2 = await api('/api/wristbands/lookup', { method: 'POST', body: JSON.stringify({ short_code: 'AAA-222' }) }, 'user-pilgrim-01');
    expect(r2.status).toBe(403);
    const r3 = await api('/api/wristbands/lookup', { method: 'POST', body: JSON.stringify({ short_code: 'AAA-333' }) }, 'user-pilgrim-01');
    expect(r3.status).toBe(403);
    expect(r3.data.suspicious_flag).toBe(true);

    // Volunteer cannot delete a missing case
    const delRes = await api('/api/missing-reports/miss-seed-01', { method: 'DELETE' }, 'user-volunteer-01');
    expect(delRes.status).toBe(403);

    // Public announcement rejects phone numbers
    const badAnn = await api(
      '/api/announcements',
      { method: 'POST', body: JSON.stringify({ text_en: 'Call +919848011223 now' }) },
      'user-helpdesk-01'
    );
    expect(badAnn.status).toBe(400);
  });

  it('preserves sync conflicts instead of silently overwriting and deduplicates idempotency keys', async () => {
    const idem = `idem-${Date.now()}`;
    const caseId = `miss-sync-${Date.now()}`;

    const s1 = await api(
      '/api/sync/batch',
      {
        method: 'POST',
        body: JSON.stringify({
          device_id: 'desk-a',
          items: [
            {
              idempotency_key: idem,
              entity_type: 'missing_reports',
              entity_id: caseId,
              operation: 'upsert',
              payload: {
                id: caseId,
                case_code: 'SGM-SYNC1',
                status: 'missing',
                age_group: 'child',
                gender: 'male',
                last_seen_at: new Date().toISOString(),
              },
              client_timestamp: new Date().toISOString(),
            },
          ],
        }),
      },
      'user-helpdesk-01'
    );
    expect(s1.status).toBe(200);
    expect(s1.data.results[0].status).toBe('applied');

    const sDup = await api(
      '/api/sync/batch',
      {
        method: 'POST',
        body: JSON.stringify({
          device_id: 'desk-a',
          items: [{ idempotency_key: idem, entity_type: 'missing_reports', entity_id: caseId, operation: 'upsert', payload: {}, client_timestamp: new Date().toISOString() }],
        }),
      },
      'user-helpdesk-01'
    );
    expect(sDup.data.results[0].status).toBe('duplicate_skipped');

    await api(`/api/missing-reports/${caseId}`, { method: 'PATCH', body: JSON.stringify({ status: 'matched' }) }, 'user-helpdesk-01');

    const sConflict = await api(
      '/api/sync/batch',
      {
        method: 'POST',
        body: JSON.stringify({
          device_id: 'desk-b',
          items: [
            {
              idempotency_key: `${idem}-conflict`,
              entity_type: 'missing_reports',
              entity_id: caseId,
              operation: 'status_update',
              expected_version: 1,
              payload: { status: 'verifying' },
              client_timestamp: new Date().toISOString(),
            },
          ],
        }),
      },
      'user-helpdesk-01'
    );
    expect(sConflict.data.results[0].status).toBe('conflict_flagged');
    expect(sConflict.data.results[0].conflict).toBe(true);
  });

  it('completes end-to-end registration, offline signature check, OTP handover & enforces two-person approval for a child', async () => {
    const reg = await api(
      '/api/families/register',
      {
        method: 'POST',
        body: JSON.stringify({
          family: { leader_name: 'Kiran Kumar', guardian_phone: '+919848077889' },
          members: [
            { full_name: 'Kiran Kumar', age: 36, age_group: 'adult', gender: 'male' },
            { full_name: 'Aarav Kumar', age: 5, age_group: 'child', gender: 'male' },
          ],
          consent: { accepted: true, share_photo: false },
        }),
      },
      'user-helpdesk-01'
    );
    expect(reg.status).toBe(201);
    const childBand = reg.data.wristbands[1];
    const sigOk = await verifyBandSignatureOffline(childBand.token, childBand.event_id, childBand.signature);
    expect(sigOk).toBe(true);

    const miss = await api(
      '/api/missing-reports',
      {
        method: 'POST',
        body: JSON.stringify({
          pilgrim_id: reg.data.pilgrims[1].id,
          family_id: reg.data.family.id,
          age_group: 'child',
          approx_age: 5,
          gender: 'male',
          clothing_text: 'Blue shirt',
        }),
      },
      'user-helpdesk-01'
    );
    expect(miss.status).toBe(201);

    const otp = await api(
      '/api/otp/create',
      {
        method: 'POST',
        body: JSON.stringify({
          pilgrim_id: reg.data.pilgrims[1].id,
          family_id: reg.data.family.id,
          missing_report_id: miss.data.report.id,
        }),
      },
      'user-helpdesk-01'
    );
    expect(otp.status).toBe(201);

    const ver = await api(
      '/api/otp/verify',
      { method: 'POST', body: JSON.stringify({ challenge_id: otp.data.challenge_id, code: otp.data.demo_hint_in_guardian_inbox }) },
      'user-helpdesk-01'
    );
    expect(ver.data.verified).toBe(true);

    const app1 = await api(
      '/api/reunifications/approve',
      {
        method: 'POST',
        body: JSON.stringify({
          missing_report_id: miss.data.report.id,
          otp_challenge_id: otp.data.challenge_id,
          approver_slot: 1,
        }),
      },
      'user-helpdesk-01'
    );
    expect(app1.data.reunification.status).toBe('pending_approval');

    const sameApp2 = await api(
      '/api/reunifications/approve',
      {
        method: 'POST',
        body: JSON.stringify({
          missing_report_id: miss.data.report.id,
          approver_slot: 2,
          second_approver_user_id: 'user-helpdesk-01',
        }),
      },
      'user-helpdesk-01'
    );
    expect(sameApp2.status).toBe(400);

    const app2 = await api(
      '/api/reunifications/approve',
      {
        method: 'POST',
        body: JSON.stringify({
          missing_report_id: miss.data.report.id,
          approver_slot: 2,
          second_approver_user_id: 'user-police-01',
        }),
      },
      'user-police-01'
    );
    expect(app2.status).toBe(200);
    expect(app2.data.reunification.status).toBe('completed');
    expect(app2.data.reunification.receipt_code).toMatch(/^RCPT-2027-/);
    expect(app2.data.missing_report.status).toBe('reunited');
  });
});
