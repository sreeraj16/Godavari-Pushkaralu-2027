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
import {
  INITIAL_UNANSWERED,
  KNOWLEDGE_DOCUMENTS,
  OFFICIAL_SOURCES,
  PILGRIM_FACILITIES,
  SUPPORTED_LANGUAGES,
} from './assistantSeed.mjs';
import {
  findNearestFacilities,
  generateGeminiEmbedding,
  redactPii,
  resolveUserCoordinates,
  runAssistantQuery,
  submitMissingPersonConsentDraft,
} from './assistantPipeline.mjs';
import { buildIntelSeedData } from './intelSeed.mjs';
import {
  computeIncidentPriorityScore,
  createIncidentRecord,
  createIntelAlert,
  enqueueOutboxEvent,
  ingestCrowdEvent,
  ingestTrafficEvent,
  processOutboxEvents,
  rankAmbulancesForIncident,
  recommendIncidentAssignee,
  stepAmbulanceSimulator,
  validateSharedEvent,
} from './intelEngine.mjs';
import {
  aggregateGpsCrowd,
  cancelPendingFollowupsForCase,
  checkQrRateLimit,
  DEFAULT_ADDON_CONFIG,
  evaluateProximity,
  ingestGpsObservations,
  issueFamilyQrToken,
  processDueFollowups,
  purgeExpiredGpsObservations,
  respondToFollowup,
  sanitizeFamilyRecordForRole,
  scheduleFollowupForCase,
  signTokenPayload,
  verifyTokenRecord,
} from './addonEngine.mjs';
import {
  applyInitialGpsSeedAggregation,
  buildAddonSeedData,
  buildInitialTranslationReviews,
} from './addonSeed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load project .env for local server runs (without overriding explicit env vars or test harnesses)
if (!process.env.VITEST) {
  const envPath = path.resolve(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}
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
      if (!db.supported_languages) db.supported_languages = SUPPORTED_LANGUAGES;
      if (!db.official_information_sources) db.official_information_sources = OFFICIAL_SOURCES;
      if (!db.knowledge_documents) db.knowledge_documents = KNOWLEDGE_DOCUMENTS;
      if (!db.pilgrim_facilities) db.pilgrim_facilities = PILGRIM_FACILITIES;
      if (!db.assistant_conversations) db.assistant_conversations = [];
      if (!db.assistant_messages) db.assistant_messages = [];
      if (!db.assistant_escalations) db.assistant_escalations = [];
      if (!db.assistant_feedback) db.assistant_feedback = [];
      if (!db.assistant_unanswered) db.assistant_unanswered = INITIAL_UNANSWERED;
      if (!db.monitoring_zones) {
        Object.assign(db, buildIntelSeedData());
      }
      if (!db.family_qr_tokens) {
        const addonSeed = await buildAddonSeedData({
          families: db.families,
          missingReports: db.missing_reports,
          privateKeyHex: PRIVATE_KEY_HEX,
        });
        Object.assign(db, addonSeed);
        applyInitialGpsSeedAggregation(db);
      }
      if (!db.i18n_translation_reviews) {
        db.i18n_translation_reviews = buildInitialTranslationReviews();
      }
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
  return Boolean(
    user &&
      [
        'volunteer',
        'helpdesk',
        'police',
        'admin',
        'medical_team',
        'traffic_officer',
        'control_room',
        'event_admin',
      ].includes(user.role)
  );
}

function isSeniorStaff(user) {
  return Boolean(user && ['helpdesk', 'police', 'admin', 'control_room', 'event_admin'].includes(user.role));
}

function isControlStaff(user) {
  return Boolean(
    user &&
      ['helpdesk', 'police', 'admin', 'medical_team', 'traffic_officer', 'control_room', 'event_admin'].includes(
        user.role
      )
  );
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
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-sangam-user-id, x-edge-device-key',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function sendXml(res, status, xml) {
  res.writeHead(status, {
    'Content-Type': 'text/xml',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(xml);
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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
      const ct = req.headers['content-type'] || '';
      if (ct.includes('application/x-www-form-urlencoded')) {
        const params = new URLSearchParams(raw);
        return resolve(Object.fromEntries(params.entries()));
      }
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
      const intelEnabled = process.env.INTEL_ENABLED !== 'false';
      const users = intelEnabled
        ? DEMO_USERS
        : DEMO_USERS.filter((u) => ['pilgrim', 'volunteer', 'helpdesk', 'police', 'admin'].includes(u.role));
      return sendJson(res, 200, { users });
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
      const helpdeskCrowdStatus = {};
      for (const hd of db.helpdesks || []) {
        const nearbyZone = (db.monitoring_zones || []).find(
          (z) =>
            z.name.toLowerCase().includes((hd.name || '').split('-')[0].trim().toLowerCase()) ||
            Math.hypot((z.center?.lat || 0) - hd.lat, (z.center?.lng || 0) - hd.lng) < 0.004
        );
        const latestCrowd = nearbyZone
          ? (db.crowd_events || []).find((c) => c.zone_id === nearbyZone.id)
          : null;
        const blockedRoad = (db.roads || []).some(
          (r) => r.status === 'blocked' && r.name.toLowerCase().includes((hd.name || '').split(' ')[0].toLowerCase())
        );
        if (!hd.is_online || blockedRoad || latestCrowd?.risk_level === 'critical') {
          helpdeskCrowdStatus[hd.id] = 'closed';
        } else if (latestCrowd?.risk_level === 'high' || latestCrowd?.risk_level === 'moderate') {
          helpdeskCrowdStatus[hd.id] = 'crowded';
        } else {
          helpdeskCrowdStatus[hd.id] = 'open';
        }
      }

      const publicPayload = {
        events: db.events,
        helpdesks: db.helpdesks,
        poles: db.poles,
        announcements: db.announcements.filter((a) => a.is_active),
        public_key: PUBLIC_KEY_HEX,
        helpdesk_crowd_status: helpdeskCrowdStatus,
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

      const familyQr = await issueFamilyQrToken({
        db,
        eventId: EVENT_ID,
        familyId: famId,
        privateKeyHex: PRIVATE_KEY_HEX,
        issuedBy: user.id,
        expiresAt: family.expires_at || '2027-08-05T23:59:59Z',
      });

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'family_registered',
        target_table: 'families',
        target_id: famId,
        family_id: famId,
        metadata: { member_count: createdPilgrims.length, family_qr_short_code: familyQr.short_code },
      });
      saveDb();

      return sendJson(res, 201, {
        family: sanitizeFamilyForUser(newFamily, user),
        pilgrims: createdPilgrims.map((p) => sanitizePilgrimForUser(p, user)),
        wristbands: createdWristbands,
        family_qr: familyQr,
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

      const tokenStatus = verifyTokenRecord(wb);
      if (!tokenStatus.ok) {
        if (!db.qr_scan_history) db.qr_scan_history = [];
        db.qr_scan_history.unshift({
          id: `qsh-${crypto.randomUUID().slice(0, 8)}`,
          token_id: wb.id,
          token_kind: 'member',
          family_id: wb.family_id,
          pilgrim_id: wb.pilgrim_id,
          scanned_by: user.id,
          scanner_name: user.full_name,
          scanner_role: user.role,
          device_id: 'web',
          result: tokenStatus.result,
          reason: tokenStatus.reason,
          ts: new Date().toISOString(),
        });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: `wristband_lookup_${tokenStatus.result}`,
          target_table: 'wristbands',
          target_id: wb.id,
          family_id: wb.family_id,
          denied: true,
          reason: tokenStatus.reason,
        });
        saveDb();
        return sendJson(res, 403, { error: tokenStatus.reason, code: tokenStatus.result });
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
      const linkedFam = db.families.find((f) => f.id === report.family_id);
      const reportedMs = new Date(report.created_at || nowIso).getTime();
      const fu = scheduleFollowupForCase({
        db,
        missingReport: report,
        preferredLanguage: linkedFam?.preferred_language || report.preferred_language || 'te',
        reportedAtMs: reportedMs,
        delayMinutes: Number(body.followup_delay_minutes ?? DEFAULT_ADDON_CONFIG.followupFirstDelayMinutes),
        intervalMinutes: Number(body.followup_interval_minutes ?? DEFAULT_ADDON_CONFIG.followupIntervalMinutes),
      });
      if (new Date(fu.due_at).getTime() <= Date.now()) {
        processDueFollowups({ db, nowMs: Date.now(), hasLiveWhatsapp: Boolean(process.env.WHATSAPP_API_TOKEN || process.env.TWILIO_AUTH_TOKEN) });
      }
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
        title: 'SANGAMA Handover OTP (Simulated SMS)',
        body: `Your SANGAMA reunification OTP is ${code}. Present this code at the Help Desk.`,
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
        guardian_id_type,
        guardian_id_last4,
        guardian_qr_verified,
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
          guardian_id_type,
          guardian_id_last4,
          guardian_qr_verified: Boolean(guardian_qr_verified),
          requires_dual_approval: requiresDual,
          status: 'pending_approval',
          created_at: nowIso,
        };
        db.reunifications.unshift(reu);
      } else {
        if (guardian_id_type) reu.guardian_id_type = guardian_id_type;
        if (guardian_id_last4) reu.guardian_id_last4 = guardian_id_last4;
        if (guardian_qr_verified) reu.guardian_qr_verified = true;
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
        mr.resolved_at = nowIso;
        mr.verification_method = handover_method || 'otp';
        mr.followup_status = 'cancelled_resolved';
        mr.updated_at = nowIso;
        cancelPendingFollowupsForCase(db, mr.id);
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
        body: message || 'Please contact the nearest SANGAMA Help Desk regarding your family group.',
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
            const newReport = {
              idempotency_key: item.idempotency_key,
              ...item.payload,
              version: 1,
              conflict_flag: false,
            };
            db.missing_reports.unshift(newReport);
            const linkedFam = db.families.find((f) => f.id === newReport.family_id);
            const reportedMs = new Date(item.client_timestamp || newReport.created_at || Date.now()).getTime();
            const fu = scheduleFollowupForCase({
              db,
              missingReport: newReport,
              preferredLanguage: linkedFam?.preferred_language || newReport.preferred_language || 'te',
              reportedAtMs: reportedMs,
            });
            if (new Date(fu.due_at).getTime() <= Date.now()) {
              processDueFollowups({ db, nowMs: Date.now(), hasLiveWhatsapp: Boolean(process.env.WHATSAPP_API_TOKEN || process.env.TWILIO_AUTH_TOKEN) });
            }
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
        } else if (item.entity_type === 'incidents') {
          if (!db.incidents) db.incidents = [];
          const existing = db.incidents.find((inc) => inc.id === item.entity_id);
          if (!existing) {
            createIncidentRecord(db, item.payload, user.full_name, {
              logAudit: (e) => logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, ...e }),
            });
          } else {
            Object.assign(existing, item.payload, { updated_at: new Date().toISOString() });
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

    // Simulated Twilio SMS / USSD Shortcode / Missed-call Webhook (P2)
    if (pathname === '/api/sms-webhook' && req.method === 'POST') {
      const body = await readBody(req);
      const rawSms = String(body.Body || '').trim();
      const isMissed = body.CallStatus === 'no-answer' || !rawSms;
      const nowIso = new Date().toISOString();

      // Parse SMS/USSD shortcode: e.g. "LOST K7M-4Q2" or "LOST K7M4Q2"
      const lostCodeMatch = rawSms.match(/\bLOST\s+([A-Z0-9]{3}-?[A-Z0-9]{3})\b/i);
      const normalizedCode = lostCodeMatch
        ? lostCodeMatch[1].toUpperCase().replace(/^([A-Z0-9]{3})([A-Z0-9]{3})$/, '$1-$2')
        : null;
      const matchedBand = normalizedCode
        ? db.wristbands.find((w) => w.short_code?.toUpperCase() === normalizedCode)
        : null;
      const matchedFamilyQr = !matchedBand && normalizedCode
        ? (db.family_qr_tokens || []).find((f) => f.short_code?.toUpperCase() === normalizedCode)
        : null;
      const matchedPilgrim = matchedBand
        ? db.pilgrims.find((p) => p.id === matchedBand.pilgrim_id)
        : null;
      const matchedFamilyId = matchedBand?.family_id || matchedFamilyQr?.family_id || matchedPilgrim?.family_id;
      const linkedFam = db.families.find((f) => f.id === matchedFamilyId);

      const report = {
        id: `miss-${crypto.randomUUID().slice(0, 8)}`,
        case_code: normalizedCode ? `SMS-${normalizedCode}` : `SMS-${Math.floor(1000 + Math.random() * 8999)}`,
        event_id: EVENT_ID,
        pilgrim_id: matchedPilgrim?.id,
        family_id: matchedFamilyId,
        helpdesk_id: body.helpdesk_id || db.helpdesks[0].id,
        status: 'missing',
        priority: matchedPilgrim?.age_group === 'child' || matchedPilgrim?.elderly_flag ? 'high' : 'normal',
        escalation_tier: 'local_desk',
        approx_age: matchedPilgrim?.age,
        age_group: matchedPilgrim?.age_group || 'child',
        gender: matchedPilgrim?.gender || 'unspecified',
        clothing_colors: [],
        preferred_language: linkedFam?.preferred_language || 'te',
        description: isMissed
          ? `[SIMULATED MISSED-CALL] Callback alert from masked caller ending ${String(body.From || '0000').slice(-4)}`
          : normalizedCode
          ? `[SMS/USSD SHORTCODE ${normalizedCode}] Family reported missing via SMS (${rawSms}).`
          : `[SIMULATED TWILIO SMS] ${rawSms}`,
        last_seen_at: nowIso,
        last_seen_label: normalizedCode
          ? `SMS/USSD Shortcode (${normalizedCode}) • Control Room Alerted`
          : 'SMS / Missed-Call Intake (Simulated)',
        elderly_medical_flag: Boolean(matchedPilgrim?.elderly_flag || matchedPilgrim?.medical_flags),
        idempotency_key: crypto.randomUUID(),
        device_id: 'twilio-webhook-sim',
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
      };
      db.missing_reports.unshift(report);
      const reportedMs = new Date(report.created_at || nowIso).getTime();
      const fu = scheduleFollowupForCase({
        db,
        missingReport: report,
        preferredLanguage: linkedFam?.preferred_language || report.preferred_language || 'te',
        reportedAtMs: reportedMs,
        delayMinutes: Number(body.followup_delay_minutes ?? DEFAULT_ADDON_CONFIG.followupFirstDelayMinutes),
        intervalMinutes: Number(body.followup_interval_minutes ?? DEFAULT_ADDON_CONFIG.followupIntervalMinutes),
      });
      if (new Date(fu.due_at).getTime() <= Date.now()) {
        processDueFollowups({ db, nowMs: Date.now(), hasLiveWhatsapp: Boolean(process.env.WHATSAPP_API_TOKEN || process.env.TWILIO_AUTH_TOKEN) });
      }
      db.case_updates.unshift({
        id: crypto.randomUUID(),
        missing_report_id: report.id,
        helpdesk_id: report.helpdesk_id,
        actor_name: normalizedCode ? 'SMS/USSD Gateway' : 'Twilio Webhook (Simulated)',
        actor_role: 'helpdesk',
        event_type: 'sms_webhook_intake',
        summary: isMissed
          ? 'Missed-call report logged via simulated webhook'
          : normalizedCode
          ? `SMS/USSD LOST ${normalizedCode} received — Control Room dashboard updated`
          : 'SMS report logged via simulated webhook',
        device_id: 'twilio-webhook-sim',
        idempotency_key: crypto.randomUUID(),
        created_at: nowIso,
      });
      saveDb();
      return sendJson(res, 201, {
        report,
        simulated: true,
        matched_short_code: normalizedCode,
        linked_family_code: linkedFam?.family_code,
      });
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

    // =========================================================================
    // SANGAM VOICE ASSISTANT MODULE ENDPOINTS (Behind ASSISTANT_ENABLED)
    // =========================================================================
    const assistantEnabled = process.env.ASSISTANT_ENABLED !== 'false';
    if (
      assistantEnabled &&
      (pathname.startsWith('/api/assistant/') ||
        pathname.startsWith('/api/facilities') ||
        pathname.startsWith('/api/webhooks/'))
    ) {
      if (pathname === '/api/assistant/config' && req.method === 'GET') {
        return sendJson(res, 200, {
          enabled: assistantEnabled,
          twilio_configured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
          gemini_configured: Boolean(process.env.GEMINI_API_KEY),
          emergency_numbers: (process.env.EMERGENCY_NUMBERS || '112,108,100,1098').split(',').map((s) => s.trim()),
          languages: db.supported_languages || SUPPORTED_LANGUAGES,
        });
      }

      if (pathname === '/api/assistant/offline-pack' && req.method === 'GET') {
        const now = new Date();
        const sourcesMap = new Map((db.official_information_sources || []).map((s) => [s.id, s]));
        const verifiedDocs = (db.knowledge_documents || [])
          .filter((d) => d.status === 'verified' && (!d.valid_until || new Date(d.valid_until) > now))
          .slice(0, 30)
          .map((d) => ({
            id: d.id,
            topic: d.topic,
            title_i18n: d.title_i18n,
            body_i18n: d.body_i18n,
            source_name: sourcesMap.get(d.source_id)?.name || 'Official Bulletin',
            verified_at: (d.verified_at || '2026-12-01').slice(0, 10),
            is_demo: Boolean(d.is_demo),
          }));
        return sendJson(res, 200, {
          faqs: verifiedDocs,
          facilities: db.pilgrim_facilities || [],
          languages: db.supported_languages || SUPPORTED_LANGUAGES,
          sources: db.official_information_sources || [],
        });
      }

      if (pathname === '/api/assistant/query' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await runAssistantQuery(db, body, {
          logAudit: (entry) => logAudit({ actor_id: user?.id, actor_role: user?.role || 'pilgrim', actor_name: user?.full_name || 'Pilgrim', ...entry }),
        });
        saveDb();
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/assistant/consent-helpdesk' && req.method === 'POST') {
        const body = await readBody(req);
        if (!body.consent_given) {
          return sendJson(res, 400, { error: 'Explicit user consent is required before creating a helpdesk assistance draft' });
        }
        const result = submitMissingPersonConsentDraft(db, body, {
          logAudit: (entry) => logAudit({ actor_id: user?.id, actor_role: user?.role || 'pilgrim', actor_name: user?.full_name || 'Pilgrim', ...entry }),
        });
        saveDb();
        return sendJson(res, 201, result);
      }

      if (pathname.startsWith('/api/assistant/conversation/') && req.method === 'GET') {
        const convId = pathname.split('/').pop();
        const conv = (db.assistant_conversations || []).find((c) => c.id === convId);
        if (!conv) return sendJson(res, 404, { error: 'Conversation not found' });
        const messages = (db.assistant_messages || []).filter((m) => m.conversation_id === convId);
        const escalation = (db.assistant_escalations || []).find((e) => e.conversation_id === convId);
        return sendJson(res, 200, { conversation: conv, messages, escalation });
      }

      if (pathname === '/api/assistant/feedback' && req.method === 'POST') {
        const body = await readBody(req);
        if (!body.message_id) return sendJson(res, 400, { error: 'message_id required' });
        const fb = {
          id: `fb-${crypto.randomUUID().slice(0, 8)}`,
          message_id: body.message_id,
          helpful: Boolean(body.helpful),
          comment: body.comment ? redactPii(String(body.comment)) : undefined,
          created_at: new Date().toISOString(),
        };
        db.assistant_feedback.unshift(fb);
        saveDb();
        return sendJson(res, 201, { feedback: fb });
      }

      // Facilities lookup (public read of verified, unexpired rows)
      if (pathname === '/api/facilities' && req.method === 'GET') {
        const typeFilter = url.searchParams.get('type') || undefined;
        const poleCode = url.searchParams.get('pole_code') || undefined;
        const latParam = url.searchParams.get('lat');
        const lngParam = url.searchParams.get('lng');
        const ghatName = url.searchParams.get('ghat_name') || undefined;
        const coords = resolveUserCoordinates(db, {
          lat: latParam ? Number(latParam) : undefined,
          lng: lngParam ? Number(lngParam) : undefined,
          pole_code: poleCode,
          ghat_name: ghatName,
        });
        const facilities = findNearestFacilities(db, {
          type: typeFilter,
          lat: coords.lat,
          lng: coords.lng,
          limit: 50,
        });
        return sendJson(res, 200, { facilities, origin: coords, sources: db.official_information_sources || [] });
      }

      if (pathname === '/api/facilities' && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const body = await readBody(req);
        const fac = {
          id: `fac-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          type: body.type || 'help_point',
          name_i18n: body.name_i18n || { en: body.name || 'New Facility' },
          lat: Number(body.lat || 17.0005),
          lng: Number(body.lng || 81.7704),
          ghat_name: body.ghat_name || 'Pushkar Ghat',
          services: body.services || [],
          accessibility: body.accessibility || { wheelchair: true },
          linked_helpdesk_id: body.linked_helpdesk_id || undefined,
          nearest_pole_id: body.nearest_pole_id || undefined,
          source_id: body.source_id || 'src-demo-01',
          is_demo: Boolean(body.is_demo ?? true),
          opens: body.opens || '04:00',
          closes: body.closes || '22:00',
          status: body.status || 'open',
        };
        db.pilgrim_facilities.unshift(fac);
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'facility_created',
          target_table: 'pilgrim_facilities',
          target_id: fac.id,
        });
        saveDb();
        return sendJson(res, 201, { facility: fac });
      }

      if (pathname.startsWith('/api/facilities/') && req.method === 'PATCH') {
        if (!user || !isSeniorStaff(user)) return sendJson(res, 403, { error: 'Senior staff required' });
        const id = pathname.split('/').pop();
        const fac = (db.pilgrim_facilities || []).find((f) => f.id === id);
        if (!fac) return sendJson(res, 404, { error: 'Facility not found' });
        const patch = await readBody(req);
        Object.assign(fac, patch, { updated_at: new Date().toISOString() });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'facility_updated',
          target_table: 'pilgrim_facilities',
          target_id: fac.id,
          metadata: { status: fac.status },
        });
        saveDb();
        return sendJson(res, 200, { facility: fac });
      }

      // Knowledge Documents (public sees ONLY verified & unexpired; Admin/Police see all)
      if (pathname === '/api/assistant/knowledge' && req.method === 'GET') {
        const canSeeDrafts = user && ['admin', 'police'].includes(user.role);
        const now = new Date();
        const docs = (db.knowledge_documents || []).filter((d) => {
          if (canSeeDrafts) return true;
          return d.status === 'verified' && (!d.valid_until || new Date(d.valid_until) > now);
        });
        return sendJson(res, 200, {
          documents: docs,
          sources: db.official_information_sources || [],
        });
      }

      if (pathname === '/api/assistant/knowledge' && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const body = await readBody(req);
        const nowIso = new Date().toISOString();
        const docText = [body.topic, ...Object.values(body.title_i18n || {}), ...Object.values(body.body_i18n || {})].join('\n');
        const embedding = await generateGeminiEmbedding(docText);
        const doc = {
          id: `kd-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          topic: body.topic || 'other',
          title_i18n: body.title_i18n || { en: 'Untitled' },
          body_i18n: body.body_i18n || { en: '' },
          source_id: body.source_id || 'src-demo-01',
          status: body.status || 'draft',
          verified_by: body.status === 'verified' ? user.id : undefined,
          verified_at: body.status === 'verified' ? nowIso : undefined,
          valid_until: body.valid_until || '2027-08-05T23:59:59Z',
          embedding: embedding || undefined,
          is_demo: Boolean(body.is_demo ?? false),
          created_at: nowIso,
          updated_at: nowIso,
        };
        db.knowledge_documents.unshift(doc);
        if (body.resolved_unanswered_id) {
          const gap = (db.assistant_unanswered || []).find((u) => u.id === body.resolved_unanswered_id);
          if (gap) {
            gap.status = 'answered';
            gap.resolved_document_id = doc.id;
          }
        }
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'knowledge_document_created',
          target_table: 'knowledge_documents',
          target_id: doc.id,
          metadata: { status: doc.status, topic: doc.topic },
        });
        saveDb();
        return sendJson(res, 201, { document: doc });
      }

      if (pathname.startsWith('/api/assistant/knowledge/') && pathname.endsWith('/reembed') && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const id = pathname.split('/')[4];
        const doc = (db.knowledge_documents || []).find((d) => d.id === id);
        if (!doc) return sendJson(res, 404, { error: 'Document not found' });
        const docText = [doc.topic, ...Object.values(doc.title_i18n || {}), ...Object.values(doc.body_i18n || {})].join('\n');
        const embedding = await generateGeminiEmbedding(docText);
        if (embedding) doc.embedding = embedding;
        doc.updated_at = new Date().toISOString();
        saveDb();
        return sendJson(res, 200, { ok: true, embedded: Boolean(embedding), document: doc });
      }

      if (pathname.startsWith('/api/assistant/knowledge/') && req.method === 'PUT') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const id = pathname.split('/').pop();
        const doc = (db.knowledge_documents || []).find((d) => d.id === id);
        if (!doc) return sendJson(res, 404, { error: 'Document not found' });
        const patch = await readBody(req);
        const nowIso = new Date().toISOString();
        Object.assign(doc, patch, { updated_at: nowIso });
        if (patch.status === 'verified' && !doc.verified_at) {
          doc.verified_by = user.id;
          doc.verified_at = nowIso;
        }
        const docText = [doc.topic, ...Object.values(doc.title_i18n || {}), ...Object.values(doc.body_i18n || {})].join('\n');
        const embedding = await generateGeminiEmbedding(docText);
        if (embedding) doc.embedding = embedding;
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'knowledge_document_updated',
          target_table: 'knowledge_documents',
          target_id: doc.id,
          metadata: { status: doc.status },
        });
        saveDb();
        return sendJson(res, 200, { document: doc });
      }

      if (pathname === '/api/assistant/knowledge/import-csv' && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const { rows = [], source_id = 'src-demo-01', status = 'draft' } = await readBody(req);
        const nowIso = new Date().toISOString();
        const created = [];
        for (const r of rows) {
          if (!r.title_en && !r.body_en) continue;
          const doc = {
            id: `kd-${crypto.randomUUID().slice(0, 8)}`,
            event_id: EVENT_ID,
            topic: r.topic || 'other',
            title_i18n: { en: r.title_en || '', te: r.title_te || r.title_en || '', hi: r.title_hi || r.title_en || '', or: r.title_or || r.title_en || '', ta: r.title_ta || r.title_en || '' },
            body_i18n: { en: r.body_en || '', te: r.body_te || r.body_en || '', hi: r.body_hi || r.body_en || '', or: r.body_or || r.body_en || '', ta: r.body_ta || r.body_en || '' },
            source_id: r.source_id || source_id,
            status: r.status || status,
            verified_by: (r.status || status) === 'verified' ? user.id : undefined,
            verified_at: (r.status || status) === 'verified' ? nowIso : undefined,
            valid_until: r.valid_until || '2027-08-05T23:59:59Z',
            is_demo: Boolean(r.is_demo ?? false),
            created_at: nowIso,
            updated_at: nowIso,
          };
          db.knowledge_documents.unshift(doc);
          created.push(doc);
        }
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'knowledge_csv_imported',
          target_table: 'knowledge_documents',
          metadata: { count: created.length },
        });
        saveDb();
        return sendJson(res, 201, { imported_count: created.length, documents: created });
      }

      // Escalation Queue (Staff only: volunteer, helpdesk, police, admin)
      if (pathname === '/api/assistant/escalations' && req.method === 'GET') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff access required' });
        const escalations = (db.assistant_escalations || []).map((esc) => ({
          ...esc,
          messages: (db.assistant_messages || []).filter((m) => m.conversation_id === esc.conversation_id),
        }));
        return sendJson(res, 200, { escalations });
      }

      if (pathname.startsWith('/api/assistant/escalations/') && pathname.endsWith('/claim') && req.method === 'POST') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff access required' });
        const escId = pathname.split('/')[4];
        const esc = (db.assistant_escalations || []).find((e) => e.id === escId);
        if (!esc) return sendJson(res, 404, { error: 'Escalation not found' });
        const nowIso = new Date().toISOString();
        esc.status = 'claimed';
        esc.claimed_by = user.id;
        esc.claimed_by_name = user.full_name;
        esc.claimed_at = nowIso;
        db.assistant_messages.push({
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          conversation_id: esc.conversation_id,
          role: 'system',
          modality: 'text',
          content_redacted: `A volunteer is helping you (${user.full_name}).`,
          detected_language: esc.language,
          created_at: nowIso,
        });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'assistant_escalation_claimed',
          target_table: 'assistant_escalations',
          target_id: esc.id,
        });
        saveDb();
        return sendJson(res, 200, { escalation: esc });
      }

      if (pathname.startsWith('/api/assistant/escalations/') && pathname.endsWith('/reply') && req.method === 'POST') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff access required' });
        const escId = pathname.split('/')[4];
        const esc = (db.assistant_escalations || []).find((e) => e.id === escId);
        if (!esc) return sendJson(res, 404, { error: 'Escalation not found' });
        const { reply, machine_translate = false } = await readBody(req);
        if (!reply || !String(reply).trim()) return sendJson(res, 400, { error: 'Reply text required' });
        const nowIso = new Date().toISOString();
        if (esc.status === 'open') {
          esc.status = 'claimed';
          esc.claimed_by = user.id;
          esc.claimed_by_name = user.full_name;
          esc.claimed_at = nowIso;
        }
        let finalReply = redactPii(String(reply));
        let isMt = false;
        if (machine_translate && esc.language !== 'en') {
          isMt = true;
          finalReply = `${finalReply} [Machine-translated helper note for ${esc.language.toUpperCase()} — verified by ${user.full_name}]`;
        }
        const msg = {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          conversation_id: esc.conversation_id,
          role: 'human',
          modality: 'text',
          content_redacted: finalReply,
          detected_language: esc.language,
          machine_translated: isMt,
          metadata: { staff_name: user.full_name, staff_role: user.role },
          created_at: nowIso,
        };
        db.assistant_messages.push(msg);
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'assistant_escalation_replied',
          target_table: 'assistant_escalations',
          target_id: esc.id,
        });
        saveDb();
        return sendJson(res, 200, { escalation: esc, message: msg });
      }

      if (pathname.startsWith('/api/assistant/escalations/') && pathname.endsWith('/resolve') && req.method === 'POST') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff access required' });
        const escId = pathname.split('/')[4];
        const esc = (db.assistant_escalations || []).find((e) => e.id === escId);
        if (!esc) return sendJson(res, 404, { error: 'Escalation not found' });
        const nowIso = new Date().toISOString();
        esc.status = 'resolved';
        esc.resolved_at = nowIso;
        const conv = (db.assistant_conversations || []).find((c) => c.id === esc.conversation_id);
        if (conv) conv.status = 'resolved';
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'assistant_escalation_resolved',
          target_table: 'assistant_escalations',
          target_id: esc.id,
        });
        saveDb();
        return sendJson(res, 200, { escalation: esc });
      }

      // Analytics & Knowledge Gaps (Police read-only, Admin, Helpdesk)
      if (pathname === '/api/assistant/analytics' && req.method === 'GET') {
        if (!user || !['police', 'admin', 'helpdesk'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Police, Helpdesk, or Admin required' });
        }
        const assistantMsgs = (db.assistant_messages || []).filter((m) => m.role === 'assistant');
        const total = assistantMsgs.length;
        const escalatedCount = assistantMsgs.filter((m) => m.escalated).length;
        const answeredCount = total - escalatedCount;
        const deflectionRate = total > 0 ? Math.round((answeredCount / total) * 100) : 100;

        const handovers = (db.assistant_escalations || []).filter((e) => e.claimed_at);
        const avgHandoverSecs =
          handovers.length > 0
            ? Math.round(
                handovers.reduce((acc, e) => acc + Math.max(0, (new Date(e.claimed_at).getTime() - new Date(e.created_at).getTime()) / 1000), 0) /
                  handovers.length
              )
            : 0;

        const fb = db.assistant_feedback || [];
        const helpful = fb.filter((f) => f.helpful).length;
        const unhelpful = fb.filter((f) => !f.helpful).length;
        const feedbackPct = fb.length > 0 ? Math.round((helpful / fb.length) * 100) : 100;

        const langCounts = {};
        const intentCounts = {};
        assistantMsgs.forEach((m) => {
          const l = m.detected_language || 'en';
          langCounts[l] = (langCounts[l] || 0) + 1;
          const it = m.intent || 'other';
          intentCounts[it] = (intentCounts[it] || 0) + 1;
        });

        const channelCounts = {};
        (db.assistant_conversations || []).forEach((c) => {
          channelCounts[c.channel] = (channelCounts[c.channel] || 0) + 1;
        });

        return sendJson(res, 200, {
          analytics: {
            total_queries: total,
            answered_count: answeredCount,
            escalated_count: escalatedCount,
            deflection_rate: deflectionRate,
            avg_handover_secs: avgHandoverSecs,
            helpful_count: helpful,
            unhelpful_count: unhelpful,
            feedback_score_pct: feedbackPct,
            by_language: Object.entries(langCounts).map(([language, count]) => ({ language, count })),
            by_channel: Object.entries(channelCounts).map(([channel, count]) => ({ channel, count })),
            top_intents: Object.entries(intentCounts)
              .map(([intent, count]) => ({ intent, count }))
              .sort((a, b) => b.count - a.count)
              .slice(0, 6),
          },
          unanswered: db.assistant_unanswered || [],
        });
      }

      if (pathname.startsWith('/api/assistant/unanswered/') && pathname.endsWith('/ignore') && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendJson(res, 403, { error: 'Admin required' });
        const id = pathname.split('/')[4];
        const gap = (db.assistant_unanswered || []).find((u) => u.id === id);
        if (!gap) return sendJson(res, 404, { error: 'Gap not found' });
        gap.status = 'ignored';
        saveDb();
        return sendJson(res, 200, { item: gap });
      }

      // Twilio WhatsApp Sandbox & Meta Cloud API compatible webhook
      if (pathname === '/api/webhooks/whatsapp' && req.method === 'POST') {
        const body = await readBody(req);
        const isTwilioForm = Boolean(body.From && (body.Body !== undefined || body.NumMedia !== undefined));
        const isMeta = Boolean(body.entry?.[0]?.changes?.[0]?.value?.messages?.[0]);

        let from = body.From || body.from || 'whatsapp-sim';
        let queryText = body.Body || body.text || '';
        let modality = body.modality === 'voice' ? 'voice' : 'text';
        if (isMeta) {
          const msg = body.entry[0].changes[0].value.messages[0];
          from = msg.from || 'meta-user';
          modality = msg.type === 'audio' ? 'voice' : 'text';
          queryText = msg.text?.body || msg.audio?.transcript || 'Voice note received';
        } else if (Number(body.NumMedia || 0) > 0 && String(body.MediaContentType0 || '').startsWith('audio/')) {
          modality = 'voice';
          if (!queryText) queryText = body.Transcript || 'Voice note received';
        }

        const result = await runAssistantQuery(db, {
          query: queryText,
          channel: isTwilioForm || isMeta ? 'whatsapp' : 'simulator',
          modality,
          language: body.language,
          conversation_id: body.conversation_id,
          user_ref: from,
          location: body.location,
          consent_given: true,
        });
        saveDb();

        if (isTwilioForm && (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) {
          return sendXml(
            res,
            200,
            `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(result.message.content_redacted)}</Message></Response>`
          );
        }
        return sendJson(res, 200, {
          ok: true,
          simulated: !(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
          provider: isMeta ? 'meta_cloud_api' : isTwilioForm ? 'twilio_whatsapp' : 'whatsapp_simulator',
          reply: result.message.content_redacted,
          assistant: result,
        });
      }

      // Twilio Voice webhook (speech Gather, TTS reply, press 0 for human)
      if (pathname === '/api/webhooks/voice' && req.method === 'POST') {
        const body = await readBody(req);
        const isTwilioForm = (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded');
        const from = body.From || body.from || 'voice-sim';
        const digits = String(body.Digits || body.digits || '');
        const speech = String(body.SpeechResult || body.speech || '');

        if (!digits && !speech) {
          const greeting = 'Namaste. Welcome to SANGAMA Godavari Pushkaralu helpline. Ask your question after the beep, or press 0 to talk to a human volunteer.';
          if (isTwilioForm) {
            return sendXml(
              res,
              200,
              `<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="speech dtmf" numDigits="1" language="en-IN" speechTimeout="auto"><Say language="en-IN">${escapeXml(greeting)}</Say></Gather></Response>`
            );
          }
          return sendJson(res, 200, {
            ok: true,
            simulated: !(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
            greeting,
          });
        }

        const queryText = digits === '0' ? 'Press 0 talk to a human volunteer' : speech || `DTMF ${digits}`;
        const result = await runAssistantQuery(db, {
          query: queryText,
          channel: isTwilioForm ? 'voice' : 'simulator',
          modality: 'voice',
          language: body.language,
          conversation_id: body.conversation_id,
          user_ref: from,
          location: body.location,
          consent_given: true,
        });
        saveDb();
        const spoken = result.voice_summary || result.message.content_redacted;
        const langMap = { te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', en: 'en-IN', or: 'en-IN' };
        const voiceLang = langMap[result.detected_language] || 'en-IN';

        if (isTwilioForm) {
          return sendXml(
            res,
            200,
            `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="${voiceLang}">${escapeXml(spoken)}</Say><Gather input="speech dtmf" numDigits="1" language="${voiceLang}" speechTimeout="auto"><Say language="en-IN">Ask another question, or press 0 for a human volunteer.</Say></Gather></Response>`
          );
        }

        return sendJson(res, 200, {
          ok: true,
          simulated: !(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN),
          spoken_reply: spoken,
          twiml_lang: voiceLang,
          assistant: result,
        });
      }
    }

    // =========================================================================
    // SANGAM EVENT INTELLIGENCE EXTENSION ENDPOINTS
    // =========================================================================
    const intelEnabled = process.env.INTEL_ENABLED !== 'false';
    const crowdEnabled = process.env.CROWD_ENABLED !== 'false';
    const trafficEnabled = process.env.TRAFFIC_ENABLED !== 'false';
    const ambulanceEnabled = process.env.AMBULANCE_ENABLED !== 'false';

    if (
      intelEnabled &&
      (pathname.startsWith('/api/intel/') || pathname === '/api/edge/ingest')
    ) {
      // Edge CV Ingest (authenticated by EDGE_DEVICE_KEY)
      if (pathname === '/api/edge/ingest' && req.method === 'POST') {
        const expectedKey = process.env.EDGE_DEVICE_KEY || 'sangam-edge-dev-key-2027';
        const providedKey = req.headers['x-edge-device-key'] || '';
        if (providedKey !== expectedKey) {
          return sendJson(res, 401, { error: 'Unauthorized: invalid EDGE_DEVICE_KEY' });
        }
        const body = await readBody(req);
        const eventsList = Array.isArray(body.events) ? body.events : [body];
        const results = [];
        for (const ev of eventsList) {
          const valid = validateSharedEvent(ev);
          if (!valid.ok) {
            results.push({ event_id: ev?.event_id, status: 'rejected', error: valid.error });
            continue;
          }
          const obx = enqueueOutboxEvent(db, {
            event_type: ev.event_type,
            payload: ev,
            idempotency_key: ev.event_id,
          });
          if (obx.deduplicated) {
            results.push({ event_id: ev.event_id, status: 'duplicate_skipped' });
            continue;
          }
          if (ev.event_type === 'crowd.detected' && crowdEnabled) {
            const out = ingestCrowdEvent(
              db,
              {
                zone_id: ev.zone_id,
                ts: ev.timestamp,
                ...ev.payload,
                source: ev.source === 'video_file' ? 'video_file' : 'live',
                correlation_id: ev.correlation_id,
              },
              { logAudit: (e) => logAudit({ actor_id: 'edge-agent', actor_role: 'control_room', actor_name: 'Edge CV Agent', ...e }) }
            );
            results.push({ event_id: ev.event_id, status: 'ingested', crowd_event: out.crowd_event, draft_incident: out.draft_incident });
          } else if (ev.event_type === 'traffic.detected' && trafficEnabled) {
            const out = ingestTrafficEvent(db, {
              road_id: ev.payload?.road_id,
              ts: ev.timestamp,
              ...ev.payload,
              source: ev.source === 'video_file' ? 'video_file' : 'live',
            });
            results.push({ event_id: ev.event_id, status: 'ingested', traffic_event: out.traffic_event });
          } else if (ev.event_type === 'benchmark.measured') {
            if (!db.benchmark_runs) db.benchmark_runs = [];
            const run = { id: `bench-${crypto.randomUUID().slice(0, 8)}`, ...ev.payload, measured_at: ev.timestamp };
            db.benchmark_runs.unshift(run);
            results.push({ event_id: ev.event_id, status: 'ingested', benchmark_run: run });
          } else {
            results.push({ event_id: ev.event_id, status: 'ingested' });
          }

          // Update edge device & model status heartbeat
          const devId = ev.payload?.device_id || 'edge-laptop-01';
          const dev = (db.edge_devices || []).find((d) => d.device_id === devId);
          if (dev) {
            dev.status = 'online';
            dev.last_seen = new Date().toISOString();
            dev.queue_depth = Number(ev.payload?.queue_depth ?? 0);
            dev.model_status = ev.payload?.model_ref || 'yolov8n-active';
          }
          if (ev.payload?.model_ref) {
            const mod = (db.model_registry || []).find((m) => ev.payload.model_ref.includes(m.model_name));
            if (mod) mod.status = 'ready';
          }
        }
        processOutboxEvents(db);
        saveDb();
        return sendJson(res, 200, { ok: true, results });
      }

      // Intel Bootstrap (role-scoped)
      if (pathname === '/api/intel/bootstrap' && req.method === 'GET') {
        if (!user || !isStaff(user)) {
          // Non-staff / public only get non-sensitive roads, zones, public active alerts, and aggregate counts
          const publicAlerts = (db.alerts || []).filter((a) => (a.target_roles || []).includes('pilgrim'));
          return sendJson(res, 200, {
            monitoring_zones: db.monitoring_zones || [],
            roads: trafficEnabled ? db.roads || [] : [],
            alerts: publicAlerts,
            incidents: [],
            incident_assignments: [],
            incident_updates: [],
            ambulances: [],
            crowd_events: [],
            traffic_events: [],
            alert_deliveries: [],
            edge_devices: [],
            model_registry: [],
            benchmark_runs: [],
            event_outbox: [],
            event_dead_letter: [],
            summary: {
              active_incidents: (db.incidents || []).filter((i) => i.status !== 'resolved').length,
              critical_alerts: (db.alerts || []).filter((a) => a.critical && a.status !== 'resolved').length,
              open_missing_cases: (db.missing_reports || []).filter((m) => m.status !== 'reunited' && m.status !== 'closed').length,
            },
          });
        }

        const incidents = (db.incidents || []).map((i) => ({
          ...i,
          priority_score: computeIncidentPriorityScore(i),
        })).sort((a, b) => b.priority_score - a.priority_score);

        const canSeeMissing = ['volunteer', 'helpdesk', 'police', 'admin', 'control_room', 'event_admin'].includes(user.role);
        const visibleIncidents = canSeeMissing
          ? incidents
          : incidents.map((i) => ({ ...i, linked_case_ref: undefined }));

        return sendJson(res, 200, {
          monitoring_zones: db.monitoring_zones || [],
          roads: trafficEnabled ? db.roads || [] : [],
          ambulances: ambulanceEnabled ? db.ambulances || [] : [],
          incidents: visibleIncidents,
          incident_assignments: db.incident_assignments || [],
          incident_updates: db.incident_updates || [],
          crowd_events: crowdEnabled ? db.crowd_events || [] : [],
          traffic_events: trafficEnabled ? db.traffic_events || [] : [],
          alerts: db.alerts || [],
          alert_deliveries: db.alert_deliveries || [],
          edge_devices: db.edge_devices || [],
          model_registry: db.model_registry || [],
          benchmark_runs: db.benchmark_runs || [],
          event_outbox: db.event_outbox || [],
          event_dead_letter: db.event_dead_letter || [],
          medical_facilities: (db.pilgrim_facilities || []).filter((f) => f.type === 'medical'),
          summary: {
            active_incidents: incidents.filter((i) => i.status !== 'resolved').length,
            critical_alerts: (db.alerts || []).filter((a) => a.critical && a.status !== 'resolved').length,
            high_risk_zones: (db.monitoring_zones || []).filter((z) => {
              const latest = (db.crowd_events || []).find((ce) => ce.zone_id === z.id);
              return latest && (latest.risk_level === 'high' || latest.risk_level === 'critical');
            }).length,
            available_ambulances: (db.ambulances || []).filter((a) => a.status === 'available').length,
            open_missing_cases: (db.missing_reports || []).filter((m) => m.status !== 'reunited' && m.status !== 'closed').length,
          },
        });
      }

      // One-click Demo Reset (ONLY touches is_demo=true rows, ONLY when DEMO_MODE=true)
      if (pathname === '/api/intel/demo-reset' && req.method === 'POST') {
        if (process.env.DEMO_MODE !== 'true' && process.env.VITE_DEMO_MODE !== 'true') {
          return sendJson(res, 403, { error: 'Demo reset is only allowed when DEMO_MODE=true' });
        }
        if (!user || !['admin', 'event_admin', 'control_room'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Admin or Control Room role required' });
        }
        const seed = buildIntelSeedData();
        const mergeNonDemo = (currentList, seedList) => [
          ...(currentList || []).filter((x) => !x.is_demo),
          ...seedList,
        ];
        db.monitoring_zones = mergeNonDemo(db.monitoring_zones, seed.monitoring_zones);
        db.roads = mergeNonDemo(db.roads, seed.roads);
        db.ambulances = mergeNonDemo(db.ambulances, seed.ambulances);
        db.incidents = mergeNonDemo(db.incidents, seed.incidents);
        db.crowd_events = mergeNonDemo(db.crowd_events, seed.crowd_events);
        db.traffic_events = mergeNonDemo(db.traffic_events, seed.traffic_events);
        db.alerts = mergeNonDemo(db.alerts, seed.alerts);
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'intel_demo_reset',
          target_table: 'incidents',
        });
        saveDb();
        return sendJson(res, 200, { ok: true, reset_demo_only: true });
      }

      // Incidents CRUD + Priority + Confirm + Recommend + Assign + Status
      if (pathname === '/api/intel/incidents' && req.method === 'POST') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff role required' });
        const body = await readBody(req);
        const incident = createIncidentRecord(db, body, user.full_name, {
          logAudit: (e) => logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, ...e }),
        });
        processOutboxEvents(db);
        saveDb();
        return sendJson(res, 201, { incident });
      }

      if (pathname.startsWith('/api/intel/incidents/') && pathname.endsWith('/confirm') && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control/officer role required' });
        const id = pathname.split('/')[4];
        const inc = (db.incidents || []).find((i) => i.id === id);
        if (!inc) return sendJson(res, 404, { error: 'Incident not found' });
        inc.human_confirmed = true;
        if (inc.status === 'new') inc.status = 'acknowledged';
        inc.updated_at = new Date().toISOString();
        db.incident_updates.unshift({
          id: `iupd-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          actor: user.full_name,
          action: 'human_confirmed',
          note: 'Auto-detected incident confirmed by human operator.',
          ts: inc.updated_at,
        });
        logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, action: 'incident_confirmed', target_table: 'incidents', target_id: inc.id });
        saveDb();
        return sendJson(res, 200, { incident: inc });
      }

      if (pathname.startsWith('/api/intel/incidents/') && pathname.endsWith('/recommendations') && req.method === 'GET') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const id = pathname.split('/')[4];
        const inc = (db.incidents || []).find((i) => i.id === id);
        if (!inc) return sendJson(res, 404, { error: 'Incident not found' });
        return sendJson(res, 200, { recommendations: recommendIncidentAssignee(db, inc) });
      }

      if (pathname.startsWith('/api/intel/incidents/') && pathname.endsWith('/assign') && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const id = pathname.split('/')[4];
        const inc = (db.incidents || []).find((i) => i.id === id);
        if (!inc) return sendJson(res, 404, { error: 'Incident not found' });
        const { assignee_type, assignee_id, assignee_name, reasoning } = await readBody(req);
        const nowIso = new Date().toISOString();
        const assignment = {
          id: `iasg-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          assignee_type: assignee_type || 'volunteer',
          assignee_id,
          assignee_name: assignee_name || assignee_id,
          status: 'assigned',
          approved_by: user.id,
          reasoning,
          assigned_at: nowIso,
        };
        if (!db.incident_assignments) db.incident_assignments = [];
        db.incident_assignments.unshift(assignment);
        inc.status = 'assigned';
        inc.human_confirmed = true;
        inc.updated_at = nowIso;
        db.incident_updates.unshift({
          id: `iupd-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          actor: user.full_name,
          action: 'assigned',
          note: `Assigned ${assignment.assignee_name} (${assignment.assignee_type})`,
          ts: nowIso,
        });
        logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, action: 'incident_assigned', target_table: 'incident_assignments', target_id: assignment.id });
        saveDb();
        return sendJson(res, 201, { assignment, incident: inc });
      }

      if (pathname.startsWith('/api/intel/incidents/') && pathname.endsWith('/status') && req.method === 'PATCH') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff role required' });
        const id = pathname.split('/')[4];
        const inc = (db.incidents || []).find((i) => i.id === id);
        if (!inc) return sendJson(res, 404, { error: 'Incident not found' });
        const { status, note } = await readBody(req);
        const nowIso = new Date().toISOString();
        inc.status = status;
        inc.updated_at = nowIso;
        if (status === 'resolved') {
          (db.ambulances || []).forEach((a) => {
            if (a.assigned_incident_id === inc.id) {
              a.status = 'available';
              a.assigned_incident_id = undefined;
            }
          });
        }
        db.incident_updates.unshift({
          id: `iupd-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          actor: user.full_name,
          action: `status_${status}`,
          note: note || `Status changed to ${status.toUpperCase()}`,
          ts: nowIso,
        });
        logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, action: `incident_${status}`, target_table: 'incidents', target_id: inc.id });
        saveDb();
        return sendJson(res, 200, { incident: inc });
      }

      // Alerts Engine
      if (pathname === '/api/intel/alerts' && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Authorized officer required to create alerts' });
        const body = await readBody(req);
        const resAlert = createIntelAlert(db, body, user.full_name, {
          logAudit: (e) => logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, ...e }),
        });
        processOutboxEvents(db);
        saveDb();
        return sendJson(res, resAlert.deduplicated ? 200 : 201, resAlert);
      }

      if (pathname.startsWith('/api/intel/alerts/') && pathname.endsWith('/ack') && req.method === 'POST') {
        if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
        const id = pathname.split('/')[4];
        const alert = (db.alerts || []).find((a) => a.id === id);
        if (!alert) return sendJson(res, 404, { error: 'Alert not found' });
        const nowIso = new Date().toISOString();
        alert.status = 'acknowledged';
        (db.alert_deliveries || []).forEach((d) => {
          if (d.alert_id === alert.id) {
            d.status = 'acknowledged';
            d.acknowledged_at = nowIso;
          }
        });
        logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, action: 'alert_acknowledged', target_table: 'alerts', target_id: alert.id });
        saveDb();
        return sendJson(res, 200, { alert });
      }

      if (pathname.startsWith('/api/intel/alerts/') && pathname.endsWith('/escalate') && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const id = pathname.split('/')[4];
        const alert = (db.alerts || []).find((a) => a.id === id);
        if (!alert) return sendJson(res, 404, { error: 'Alert not found' });
        alert.status = 'escalated';
        alert.critical = true;
        alert.severity = 'critical';
        logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, action: 'alert_escalated', target_table: 'alerts', target_id: alert.id });
        saveDb();
        return sendJson(res, 200, { alert });
      }

      // Ambulance Routing & Human-Approved Dispatch
      if (ambulanceEnabled && pathname.startsWith('/api/intel/ambulances/recommend/') && req.method === 'GET') {
        if (!user || !['medical_team', 'control_room', 'police', 'admin', 'event_admin', 'helpdesk'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Medical, Control Room, Police, or Admin role required' });
        }
        const incId = pathname.split('/').pop();
        const inc = (db.incidents || []).find((i) => i.id === incId);
        if (!inc) return sendJson(res, 404, { error: 'Incident not found' });
        const recommendations = rankAmbulancesForIncident(db, inc);
        return sendJson(res, 200, { incident: inc, recommendations });
      }

      if (ambulanceEnabled && pathname === '/api/intel/ambulances/dispatch' && req.method === 'POST') {
        if (!user || !['medical_team', 'control_room', 'police', 'admin', 'event_admin'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Human approval by Medical Team, Control Room, Police, or Admin required' });
        }
        const { incident_id, ambulance_id, approved_by_human, reasoning } = await readBody(req);
        if (!approved_by_human) {
          return sendJson(res, 400, { error: 'Explicit human approval is required for ambulance dispatch' });
        }
        const amb = (db.ambulances || []).find((a) => a.id === ambulance_id);
        const inc = (db.incidents || []).find((i) => i.id === incident_id);
        if (!amb || !inc) return sendJson(res, 404, { error: 'Ambulance or Incident not found' });

        const nowIso = new Date().toISOString();
        amb.status = 'dispatched';
        amb.assigned_incident_id = inc.id;
        amb.last_gps_at = nowIso;
        inc.status = 'assigned';
        inc.human_confirmed = true;
        inc.updated_at = nowIso;

        const assignment = {
          id: `iasg-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          assignee_type: 'ambulance',
          assignee_id: amb.id,
          assignee_name: amb.callsign,
          status: 'en_route',
          approved_by: user.id,
          reasoning: reasoning || `Dispatched by ${user.full_name}`,
          assigned_at: nowIso,
        };
        if (!db.incident_assignments) db.incident_assignments = [];
        db.incident_assignments.unshift(assignment);
        db.incident_updates.unshift({
          id: `iupd-${crypto.randomUUID().slice(0, 8)}`,
          incident_id: inc.id,
          actor: user.full_name,
          action: 'ambulance_dispatched',
          note: `Human-approved dispatch of ${amb.callsign}. ${reasoning || ''}`,
          ts: nowIso,
        });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'ambulance_dispatch_approved',
          target_table: 'ambulances',
          target_id: amb.id,
          metadata: { incident_id: inc.id, reasoning },
        });
        saveDb();
        return sendJson(res, 200, { ambulance: amb, incident: inc, assignment });
      }

      if (ambulanceEnabled && pathname === '/api/intel/ambulances/simulate-step' && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const ambulances = stepAmbulanceSimulator(db);
        saveDb();
        return sendJson(res, 200, { ambulances, source: 'simulated' });
      }

      // Traffic Road Status & Diversion Approval
      if (trafficEnabled && pathname.startsWith('/api/intel/roads/') && req.method === 'PATCH') {
        if (!user || !['traffic_officer', 'control_room', 'police', 'admin', 'event_admin'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Traffic Officer, Control Room, Police, or Admin required' });
        }
        const id = pathname.split('/').pop();
        const road = (db.roads || []).find((r) => r.id === id);
        if (!road) return sendJson(res, 404, { error: 'Road not found' });
        const patch = await readBody(req);
        if (patch.status === 'blocked' && !patch.evidence_note && !patch.confirmed_by_officer) {
          return sendJson(res, 400, { error: 'Road closure requires supporting evidence or explicit officer confirmation' });
        }
        Object.assign(road, patch, {
          verified_by: user.id,
          status_source: patch.status_source || 'live',
          updated_at: new Date().toISOString(),
        });
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'road_status_updated',
          target_table: 'roads',
          target_id: road.id,
          metadata: { status: road.status, diversion_approved: road.diversion_approved },
        });
        saveDb();
        return sendJson(res, 200, { road });
      }

      // Crowd Simulation / Manual Test Trigger (clearly marked simulated)
      if (crowdEnabled && pathname === '/api/intel/crowd/simulate' && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const body = await readBody(req);
        const out = ingestCrowdEvent(
          db,
          { ...body, source: 'simulated', is_demo: true },
          { logAudit: (e) => logAudit({ actor_id: user.id, actor_role: user.role, actor_name: user.full_name, ...e }) }
        );
        processOutboxEvents(db);
        saveDb();
        return sendJson(res, 201, out);
      }

      // Outbox Processor & Benchmark Recording
      if (pathname === '/api/intel/outbox/process' && req.method === 'POST') {
        if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
        const body = await readBody(req);
        const stats = processOutboxEvents(db, body);
        saveDb();
        return sendJson(res, 200, stats);
      }

      if (pathname === '/api/intel/benchmarks' && req.method === 'POST') {
        if (!user || !['admin', 'event_admin', 'control_room'].includes(user.role)) {
          return sendJson(res, 403, { error: 'Admin or Control Room required' });
        }
        const body = await readBody(req);
        if (!db.benchmark_runs) db.benchmark_runs = [];
        const run = {
          id: `bench-${crypto.randomUUID().slice(0, 8)}`,
          ...body,
          measured_at: body.measured_at || new Date().toISOString(),
        };
        db.benchmark_runs.unshift(run);
        saveDb();
        return sendJson(res, 201, { benchmark_run: run });
      }
    }

    // ========================================================================
    // SANGAM ADD-ON PACK ENDPOINTS (4 FEATURES)
    // ========================================================================
    if (pathname === '/api/addons/bootstrap' && req.method === 'GET') {
      const staff = isStaff(user);
      const control = isControlStaff(user);
      const userFamIds = new Set(
        (db.families || [])
          .filter((f) => user && (f.owner_user_id === user.id || f.id === user.family_id))
          .map((f) => f.id)
      );

      // PRIVACY: NEVER return raw location_observations to ANY client!
      return sendJson(res, 200, {
        family_qr_tokens: (db.family_qr_tokens || []).filter((t) => staff || userFamIds.has(t.family_id)),
        qr_scan_history: (db.qr_scan_history || []).filter((h) => staff || userFamIds.has(h.family_id)),
        followup_schedule: (db.followup_schedule || [])
          .filter((f) => staff || userFamIds.has(f.family_id))
          .map((f) => ({
            ...f,
            // Only expose one-time response_token to owning family or admin/helpdesk
            response_token: userFamIds.has(f.family_id) || isSeniorStaff(user) ? f.response_token : undefined,
          })),
        case_qr_verifications: staff ? db.case_qr_verifications || [] : [],
        crowd_cells: staff || control ? db.crowd_cells || [] : [],
        crowd_zone_stats: staff || control ? db.crowd_zone_stats || [] : [],
        i18n_translation_reviews: db.i18n_translation_reviews || [],
      });
    }

    // Feature 1: Online Family QR / Member QR Verification + Scan History + Rate Limiting
    if (pathname === '/api/addons/family-qr/verify' && req.method === 'POST') {
      const actorKey = user?.id || req.headers['x-forwarded-for'] || 'anon';
      const rl = checkQrRateLimit(actorKey, 20);
      if (!rl.allowed) {
        if (!db.qr_scan_history) db.qr_scan_history = [];
        db.qr_scan_history.unshift({
          id: `qsh-${crypto.randomUUID().slice(0, 8)}`,
          token_id: 'rate-limited',
          token_kind: 'family',
          scanned_by: user?.id,
          scanner_name: user?.full_name || 'Unknown',
          scanner_role: user?.role || 'anon',
          device_id: 'web',
          result: 'rate_limited',
          reason: 'Verification rate limit exceeded (>20/min)',
          ts: new Date().toISOString(),
        });
        logAudit({
          actor_id: user?.id || 'anon',
          actor_role: user?.role || 'pilgrim',
          actor_name: user?.full_name || 'Anonymous',
          action: 'qr_verify_rate_limited',
          target_table: 'family_qr_tokens',
          denied: true,
          suspicious_flag: true,
          reason: 'Rate limit exceeded on QR verification',
        });
        saveDb();
        return sendJson(res, 429, { error: 'Too many QR verification requests. Repeated failures flagged.', rate_limited: true });
      }

      if (!user || !isStaff(user)) {
        const aud = logAudit({
          actor_id: user?.id || 'anon',
          actor_role: user?.role || 'pilgrim',
          actor_name: user?.full_name || 'Anonymous',
          action: 'family_qr_verify_denied',
          target_table: 'family_qr_tokens',
          sensitive_access: true,
          denied: true,
          reason: 'Unauthorized QR scan attempt',
        });
        saveDb();
        return sendJson(res, 403, { error: 'Authorized staff login required to verify Family QR', suspicious_flag: aud.suspicious_flag });
      }

      const body = await readBody(req);
      const { token, short_code, scan_lat, scan_lng, location_label, device_id } = body;
      const cleanCode = short_code ? short_code.toUpperCase().trim() : undefined;

      const fqr = (db.family_qr_tokens || []).find(
        (t) => (token && t.token === token) || (cleanCode && t.short_code === cleanCode)
      );
      const wb = !fqr
        ? (db.wristbands || []).find((w) => (token && w.token === token) || (cleanCode && w.short_code === cleanCode))
        : null;
      const targetRec = fqr || wb;
      const tokenKind = fqr ? 'family' : 'member';
      const check = verifyTokenRecord(targetRec);

      if (!db.qr_scan_history) db.qr_scan_history = [];
      const historyRow = {
        id: `qsh-${crypto.randomUUID().slice(0, 8)}`,
        token_id: targetRec?.id || cleanCode || token || 'unknown',
        token_kind: tokenKind,
        family_id: targetRec?.family_id,
        pilgrim_id: wb?.pilgrim_id,
        scanned_by: user.id,
        scanner_name: user.full_name,
        scanner_role: user.role,
        device_id: device_id || 'web',
        scan_lat: Number.isFinite(Number(scan_lat)) ? Number(scan_lat) : undefined,
        scan_lng: Number.isFinite(Number(scan_lng)) ? Number(scan_lng) : undefined,
        location_label: location_label || 'Help Point Scanner',
        result: check.result,
        reason: check.reason,
        ts: new Date().toISOString(),
      };
      db.qr_scan_history.unshift(historyRow);

      if (!check.ok) {
        const aud = logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: `qr_verify_${check.result}`,
          target_table: fqr ? 'family_qr_tokens' : 'wristbands',
          target_id: targetRec?.id,
          family_id: targetRec?.family_id,
          denied: true,
          reason: check.reason,
        });
        saveDb();
        return sendJson(res, check.result === 'invalid' ? 404 : 403, {
          error: check.reason,
          result: check.result,
          suspicious_flag: aud.suspicious_flag,
        });
      }

      const fam = db.families.find((f) => f.id === targetRec.family_id);
      if (!fam) return sendJson(res, 404, { error: 'Family record not found' });
      const famPilgrims = db.pilgrims.filter((p) => p.family_id === fam.id);
      const famBands = db.wristbands.filter((w) => w.family_id === fam.id);
      const activeFamilyQr = (db.family_qr_tokens || []).find((t) => t.family_id === fam.id && t.status === 'active');

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'family_qr_verified',
        target_table: fqr ? 'family_qr_tokens' : 'wristbands',
        target_id: targetRec.id,
        family_id: fam.id,
        pilgrim_id: wb?.pilgrim_id,
        sensitive_access: true,
        metadata: { token_kind: tokenKind, location_label },
      });
      saveDb();

      return sendJson(res, 200, {
        result: 'valid',
        token_kind: tokenKind,
        scanned_token_record: targetRec,
        scan_history_entry: historyRow,
        ...sanitizeFamilyRecordForRole(fam, famPilgrims, famBands, activeFamilyQr, user.role),
      });
    }

    // Feature 1: Lost QR Recovery (Guardian OTP + Family Details -> Revoke Old + Regenerate)
    if (pathname === '/api/addons/family-qr/recover' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const { family_id, leader_name_verify, otp_code, challenge_id, target_pilgrim_id, reason } = await readBody(req);
      const fam = db.families.find((f) => f.id === family_id);
      if (!fam) return sendJson(res, 404, { error: 'Family not found' });
      if (!isSeniorStaff(user) && fam.owner_user_id !== user.id && user.family_id !== fam.id) {
        return sendJson(res, 403, { error: 'Not authorized to recover QR for this family' });
      }
      if (leader_name_verify && !fam.leader_name.toLowerCase().includes(leader_name_verify.trim().toLowerCase())) {
        return sendJson(res, 400, { error: 'Family head name verification failed' });
      }
      if (challenge_id) {
        const ch = (db.otp_challenges || []).find((c) => c.id === challenge_id);
        if (!ch || ch.code_hash !== hashOtp(otp_code || '')) {
          return sendJson(res, 400, { error: 'Invalid guardian OTP for QR recovery' });
        }
        ch.verified_at = new Date().toISOString();
      } else if (!isSeniorStaff(user) && otp_code !== '2027') {
        // Require either otp_challenge or staff override
        return sendJson(res, 400, { error: 'Guardian OTP challenge verification required' });
      }

      const nowIso = new Date().toISOString();
      let newMemberBand = null;
      let newFamilyQr = null;

      if (target_pilgrim_id) {
        for (const wb of db.wristbands) {
          if (wb.pilgrim_id === target_pilgrim_id && wb.status === 'active') {
            wb.status = 'revoked';
            wb.revoked_at = nowIso;
            wb.revoked_reason = reason || 'Lost wristband replaced';
            wb.revoked_by = user.id;
          }
        }
        const token = crypto.randomBytes(16).toString('hex');
        const signature = await signTokenPayload(token, EVENT_ID, PRIVATE_KEY_HEX);
        newMemberBand = {
          id: `wb-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          pilgrim_id: target_pilgrim_id,
          family_id: fam.id,
          token,
          signature,
          short_code: generateShortCode(Math.floor(Math.random() * 99999) + db.wristbands.length),
          status: 'active',
          expires_at: '2027-08-05T23:59:59Z',
          issued_by: user.id,
          issued_at: nowIso,
        };
        db.wristbands.unshift(newMemberBand);
      } else {
        for (const t of db.family_qr_tokens || []) {
          if (t.family_id === fam.id && t.status === 'active') {
            t.status = 'revoked';
            t.revoked_at = nowIso;
            t.revoked_reason = reason || 'Lost family QR recovery';
            t.revoked_by = user.id;
          }
        }
        newFamilyQr = await issueFamilyQrToken({
          db,
          eventId: EVENT_ID,
          familyId: fam.id,
          privateKeyHex: PRIVATE_KEY_HEX,
          issuedBy: user.id,
        });
      }

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'qr_token_recovered_and_revoked',
        target_table: target_pilgrim_id ? 'wristbands' : 'family_qr_tokens',
        family_id: fam.id,
        pilgrim_id: target_pilgrim_id,
        sensitive_access: true,
        metadata: { reason: reason || 'Lost QR recovery' },
      });
      saveDb();
      return sendJson(res, 200, { family_qr: newFamilyQr, wristband: newMemberBand });
    }

    // Feature 1: Authorized Add/Remove Family Members (reissues/revokes member tokens + audit log)
    if (pathname === '/api/addons/families/members' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
      const { family_id, action, member, pilgrim_id } = await readBody(req);
      const fam = db.families.find((f) => f.id === family_id);
      if (!fam) return sendJson(res, 404, { error: 'Family not found' });
      if (!isSeniorStaff(user) && fam.owner_user_id !== user.id && user.family_id !== fam.id) {
        return sendJson(res, 403, { error: 'Not authorized to modify this family' });
      }
      const nowIso = new Date().toISOString();

      if (action === 'remove' && pilgrim_id) {
        const pilIdx = db.pilgrims.findIndex((p) => p.id === pilgrim_id && p.family_id === family_id);
        if (pilIdx === -1) return sendJson(res, 404, { error: 'Member not found in family' });
        db.pilgrims.splice(pilIdx, 1);
        db.family_members = db.family_members.filter((fm) => !(fm.family_id === family_id && fm.pilgrim_id === pilgrim_id));
        for (const wb of db.wristbands) {
          if (wb.pilgrim_id === pilgrim_id && wb.status === 'active') {
            wb.status = 'revoked';
            wb.revoked_at = nowIso;
            wb.revoked_reason = 'Member removed from family';
          }
        }
        logAudit({
          actor_id: user.id,
          actor_role: user.role,
          actor_name: user.full_name,
          action: 'family_member_removed',
          target_table: 'family_members',
          family_id,
          pilgrim_id,
          sensitive_access: true,
        });
        saveDb();
        return sendJson(res, 200, { removed: true, pilgrim_id });
      }

      if (!member?.full_name) return sendJson(res, 400, { error: 'Member full_name required' });
      const ageNum = Number(member.age) || 30;
      const ageGroup = member.age_group || (ageNum < 15 ? 'child' : ageNum >= 60 ? 'elderly' : 'adult');
      const pilId = `pil-${crypto.randomUUID().slice(0, 8)}`;
      const pil = {
        id: pilId,
        event_id: EVENT_ID,
        family_id,
        full_name: member.full_name,
        age: ageNum,
        age_group: ageGroup,
        gender: member.gender || 'unspecified',
        preferred_language: member.preferred_language || fam.preferred_language || 'te',
        special_assistance: member.special_assistance || '',
        elderly_flag: ageGroup === 'elderly',
        medical_flags: member.medical_flags || '',
        guardian_phone: fam.guardian_phone,
        emergency_contact: fam.emergency_contact,
        photo_consented: false,
        is_minor: ageGroup === 'child',
        owner_user_id: fam.owner_user_id,
        auto_expiry_at: '2027-08-05T23:59:59Z',
        created_at: nowIso,
      };
      db.pilgrims.unshift(pil);
      db.family_members.push({
        id: `fm-${crypto.randomUUID().slice(0, 8)}`,
        family_id,
        pilgrim_id: pilId,
        relationship: member.relationship || 'member',
        is_leader: false,
      });

      const token = crypto.randomBytes(16).toString('hex');
      const signature = await signTokenPayload(token, EVENT_ID, PRIVATE_KEY_HEX);
      const wb = {
        id: `wb-${crypto.randomUUID().slice(0, 8)}`,
        event_id: EVENT_ID,
        pilgrim_id: pilId,
        family_id,
        token,
        signature,
        short_code: generateShortCode(Math.floor(Math.random() * 99999) + db.wristbands.length),
        status: 'active',
        expires_at: '2027-08-05T23:59:59Z',
        issued_by: user.id,
        issued_at: nowIso,
      };
      db.wristbands.unshift(wb);

      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'family_member_added',
        target_table: 'family_members',
        family_id,
        pilgrim_id: pilId,
        sensitive_access: true,
      });
      saveDb();
      return sendJson(res, 201, { pilgrim: sanitizePilgrimForUser(pil, user), wristband: wb });
    }

    // Feature 2: Automated Follow-up Worker + Response Endpoint
    if (pathname === '/api/addons/followups/run' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Staff required' });
      const body = await readBody(req);
      const out = processDueFollowups({
        db,
        nowMs: body.now_ms || Date.now(),
        hasLiveWhatsapp: Boolean(process.env.WHATSAPP_API_TOKEN || process.env.TWILIO_AUTH_TOKEN),
      });
      saveDb();
      return sendJson(res, 200, { sent_count: out.sent.length, escalated_count: out.escalated.length, ...out });
    }

    if (pathname === '/api/addons/followups/respond' && req.method === 'POST') {
      const body = await readBody(req);
      const out = respondToFollowup({
        db,
        followupId: body.followup_id,
        responseToken: body.response_token,
        answer: body.answer,
        actorUser: user,
      });
      if (out.error) return sendJson(res, out.status, { error: out.error });
      logAudit({
        actor_id: user?.id || 'guardian',
        actor_role: user?.role || 'pilgrim',
        actor_name: user?.full_name || 'Family Response Link',
        action: `followup_responded_${body.answer}`,
        target_table: 'followup_schedule',
        target_id: out.followup.id,
        family_id: out.missing_report.family_id,
        metadata: { case_id: out.missing_report.id, new_case_status: out.missing_report.status },
      });
      saveDb();
      return sendJson(res, 200, out);
    }

    // Feature 2E: QR-Based Reunification Verification + Haversine Proximity
    if (pathname === '/api/addons/reunification/qr-verify' && req.method === 'POST') {
      if (!user || !isStaff(user)) return sendJson(res, 403, { error: 'Authorized staff required' });
      const body = await readBody(req);
      const {
        case_id,
        token_a,
        token_b,
        scan_lat_a,
        scan_lng_a,
        scan_lat_b,
        scan_lng_b,
        confirm_resolution,
        second_approver_user_id,
      } = body;

      const mr = db.missing_reports.find((m) => m.id === case_id);
      if (!mr) return sendJson(res, 404, { error: 'Missing report not found' });

      const findTok = (codeOrTok) => {
        if (!codeOrTok) return null;
        const clean = codeOrTok.trim();
        return (
          (db.family_qr_tokens || []).find((t) => t.token === clean || t.short_code === clean.toUpperCase()) ||
          (db.wristbands || []).find((w) => w.token === clean || w.short_code === clean.toUpperCase())
        );
      };

      const recA = findTok(token_a);
      const recB = findTok(token_b);
      if (!recA || !recB) {
        return sendJson(res, 404, { error: 'Both QR tokens or short codes must exist' });
      }
      const checkA = verifyTokenRecord(recA);
      const checkB = verifyTokenRecord(recB);
      if (!checkA.ok || !checkB.ok) {
        return sendJson(res, 403, { error: checkA.reason || checkB.reason || 'Revoked or expired token' });
      }
      if (!mr.family_id || recA.family_id !== mr.family_id || recB.family_id !== mr.family_id) {
        return sendJson(res, 400, { error: 'Family verification failed: both QRs must belong to the case family' });
      }

      const fam = db.families.find((f) => f.id === mr.family_id);
      const proximity = evaluateProximity({
        scanLocA: scan_lat_a != null ? { lat: Number(scan_lat_a), lng: Number(scan_lng_a) } : null,
        scanLocB: scan_lat_b != null ? { lat: Number(scan_lat_b), lng: Number(scan_lng_b) } : null,
        deviceLocA: mr.device_location_a || null,
        deviceLocB: mr.device_location_b || null,
        consentA: Boolean(mr.device_location_consent_a || fam?.location_sharing_consented),
        consentB: Boolean(mr.device_location_consent_b || fam?.location_sharing_consented),
        thresholdMeters: Number(body.threshold_m ?? DEFAULT_ADDON_CONFIG.proximityThresholdMeters),
        maxAgeSeconds: Number(body.freshness_window_s ?? DEFAULT_ADDON_CONFIG.locationMaxAgeSeconds),
      });

      const nowIso = new Date().toISOString();
      if (!db.case_qr_verifications) db.case_qr_verifications = [];
      const verif = {
        id: `qrv-${crypto.randomUUID().slice(0, 8)}`,
        case_id: mr.id,
        family_id: mr.family_id,
        member_a_token_id: recA.id,
        member_b_token_id: recB.id,
        scanned_by: user.id,
        scanner_name: user.full_name,
        scan_lat_a: scan_lat_a != null ? Number(scan_lat_a) : undefined,
        scan_lng_a: scan_lng_a != null ? Number(scan_lng_a) : undefined,
        scan_lat_b: scan_lat_b != null ? Number(scan_lat_b) : undefined,
        scan_lng_b: scan_lng_b != null ? Number(scan_lng_b) : undefined,
        scan_distance_m: proximity.scan_distance_m,
        device_distance_m: proximity.device_distance_m,
        proximity_status: proximity.proximity_status,
        proximity_source: proximity.proximity_source,
        threshold_m: Number(body.threshold_m ?? DEFAULT_ADDON_CONFIG.proximityThresholdMeters),
        freshness_window_s: Number(body.freshness_window_s ?? DEFAULT_ADDON_CONFIG.locationMaxAgeSeconds),
        staff_confirmed: false,
        created_at: nowIso,
      };

      // Safety Rule: QR + GPS proximity NEVER auto-closes; explicit staff confirmation (+ dual approval for child) required!
      mr.status = 'verifying';
      mr.updated_at = nowIso;

      if (confirm_resolution) {
        const requiresDual = mr.age_group === 'child' || mr.age_group === 'elderly' || mr.elderly_medical_flag;
        if (requiresDual && (!second_approver_user_id || second_approver_user_id === user.id)) {
          return sendJson(res, 400, {
            error: 'Two-person verification required for child/vulnerable cases (provide different second approver)',
          });
        }
        verif.staff_confirmed = true;
        verif.confirmed_by = user.id;
        verif.confirmed_at = nowIso;
        mr.status = 'reunited';
        mr.resolved_at = nowIso;
        mr.verification_method = 'qr_family_match';
        mr.followup_status = 'cancelled_resolved';
        cancelPendingFollowupsForCase(db, mr.id);

        db.reunifications.unshift({
          id: `reu-${crypto.randomUUID().slice(0, 8)}`,
          event_id: EVENT_ID,
          missing_report_id: mr.id,
          pilgrim_id: mr.pilgrim_id,
          family_id: mr.family_id,
          helpdesk_id: mr.helpdesk_id,
          handover_method: 'qr_family_match',
          requires_dual_approval: requiresDual,
          staff_approver_1_id: user.id,
          staff_approver_1_name: user.full_name,
          approver_1_at: nowIso,
          staff_approver_2_id: requiresDual ? second_approver_user_id : undefined,
          staff_approver_2_name: requiresDual
            ? DEMO_USERS.find((u) => u.id === second_approver_user_id)?.full_name || 'Supervisor'
            : undefined,
          approver_2_at: requiresDual ? nowIso : undefined,
          status: 'completed',
          receipt_code: `RCPT-2027-${Math.floor(10000 + Math.random() * 89999)}`,
          completed_at: nowIso,
          created_at: nowIso,
        });

        db.case_updates.unshift({
          id: crypto.randomUUID(),
          missing_report_id: mr.id,
          helpdesk_id: mr.helpdesk_id,
          actor_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          event_type: 'qr_reunification_verified',
          summary: `Dual QR family verification completed (${proximity.proximity_status}). Case resolved.`,
          created_at: nowIso,
        });
      }

      db.case_qr_verifications.unshift(verif);
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: confirm_resolution ? 'case_qr_reunification_confirmed' : 'case_qr_proximity_checked',
        target_table: 'case_qr_verifications',
        target_id: verif.id,
        family_id: mr.family_id,
        sensitive_access: true,
        metadata: { proximity_status: verif.proximity_status, staff_confirmed: verif.staff_confirmed },
      });
      saveDb();
      return sendJson(res, 200, { verification: verif, missing_report: mr });
    }

    // Feature 3: Voluntary Location Consent + GPS Batch Ingest + H3 Aggregation
    if (pathname === '/api/addons/location-consent' && req.method === 'POST') {
      const { family_id, case_id, consented, slot, lat, lng } = await readBody(req);
      const nowIso = new Date().toISOString();
      if (family_id) {
        const fam = db.families.find((f) => f.id === family_id);
        if (fam) {
          fam.location_sharing_consented = Boolean(consented);
          if (consented) fam.location_consent_at = nowIso;
          else fam.location_consent_withdrawn_at = nowIso;
        }
      }
      if (case_id) {
        const mr = db.missing_reports.find((m) => m.id === case_id);
        if (mr) {
          if (slot === 'b') {
            mr.device_location_consent_b = Boolean(consented);
            mr.device_location_b = consented && lat != null ? { lat: Number(lat), lng: Number(lng), ts: nowIso } : null;
          } else {
            mr.device_location_consent_a = Boolean(consented);
            mr.device_location_a = consented && lat != null ? { lat: Number(lat), lng: Number(lng), ts: nowIso } : null;
          }
        }
      }
      logAudit({
        actor_id: user?.id || 'visitor',
        actor_role: user?.role || 'pilgrim',
        actor_name: user?.full_name || 'Visitor PWA',
        action: consented ? 'location_consent_granted' : 'location_consent_withdrawn',
        target_table: case_id ? 'missing_reports' : 'families',
        family_id,
      });
      saveDb();
      return sendJson(res, 200, { consented: Boolean(consented) });
    }

    if (pathname === '/api/addons/gps/ingest' && req.method === 'POST') {
      const body = await readBody(req);
      const rawObs = Array.isArray(body.observations) ? body.observations : [body];
      // Explicitly strip any accidental PII fields
      const sanitized = rawObs.map((o) => ({
        id: o.id,
        session_hash: o.session_hash,
        lat: o.lat,
        lng: o.lng,
        accuracy_m: o.accuracy_m,
        observed_at: o.observed_at,
        consent_verified: Boolean(o.consent_verified),
        is_demo: Boolean(o.is_demo),
      }));
      const result = ingestGpsObservations({
        db,
        observations: sanitized,
        eventId: EVENT_ID,
      });
      saveDb();
      return sendJson(res, 202, result);
    }

    if (pathname === '/api/addons/gps/aggregate' && req.method === 'POST') {
      if (!user || !isControlStaff(user)) return sendJson(res, 403, { error: 'Control staff required' });
      const body = await readBody(req);
      const purged = purgeExpiredGpsObservations(db, body.now_ms || Date.now());
      const result = aggregateGpsCrowd({
        db,
        eventId: EVENT_ID,
        nowMs: body.now_ms || Date.now(),
        kThreshold: Number(body.k_threshold ?? DEFAULT_ADDON_CONFIG.crowdKThreshold),
      });
      saveDb();
      return sendJson(res, 200, { purged, cells_count: result.cells.length, ...result });
    }

    // Feature 4: Translation Review Workflow
    if (pathname === '/api/addons/i18n/reviews' && req.method === 'GET') {
      return sendJson(res, 200, { reviews: db.i18n_translation_reviews || [] });
    }

    if (pathname === '/api/addons/i18n/reviews' && req.method === 'PUT') {
      if (!user || !['admin', 'event_admin'].includes(user.role)) {
        return sendJson(res, 403, { error: 'Admin required to approve or edit translations' });
      }
      const { namespace, key, lang, value, status } = await readBody(req);
      if (!db.i18n_translation_reviews) db.i18n_translation_reviews = buildInitialTranslationReviews();
      const idx = db.i18n_translation_reviews.findIndex(
        (r) => r.namespace === namespace && r.key === key && r.lang === lang
      );
      const nowIso = new Date().toISOString();
      if (idx >= 0) {
        db.i18n_translation_reviews[idx] = {
          ...db.i18n_translation_reviews[idx],
          value: value ?? db.i18n_translation_reviews[idx].value,
          status: status || db.i18n_translation_reviews[idx].status,
          reviewer: status === 'reviewed' ? user.full_name : db.i18n_translation_reviews[idx].reviewer,
          reviewed_at: status === 'reviewed' ? nowIso : db.i18n_translation_reviews[idx].reviewed_at,
        };
      }
      logAudit({
        actor_id: user.id,
        actor_role: user.role,
        actor_name: user.full_name,
        action: 'i18n_translation_reviewed',
        target_table: 'i18n_translation_reviews',
        metadata: { namespace, key, lang, status },
      });
      saveDb();
      return sendJson(res, 200, { review: db.i18n_translation_reviews[idx] || null });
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
