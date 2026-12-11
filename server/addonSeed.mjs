import { EVENT_ID } from './intelSeed.mjs';
import {
  aggregateGpsCrowd,
  generateFamilyShortCode,
  hashResponseToken,
  ingestGpsObservations,
  signTokenPayload,
} from './addonEngine.mjs';

export async function buildAddonSeedData({ families, missingReports, privateKeyHex }) {
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60_000).toISOString();

  // 1. Unified Family QR Tokens for seeded families
  const family_qr_tokens = [];
  for (let i = 0; i < (families || []).length; i++) {
    const fam = families[i];
    const token = `ftok_seed_${fam.id}_${i + 1}`;
    const signature = await signTokenPayload(token, EVENT_ID, privateKeyHex);
    family_qr_tokens.push({
      id: `fqr-seed-${i + 1}`,
      event_id: EVENT_ID,
      family_id: fam.id,
      token,
      signature,
      short_code: generateFamilyShortCode(100 + i),
      status: 'active',
      expires_at: '2027-08-05T23:59:59Z',
      issued_by: 'user-helpdesk-01',
      issued_at: minsAgo(120),
    });
  }

  // 2. Sample QR scan history entry (visible to family head)
  const qr_scan_history = family_qr_tokens[0]
    ? [
        {
          id: 'qsh-seed-01',
          token_id: family_qr_tokens[0].id,
          token_kind: 'family',
          family_id: family_qr_tokens[0].family_id,
          scanned_by: 'user-helpdesk-01',
          scanner_name: 'Ramesh Babu (Help Desk Lead - Ghat A)',
          scanner_role: 'helpdesk',
          device_id: 'tablet-hd-01',
          scan_lat: 17.0005,
          scan_lng: 81.7704,
          location_label: 'Pushkar Ghat Desk HP-A',
          result: 'valid',
          ts: minsAgo(45),
        },
      ]
    : [];

  // 3. Follow-up schedules for active missing reports (demo seeded)
  const followup_schedule = [];
  for (let i = 0; i < (missingReports || []).length; i++) {
    const mr = missingReports[i];
    if (mr.status === 'reunited' || mr.status === 'closed') continue;
    const rawToken = `fu_seed_tok_${mr.id}`;
    followup_schedule.push({
      id: `fu-seed-${i + 1}`,
      event_id: EVENT_ID,
      case_id: mr.id,
      family_id: mr.family_id,
      attempt: 1,
      due_at: i === 0 ? minsAgo(2) : new Date(now + 45 * 60_000).toISOString(),
      interval_minutes: 60,
      max_attempts: 4,
      status: i === 0 ? 'sent' : 'pending',
      response_answer: null,
      response_token: rawToken,
      response_token_hash: hashResponseToken(rawToken),
      response_token_expires_at: new Date(now + 180 * 60_000).toISOString(),
      response_used_at: null,
      channel: i === 0 ? 'whatsapp_sim' : 'in_app',
      delivery_status: i === 0 ? 'delivered' : 'pending',
      delivery_attempts: i === 0 ? 1 : 0,
      preferred_language: mr.preferred_language || 'te',
      is_simulated: i === 0,
      sent_at: i === 0 ? minsAgo(2) : undefined,
      created_at: mr.created_at,
    });
  }

  // 4. Consented demo GPS points (for H3 aggregation across Pushkar, Saraswati, Kotilingala)
  const sampleObs = [];
  // Pushkar Ghat dense cluster (8 unique devices -> > K=5, visible!)
  for (let i = 0; i < 8; i++) {
    sampleObs.push({
      session_hash: `demo-sess-pushkar-${i}`,
      lat: 17.0006 + (i % 3) * 0.00018,
      lng: 81.7703 + Math.floor(i / 3) * 0.00018,
      accuracy_m: 14,
      observed_at: minsAgo(1),
      consent_verified: true,
      is_demo: true,
    });
  }
  // Saraswati Ghat moderate cluster (6 unique devices -> > K=5, visible!)
  for (let i = 0; i < 6; i++) {
    sampleObs.push({
      session_hash: `demo-sess-saraswati-${i}`,
      lat: 16.9964 + (i % 2) * 0.00015,
      lng: 81.7731 + Math.floor(i / 2) * 0.00015,
      accuracy_m: 18,
      observed_at: minsAgo(2),
      consent_verified: true,
      is_demo: true,
    });
  }
  // Kotilingala low cluster (3 unique devices -> < K=5, MUST BE SUPPRESSED!)
  for (let i = 0; i < 3; i++) {
    sampleObs.push({
      session_hash: `demo-sess-kotilingala-${i}`,
      lat: 17.0081 + i * 0.0001,
      lng: 81.7685 + i * 0.0001,
      accuracy_m: 20,
      observed_at: minsAgo(2),
      consent_verified: true,
      is_demo: true,
    });
  }

  // Initial translation review entries for all 6 languages
  const i18n_translation_reviews = buildInitialTranslationReviews();

  return {
    family_qr_tokens,
    qr_scan_history,
    followup_schedule,
    case_qr_verifications: [],
    location_observations: [],
    crowd_cells: [],
    crowd_zone_stats: [],
    i18n_translation_reviews,
    _seedGpsObservations: sampleObs,
  };
}

export function applyInitialGpsSeedAggregation(db) {
  const obs = db._seedGpsObservations;
  if (!obs || obs.length === 0) return;
  ingestGpsObservations({ db, observations: obs, eventId: EVENT_ID });
  // Seed an older historical window (-10 mins) and current window so time slider compares windows
  const olderNow = Date.now() - 10 * 60_000;
  aggregateGpsCrowd({ db, eventId: EVENT_ID, nowMs: olderNow });
  aggregateGpsCrowd({ db, eventId: EVENT_ID, nowMs: Date.now() });
  delete db._seedGpsObservations;
}

export function buildInitialTranslationReviews() {
  const rows = [
    {
      ns: 'familyQr',
      key: 'regSuccess',
      en: 'Family registration successful',
      te: 'కుటుంబ నమోదు విజయవంతమైంది',
      hi: 'परिवार का पंजीकरण सफल रहा',
      ta: 'குடும்பப் பதிவு வெற்றிகரமாக முடிந்தது',
      kn: 'ಕುಟುಂಬ ನೋಂದಣಿ ಯಶಸ್ವಿಯಾಗಿದೆ',
      or: 'ପରିବାର ପଞ୍ଜୀକରଣ ସଫଳ ହୋଇଛି',
    },
    {
      ns: 'familyQr',
      key: 'qrReady',
      en: 'Your Family QR is ready',
      te: 'మీ కుటుంబ QR సిద్ధంగా ఉంది',
      hi: 'आपका फ़ैमिली QR तैयार है',
      ta: 'உங்கள் குடும்ப QR தயாராக உள்ளது',
      kn: 'ನಿಮ್ಮ ಕುಟುಂಬ QR ಸಿದ್ಧವಾಗಿದೆ',
      or: 'ଆପଣଙ୍କ ପରିବାର QR ପ୍ରସ୍ତୁତ ଅଛି',
    },
    {
      ns: 'missing',
      key: 'reportedNotice',
      en: 'A family member has been reported missing',
      te: 'ఒక కుటుంబ సభ్యుడు తప్పిపోయినట్లు నమోదైంది',
      hi: 'परिवार के एक सदस्य के लापता होने की सूचना दर्ज हुई है',
      ta: 'குடும்ப உறுப்பினர் ஒருவர் காணவில்லை எனப் பதிவாகியுள்ளது',
      kn: 'ಕುಟುಂಬದ ಸದಸ್ಯರೊಬ್ಬರು ಕಾಣೆಯಾಗಿದ್ದಾರೆಂದು ವರದಿಯಾಗಿದೆ',
      or: 'ପରିବାରର ଜଣେ ସଦସ୍ୟ ନିଖୋଜ ଥିବା ରିପୋର୍ଟ ହୋଇଛି',
    },
    {
      ns: 'reunification',
      key: 'followupQuestion',
      en: 'Have you reunited with your family member?',
      te: 'మీ కుటుంబ సభ్యుడితో మీరు మళ్ళీ కలిశారా?',
      hi: 'क्या आप अपने परिवार के सदस्य से फिर से मिल गए हैं?',
      ta: 'உங்கள் குடும்ப உறுப்பினருடன் மீண்டும் இணைந்துவிட்டீர்களா?',
      kn: 'ನಿಮ್ಮ ಕುಟುಂಬದ ಸದಸ್ಯರೊಂದಿಗೆ ನೀವು ಮತ್ತೆ ಸೇರಿದ್ದೀರಾ?',
      or: 'ଆପଣ ଆପଣଙ୍କ ପରିବାର ସଦସ୍ୟଙ୍କ ସହ ପୁଣି ମିଶିଲେ କି?',
    },
    {
      ns: 'reunification',
      key: 'stillInvestigating',
      en: 'Your case is still under investigation',
      te: 'మీ కేసు పై ఇంకా విచారణ కొనసాగుతోంది',
      hi: 'आपके मामले की जांच अभी भी जारी है',
      ta: 'உங்கள் வழக்கு இன்னும் விசாரணையில் உள்ளது',
      kn: 'ನಿಮ್ಮ ಪ್ರಕರಣದ ತನಿಖೆ ಇನ್ನೂ ನಡೆಯುತ್ತಿದೆ',
      or: 'ଆପଣଙ୍କ ମାମଲାର ତଦନ୍ତ ଏବେ ବି ଜାରି ରହିଛି',
    },
    {
      ns: 'reunification',
      key: 'resolvedSuccess',
      en: 'Your case has been successfully resolved',
      te: 'మీ కేసు విజయవంతంగా పరిష్కరించబడింది',
      hi: 'आपका मामला सफलतापूर्वक सुलझ गया है',
      ta: 'உங்கள் வழக்கு வெற்றிகரமாக தீர்க்கப்பட்டது',
      kn: 'ನಿಮ್ಮ ಪ್ರಕರಣವು ಯಶಸ್ವಿಯಾಗಿ ಇತ್ಯರ್ಥವಾಗಿದೆ',
      or: 'ଆପଣଙ୍କ ମାମଲା ସଫଳତାର ସହ ସମାଧାନ ହୋଇଛି',
    },
    {
      ns: 'emergency',
      key: 'nearbyEmergency',
      en: 'An emergency has been reported nearby',
      te: 'సమీపంలో అత్యవసర పరిస్థితి నమోదైంది',
      hi: 'आस-पास एक आपातकालीन स्थिति की सूचना मिली है',
      ta: 'அருகில் அவசரநிலை பதிவாகியுள்ளது',
      kn: 'ಸಮೀಪದಲ್ಲಿ ತುರ್ತು ಪರಿಸ್ಥಿತಿ ವರದಿಯಾಗಿದೆ',
      or: 'ନିକଟରେ ଏକ ଜରୁରୀକାଳୀନ ପରିସ୍ଥିତି ରିପୋର୍ଟ ହୋଇଛି',
    },
    {
      ns: 'crowd',
      key: 'heavyCrowdMovement',
      en: 'This area is experiencing heavy crowd movement',
      te: 'ఈ ప్రాంతంలో జనసమూహం ఎక్కువగా ఉంది',
      hi: 'इस क्षेत्र में भारी भीड़ की आवाजाही है',
      ta: 'இந்தப் பகுதியில் அதிக கூட்ட நெரிசல் உள்ளது',
      kn: 'ಈ ಪ್ರದೇಶದಲ್ಲಿ ಭಾರೀ ಜನಸಂದಣಿ ಇದೆ',
      or: 'ଏହି ଅଞ୍ଚଳରେ ପ୍ରବଳ ଭିଡ଼ ଦେଖାଦେଇଛି',
    },
    {
      ns: 'helpdesk',
      key: 'moveToHelpdesk',
      en: 'Please move towards the designated helpdesk',
      te: 'దయచేసి కేటాయించిన సహాయ కేంద్రం వైపు వెళ్ళండి',
      hi: 'कृपया निर्धारित सहायता केंद्र की ओर बढ़ें',
      ta: 'தயவுசெய்து குறிப்பிட்ட உதவி மையத்தை நோக்கிச் செல்லுங்கள்',
      kn: 'ದಯವಿಟ್ಟು ನಿಗದಿತ ಸಹಾಯ ಕೇಂದ್ರದ ಕಡೆಗೆ ಸಾಗಿರಿ',
      or: 'ଦୟାକରି ନିର୍ଦ୍ଧାରିତ ସହାୟତା କେନ୍ଦ୍ର ଆଡ଼କୁ ଯାଆନ୍ତୁ',
    },
  ];

  const out = [];
  for (const r of rows) {
    for (const lang of ['en', 'te', 'hi', 'ta', 'kn', 'or']) {
      out.push({
        namespace: r.ns,
        key: r.key,
        lang,
        english: r.en,
        value: r[lang],
        status: lang === 'en' ? 'reviewed' : 'needs_review',
        reviewer: lang === 'en' ? 'System Baseline' : undefined,
        reviewed_at: lang === 'en' ? new Date().toISOString() : undefined,
      });
    }
  }
  return out;
}
