import crypto from 'node:crypto';
import * as ed from '@noble/ed25519';
import { cellToBoundary, cellToLatLng, latLngToCell } from 'h3-js';
import { createIncidentRecord, createIntelAlert } from './intelEngine.mjs';

export const DEFAULT_ADDON_CONFIG = {
  followupFirstDelayMinutes: Number(process.env.FOLLOWUP_FIRST_DELAY_MINUTES || 60),
  followupIntervalMinutes: Number(process.env.FOLLOWUP_INTERVAL_MINUTES || 60),
  followupMaxAttempts: Number(process.env.FOLLOWUP_MAX_ATTEMPTS || 4),
  proximityThresholdMeters: Number(process.env.PROXIMITY_THRESHOLD_METERS || 100),
  locationMaxAgeSeconds: Number(process.env.LOCATION_MAX_AGE_SECONDS || 300),
  gpsMinAccuracyMeters: Number(process.env.GPS_MIN_ACCURACY_METERS || 65),
  crowdKThreshold: Number(process.env.CROWD_K_THRESHOLD || 5),
  locationRetentionHours: Number(process.env.LOCATION_RETENTION_HOURS || 24),
  h3Resolution: Number(process.env.H3_RESOLUTION || 9),
};

const verifyAttemptsByActor = new Map();

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function pointInPolygon(lat, lng, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > lng !== yj > lng &&
      lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export async function signTokenPayload(token, eventId, privateKeyHex) {
  const msg = new TextEncoder().encode(`${token}|${eventId}`);
  const sig = await ed.signAsync(msg, privateKeyHex);
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateFamilyShortCode(seedNum = Math.floor(Math.random() * 99999)) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n) => chars[Math.abs(n) % chars.length];
  return (
    'F' +
    pick(seedNum * 7 + 3) +
    pick(seedNum * 11 + 5) +
    '-' +
    pick(seedNum * 5 + 1) +
    pick(seedNum * 13 + 7) +
    pick(seedNum * 17 + 2)
  );
}

export function checkQrRateLimit(actorKey, maxPerMinute = 20) {
  const now = Date.now();
  const list = (verifyAttemptsByActor.get(actorKey) || []).filter((ts) => now - ts < 60_000);
  list.push(now);
  verifyAttemptsByActor.set(actorKey, list);
  return {
    allowed: list.length <= maxPerMinute,
    countInWindow: list.length,
  };
}

export function clearQrRateLimitStateForTest() {
  verifyAttemptsByActor.clear();
}

export async function issueFamilyQrToken({
  db,
  eventId,
  familyId,
  privateKeyHex,
  issuedBy,
  expiresAt = '2027-08-05T23:59:59Z',
}) {
  const token = `ftok_${crypto.randomBytes(16).toString('hex')}`;
  const signature = await signTokenPayload(token, eventId, privateKeyHex);
  const existingCodes = new Set((db.family_qr_tokens || []).map((t) => t.short_code));
  let short_code = generateFamilyShortCode(Math.floor(Math.random() * 99999) + (db.family_qr_tokens?.length || 0));
  let attempt = 1;
  while (existingCodes.has(short_code)) {
    short_code = generateFamilyShortCode(crypto.randomInt(1, 9_999_999) + attempt);
    attempt += 1;
  }
  const row = {
    id: `fqr-${crypto.randomUUID().slice(0, 8)}`,
    event_id: eventId,
    family_id: familyId,
    token,
    signature,
    short_code,
    status: 'active',
    expires_at: expiresAt,
    issued_by: issuedBy || 'system',
    issued_at: new Date().toISOString(),
  };
  if (!db.family_qr_tokens) db.family_qr_tokens = [];
  db.family_qr_tokens.unshift(row);
  return row;
}

export function verifyTokenRecord(record, nowMs = Date.now()) {
  if (!record) return { ok: false, result: 'invalid', reason: 'Token or short code not found' };
  if (record.status === 'revoked' || record.revoked_at) {
    return { ok: false, result: 'revoked', reason: `Token revoked${record.revoked_reason ? `: ${record.revoked_reason}` : ''}` };
  }
  const expMs = record.expires_at ? new Date(record.expires_at).getTime() : Infinity;
  if (record.status === 'expired' || (Number.isFinite(expMs) && expMs <= nowMs)) {
    return { ok: false, result: 'expired', reason: 'Token has expired after event retention window' };
  }
  return { ok: true, result: 'valid' };
}

export function sanitizeFamilyRecordForRole(family, pilgrims, wristbands, familyQr, role) {
  const maskPhone = (phone) => (phone ? phone.replace(/(\+?\d{2,3})\d+(\d{2})$/, '$1******$2') : undefined);
  const isPoliceOrAdmin = ['police', 'admin', 'event_admin', 'helpdesk', 'control_room'].includes(role);
  const cleanFamily = {
    id: family.id,
    event_id: family.event_id,
    family_code: family.family_code,
    leader_name: role === 'volunteer' ? `${family.leader_name.split(' ')[0]} (Guardian)` : family.leader_name,
    guardian_phone: isPoliceOrAdmin ? family.guardian_phone : undefined,
    guardian_phone_masked: maskPhone(family.guardian_phone),
    emergency_contact: isPoliceOrAdmin ? family.emergency_contact : maskPhone(family.emergency_contact),
    preferred_language: family.preferred_language,
    safe_meeting_point: family.safe_meeting_point,
  };
  const cleanMembers = pilgrims.map((p) => {
    const wb = wristbands.find((w) => w.pilgrim_id === p.id && w.status === 'active') || wristbands.find((w) => w.pilgrim_id === p.id);
    return {
      id: p.id,
      full_name: role === 'volunteer' ? p.full_name.split(' ')[0] : p.full_name,
      age: p.age,
      age_group: p.age_group,
      preferred_language: p.preferred_language,
      special_assistance: p.special_assistance,
      medical_flags: isPoliceOrAdmin ? p.medical_flags : undefined,
      short_code: wb?.short_code,
      token_status: wb?.status,
    };
  });
  return {
    family: cleanFamily,
    members: cleanMembers,
    family_qr: familyQr
      ? { id: familyQr.id, short_code: familyQr.short_code, status: familyQr.status, expires_at: familyQr.expires_at }
      : null,
  };
}

// ----------------------------------------------------------------------------
// FEATURE 2: FOLLOW-UP SCHEDULING, MULTILINGUAL PROMPTS & QR PROXIMITY
// ----------------------------------------------------------------------------
const FOLLOWUP_PROMPT_I18N = {
  en: {
    title: 'Missing Family Check-in',
    body: 'Have you reunited with your missing family member?',
    yesLabel: 'YES, we have reunited',
    noLabel: 'NO, not yet',
  },
  te: {
    title: 'కుటుంబ సభ్యుల తనిఖీ',
    body: 'మీ కుటుంబ సభ్యుడితో మీరు మళ్ళీ కలిశారా?',
    yesLabel: 'అవును, మేము కలిశాము',
    noLabel: 'లేదు, ఇంకా లేదు',
  },
  hi: {
    title: 'परिवार मिलन अपडेट',
    body: 'क्या आप अपने परिवार के सदस्य से फिर से मिल गए हैं?',
    yesLabel: 'हाँ, हम मिल गए हैं',
    noLabel: 'नहीं, अभी नहीं',
  },
  ta: {
    title: 'குடும்ப நல விசாரிப்பு',
    body: 'உங்கள் குடும்ப உறுப்பினருடன் மீண்டும் இணைந்துவிட்டீர்களா?',
    yesLabel: 'ஆம், இணைந்துவிட்டோம்',
    noLabel: 'இல்லை, இன்னும் இல்லை',
  },
  kn: {
    title: 'ಕುಟುಂಬದ ಮರುಸೇರ್ಪಡೆ ಪರಿಶೀಲನೆ',
    body: 'ನಿಮ್ಮ ಕುಟುಂಬದ ಸದಸ್ಯರೊಂದಿಗೆ ನೀವು ಮತ್ತೆ ಸೇರಿದ್ದೀರಾ?',
    yesLabel: 'ಹೌದು, ನಾವು ಸೇರಿದ್ದೇವೆ',
    noLabel: 'ಇಲ್ಲ, ಇನ್ನೂ ಇಲ್ಲ',
  },
  or: {
    title: 'ପରିବାର ମିଳନ ସୂଚନା',
    body: 'ଆପଣ ଆପଣଙ୍କ ପରିବାର ସଦସ୍ୟଙ୍କ ସହ ପୁଣି ମିଶିଲେ କି?',
    yesLabel: 'ହଁ, ଆମେ ମିଶିଲୁ',
    noLabel: 'ନା, ଏପର୍ଯ୍ୟନ୍ତ ନୁହେଁ',
  },
};

export function renderFollowupNotificationText(lang = 'en', caseCode = '') {
  const base = FOLLOWUP_PROMPT_I18N[lang] || FOLLOWUP_PROMPT_I18N.en;
  return {
    ...base,
    title: caseCode ? `${base.title} (${caseCode})` : base.title,
  };
}

export function hashResponseToken(rawToken, pepper = 'sangam-followup-pepper') {
  return crypto.createHash('sha256').update(`${rawToken}:${pepper}`).digest('hex');
}

export function scheduleFollowupForCase({
  db,
  missingReport,
  preferredLanguage = 'te',
  reportedAtMs = Date.now(),
  delayMinutes = DEFAULT_ADDON_CONFIG.followupFirstDelayMinutes,
  intervalMinutes = DEFAULT_ADDON_CONFIG.followupIntervalMinutes,
  maxAttempts = DEFAULT_ADDON_CONFIG.followupMaxAttempts,
  attempt = 1,
}) {
  if (!db.followup_schedule) db.followup_schedule = [];
  const existing = db.followup_schedule.find((f) => f.case_id === missingReport.id && f.attempt === attempt);
  if (existing) return existing;

  const dueAt = new Date(reportedAtMs + delayMinutes * 60_000).toISOString();
  const rawToken = `fu_${crypto.randomBytes(16).toString('hex')}`;
  const row = {
    id: `fu-${crypto.randomUUID().slice(0, 8)}`,
    event_id: missingReport.event_id,
    case_id: missingReport.id,
    family_id: missingReport.family_id,
    attempt,
    due_at: dueAt,
    interval_minutes: intervalMinutes,
    max_attempts: maxAttempts,
    status: 'pending',
    response_answer: null,
    response_token: rawToken,
    response_token_hash: hashResponseToken(rawToken),
    response_token_expires_at: new Date(reportedAtMs + (delayMinutes + intervalMinutes * 2) * 60_000).toISOString(),
    response_used_at: null,
    channel: 'in_app',
    delivery_status: 'pending',
    delivery_attempts: 0,
    preferred_language: preferredLanguage || missingReport.preferred_language || 'te',
    is_simulated: false,
    created_at: new Date().toISOString(),
  };
  db.followup_schedule.push(row);
  return row;
}

export function cancelPendingFollowupsForCase(db, caseId) {
  if (!db.followup_schedule) return 0;
  let cancelled = 0;
  for (const row of db.followup_schedule) {
    if (row.case_id === caseId && (row.status === 'pending' || row.status === 'sent')) {
      row.status = 'cancelled';
      cancelled++;
    }
  }
  return cancelled;
}

export function processDueFollowups({
  db,
  nowMs = Date.now(),
  hasLiveWhatsapp = false,
}) {
  if (!db.followup_schedule) db.followup_schedule = [];
  if (!db.notifications) db.notifications = [];
  const sent = [];
  const escalated = [];

  for (const fu of db.followup_schedule) {
    const mr = db.missing_reports?.find((m) => m.id === fu.case_id);
    if (!mr || mr.status === 'reunited' || mr.status === 'closed') {
      if (fu.status === 'pending' || fu.status === 'sent') fu.status = 'cancelled';
      continue;
    }

    // 1. Send pending due followups (idempotent: only transitions pending -> sent once)
    if (fu.status === 'pending' && new Date(fu.due_at).getTime() <= nowMs) {
      const fam = db.families?.find((f) => f.id === (fu.family_id || mr.family_id));
      const lang = fam?.preferred_language || fu.preferred_language || mr.preferred_language || 'te';
      fu.preferred_language = lang;
      fu.status = 'sent';
      fu.sent_at = new Date(nowMs).toISOString();
      fu.delivery_status = 'delivered';
      fu.delivery_attempts += 1;
      fu.channel = hasLiveWhatsapp ? 'in_app' : 'whatsapp_sim';
      fu.is_simulated = !hasLiveWhatsapp;

      const copy = renderFollowupNotificationText(lang, mr.case_code);
      db.notifications.unshift({
        id: `not-${crypto.randomUUID().slice(0, 8)}`,
        event_id: mr.event_id,
        recipient_family_id: mr.family_id,
        helpdesk_id: mr.helpdesk_id,
        channel: 'in_app',
        title: copy.title,
        body: copy.body,
        language: lang,
        is_simulated: false,
        followup_id: fu.id,
        case_id: mr.id,
        created_at: new Date(nowMs).toISOString(),
      });
      if (!hasLiveWhatsapp) {
        db.notifications.unshift({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          event_id: mr.event_id,
          recipient_family_id: mr.family_id,
          helpdesk_id: mr.helpdesk_id,
          channel: 'whatsapp_sim',
          title: `${copy.title} [SIMULATED]`,
          body: `${copy.body} (${copy.yesLabel} / ${copy.noLabel})`,
          language: lang,
          is_simulated: true,
          followup_id: fu.id,
          case_id: mr.id,
          created_at: new Date(nowMs).toISOString(),
        });
      }
      mr.last_followup_at = fu.sent_at;
      mr.followup_status = 'sent';
      sent.push(fu);
      continue;
    }

    // 2. Check unanswered window: if sent and past interval_minutes without answer, mark unanswered & retry/escalate
    if (fu.status === 'sent' && fu.sent_at && !fu.response_used_at) {
      const elapsedMs = nowMs - new Date(fu.sent_at).getTime();
      if (elapsedMs >= (fu.interval_minutes || 60) * 60_000) {
        fu.status = 'unanswered';
        fu.escalated_at = new Date(nowMs).toISOString();
        mr.followup_status = 'unanswered';
        if (fu.attempt < (fu.max_attempts || 4)) {
          scheduleFollowupForCase({
            db,
            missingReport: mr,
            preferredLanguage: fu.preferred_language,
            reportedAtMs: nowMs,
            delayMinutes: fu.interval_minutes || DEFAULT_ADDON_CONFIG.followupIntervalMinutes,
            intervalMinutes: fu.interval_minutes || DEFAULT_ADDON_CONFIG.followupIntervalMinutes,
            maxAttempts: fu.max_attempts || DEFAULT_ADDON_CONFIG.followupMaxAttempts,
            attempt: fu.attempt + 1,
          });
        } else {
          // Escalate to helpdesk & investigator; NEVER assume reunification
          mr.priority = 'golden_hour_escalated';
          mr.escalation_tier = 'regional_coordinator';
          mr.followup_status = 'escalated_no_response';
          db.notifications.unshift({
            id: `not-${crypto.randomUUID().slice(0, 8)}`,
            event_id: mr.event_id,
            helpdesk_id: mr.helpdesk_id,
            channel: 'in_app',
            title: `Unanswered Follow-ups: ${mr.case_code}`,
            body: `Family did not respond after ${fu.max_attempts} follow-up attempts. Escalated for manual outreach.`,
            language: 'en',
            is_simulated: false,
            case_id: mr.id,
            created_at: new Date(nowMs).toISOString(),
          });
        }
        escalated.push(fu);
      }
    }
  }

  return { sent, escalated };
}

export function respondToFollowup({
  db,
  followupId,
  responseToken,
  answer,
  actorUser,
  nowMs = Date.now(),
}) {
  if (!['yes', 'no'].includes(answer)) {
    return { error: 'Answer must be yes or no', status: 400 };
  }
  const fu = db.followup_schedule?.find(
    (f) => (followupId && f.id === followupId) || (responseToken && f.response_token === responseToken)
  );
  if (!fu) return { error: 'Follow-up schedule not found', status: 404 };
  if (fu.response_used_at) {
    return { error: 'Follow-up response link has already been used (replay rejected)', status: 409 };
  }
  if (fu.response_token_expires_at && new Date(fu.response_token_expires_at).getTime() < nowMs) {
    return { error: 'Follow-up response link expired', status: 410 };
  }
  if (responseToken && fu.response_token_hash !== hashResponseToken(responseToken)) {
    return { error: 'Invalid follow-up response signature', status: 403 };
  }

  const mr = db.missing_reports?.find((m) => m.id === fu.case_id);
  if (!mr) return { error: 'Linked case not found', status: 404 };

  const nowIso = new Date(nowMs).toISOString();
  fu.status = 'answered';
  fu.response_answer = answer;
  fu.response_used_at = nowIso;
  fu.answered_at = nowIso;

  if (answer === 'yes') {
    // YES moves case to PENDING_VERIFICATION ('verifying') — NEVER closes directly!
    mr.status = 'verifying';
    mr.followup_status = 'yes_pending_staff_verification';
    mr.updated_at = nowIso;
    db.case_updates?.unshift({
      id: crypto.randomUUID(),
      missing_report_id: mr.id,
      helpdesk_id: mr.helpdesk_id,
      actor_id: actorUser?.id || 'guardian',
      actor_name: actorUser?.full_name || 'Family Guardian',
      actor_role: actorUser?.role || 'pilgrim',
      event_type: 'followup_yes_pending_verification',
      summary: 'Family reported YES to follow-up; case moved to PENDING_VERIFICATION (awaiting staff QR/handover check).',
      created_at: nowIso,
    });
    db.notifications?.unshift({
      id: `not-${crypto.randomUUID().slice(0, 8)}`,
      event_id: mr.event_id,
      helpdesk_id: mr.helpdesk_id,
      channel: 'in_app',
      title: `Verify Reunification Claim: ${mr.case_code}`,
      body: `Family clicked YES on follow-up. Staff must verify via QR or handover before closing.`,
      language: 'en',
      is_simulated: false,
      case_id: mr.id,
      created_at: nowIso,
    });
    return { status: 200, followup: fu, missing_report: mr };
  }

  // NO keeps OPEN ('missing'), notifies assigned investigator, schedules next follow-up
  if (mr.status === 'verifying') mr.status = 'missing';
  mr.followup_status = 'no_continuing_search';
  mr.updated_at = nowIso;
  let nextFollowup = null;
  if (fu.attempt < (fu.max_attempts || 4)) {
    nextFollowup = scheduleFollowupForCase({
      db,
      missingReport: mr,
      preferredLanguage: fu.preferred_language,
      reportedAtMs: nowMs,
      delayMinutes: fu.interval_minutes || DEFAULT_ADDON_CONFIG.followupIntervalMinutes,
      intervalMinutes: fu.interval_minutes || DEFAULT_ADDON_CONFIG.followupIntervalMinutes,
      maxAttempts: fu.max_attempts || DEFAULT_ADDON_CONFIG.followupMaxAttempts,
      attempt: fu.attempt + 1,
    });
  }
  db.case_updates?.unshift({
    id: crypto.randomUUID(),
    missing_report_id: mr.id,
    helpdesk_id: mr.helpdesk_id,
    actor_id: actorUser?.id || 'guardian',
    actor_name: actorUser?.full_name || 'Family Guardian',
    actor_role: actorUser?.role || 'pilgrim',
    event_type: 'followup_no_not_reunited',
    summary: 'Family reported NO (still not reunited). Search continues and next follow-up scheduled.',
    created_at: nowIso,
  });
  db.notifications?.unshift({
    id: `not-${crypto.randomUUID().slice(0, 8)}`,
    event_id: mr.event_id,
    helpdesk_id: mr.helpdesk_id,
    channel: 'in_app',
    title: `Case Still Open: ${mr.case_code}`,
    body: 'Family confirmed NOT reunited yet. Assigned investigator notified; search remains active.',
    language: 'en',
    is_simulated: false,
    case_id: mr.id,
    created_at: nowIso,
  });
  return { status: 200, followup: fu, missing_report: mr, next_followup: nextFollowup };
}

export function evaluateProximity({
  scanLocA,
  scanLocB,
  deviceLocA,
  deviceLocB,
  consentA = false,
  consentB = false,
  thresholdMeters = DEFAULT_ADDON_CONFIG.proximityThresholdMeters,
  maxAgeSeconds = DEFAULT_ADDON_CONFIG.locationMaxAgeSeconds,
  nowMs = Date.now(),
}) {
  let scanDistanceM = null;
  if (
    scanLocA && scanLocB &&
    Number.isFinite(scanLocA.lat) && Number.isFinite(scanLocA.lng) &&
    Number.isFinite(scanLocB.lat) && Number.isFinite(scanLocB.lng)
  ) {
    scanDistanceM = haversineMeters(scanLocA.lat, scanLocA.lng, scanLocB.lat, scanLocB.lng);
  }

  let deviceDistanceM = null;
  let deviceFresh = false;
  if (
    consentA && consentB &&
    deviceLocA && deviceLocB &&
    Number.isFinite(deviceLocA.lat) && Number.isFinite(deviceLocA.lng) &&
    Number.isFinite(deviceLocB.lat) && Number.isFinite(deviceLocB.lng) &&
    deviceLocA.ts && deviceLocB.ts
  ) {
    const ageA = (nowMs - new Date(deviceLocA.ts).getTime()) / 1000;
    const ageB = (nowMs - new Date(deviceLocB.ts).getTime()) / 1000;
    if (ageA >= 0 && ageB >= 0 && ageA <= maxAgeSeconds && ageB <= maxAgeSeconds) {
      deviceFresh = true;
      deviceDistanceM = haversineMeters(deviceLocA.lat, deviceLocA.lng, deviceLocB.lat, deviceLocB.lng);
    }
  }

  const chosenDistance = deviceFresh && deviceDistanceM != null ? deviceDistanceM : scanDistanceM;
  const source = deviceFresh && deviceDistanceM != null ? 'device_location' : scanDistanceM != null ? 'scan_location' : 'none';

  if (chosenDistance == null) {
    return {
      proximity_status: 'INSUFFICIENT_DATA',
      proximity_source: 'none',
      scan_distance_m: scanDistanceM,
      device_distance_m: null,
    };
  }

  return {
    proximity_status: chosenDistance <= thresholdMeters ? 'POSSIBLY_TOGETHER_VERIFY' : 'NOT_YET_VERIFIED',
    proximity_source: source,
    scan_distance_m: scanDistanceM,
    device_distance_m: deviceFresh ? deviceDistanceM : null,
  };
}

// ----------------------------------------------------------------------------
// FEATURE 3: CONSENTED GPS INGESTION, H3 AGGREGATION, K-SUPPRESSION & FUSION
// ----------------------------------------------------------------------------
export function computeConcentrationLevel(count, capacityBaseline = 25) {
  if (count == null) return 'suppressed';
  const ratio = count / Math.max(capacityBaseline, 1);
  if (ratio >= 1.2 || count >= 35) return 'critical';
  if (ratio >= 0.8 || count >= 20) return 'high';
  if (ratio >= 0.4 || count >= 10) return 'moderate';
  return 'low';
}

export function ingestGpsObservations({
  db,
  observations,
  eventId,
  minAccuracyMeters = DEFAULT_ADDON_CONFIG.gpsMinAccuracyMeters,
  retentionHours = DEFAULT_ADDON_CONFIG.locationRetentionHours,
  h3Resolution = DEFAULT_ADDON_CONFIG.h3Resolution,
  nowMs = Date.now(),
}) {
  if (!db.location_observations) db.location_observations = [];
  let accepted = 0;
  let rejectedAccuracy = 0;
  let rejectedConsent = 0;
  let deduplicated = 0;

  const existingKeys = new Set(
    db.location_observations.map((o) => `${o.session_hash}:${Math.floor(new Date(o.observed_at).getTime() / 30000)}`)
  );

  for (const obs of observations || []) {
    if (!obs.consent_verified) {
      rejectedConsent++;
      continue;
    }
    const lat = Number(obs.lat);
    const lng = Number(obs.lng);
    const acc = Number(obs.accuracy_m ?? 999);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || acc > minAccuracyMeters) {
      rejectedAccuracy++;
      continue;
    }
    const tsMs = obs.observed_at ? new Date(obs.observed_at).getTime() : nowMs;
    const dedupeKey = `${obs.session_hash}:${Math.floor(tsMs / 30000)}`;
    if (existingKeys.has(dedupeKey)) {
      deduplicated++;
      continue;
    }
    existingKeys.add(dedupeKey);

    const h3Index = latLngToCell(lat, lng, h3Resolution);
    const matchedZone = (db.monitoring_zones || []).find((z) => pointInPolygon(lat, lng, z.polygon));

    db.location_observations.push({
      id: obs.id || `obs-${crypto.randomUUID().slice(0, 8)}`,
      event_id: eventId,
      session_hash: String(obs.session_hash),
      lat,
      lng,
      accuracy_m: acc,
      h3_index: h3Index,
      zone_id: matchedZone?.id || null,
      consent_verified: true,
      observed_at: new Date(tsMs).toISOString(),
      expires_at: new Date(tsMs + retentionHours * 3600_000).toISOString(),
      is_demo: Boolean(obs.is_demo),
    });
    accepted++;
  }

  return { accepted, rejectedAccuracy, rejectedConsent, deduplicated };
}

export function purgeExpiredGpsObservations(db, nowMs = Date.now()) {
  if (!db.location_observations) return 0;
  const before = db.location_observations.length;
  db.location_observations = db.location_observations.filter((o) => new Date(o.expires_at).getTime() > nowMs);
  return before - db.location_observations.length;
}

export function aggregateGpsCrowd({
  db,
  eventId,
  nowMs = Date.now(),
  windowMinutes = 5,
  kThreshold = DEFAULT_ADDON_CONFIG.crowdKThreshold,
  h3Resolution = DEFAULT_ADDON_CONFIG.h3Resolution,
  emaAlpha = 0.45,
}) {
  if (!db.crowd_cells) db.crowd_cells = [];
  if (!db.crowd_zone_stats) db.crowd_zone_stats = [];
  if (!db.location_observations) db.location_observations = [];

  const windowEndMs = nowMs;
  const windowStartMs = nowMs - windowMinutes * 60_000;
  const windowEndIso = new Date(windowEndMs).toISOString();
  const windowStartIso = new Date(windowStartMs).toISOString();

  // Purge expired observations first
  purgeExpiredGpsObservations(db, nowMs);

  const recentObs = db.location_observations.filter((o) => {
    const t = new Date(o.observed_at).getTime();
    return o.consent_verified && t >= windowStartMs && t <= windowEndMs;
  });

  // Group unique sessions per H3 cell with exponential time-decay weighting
  const cellMap = new Map();
  for (const obs of recentObs) {
    const h3Idx = obs.h3_index || latLngToCell(obs.lat, obs.lng, h3Resolution);
    let bucket = cellMap.get(h3Idx);
    if (!bucket) {
      bucket = { h3Idx, sessions: new Map(), zoneId: obs.zone_id, latestTs: 0, demoCount: 0, totalObs: 0 };
      cellMap.set(h3Idx, bucket);
    }
    const obsMs = new Date(obs.observed_at).getTime();
    const ageSecs = Math.max(0, (windowEndMs - obsMs) / 1000);
    const decayWeight = Math.exp(-ageSecs / (windowMinutes * 60));
    const prevWeight = bucket.sessions.get(obs.session_hash) || 0;
    if (decayWeight > prevWeight) bucket.sessions.set(obs.session_hash, decayWeight);
    if (obsMs > bucket.latestTs) bucket.latestTs = obsMs;
    if (obs.is_demo) bucket.demoCount++;
    bucket.totalObs++;
    if (!bucket.zoneId && obs.zone_id) bucket.zoneId = obs.zone_id;
  }

  const newCells = [];
  for (const bucket of cellMap.values()) {
    const uniqueCount = bucket.sessions.size;
    const weightedSum = Array.from(bucket.sessions.values()).reduce((s, w) => s + w, 0);
    const suppressed = uniqueCount < kThreshold;
    const prevCell = db.crowd_cells.find((c) => c.h3_index === bucket.h3Idx);
    const [centerLat, centerLng] = cellToLatLng(bucket.h3Idx);
    const boundary = cellToBoundary(bucket.h3Idx).map(([la, ln]) => [Number(la.toFixed(6)), Number(ln.toFixed(6))]);

    const prevEma = prevCell?.ema_density ?? weightedSum;
    const emaVal = Number((emaAlpha * weightedSum + (1 - emaAlpha) * prevEma).toFixed(2));
    const freshnessSeconds = Math.round((windowEndMs - bucket.latestTs) / 1000);

    let trend = 'steady';
    if (prevCell && prevCell.device_count != null && !suppressed) {
      const diff = uniqueCount - prevCell.device_count;
      trend = diff >= 2 ? 'rising' : diff <= -2 ? 'falling' : 'steady';
    }

    const concentration = suppressed
      ? 'suppressed'
      : freshnessSeconds > windowMinutes * 60
      ? 'insufficient_data'
      : computeConcentrationLevel(uniqueCount);

    const cell = {
      id: `cell-${bucket.h3Idx}-${windowEndMs}`,
      event_id: eventId,
      h3_index: bucket.h3Idx,
      resolution: h3Resolution,
      center_lat: Number(centerLat.toFixed(6)),
      center_lng: Number(centerLng.toFixed(6)),
      boundary,
      zone_id: bucket.zoneId || undefined,
      window_start: windowStartIso,
      window_end: windowEndIso,
      // PRIVACY RULE: suppress raw counts below K so individuals cannot be localized
      device_count: suppressed ? null : uniqueCount,
      ema_density: suppressed ? null : emaVal,
      suppressed,
      k_threshold: kThreshold,
      concentration_level: concentration,
      trend,
      confidence: suppressed ? 'insufficient' : uniqueCount >= kThreshold * 2 ? 'high' : 'medium',
      freshness_seconds: freshnessSeconds,
      source_label: bucket.demoCount === bucket.totalObs ? 'simulated' : 'live',
      is_demo: bucket.demoCount === bucket.totalObs,
      updated_at: windowEndIso,
    };
    newCells.push(cell);
  }

  // Keep up to 3 historical snapshots in crowd_cells for time slider comparison
  const historical = (db.crowd_cells || []).filter((c) => c.window_end !== windowEndIso).slice(0, 60);
  db.crowd_cells = [...newCells, ...historical];

  // Zone-level separate figures + cautious CCTV/GPS fusion
  const zoneStats = [];
  const zones = db.monitoring_zones || [];
  for (let zi = 0; zi < zones.length; zi++) {
    const z = zones[zi];
    const zoneCells = newCells.filter((c) => c.zone_id === z.id);
    const unsuppressedSum = zoneCells.filter((c) => !c.suppressed && c.device_count != null).reduce((s, c) => s + c.device_count, 0);
    const anySuppressed = zoneCells.some((c) => c.suppressed) && unsuppressedSum === 0;
    const gpsDeviceCount = zoneCells.length === 0 ? null : anySuppressed ? null : unsuppressedSum;

    const latestCrowd = (db.crowd_events || [])
      .filter((ce) => ce.zone_id === z.id)
      .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())[0];

    const cctvEst = latestCrowd ? latestCrowd.people_count : null;
    const cctvAgeS = latestCrowd ? (windowEndMs - new Date(latestCrowd.ts).getTime()) / 1000 : Infinity;
    const cctvFresh = cctvAgeS <= 900; // 15 mins

    // Adoption ratio & fused estimate: only fuse when BOTH fresh CCTV & unsuppressed GPS exist
    let adoptionRatio = null;
    let fusedEstimate = null;
    let fusedConfidence = 'not_fused_stale_or_missing';
    let fusedFreshness = cctvFresh ? 'recent' : 'stale';

    if (cctvEst != null && cctvFresh && gpsDeviceCount != null && gpsDeviceCount >= kThreshold) {
      adoptionRatio = Number(Math.min(0.6, Math.max(0.02, gpsDeviceCount / Math.max(cctvEst, 1))).toFixed(3));
      // Blend CCTV (70%) + scaled GPS sample (30%) capped reasonably
      const scaledFromGps = Math.round(gpsDeviceCount / adoptionRatio);
      fusedEstimate = Math.round(0.7 * cctvEst + 0.3 * scaledFromGps);
      fusedConfidence = gpsDeviceCount >= 12 ? 'high' : 'medium';
      fusedFreshness = 'live_fused';
    }

    const regCount = (db.pilgrims || []).filter((p) => {
      const fam = db.families?.find((f) => f.id === p.family_id);
      return fam?.safe_meeting_point?.toLowerCase().includes(z.ghat_ref.split(' ')[0].toLowerCase());
    }).length;

    const nextZone = zones[(zi + 1) % zones.length];
    const risingCells = zoneCells.filter((c) => c.trend === 'rising').length;
    const adjacentFlows = nextZone && nextZone.id !== z.id
      ? [{
          to_zone_id: nextZone.id,
          to_zone_name: nextZone.name,
          net_flow_trend: risingCells > 0 ? 'inflow' : 'balanced',
          magnitude: risingCells * 3 + (gpsDeviceCount ? Math.round(gpsDeviceCount * 0.2) : 0),
        }]
      : [];

    const zStat = {
      id: `czs-${z.id}-${windowEndMs}`,
      event_id: eventId,
      zone_id: z.id,
      zone_name: z.name,
      window_end: windowEndIso,
      cctv_estimate: cctvEst,
      cctv_source: latestCrowd ? (latestCrowd.source === 'live' ? 'live' : 'simulated') : 'unavailable',
      cctv_ts: latestCrowd?.ts,
      gps_device_count: gpsDeviceCount,
      gps_suppressed: anySuppressed,
      gps_ts: zoneCells.length > 0 ? windowEndIso : undefined,
      registration_count: regCount,
      adoption_ratio: adoptionRatio,
      fused_estimate: fusedEstimate,
      fused_confidence: fusedConfidence,
      fused_freshness: fusedFreshness,
      adjacent_flows: adjacentFlows,
      is_demo: zoneCells.every((c) => c.is_demo),
      updated_at: windowEndIso,
    };
    zoneStats.push(zStat);

    // Risk rules: trigger alert & draft auto-detected incident if critical H3 cells appear
    const criticalCells = zoneCells.filter((c) => c.concentration_level === 'critical');
    if (criticalCells.length > 0) {
      createIntelAlert(db, {
        event_id: eventId,
        type: 'gps_crowd_concentration',
        severity: 'critical',
        critical: true,
        dedupe_key: `gps-crit-${z.id}`,
        title_i18n: {
          en: `High GPS Device Concentration: ${z.name}`,
          te: `అధిక జనసమూహం గుర్తింపు: ${z.name}`,
          hi: `अधिक भीड़ संकेन्द्रण: ${z.name}`,
        },
        body_i18n: {
          en: `${unsuppressedSum} consented devices concentrated in ${z.name}. Dispatch crowd marshals to verify.`,
          te: `${z.name} వద్ద ${unsuppressedSum} పరికరాల సాంద్రత పెరిగింది. వాలంటీర్లను పంపండి.`,
          hi: `${z.name} में ${unsuppressedSum} सहमति वाले उपकरण एकत्रित हैं। सत्यापन करें।`,
        },
        target_roles: ['control_room', 'police', 'helpdesk'],
        created_by: 'gps-aggregate-engine',
      });
      const existingOpen = (db.incidents || []).find(
        (i) => i.zone_id === z.id && i.category === 'crowd_surge' && i.status !== 'resolved'
      );
      if (!existingOpen && Array.isArray(db.incidents)) {
        const inc = createIncidentRecord(db, {
          category: 'crowd_surge',
          severity: 'high',
          lat: criticalCells[0].center_lat,
          lng: criticalCells[0].center_lng,
          zone_id: z.id,
          location_label: z.name,
          source: 'sensor',
          data_source_kind: 'live',
          auto_detected: true,
          description: `[Auto-detected, needs human confirmation] GPS H3 density spike in ${z.name} (${unsuppressedSum} consented devices).`,
        });
        db.incidents.unshift(inc);
      }
    }
  }

  db.crowd_zone_stats = [...zoneStats, ...(db.crowd_zone_stats || []).slice(0, 24)];
  return { cells: newCells, zoneStats };
}
