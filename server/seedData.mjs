import * as ed from '@noble/ed25519';
import {
  INITIAL_UNANSWERED,
  KNOWLEDGE_DOCUMENTS,
  OFFICIAL_SOURCES,
  PILGRIM_FACILITIES,
  SUPPORTED_LANGUAGES,
} from './assistantSeed.mjs';
import { buildIntelSeedData, INTEL_DEMO_USERS } from './intelSeed.mjs';
import { applyInitialGpsSeedAggregation, buildAddonSeedData } from './addonSeed.mjs';

export const EVENT_ID = '11111111-1111-1111-1111-111111112027';

export const DEMO_USERS = [
  {
    id: 'user-pilgrim-01',
    email: 'guardian@pushkaralu.in',
    full_name: 'Srinivas Rao (Guardian)',
    role: 'pilgrim',
    family_id: 'fam-0001',
    preferred_language: 'te',
  },
  {
    id: 'user-volunteer-01',
    email: 'volunteer@pushkaralu.in',
    full_name: 'Anitha Devi (Volunteer - Ghat B)',
    role: 'volunteer',
    badge_id: 'VOL-204',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000002',
    preferred_language: 'te',
  },
  {
    id: 'user-helpdesk-01',
    email: 'helpdesk@pushkaralu.in',
    full_name: 'Ramesh Babu (Help Desk Lead - Ghat A)',
    role: 'helpdesk',
    badge_id: 'HD-101',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000001',
    preferred_language: 'te',
  },
  {
    id: 'user-police-01',
    email: 'police@pushkaralu.in',
    full_name: 'Inspector Kavitha Sharma (AP Police)',
    role: 'police',
    badge_id: 'POL-509',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006',
    preferred_language: 'hi',
  },
  {
    id: 'user-admin-01',
    email: 'admin@pushkaralu.in',
    full_name: 'District Collectorate Admin',
    role: 'admin',
    badge_id: 'ADM-001',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006',
    preferred_language: 'en',
  },
  ...INTEL_DEMO_USERS,
];

export function generateShortCode(seedNum) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n) => chars[Math.abs(n) % chars.length];
  return (
    pick(seedNum * 7 + 1) +
    pick(seedNum * 3 + 5) +
    pick(seedNum * 11 + 2) +
    '-' +
    pick(seedNum * 5 + 9) +
    pick(seedNum * 13 + 4) +
    pick(seedNum * 2 + 17)
  );
}

export async function signBandToken(token, eventId, privateKeyHex) {
  const msg = new TextEncoder().encode(`${token}|${eventId}`);
  const sig = await ed.signAsync(msg, privateKeyHex);
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildInitialDatabase(privateKeyHex) {
  const now = new Date();
  const isoNow = now.toISOString();
  const minsAgo = (m) => new Date(now.getTime() - m * 60000).toISOString();

  const events = [
    {
      id: EVENT_ID,
      slug: 'godavari-pushkaralu-2027',
      name: 'Godavari Pushkaralu 2027',
      name_te: 'గోదావరి పుష్కరాలు 2027',
      name_hi: 'गोदावरी पुष्करालु 2027',
      location_name: 'Rajahmundry & Kovvur Riverfront, Andhra Pradesh',
      start_date: '2027-06-25T04:00:00Z',
      end_date: '2027-07-06T22:00:00Z',
      auto_expiry_at: '2027-08-05T23:59:59Z',
      supported_languages: ['te', 'hi', 'en'],
      emergency_contacts: [
        { label: 'Central Command Control Room', phone: '100 / +91-883-244-2027' },
        { label: 'Pushkaralu Medical Helpline', phone: '108' },
        { label: 'Childline India', phone: '1098' },
      ],
      escalation_rules: {
        local_desk_mins: 0,
        regional_coordinator_mins: 15,
        central_command_mins: 30,
        police_mins: 60,
      },
      safe_meeting_points: [
        {
          id: 'smp-1',
          name: 'Pushkar Ghat Clock Tower Gate',
          name_te: 'పుష్కర్ ఘాట్ క్లాక్ టవర్ గేట్',
          name_hi: 'पुष्कर घाट क्लॉक टावर गेट',
          lat: 17.0012,
          lng: 81.7715,
        },
        {
          id: 'smp-2',
          name: 'Kotilingala Temple Mandapam',
          name_te: 'కోటిలింగాల ఆలయ మండపం',
          name_hi: 'कोटिलिंगाला मंदिर मंडपम',
          lat: 17.0078,
          lng: 81.769,
        },
        {
          id: 'smp-3',
          name: 'Kovvur Ferry Terminal Pavilion',
          name_te: 'కొవ్వూరు ఫెర్రీ టెర్మినల్',
          name_hi: 'कोव्वुर फेरी टर्मिनल',
          lat: 17.0095,
          lng: 81.751,
        },
      ],
      is_active: true,
    },
  ];

  const helpdesks = [
    {
      id: '22222222-0001-0001-0001-000000000001',
      event_id: EVENT_ID,
      code: 'HP-A',
      name: 'Help Point A - Pushkar Ghat Main',
      name_te: 'సహాయ కేంద్రం A - పుష్కర్ ఘాట్ ప్రధాన',
      name_hi: 'सहायता केंद्र A - पुष्कर घाट मुख्य',
      desk_type: 'help_point',
      lat: 17.0005,
      lng: 81.7704,
      sector: 'Sector 1 - Pushkar Ghat',
      is_online: true,
      is_temporary: false,
      capacity_score: 12,
      active_cases_count: 2,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
    {
      id: '22222222-0001-0001-0001-000000000002',
      event_id: EVENT_ID,
      code: 'HP-B',
      name: 'Help Point B - Kotilingala Ghat',
      name_te: 'సహాయ కేంద్రం B - కోటిలింగాల ఘాట్',
      name_hi: 'सहायता केंद्र B - कोटिलिंगाला घाट',
      desk_type: 'help_point',
      lat: 17.0082,
      lng: 81.7685,
      sector: 'Sector 2 - Kotilingala',
      is_online: true,
      is_temporary: false,
      capacity_score: 10,
      active_cases_count: 1,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
    {
      id: '22222222-0001-0001-0001-000000000003',
      event_id: EVENT_ID,
      code: 'HP-C',
      name: 'Help Point C - Saraswati Ghat',
      name_te: 'సహాయ కేంద్రం C - సరస్వతి ఘాట్',
      name_hi: 'सहायता केंद्र C - सरस्वती घाट',
      desk_type: 'help_point',
      lat: 16.9965,
      lng: 81.7732,
      sector: 'Sector 3 - Saraswati Ghat',
      is_online: true,
      is_temporary: false,
      capacity_score: 10,
      active_cases_count: 1,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
    {
      id: '22222222-0001-0001-0001-000000000004',
      event_id: EVENT_ID,
      code: 'HP-D',
      name: 'Help Point D - Markandeya Medical Camp',
      name_te: 'సహాయ కేంద్రం D - మార్కండేయ వైద్య శిబిరం',
      name_hi: 'सहायता केंद्र D - मार्कंडेय चिकित्सा शिविर',
      desk_type: 'medical',
      lat: 16.9922,
      lng: 81.776,
      sector: 'Sector 4 - Markandeya',
      is_online: true,
      is_temporary: false,
      capacity_score: 8,
      active_cases_count: 1,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
    {
      id: '22222222-0001-0001-0001-000000000005',
      event_id: EVENT_ID,
      code: 'HP-E',
      name: 'Help Point E - Kovvur West Bank',
      name_te: 'సహాయ కేంద్రం E - కొవ్వూరు పడమర తీరం',
      name_hi: 'सहायता केंद्र E - कोव्वुर पश्चिमी तट',
      desk_type: 'help_point',
      lat: 17.0088,
      lng: 81.7515,
      sector: 'Sector 5 - Kovvur',
      is_online: true,
      is_temporary: false,
      capacity_score: 8,
      active_cases_count: 0,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
    {
      id: '22222222-0001-0001-0001-000000000006',
      event_id: EVENT_ID,
      code: 'HP-F',
      name: 'Central Police Command - Dowleswaram',
      name_te: 'కేంద్ర పోలీస్ కమాండ్ - ధవళేశ్వరం',
      name_hi: 'केंद्रीय पुलिस कमांड - धवलेश्वरम',
      desk_type: 'police',
      lat: 16.9825,
      lng: 81.7845,
      sector: 'Sector 6 - Command HQ',
      is_online: true,
      is_temporary: false,
      capacity_score: 20,
      active_cases_count: 0,
      pending_queue_count: 0,
      last_heartbeat_at: isoNow,
    },
  ];

  const poles = Array.from({ length: 30 }, (_, idx) => {
    const i = idx + 1;
    const deskIdx = Math.min(5, Math.floor((i - 1) / 5));
    const ghatLabel =
      i <= 6
        ? 'Pushkar Ghat'
        : i <= 12
        ? 'Kotilingala Ghat'
        : i <= 18
        ? 'Saraswati Ghat'
        : i <= 23
        ? 'Markandeya Ghat'
        : i <= 27
        ? 'Kovvur Bank'
        : 'Dowleswaram Approach';
    return {
      id: `pole-${String(i).padStart(2, '0')}`,
      event_id: EVENT_ID,
      pole_code: `POLE-${String(i).padStart(2, '0')}`,
      label: `Ghat Pole #${String(i).padStart(2, '0')} - ${ghatLabel}`,
      label_te: `ఘాట్ స్తంభం #${String(i).padStart(2, '0')} - ${ghatLabel}`,
      label_hi: `घाट खंभा #${String(i).padStart(2, '0')} - ${ghatLabel}`,
      sector: `Sector ${deskIdx + 1}`,
      lat: Number((16.985 + i * 0.0008).toFixed(5)),
      lng: Number((81.752 + (i % 6) * 0.0042).toFixed(5)),
      nearest_helpdesk_id: helpdesks[deskIdx].id,
    };
  });

  const volunteers = DEMO_USERS.filter((u) => u.role !== 'pilgrim').map((u, i) => ({
    id: `vol-${i + 1}`,
    user_id: u.id,
    event_id: EVENT_ID,
    full_name: u.full_name,
    role: u.role,
    badge_id: u.badge_id,
    team_name: u.role === 'police' ? 'AP Police Special Cell' : 'Pushkaralu Seva Team',
    assigned_helpdesk_id: u.assigned_helpdesk_id,
    languages: ['te', 'hi', 'en'],
    is_available: true,
  }));

  const surnames = ['Rao', 'Reddy', 'Sharma', 'Verma', 'Naidu', 'Sastry', 'Patel', 'Gupta', 'Chowdary', 'Murthy'];
  const adultFirst = ['Srinivas', 'Lakshmi', 'Venkatesh', 'Padma', 'Rajesh', 'Sunita', 'Ramesh', 'Kavitha', 'Mahesh', 'Anitha'];
  const childFirst = ['Sai', 'Ananya', 'Rohan', 'Divya', 'Karthik', 'Niharika', 'Aarav', 'Sravani', 'Vihaan', 'Keerthi'];
  const elderFirst = ['Subba Rao', 'Seethamma', 'Ramayya', 'Satyavati', 'Narasimha', 'Annapurna', 'Venkata', 'Kamala', 'Appa Rao', 'Mangamma'];
  const langs = ['te', 'te', 'hi', 'en'];

  const families = [];
  const pilgrims = [];
  const family_members = [];
  const wristbands = [];
  const consents = [];

  let wbCounter = 1;
  for (let f = 1; f <= 50; f++) {
    const famId = `fam-${String(f).padStart(4, '0')}`;
    const surname = surnames[(f - 1) % surnames.length];
    const lang = langs[(f - 1) % langs.length];
    const leaderName = `${adultFirst[(f - 1) % adultFirst.length]} ${surname}`;
    const phone = f === 1 ? '+918688662320' : `+9198480${String(10000 + f * 13).padStart(5, '0')}`;
    const emergency = f === 1 ? '+918688662320' : `+9194400${String(20000 + f * 17).padStart(5, '0')}`;

    families.push({
      id: famId,
      event_id: EVENT_ID,
      family_code: `FAM-2027-${String(f).padStart(4, '0')}`,
      leader_name: leaderName,
      guardian_phone: phone,
      emergency_contact: emergency,
      preferred_language: lang,
      safe_meeting_point: events[0].safe_meeting_points[f % 3].name,
      owner_user_id: f === 1 ? 'user-pilgrim-01' : undefined,
      created_at: minsAgo(240 - f),
    });

    for (let m = 1; m <= 4; m++) {
      const pilId = `pil-${String(f).padStart(4, '0')}-${m}`;
      const ageGroup = m <= 2 ? 'adult' : m === 3 ? 'child' : 'elderly';
      const age = m === 1 ? 35 : m === 2 ? 32 : m === 3 ? 5 + (f % 7) : 66 + (f % 12);
      const name =
        m === 1
          ? leaderName
          : m === 2
          ? `${adultFirst[(f + 4) % adultFirst.length]} ${surname}`
          : m === 3
          ? `${childFirst[(f + m) % childFirst.length]} ${surname}`
          : `${elderFirst[(f + 2) % elderFirst.length]} ${surname}`;
      const gender = m % 2 === 0 ? 'female' : 'male';
      const medical =
        ageGroup === 'elderly' && f % 3 === 0
          ? 'Diabetes - carries insulin card'
          : ageGroup === 'elderly' && f % 4 === 0
          ? 'Mild memory loss / Hypertension'
          : undefined;

      pilgrims.push({
        id: pilId,
        event_id: EVENT_ID,
        family_id: famId,
        full_name: name,
        age,
        age_group: ageGroup,
        gender,
        preferred_language: lang,
        elderly_flag: ageGroup === 'elderly',
        medical_flags: medical,
        guardian_phone: phone,
        emergency_contact: emergency,
        photo_consented: f % 2 === 0,
        is_minor: ageGroup === 'child',
        owner_user_id: f === 1 ? 'user-pilgrim-01' : undefined,
        auto_expiry_at: '2027-08-05T23:59:59Z',
        created_at: minsAgo(240 - f),
      });

      family_members.push({
        id: `fm-${f}-${m}`,
        family_id: famId,
        pilgrim_id: pilId,
        relationship: m === 1 ? 'leader' : m === 2 ? 'spouse' : m === 3 ? 'child' : 'elder',
        is_leader: m === 1,
      });

      consents.push({
        id: `con-${f}-${m}`,
        pilgrim_id: pilId,
        family_id: famId,
        consent_version: 'v1.0-pushkaralu-2027',
        share_basic_with_staff: true,
        share_photo: f % 2 === 0,
        share_medical: true,
        auto_expiry_at: '2027-08-05T23:59:59Z',
        consented_by_name: leaderName,
        consented_at: minsAgo(240 - f),
      });

      const token = `sgm_${String(f).padStart(4, '0')}_${m}_${(f * 7919 + m * 104729).toString(16)}`;
      const signature = await signBandToken(token, EVENT_ID, privateKeyHex);
      wristbands.push({
        id: `wb-${f}-${m}`,
        event_id: EVENT_ID,
        pilgrim_id: pilId,
        family_id: famId,
        token,
        signature,
        short_code: generateShortCode(wbCounter++),
        status: 'active',
        issued_at: minsAgo(240 - f),
      });
    }
  }

  // Seed realistic sample active/historical reports (excluding fam-0001 so user-pilgrim-01 starts clean or can test)
  const missing_reports = [
    {
      id: 'miss-seed-01',
      case_code: 'SGM-1041',
      event_id: EVENT_ID,
      pilgrim_id: 'pil-0003-3',
      family_id: 'fam-0003',
      helpdesk_id: helpdesks[0].id,
      pole_id: poles[2].id,
      assigned_volunteer_id: volunteers[0].id,
      status: 'missing',
      priority: 'golden_hour_escalated',
      escalation_tier: 'central_command',
      approx_age: 7,
      age_group: 'child',
      gender: 'male',
      clothing_text: 'Red t-shirt and blue shorts',
      clothing_colors: ['red', 'blue'],
      clothing_normalized: 'red shirt blue shorts',
      identifying_marks: 'Small birthmark on left wrist',
      preferred_language: 'te',
      description: 'Child separated near Pushkar Ghat bathing steps during morning rush.',
      last_seen_at: minsAgo(38),
      last_seen_lat: 17.0012,
      last_seen_lng: 81.7709,
      last_seen_label: 'Ghat Pole #03 - Pushkar Ghat',
      elderly_medical_flag: false,
      idempotency_key: 'idem-miss-seed-01',
      device_id: 'desk-hp-a',
      version: 1,
      conflict_flag: false,
      created_at: minsAgo(35),
      updated_at: minsAgo(35),
    },
    {
      id: 'miss-seed-02',
      case_code: 'SGM-1042',
      event_id: EVENT_ID,
      pilgrim_id: 'pil-0006-4',
      family_id: 'fam-0006',
      helpdesk_id: helpdesks[2].id,
      pole_id: poles[13].id,
      status: 'missing',
      priority: 'critical',
      escalation_tier: 'regional_coordinator',
      approx_age: 72,
      age_group: 'elderly',
      gender: 'female',
      clothing_text: 'Yellow cotton saree with green border',
      clothing_colors: ['yellow', 'green'],
      clothing_normalized: 'yellow saree green',
      preferred_language: 'te',
      description: 'Elderly grandmother with diabetes; speaks only Telugu.',
      last_seen_at: minsAgo(22),
      last_seen_lat: 16.9968,
      last_seen_lng: 81.7731,
      last_seen_label: 'Ghat Pole #14 - Saraswati Ghat',
      elderly_medical_flag: true,
      idempotency_key: 'idem-miss-seed-02',
      device_id: 'desk-hp-c',
      version: 1,
      conflict_flag: false,
      created_at: minsAgo(20),
      updated_at: minsAgo(20),
    },
    {
      id: 'miss-seed-03',
      case_code: 'SGM-1043',
      event_id: EVENT_ID,
      pilgrim_id: 'pil-0008-3',
      family_id: 'fam-0008',
      helpdesk_id: helpdesks[1].id,
      status: 'reunited',
      priority: 'high',
      escalation_tier: 'local_desk',
      approx_age: 6,
      age_group: 'child',
      gender: 'female',
      clothing_text: 'Pink frock',
      clothing_colors: ['pink'],
      clothing_normalized: 'pink dress',
      preferred_language: 'hi',
      description: 'Found near Kotilingala prasad counter and reunited via OTP.',
      last_seen_at: minsAgo(110),
      last_seen_lat: 17.008,
      last_seen_lng: 81.7688,
      last_seen_label: 'Kotilingala Temple Mandapam',
      elderly_medical_flag: false,
      idempotency_key: 'idem-miss-seed-03',
      device_id: 'desk-hp-b',
      version: 2,
      conflict_flag: false,
      created_at: minsAgo(105),
      updated_at: minsAgo(80),
    },
  ];

  const found_reports = [
    {
      id: 'found-seed-01',
      report_code: 'FND-3011',
      event_id: EVENT_ID,
      helpdesk_id: helpdesks[1].id,
      pole_id: poles[7].id,
      reported_by_volunteer_id: volunteers[0].id,
      status: 'found',
      condition: 'calm',
      approx_age: 7,
      age_group: 'child',
      gender: 'male',
      clothing_text: 'Lal rang ki shirt aur neela nikkar',
      clothing_colors: ['red', 'blue'],
      clothing_normalized: 'red shirt blue shorts',
      spoken_language: 'te',
      description: 'No wristband visible (torn strap); child calmly eating banana at Help Point B.',
      pictogram_responses: [
        { key: 'water', label: 'Needs Water', timestamp: minsAgo(14) },
        { key: 'family', label: 'Looking for Family', timestamp: minsAgo(13) },
      ],
      found_at: minsAgo(15),
      found_lat: 17.0042,
      found_lng: 81.7695,
      found_label: 'Ghat Pole #08 - Kotilingala Ghat',
      idempotency_key: 'idem-found-seed-01',
      device_id: 'desk-hp-b',
      version: 1,
      conflict_flag: false,
      created_at: minsAgo(15),
      updated_at: minsAgo(15),
    },
  ];

  const potential_matches = [
    {
      id: 'match-seed-01',
      event_id: EVENT_ID,
      missing_report_id: 'miss-seed-01',
      found_report_id: 'found-seed-01',
      match_kind: 'description_ranked',
      score: 0.91,
      band_verified: false,
      evidence: {
        age: 'high (both ~7 yrs)',
        clothing: 'match (red shirt + blue shorts across TE/HI/EN)',
        location: 'distance: 360 m',
        time_gap: '23 min',
        gender: 'exact (male)',
        description: 'moderate overlap',
        band_status: 'No wristband on found child (manual verification required)',
      },
      differences: ['Found report has no wristband token'],
      status: 'suggested',
      created_at: minsAgo(12),
    },
  ];

  const case_updates = [
    {
      id: 'upd-seed-01',
      missing_report_id: 'miss-seed-01',
      helpdesk_id: helpdesks[0].id,
      actor_name: 'Ramesh Babu (Help Desk Lead - Ghat A)',
      actor_role: 'helpdesk',
      event_type: 'missing_reported',
      summary: 'Missing child report SGM-1041 logged at Pushkar Ghat Main.',
      device_id: 'desk-hp-a',
      idempotency_key: 'idem-upd-seed-01',
      created_at: minsAgo(35),
    },
    {
      id: 'upd-seed-02',
      missing_report_id: 'miss-seed-01',
      found_report_id: 'found-seed-01',
      helpdesk_id: helpdesks[1].id,
      actor_name: 'Matching Engine',
      actor_role: 'volunteer',
      event_type: 'match_suggested',
      summary: 'Suggested match with Found Report FND-3011 at Kotilingala Ghat (awaiting officer verification).',
      device_id: 'hub-server',
      idempotency_key: 'idem-upd-seed-02',
      created_at: minsAgo(12),
    },
    {
      id: 'upd-seed-03',
      missing_report_id: 'miss-seed-01',
      helpdesk_id: helpdesks[5].id,
      actor_name: 'Golden-Hour Escalation Watch',
      actor_role: 'police',
      event_type: 'escalated',
      summary: 'Golden-hour timer >30 mins: escalated to Central Command & nearby help points.',
      device_id: 'hub-server',
      idempotency_key: 'idem-upd-seed-03',
      created_at: minsAgo(5),
    },
  ];

  const announcements = [
    {
      id: 'ann-seed-01',
      event_id: EVENT_ID,
      helpdesk_id: helpdesks[1].id,
      case_code: 'FND-3011',
      age_group: 'child',
      text_en: 'Attention: An unaccompanied minor (~7 yrs) is safe with SANGAMA volunteers. Guardians please verify identity with your Family Card at the nearest Help Point.',
      text_te: 'గమనిక: సుమారు 7 సంవత్సరాల బాలుడు వాలంటీర్ల వద్ద సురక్షితంగా ఉన్నారు. తల్లిదండ్రులు సమీప సహాయ కేంద్రంలో మీ ఫ్యామిలీ కార్డుతో గుర్తింపు నిర్ధారించండి.',
      text_hi: 'ध्यान दें: लगभग 7 वर्ष का एक बच्चा स्वयंसेवकों के पास सुरक्षित है। अभिभावक निकटतम सहायता केंद्र पर अपने फ़ैमिली कार्ड से पहचान सत्यापित करें।',
      is_active: true,
      expires_at: new Date(now.getTime() + 6 * 3600000).toISOString(),
      created_at: minsAgo(10),
    },
  ];

  const lost_items = [
    {
      id: 'lost-seed-01',
      event_id: EVENT_ID,
      helpdesk_id: helpdesks[0].id,
      item_category: 'Bag / Purse',
      description: 'Saffron cloth drawstring bag with dry clothes',
      color: 'saffron',
      found_label: 'Pushkar Ghat Steps',
      status: 'unclaimed',
      created_at: minsAgo(45),
    },
  ];

  const db = {
    events,
    helpdesks,
    poles,
    volunteers,
    families,
    pilgrims,
    family_members,
    wristbands,
    consents,
    missing_reports,
    found_reports,
    potential_matches,
    reunifications: [],
    case_updates,
    sync_queue: [],
    devices: [
      {
        device_id: 'desk-hp-a',
        device_name: 'Help Point A Tablet',
        helpdesk_id: helpdesks[0].id,
        is_online: true,
        pending_queue_count: 0,
        last_sync_at: isoNow,
      },
      {
        device_id: 'desk-hp-b',
        device_name: 'Help Point B Scanner',
        helpdesk_id: helpdesks[1].id,
        is_online: true,
        pending_queue_count: 0,
        last_sync_at: isoNow,
      },
    ],
    audit_logs: [
      {
        id: 'aud-seed-01',
        actor_id: 'user-helpdesk-01',
        actor_role: 'helpdesk',
        actor_name: 'Ramesh Babu (Help Desk Lead - Ghat A)',
        action: 'missing_case_created',
        target_table: 'missing_reports',
        target_id: 'miss-seed-01',
        pilgrim_id: 'pil-0003-3',
        family_id: 'fam-0003',
        sensitive_access: false,
        denied: false,
        suspicious_flag: false,
        device_id: 'desk-hp-a',
        created_at: minsAgo(35),
      },
    ],
    notifications: [],
    otp_challenges: [],
    announcements,
    lost_items,
    supported_languages: SUPPORTED_LANGUAGES,
    official_information_sources: OFFICIAL_SOURCES,
    knowledge_documents: KNOWLEDGE_DOCUMENTS,
    pilgrim_facilities: PILGRIM_FACILITIES,
    assistant_conversations: [],
    assistant_messages: [],
    assistant_escalations: [],
    assistant_feedback: [],
    assistant_unanswered: INITIAL_UNANSWERED,
    ...buildIntelSeedData(),
    ...(await buildAddonSeedData({ families, missingReports: missing_reports, privateKeyHex })),
  };
  applyInitialGpsSeedAggregation(db);
  return db;
}
