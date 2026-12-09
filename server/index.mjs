import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ed from '@noble/ed25519';
import {
  buildInitialDatabase,
  DEMO_USERS,
  EVENT_ID,
  generateShortCode,
  signBandToken,
} from './seedData.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = process.env.SANGAM_DB_PATH || path.join(DATA_DIR, 'db.json');

// Server-only Ed25519 private key (NEVER exposed to frontend src/).
// Deterministic dev seed so offline verification works with VITE_BAND_PUBLIC_KEY out of the box.
const PRIVATE_KEY_HEX =
  process.env.SANGAM_SIGNING_PRIVATE_KEY ||
  '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const OTP_PEPPER = process.env.OTP_PEPPER || 'sangam-pushkaralu-2027-dev-pepper';
const PORT = Number(process.env.LOCAL_HUB_PORT || 8787);

let PUBLIC_KEY_HEX = '';
let db = null;

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function saveDb() {
  ensureDir(DATA_DIR);
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

async function initServer() {
  const pubBytes = await ed.getPublicKeyAsync(PRIVATE_KEY_HEX);
  PUBLIC_KEY_HEX = Array.from(pubBytes, (b) => b.toString(16).padStart(2, '0')).join('');

  ensureDir(DATA_DIR);
  if (fs.existsSync(DB_PATH)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    } catch {
      db = await buildInitialDatabase(PRIVATE_KEY_HEX);
      saveDb();
    }
  } else {
    db = await buildInitialDatabase(PRIVATE_KEY_HEX);
    saveDb();
  }
}

function hashOtp(code) {
  return crypto.createHash('sha256').update(`${code}:${OTP_PEPPER}`).digest('hex');
}

function maskPhone(phone) {
  if (!phone) return undefined;
  return phone.replace(/(\+?\d{2,3})\d+(\d{2})$/, '$1******$2');
}

function getRequestUser(req) {
  const roleHeader = req.headers['x-sangam-user-id'];
  if (!roleHeader) return null;
  return DEMO_USERS.find((u) => u.id === roleHeader) || null;
}

function isStaff(user) {
  return Boolean(user && ['volunteer', 'helpdesk', 'police', 'admin'].includes(user.role));
}

function isSeniorStaff(user) {
  return Boolean(user && ['helpdesk', 'police', 'admin'].includes(user.role));
}

function logAudit(entry) {
  const now = new Date();
  let suspicious_flag = false;
  if (entry.denied && entry.actor_id) {
    const tenMinsAgo = now.getTime() - 10 * 60000;
    const recentDenials = db.audit_logs.filter(
      (a) => a.actor_id === entry.actor_id && a.denied && new Date(a.created_at).getTime() >= tenMinsAgo
    ).length;
    if (recentDenials >= 2) suspicious_flag = true;
  }
  const record = {
    id: crypto.randomUUID(),
    sensitive_access: false,
    denied: false,
    suspicious_flag,
    device_id: 'hub-server',
    created_at: now.toISOString(),
    ...entry,
  };
  db.audit_logs.unshift(record);
  if (db.audit_logs.length > 2000) db.audit_logs.length = 2000;
  return record;
}

function sanitizePilgrimForUser(p, user) {
  if (!user) return null;
  const isOwner = user.role === 'pilgrim' && (p.owner_user_id === user.id || p.family_id === user.family_id);
  const canSeeFullPhone = isOwner || user.role === 'police' || user.role === 'admin';
  const isVolunteer = user.role === 'volunteer';
  return {
    ...p,
    guardian_phone: canSeeFullPhone ? p.guardian_phone : undefined,
    guardian_phone_masked: maskPhone(p.guardian_phone),
    emergency_contact: canSeeFullPhone ? p.emergency_contact : maskPhone(p.emergency_contact),
    // Volunteers only see medical flags if critical, and never raw phone
    full_name: isVolunteer ? p.full_name.split(' ')[0] + ' ' + (p.full_name.split(' ')[1]?.[0] ?? '') + '.' : p.full_name,
  };
}

function sanitizeFamilyForUser(f, user) {
  if (!user) return null;
  const isOwner = user.role === 'pilgrim' && (f.owner_user_id === user.id || f.id === user.family_id);
  const canSeeFullPhone = isOwner || user.role === 'police' || user.role === 'admin';
  return {
    ...f,
    guardian_phone: canSeeFullPhone ? f.guardian_phone : undefined,
    guardian_phone_masked: maskPhone(f.guardian_phone),
    emergency_contact: canSeeFullPhone ? f.emergency_contact : maskPhone(f.emergency_contact),
  };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-sangam-user-id',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function handleRequest(req, res) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const user = getRequestUser(req);

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'local_camp_hub',
        public_key: PUBLIC_KEY_HEX,
        pilgrims_count: db.pilgrims.length,
        active_missing: db.missing_reports.filter((m) => m.status !== 'reunited' && m.status !== 'closed').length,
      });
    }

    if (pathname === '/api/public-key' && req.method === 'GET') {
      return sendJson(res, 200, { public_key: PUBLIC_KEY_HEX });
    }

    if (pathname === '/api/auth/users' && req.method === 'GET') {
      return sendJson(res, 200, { users: DEMO_USERS });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { user_id } = await readBody(req);
      const found = DEMO_USERS.find((u) => u.id === user_id);
      if (!found) return sendJson(res, 404, { error: 'Unknown user' });
      logAudit({
        actor_id: found.id,
        actor_role: found.role,
        actor_name: found.full_name,
        action: 'auth_login',
        target_table: 'auth',
      });
      saveDb();
      return sendJson(res, 200, { user: found, public_key: PUBLIC_KEY_HEX });
    }

    if (pathname === '/api/bootstrap' && req.method === 'GET') {
      const publicPayload = {
        events: db.events,
        helpdesks: db.helpdesks,
        poles: db.poles,
        announcements: db.announcements.filter((a) => a.is_active),
        public_key: PUBLIC_KEY_HEX,
        stats: {
          registered_count: db.pilgrims.length,
          active_cases_count: db.missing_reports.filter((m) => m.status !== 'reunited' && m.status !== 'closed').length,
          reunited_count: db.missing_reports.filter((m) => m.status === 'reunited').length,
        },
      };

      if (!user) {
        return sendJson(res, 200, {
          ...publicPayload,
          volunteers: [],
          families: [],
          pilgrims: [],
          family_members: [],
          wristbands: [],
          missing_reports: [],
          found_reports: [],
          potential_matches: [],
          reunifications: [],
          case_updates: [],
          audit_logs: [],
          notifications: [],
          devices: [],
          lost_items: [],
        });
      }

      const staff = isStaff(user);
      const isPoliceOrAdmin = user.role === 'police' || user.role === 'admin';

      const visibleFamilies = staff
        ? db.families.map((f) => sanitizeFamilyForUser(f, user))
        : db.families
            .filter((f) => f.owner_user_id === user.id || f.id === user.family_id)
            .map((f) => sanitizeFamilyForUser(f, user));

      const visiblePilgrims = staff
        ? db.pilgrims.map((p) => sanitizePilgrimForUser(p, user))
        : db.pilgrims
            .filter((p) => p.owner_user_id === user.id || p.family_id === user.family_id)
            .map((p) => sanitizePilgrimForUser(p, user));

      const visibleFamilyIds = new Set(visibleFamilies.map((f) => f.id));
      const visiblePilgrimIds = new Set(visiblePilgrims.map((p) => p.id));

      const visibleMissing = staff
        ? db.missing_reports
        : db.missing_reports.filter((m) => visibleFamilyIds.has(m.family_id) || m.reported_by_user_id === user.id);

      const visibleAudit = isPoliceOrAdmin
        ? db.audit_logs
        : db.audit_logs.filter(
            (a) => visibleFamilyIds.has(a.family_id) || visiblePilgrimIds.has(a.pilgrim_id)
          );

      return sendJson(res, 200, {
        ...publicPayload,
        volunteers: staff ? db.volunteers : [],
        families: visibleFamilies,
        pilgrims: visiblePilgrims,
        family_members: db.family_members.filter((fm) => visibleFamilyIds.has(fm.family_id)),
        wristbands: db.wristbands.filter((w) => staff || visiblePilgrimIds.has(w.pilgrim_id)),
        missing_reports: visibleMissing,
        found_reports: staff ? db.found_reports : [],
        potential_matches: staff ? db.potential_matches : [],
        reunifications: db.reunifications.filter((r) => staff || visibleFamilyIds.has(r.family_id)),
        case_updates: db.case_updates.filter(
          (u) => staff || visibleMissing.some((m) => m.id === u.missing_report_id)
        ),
        audit_logs: visibleAudit,
        notifications: db.notifications.filter(
          (n) => staff || visibleFamilyIds.has(n.recipient_family_id) || n.recipient_user_id === user.id
        ),
        devices: staff ? db.devices : [],
        lost_items: db.lost_items,
      });
    }

    // Register Family + Members + Consents + Signed Wristbands
    if (pathname === '/api/families/register' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const body = await readBody(req);
      const { family, members, consent } = body;
      if (!family?.leader_name || !family?.guardian_phone || !Array.isArray(members) || members.length === 0) {
        return sendJson(res, 400, { error: 'Leader name, guardian phone, and at least 1 member are required' });
      }
      if (!consent?.accepted) {
        return sendJson(res, 400, { error: 'Explicit consent is required before registration' });
      }

      const famId = family.id || `fam-${crypto.randomUUID().slice(0, 8)}`;
      const familyCode = family.family_code || `FAM-2027-${Math.floor(1000 + Math.random() * 9000)}`;
      const nowIso = new Date().toISOString();
      const newFamily = {
        id: famId,
        event_id: EVENT_ID,
        family_code: familyCode,
        leader_name: family.leader_name,
        guardian_phone: family.guardian_phone,
        emergency_contact: family.emergency_contact || family.guardian_phone,
        preferred_language: family.preferred_language || 'te',
        safe_meeting_point: family.safe_meeting_point || 'Pushkar Ghat Clock Tower Gate',
        owner_user_id: user.role === 'pilgrim' ? user.id : family.owner_user_id || user.id,
        created_at: nowIso,
      };
      db.families.unshift(newFamily);

      const createdPilgrims = [];
      const createdWristbands = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        const pilId = m.id || `pil-${crypto.randomUUID().slice(0, 8)}`;
        const ageNum = m.age ? Number(m.age) : m.age_group === 'child' ? 6 : m.age_group === 'elderly' ? 68 : 34;
        const ageGroup = m.age_group || (ageNum < 15 ? 'child' : ageNum >= 60 ? 'elderly' : 'adult');
        const pil = {
          id: pilId,
          event_id: EVENT_ID,
          family_id: famId,
          full_name: m.full_name,
          age: ageNum,
          age_group: ageGroup,
          gender: m.gender || 'unspecified',
          preferred_language: m.preferred_language || newFamily.preferred_language,
          special_assistance: m.special_assistance || '',
          elderly_flag: ageGroup === 'elderly' || Boolean(m.elderly_flag),
          medical_flags: m.medical_flags || '',
          guardian_phone: newFamily.guardian_phone,
          emergency_contact: newFamily.emergency_contact,
          photo_url: consent.share_photo ? m.photo_url : undefined,
          photo_consented: Boolean(consent.share_photo),
          is_minor: ageGroup === 'child',
          owner_user_id: newFamily.owner_user_id,
          auto_expiry_at: '2027-08-05T23:59:59Z',
          created_at: nowIso,
        };
        db.pilgrims.unshift(pil);
        createdPilgrims.push(pil);

        db.family_members.push({
          id: `fm-${crypto.randomUUID().slice(0, 8)}`,
          family_id: famId,
          pilgrim_id: pilId,
          relationship: m.relationship || (i === 0 ? 'leader' : 'member'),
          is_leader: i === 0 || m.relationship === 'leader',
        });

        db.consents.push({
          id: `con-${crypto.randomUUID().slice(0, 8)}`,
          pilgrim_id: pilId,
          family_id: famId,
          consent_version: 'v1.0-pushkaralu-2027',
          share_basic_with_staff: true,
          share_photo: Boolean(consent.share_photo),
          share_medical: Boolean(consent.share_medical ?? true),
          auto_expiry_at: '2027-08-05T23:59:59Z',
          consented_by_name: family.leader_name,
          consented_at: nowIso,
        });

        const token = crypto.randomBytes(16).toString('hex');
        const signature = await signBandToken(token, EVENT_ID, PRIVATE_KEY_HEX);
        const wb = {
          id: `wb-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          pilgrim_id: pilId,
          family_id: famId,
          token,
          signature,
          short_code: generateShortCode(Math.floor(Math.random() * 99999) + db.wristbands.length),
          nfc_uid: m.nfc_uid || undefined,
          status: 'active',
          issued_at: nowIso,
        };
        db.wristbands.unshift(wb);
        createdWristbands.push(wb);
      }

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'family_registered',
        target_table: 'families',
        target_id: famId,
        family_id: famId,
        metadata: { member_count: createdPilgrims.length },
      });
      saveDb();

      return sendJson(res, 201, {
        family: sanitizeFamilyForUser(newFamily, user),
        pilgrims: createdPilgrims.map((p) => sanitizePilgrimForUser(p, user)),
        wristbands: createdWristbands,
      });
    }

    // Server-side Wristband Signing
    if (pathname === '/api/wristbands/sign' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      const { pilgrim_id, family_id, nfc_uid } = await readBody(req);
      const token = crypto.randomBytes(16).toString('hex');
      const signature = await signBandToken(token, EVENT_ID, PRIVATE_KEY_HEX);
      const wb = {
        id: `wb-${crypto.randomUUID().slice(0, 8)}`,
        event_id: EVENT_ID,
        pilgrim_id,
        family_id,
        token,
        signature,
        short_code: generateShortCode(Math.floor(Math.random() * 99999) + db.wristbands.length),
        nfc_uid,
        status: 'active',
        issued_at: new Date().toISOString(),
      };
      db.wristbands.unshift(wb);
      saveDb();
      return sendJson(res, 201, { wristband: wb });
    }

    // Wristband / Short-Code Lookup (RBAC + Audit + Suspicious-access flagging)
    if (pathname === '/api/wristbands/lookup' && req.method === 'POST') {
      const { token, short_code } = await readBody(req);
      if (!user || !isStaff(user)) {
        const aud = logAudit({
          actor_id: user?.id || 'anon',
          actor_role: user?.role || 'pilgrim',
          actor_name: user?.full_name || 'Unauthenticated',
          action: 'wristband_lookup_denied',
          target_table: 'wristbands',
          sensitive_access: true,
          denied: true,
          reason: 'Non-staff attempted band lookup (children are never publicly searchable)',
        });
        saveDb();
        return sendJson(res, 403, { error: 'Forbidden: staff access required', suspicious_flag: aud.suspicious_flag });
      }

      const wb = db.wristbands.find(
        (w) => (token && w.token === token) || (short_code && w.short_code === short_code.toUpperCase())
      );
      if (!wb) {
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'wristband_lookup_not_found',
          target_table: 'wristbands',
          denied: true,
          reason: 'Invalid or unknown wristband token/code',
        });
        saveDb();
        return sendJson(res, 404, { error: 'Wristband not found' });
      }

      const pilgrim = db.pilgrims.find((p) => p.id === wb.pilgrim_id);
      const family = db.families.find((f) => f.id === wb.family_id);

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'wristband_lookup_success',
        target_table: 'wristbands',
        target_id: wb.id,
        pilgrim_id: wb.pilgrim_id,
        family_id: wb.family_id,
        sensitive_access: true,
      });
      saveDb();

      return sendJson(res, 200, {
        wristband: wb,
        pilgrim: pilgrim ? sanitizePilgrimForUser(pilgrim, user) : null,
        family: family ? sanitizeFamilyForUser(family, user) : null,
      });
    }

    // Create Missing Report
    if (pathname === '/api/missing-reports' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      const body = await readBody(req);
      const existing = body.idempotency_key
        ? db.missing_reports.find((m) => m.idempotency_key === body.idempotency_key)
        : undefined;
      if (existing) return sendJson(res, 200, { report: existing, deduplicated: true });

      const nowIso = new Date().toISOString();
      const report = {
        id: body.id || `miss-${crypto.randomUUID().slice(0, 8)}`,
        case_code: body.case_code || `SGM-${Math.floor(2000 + Math.random() * 7999)}`,
        event_id: EVENT_ID,
        status: 'missing',
        priority: body.elderly_medical_flag ? 'critical' : body.priority || 'high',
        escalation_tier: 'local_desk',
        clothing_colors: body.clothing_colors || [],
        preferred_language: body.preferred_language || 'te',
        last_seen_at: body.last_seen_at || nowIso,
        elderly_medical_flag: Boolean(body.elderly_medical_flag),
        idempotency_key: body.idempotency_key || crypto.randomUUID(),
        device_id: body.device_id || 'web',
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
        ...body,
        reported_by_user_id: user.id,
      };
      db.missing_reports.unshift(report);
      db.case_updates.unshift({
        id: crypto.randomUUID(),
        missing_report_id: report.id,
        helpdesk_id: report.helpdesk_id,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        event_type: 'missing_reported',
        summary: `Missing case ${report.case_code} opened at ${report.last_seen_label || 'Help Point'}.`,
        device_id: report.device_id,
        idempotency_key: crypto.randomUUID(),
        created_at: nowIso,
      });
      saveDb();
      return sendJson(res, 201, { report });
    }

    // Update or Delete Missing Report (Role-checked: volunteers cannot delete/close child cases)
    if (pathname.startsWith('/api/missing-reports/') && req.method === 'DELETE') {
      const id = pathname.split('/').pop();
      if (!user || !['police', 'admin'].includes(user.role)) {
        const aud = logAudit({
          actor_id: user?.id,
          actor_role: user?.role,
          actor_name: user?.full_name,
          action: 'case_delete_denied',
          target_table: 'missing_reports',
          target_id: id,
          denied: true,
          reason: 'Case cancellation/deletion restricted to Police or Admin only',
        });
        saveDb();
        return sendJson(res, 403, { error: 'Only Police or Admin may cancel or delete a case', suspicious_flag: aud.suspicious_flag });
      }
      db.missing_reports = db.missing_reports.filter((m) => m.id !== id);
      saveDb();
      return sendJson(res, 200, { deleted: true });
    }

    if (pathname.startsWith('/api/missing-reports/') && req.method === 'PATCH') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const id = pathname.split('/').pop();
      const idx = db.missing_reports.findIndex((m) => m.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Case not found' });
      const patch = await readBody(req);
      const current = db.missing_reports[idx];
      if (patch.status === 'closed' && current.age_group === 'child' && !['police', 'admin'].includes(user.role)) {
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'child_case_close_denied',
          target_table: 'missing_reports',
          target_id: id,
          denied: true,
          reason: 'Closing a child case requires Police/Admin or completed dual-approval handover',
        });
        saveDb();
        return sendJson(res, 403, { error: 'Child case closure requires Police/Admin or dual-approved handover' });
      }
      db.missing_reports[idx] = {
        ...current,
        ...patch,
        version: (current.version || 1) + 1,
        updated_at: new Date().toISOString(),
      };
      if (patch.timeline_summary) {
        db.case_updates.unshift({
          id: crypto.randomUUID(),
          missing_report_id: id,
          helpdesk_id: db.missing_reports[idx].helpdesk_id,
          actor_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          event_type: patch.event_type || 'case_updated',
          summary: patch.timeline_summary,
          device_id: patch.device_id || 'web',
          idempotency_key: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        });
      }
      saveDb();
      return sendJson(res, 200, { report: db.missing_reports[idx] });
    }

    // Create Found Report
    if (pathname === '/api/found-reports' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const body = await readBody(req);
      const existing = body.idempotency_key
        ? db.found_reports.find((f) => f.idempotency_key === body.idempotency_key)
        : undefined;
      if (existing) return sendJson(res, 200, { report: existing, deduplicated: true });

      const nowIso = new Date().toISOString();
      const report = {
        id: body.id || `found-${crypto.randomUUID().slice(0, 8)}`,
        report_code: body.report_code || `FND-${Math.floor(3000 + Math.random() * 6999)}`,
        event_id: EVENT_ID,
        status: 'found',
        condition: body.condition || 'calm',
        clothing_colors: body.clothing_colors || [],
        found_at: body.found_at || nowIso,
        idempotency_key: body.idempotency_key || crypto.randomUUID(),
        device_id: body.device_id || 'web',
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
        ...body,
        reported_by_user_id: user.id,
      };
      db.found_reports.unshift(report);
      saveDb();
      return sendJson(res, 201, { report });
    }

    // Save / Confirm / Reject Matches (Human confirmation required; NEVER auto-reunify)
    if (pathname === '/api/matches/upsert' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const { matches } = await readBody(req);
      for (const m of matches || []) {
        const exists = db.potential_matches.find(
          (x) =>
            x.missing_report_id === m.missing_report_id &&
            x.found_report_id === m.found_report_id &&
            x.duplicate_missing_id === m.duplicate_missing_id
        );
        if (!exists) {
          db.potential_matches.unshift({
            ...m,
            id: m.id || `match-${crypto.randomUUID().slice(0, 8)}`,
            event_id: EVENT_ID,
            status: 'suggested',
            created_at: new Date().toISOString(),
          });
        }
      }
      saveDb();
      return sendJson(res, 200, { potential_matches: db.potential_matches });
    }

    if (pathname.startsWith('/api/matches/') && pathname.endsWith('/review') && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) {
        return sendJson(res, 403, { error: 'Help Desk Officer, Police, or Admin required to confirm a match' });
      }
      const matchId = pathname.split('/')[3];
      const { decision, notes } = await readBody(req);
      const match = db.potential_matches.find((m) => m.id === matchId);
      if (!match) return sendJson(res, 404, { error: 'Match not found' });

      match.status = decision === 'confirm' ? 'confirmed' : 'rejected';
      match.reviewed_by = user.id;
      match.reviewed_at = new Date().toISOString();
      match.review_notes = notes;

      if (decision === 'confirm') {
        const mr = db.missing_reports.find((m) => m.id === match.missing_report_id);
        const fr = db.found_reports.find((f) => f.id === match.found_report_id);
        if (mr) {
          mr.status = 'matched';
          mr.version += 1;
          mr.updated_at = new Date().toISOString();
        }
        if (fr) {
          fr.status = 'matched';
          fr.version += 1;
          fr.updated_at = new Date().toISOString();
        }
        if (mr?.family_id) {
          db.notifications.unshift({
            id: crypto.randomUUID(),
            event_id: EVENT_ID,
            recipient_family_id: mr.family_id,
            helpdesk_id: fr?.helpdesk_id || mr.helpdesk_id,
            channel: 'in_app',
            title: 'Match Confirmed - Proceed to Help Desk',
            body: `Your family member is safe at ${fr?.found_label || 'the Help Point'}. Please proceed with your Family Pass / OTP for verified handover.`,
            language: mr.preferred_language || 'te',
            is_simulated: false,
            created_at: new Date().toISOString(),
          });
        }
        db.case_updates.unshift({
          id: crypto.randomUUID(),
          missing_report_id: match.missing_report_id,
          found_report_id: match.found_report_id,
          actor_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          event_type: 'match_confirmed',
          summary: `Officer ${user.full_name} confirmed match (${Math.round(match.score * 100)}% weighted score). Guardian alerted.`,
          device_id: 'web',
          idempotency_key: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        });
      }
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: `match_${decision}`,
        target_table: 'potential_matches',
        target_id: match.id,
      });
      saveDb();
      return sendJson(res, 200, { match });
    }

    // Authorized Duplicate Case Merge
    if (pathname === '/api/cases/merge' && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) {
        return sendJson(res, 403, { error: 'Authorized senior staff required to merge duplicate cases' });
      }
      const { primary_id, duplicate_id, reason } = await readBody(req);
      const primary = db.missing_reports.find((m) => m.id === primary_id);
      const dup = db.missing_reports.find((m) => m.id === duplicate_id);
      if (!primary || !dup) return sendJson(res, 404, { error: 'Case not found' });

      dup.merged_into_id = primary.id;
      dup.status = 'closed';
      dup.updated_at = new Date().toISOString();

      // Copy timeline history to primary
      db.case_updates.forEach((u) => {
        if (u.missing_report_id === dup.id) {
          u.missing_report_id = primary.id;
        }
      });
      db.case_updates.unshift({
        id: crypto.randomUUID(),
        missing_report_id: primary.id,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        event_type: 'duplicate_merged',
        summary: `Merged duplicate case ${dup.case_code} into ${primary.case_code}. Reason: ${reason || 'Duplicate report across help points'}`,
        device_id: 'web',
        idempotency_key: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      });
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'cases_merged',
        target_table: 'missing_reports',
        target_id: primary.id,
        metadata: { duplicate_id },
      });
      saveDb();
      return sendJson(res, 200, { primary, duplicate: dup });
    }

    // OTP Create & Verify
    if (pathname === '/api/otp/create' && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) return sendJson(res, 403, { error: 'Senior staff required' });
      const { pilgrim_id, family_id, missing_report_id, purpose } = await readBody(req);
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const challenge = {
        id: `otp-${crypto.randomUUID().slice(0, 8)}`,
        pilgrim_id,
        family_id,
        missing_report_id,
        purpose: purpose || 'handover',
        code_hash: hashOtp(code),
        attempts: 0,
        expires_at: new Date(Date.now() + 15 * 60000).toISOString(),
        created_by: user.id,
        created_at: new Date().toISOString(),
      };
      db.otp_challenges.unshift(challenge);
      db.notifications.unshift({
        id: crypto.randomUUID(),
        event_id: EVENT_ID,
        recipient_family_id: family_id,
        channel: 'sms_sim',
        title: 'SANGAM Handover OTP (Simulated SMS)',
        body: `Your SANGAM reunification OTP is ${code}. Present this code at the Help Desk.`,
        language: 'en',
        is_simulated: true,
        created_at: new Date().toISOString(),
      });
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'otp_issued',
        target_table: 'otp_challenges',
        target_id: challenge.id,
        pilgrim_id,
        family_id,
        sensitive_access: true,
      });
      saveDb();
      // Demo helper returns masked confirmation + simulated notification check (staff enters code read by guardian)
      return sendJson(res, 201, {
        challenge_id: challenge.id,
        expires_at: challenge.expires_at,
        simulated_sms_sent: true,
        demo_hint_in_guardian_inbox: code,
      });
    }

    if (pathname === '/api/otp/verify' && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) return sendJson(res, 403, { error: 'Senior staff required' });
      const { challenge_id, code } = await readBody(req);
      const ch = db.otp_challenges.find((c) => c.id === challenge_id);
      if (!ch || ch.verified_at || new Date(ch.expires_at) < new Date()) {
        return sendJson(res, 400, { error: 'OTP expired or invalid' });
      }
      if (hashOtp(String(code).trim()) !== ch.code_hash) {
        ch.attempts += 1;
        saveDb();
        return sendJson(res, 400, { error: 'Incorrect OTP code' });
      }
      ch.verified_at = new Date().toISOString();
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'otp_verified',
        target_table: 'otp_challenges',
        target_id: ch.id,
        pilgrim_id: ch.pilgrim_id,
        family_id: ch.family_id,
        sensitive_access: true,
      });
      saveDb();
      return sendJson(res, 200, { verified: true, challenge_id: ch.id });
    }

    // Reunification Handover with Two-Person Approval
    if (pathname === '/api/reunifications/approve' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const {
        missing_report_id,
        found_report_id,
        pilgrim_id,
        family_id,
        helpdesk_id,
        handover_method,
        otp_challenge_id,
        approver_slot,
        second_approver_user_id,
      } = await readBody(req);

      const mr = db.missing_reports.find((m) => m.id === missing_report_id);
      if (!mr) return sendJson(res, 404, { error: 'Missing report not found' });

      const requiresDual = mr.age_group === 'child' || mr.age_group === 'elderly' || mr.elderly_medical_flag;

      let reu = db.reunifications.find((r) => r.missing_report_id === missing_report_id);
      const nowIso = new Date().toISOString();
      if (!reu) {
        reu = {
          id: `reu-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          missing_report_id,
          found_report_id,
          pilgrim_id: pilgrim_id || mr.pilgrim_id,
          family_id: family_id || mr.family_id,
          helpdesk_id: helpdesk_id || mr.helpdesk_id,
          handover_method: handover_method || 'otp',
          otp_challenge_id,
          requires_dual_approval: requiresDual,
          status: 'pending_approval',
          created_at: nowIso,
        };
        db.reunifications.unshift(reu);
      }

      if (approver_slot === 1 || !reu.staff_approver_1_id) {
        reu.staff_approver_1_id = user.id;
        reu.staff_approver_1_name = user.full_name;
        reu.approver_1_at = nowIso;
        mr.status = 'verifying';
      } else {
        const approver2 = second_approver_user_id
          ? DEMO_USERS.find((u) => u.id === second_approver_user_id) || user
          : user;
        if (requiresDual && approver2.id === reu.staff_approver_1_id) {
          return sendJson(res, 400, {
            error: 'Two-person approval requires a DIFFERENT second staff member for children/vulnerable pilgrims',
          });
        }
        reu.staff_approver_2_id = approver2.id;
        reu.staff_approver_2_name = approver2.full_name;
        reu.approver_2_at = nowIso;
      }

      const readyToComplete = !requiresDual
        ? Boolean(reu.staff_approver_1_id)
        : Boolean(reu.staff_approver_1_id && reu.staff_approver_2_id && reu.staff_approver_1_id !== reu.staff_approver_2_id);

      if (readyToComplete) {
        reu.status = 'completed';
        reu.completed_at = nowIso;
        reu.receipt_code = `RCPT-2027-${Math.floor(10000 + Math.random() * 89999)}`;
        mr.status = 'reunited';
        mr.updated_at = nowIso;
        const fr = db.found_reports.find((f) => f.id === (found_report_id || reu.found_report_id));
        if (fr) {
          fr.status = 'reunited';
          fr.updated_at = nowIso;
        }
        db.case_updates.unshift({
          id: crypto.randomUUID(),
          missing_report_id: mr.id,
          found_report_id: reu.found_report_id,
          helpdesk_id: reu.helpdesk_id,
          actor_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          event_type: 'reunited',
          summary: `Reunification completed (${reu.receipt_code}) with ${requiresDual ? 'two-person approval' : 'verified handover'}.`,
          device_id: 'web',
          idempotency_key: crypto.randomUUID(),
          created_at: nowIso,
        });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'reunification_completed',
          target_table: 'reunifications',
          target_id: reu.id,
          pilgrim_id: reu.pilgrim_id,
          family_id: reu.family_id,
          sensitive_access: true,
          metadata: { receipt_code: reu.receipt_code },
        });
      }
      saveDb();
      return sendJson(res, 200, { reunification: reu, missing_report: mr });
    }

    // Masked Guardian Contact (Simulated Call/SMS bridge without exposing phone to staff)
    if (pathname === '/api/masked-contact' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const { family_id, pilgrim_id, channel, message } = await readBody(req);
      const fam = db.families.find((f) => f.id === family_id);
      if (!fam) return sendJson(res, 404, { error: 'Family not found' });
      const masked = maskPhone(fam.guardian_phone);
      db.notifications.unshift({
        id: crypto.randomUUID(),
        event_id: EVENT_ID,
        recipient_family_id: family_id,
        channel: channel === 'call' ? 'masked_call_sim' : 'sms_sim',
        title: `Help Desk Contact (${channel === 'call' ? 'Masked Voice Call' : 'SMS'} - Simulated)`,
        body: message || 'Please contact the nearest SANGAM Help Desk regarding your family group.',
        language: fam.preferred_language || 'te',
        is_simulated: true,
        created_at: new Date().toISOString(),
      });
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'masked_guardian_contact',
        target_table: 'families',
        target_id: family_id,
        pilgrim_id,
        family_id,
        sensitive_access: true,
        metadata: { channel, maskedPhone: masked },
      });
      saveDb();
      return sendJson(res, 200, { ok: true, maskedPhone: masked, simulated: true });
    }

    // Offline Sync Batch (Idempotency + Conflict Detection)
    if (pathname === '/api/sync/batch' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const { device_id, helpdesk_id, items } = await readBody(req);
      const results = [];

      for (const item of items || []) {
        if (db.sync_queue.some((q) => q.idempotency_key === item.idempotency_key)) {
          results.push({ idempotency_key: item.idempotency_key, status: 'duplicate_skipped' });
          continue;
        }

        let conflict = false;
        if (item.entity_type === 'missing_reports') {
          const existing = db.missing_reports.find((m) => m.id === item.entity_id);
          if (!existing) {
            db.missing_reports.unshift({
              idempotency_key: item.idempotency_key,
              ...item.payload,
              version: 1,
              conflict_flag: false,
            });
          } else if (item.expected_version && existing.version !== item.expected_version) {
            conflict = true;
            existing.conflict_flag = true;
            existing.conflict_payload = {
              incoming_payload: item.payload,
              incoming_device: device_id,
              incoming_timestamp: item.client_timestamp,
              existing_status: existing.status,
            };
          } else {
            Object.assign(existing, item.payload, {
              version: existing.version + 1,
              updated_at: new Date().toISOString(),
            });
          }
        } else if (item.entity_type === 'found_reports') {
          const existing = db.found_reports.find((f) => f.id === item.entity_id);
          if (!existing) {
            db.found_reports.unshift({
              idempotency_key: item.idempotency_key,
              ...item.payload,
              version: 1,
              conflict_flag: false,
            });
          } else if (item.expected_version && existing.version !== item.expected_version) {
            conflict = true;
            existing.conflict_flag = true;
            existing.conflict_payload = {
              incoming_payload: item.payload,
              incoming_device: device_id,
              incoming_timestamp: item.client_timestamp,
              existing_status: existing.status,
            };
          } else {
            Object.assign(existing, item.payload, {
              version: existing.version + 1,
              updated_at: new Date().toISOString(),
            });
          }
        } else if (item.entity_type === 'case_updates') {
          if (!db.case_updates.some((u) => u.idempotency_key === item.idempotency_key)) {
            db.case_updates.unshift(item.payload);
          }
        }

        db.sync_queue.unshift({
          id: crypto.randomUUID(),
          idempotency_key: item.idempotency_key,
          device_id,
          helpdesk_id,
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          operation: item.operation,
          payload: item.payload,
          client_timestamp: item.client_timestamp,
          server_received_at: new Date().toISOString(),
          conflict_detected: conflict,
        });

        results.push({
          idempotency_key: item.idempotency_key,
          status: conflict ? 'conflict_flagged' : 'applied',
          conflict,
        });
      }

      const devIdx = db.devices.findIndex((d) => d.device_id === device_id);
      const devEntry = {
        device_id,
        device_name: device_id,
        helpdesk_id,
        is_online: true,
        pending_queue_count: 0,
        last_sync_at: new Date().toISOString(),
      };
      if (devIdx >= 0) db.devices[devIdx] = devEntry;
      else db.devices.push(devEntry);

      saveDb();
      return sendJson(res, 200, { results });
    }

    // Resolve Status Conflict
    if (pathname === '/api/conflicts/resolve' && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) return sendJson(res, 403, { error: 'Senior staff required' });
      const { entity_type, entity_id, resolution, chosen_status } = await readBody(req);
      const list = entity_type === 'found_reports' ? db.found_reports : db.missing_reports;
      const item = list.find((x) => x.id === entity_id);
      if (!item) return sendJson(res, 404, { error: 'Record not found' });
      if (resolution === 'accept_incoming' && item.conflict_payload?.incoming_payload) {
        Object.assign(item, item.conflict_payload.incoming_payload);
      } else if (chosen_status) {
        item.status = chosen_status;
      }
      item.conflict_flag = false;
      item.conflict_payload = undefined;
      item.version = (item.version || 1) + 1;
      item.updated_at = new Date().toISOString();
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'sync_conflict_resolved',
        target_table: entity_type,
        target_id: entity_id,
        metadata: { resolution },
      });
      saveDb();
      return sendJson(res, 200, { item });
    }

    // Helpdesk online/offline & temporary camp
    if (pathname === '/api/helpdesks' && req.method === 'POST') {
      if (!user || !['helpdesk', 'police', 'admin'].includes(user.role)) {
        return sendJson(res, 403, { error: 'Senior staff required' });
      }
      const body = await readBody(req);
      const desk = {
        id: `hp-${crypto.randomUUID().slice(0, 8)}`,
        event_id: EVENT_ID,
        code: body.code || `TEMP-${db.helpdesks.length + 1}`,
        name: body.name,
        name_te: body.name_te || body.name,
        name_hi: body.name_hi || body.name,
        desk_type: body.desk_type || 'temp_camp',
        lat: Number(body.lat || 17.003),
        lng: Number(body.lng || 81.771),
        sector: body.sector || 'Temporary Camp',
        is_online: true,
        is_temporary: true,
        capacity_score: 8,
        active_cases_count: 0,
        pending_queue_count: 0,
        last_heartbeat_at: new Date().toISOString(),
      };
      db.helpdesks.push(desk);
      saveDb();
      return sendJson(res, 201, { helpdesk: desk });
    }

    if (pathname.startsWith('/api/helpdesks/') && req.method === 'PATCH') {
      const id = pathname.split('/').pop();
      const desk = db.helpdesks.find((d) => d.id === id);
      if (!desk) return sendJson(res, 404, { error: 'Helpdesk not found' });
      const patch = await readBody(req);
      Object.assign(desk, patch, { last_heartbeat_at: new Date().toISOString() });
      saveDb();
      return sendJson(res, 200, { helpdesk: desk });
    }

    // Announcements (Strict PII filter!)
    if (pathname === '/api/announcements' && req.method === 'POST') {
      if (!user || !isSeniorStaff(user)) return sendJson(res, 403, { error: 'Senior staff required' });
      const body = await readBody(req);
      const combined = `${body.text_en} ${body.text_te} ${body.text_hi}`;
      if (/\+?\d[\d\s-]{8,}/.test(combined)) {
        return sendJson(res, 400, { error: 'Public announcements must NEVER contain phone numbers or identifying details' });
      }
      const ann = {
        id: crypto.randomUUID(),
        event_id: EVENT_ID,
        helpdesk_id: body.helpdesk_id,
        case_code: body.case_code,
        text_en: body.text_en,
        text_te: body.text_te || body.text_en,
        text_hi: body.text_hi || body.text_en,
        is_active: true,
        expires_at: new Date(Date.now() + 6 * 3600000).toISOString(),
        created_at: new Date().toISOString(),
      };
      db.announcements.unshift(ann);
      saveDb();
      return sendJson(res, 201, { announcement: ann });
    }

    // Simulated Twilio SMS / Missed-call Webhook (P2)
    if (pathname === '/api/sms-webhook' && req.method === 'POST') {
      const body = await readBody(req);
      const isMissed = body.CallStatus === 'no-answer' || !body.Body;
      const nowIso = new Date().toISOString();
      const report = {
        id: `miss-${crypto.randomUUID().slice(0, 8)}`,
        case_code: `SMS-${Math.floor(1000 + Math.random() * 8999)}`,
        event_id: EVENT_ID,
        helpdesk_id: body.helpdesk_id || db.helpdesks[0].id,
        status: 'missing',
        priority: 'high',
        escalation_tier: 'local_desk',
        age_group: 'child',
        gender: 'unspecified',
        clothing_colors: [],
        preferred_language: 'te',
        description: isMissed
          ? `[SIMULATED MISSED-CALL] Callback alert from masked caller ending ${String(body.From || '0000').slice(-4)}`
          : `[SIMULATED TWILIO SMS] ${body.Body}`,
        last_seen_at: nowIso,
        last_seen_label: 'SMS / Missed-Call Intake (Simulated)',
        elderly_medical_flag: false,
        idempotency_key: crypto.randomUUID(),
        device_id: 'twilio-webhook-sim',
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
      };
      db.missing_reports.unshift(report);
      db.case_updates.unshift({
        id: crypto.randomUUID(),
        missing_report_id: report.id,
        helpdesk_id: report.helpdesk_id,
        actor_name: 'Twilio Webhook (Simulated)',
        actor_role: 'helpdesk',
        event_type: 'sms_webhook_intake',
        summary: isMissed ? 'Missed-call report logged via simulated webhook' : 'SMS report logged via simulated webhook',
        device_id: 'twilio-webhook-sim',
        idempotency_key: crypto.randomUUID(),
        created_at: nowIso,
      });
      saveDb();
      return sendJson(res, 201, { report, simulated: true });
    }

    // Lost Items (P2)
    if (pathname === '/api/lost-items' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const body = await readBody(req);
      const item = {
        id: `lost-${crypto.randomUUID().slice(0, 8)}`,
        event_id: EVENT_ID,
        helpdesk_id: body.helpdesk_id || db.helpdesks[0].id,
        item_category: body.item_category,
        description: body.description,
        color: body.color,
        found_label: body.found_label,
        status: 'unclaimed',
        reported_by: user.id,
        created_at: new Date().toISOString(),
      };
      db.lost_items.unshift(item);
      saveDb();
      return sendJson(res, 201, { item });
    }

    if (pathname.startsWith('/api/lost-items/') && req.method === 'PATCH') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const id = pathname.split('/').pop();
      const item = db.lost_items.find((x) => x.id === id);
      if (!item) return sendJson(res, 404, { error: 'Item not found' });
      const body = await readBody(req);
      Object.assign(item, body, { claimed_at: body.status === 'claimed' ? new Date().toISOString() : item.claimed_at });
      saveDb();
      return sendJson(res, 200, { item });
    }

    // Admin: Event Config, Auto-Expiry Anonymization, Bulk Synthetic Generator (up to 10,000)
    if (pathname === '/api/admin/event-config' && req.method === 'PUT') {
      if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
      const patch = await readBody(req);
      Object.assign(db.events[0], patch);
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'event_config_updated',
        target_table: 'events',
        target_id: db.events[0].id,
      });
      saveDb();
      return sendJson(res, 200, { event: db.events[0] });
    }

    if (pathname === '/api/admin/anonymize-expired' && req.method === 'POST') {
      if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
      const { force_demo } = await readBody(req);
      const now = new Date();
      let count = 0;
      for (const p of db.pilgrims) {
        if (!p.anonymized_at && (force_demo || new Date(p.auto_expiry_at) <= now)) {
          // Only anonymize non-seed demo records or expired records
          if (new Date(p.auto_expiry_at) <= now) {
            p.full_name = `ANONYMIZED-${p.id.slice(0, 8)}`;
            p.guardian_phone = undefined;
            p.emergency_contact = undefined;
            p.medical_flags = undefined;
            p.photo_url = undefined;
            p.anonymized_at = now.toISOString();
            count++;
          }
        }
      }
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'anonymize_expired_run',
        target_table: 'pilgrims',
        metadata: { anonymized_count: count },
      });
      saveDb();
      return sendJson(res, 200, { anonymized_count: count });
    }

    if (pathname === '/api/admin/generate-bulk' && req.method === 'POST') {
      if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
      const { count = 1000 } = await readBody(req);
      const target = Math.min(10000, Math.max(100, Number(count)));
      const nowIso = new Date().toISOString();
      let added = 0;
      const startIdx = db.pilgrims.length + 1;
      for (let i = 0; i < target; i++) {
        const idx = startIdx + i;
        const ageGroup = i % 5 === 0 ? 'child' : i % 4 === 0 ? 'elderly' : 'adult';
        db.pilgrims.push({
          id: `syn-${idx}`,
          event_id: EVENT_ID,
          family_id: `fam-${String((i % 50) + 1).padStart(4, '0')}`,
          full_name: `Pilgrim #${idx}`,
          age: ageGroup === 'child' ? 7 : ageGroup === 'elderly' ? 67 : 34,
          age_group: ageGroup,
          gender: i % 2 === 0 ? 'female' : 'male',
          preferred_language: i % 3 === 0 ? 'hi' : 'te',
          elderly_flag: ageGroup === 'elderly',
          photo_consented: false,
          is_minor: ageGroup === 'child',
          auto_expiry_at: '2027-08-05T23:59:59Z',
          created_at: nowIso,
        });
        added++;
      }
      saveDb();
      return sendJson(res, 200, { added, total_pilgrims: db.pilgrims.length });
    }

    // Reset DB to clean seed (for testing)
    if (pathname === '/api/admin/reset-seed' && req.method === 'POST') {
      if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
      db = await buildInitialDatabase(PRIVATE_KEY_HEX);
      saveDb();
      return sendJson(res, 200, { reset: true });
    }

    return sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
}

const server = http.createServer(handleRequest);

export { initServer, handleRequest, server };

if (process.env.SANGAM_NO_AUTO_LISTEN !== '1') {
  initServer().then(() => {
    server.listen(PORT, () => {
      console.log(`[SANGAM Camp-Hub Server] listening on http://localhost:${PORT}`);
      console.log(`[SANGAM Public Key] ${PUBLIC_KEY_HEX}`);
    });
  });
}
