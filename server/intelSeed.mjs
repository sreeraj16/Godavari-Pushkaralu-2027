export const EVENT_ID = '11111111-1111-1111-1111-111111112027';

export const INTEL_DEMO_USERS = [
  {
    id: 'user-control-01',
    email: 'controlroom@pushkaralu.in',
    full_name: 'Vikram Aditya (Control Room Operator)',
    role: 'control_room',
    badge_id: 'CR-001',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006',
    preferred_language: 'en',
  },
  {
    id: 'user-medical-01',
    email: 'medical@pushkaralu.in',
    full_name: 'Dr. Padmavathi (Medical Team Lead)',
    role: 'medical_team',
    badge_id: 'MED-108',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000004',
    preferred_language: 'te',
  },
  {
    id: 'user-traffic-01',
    email: 'traffic@pushkaralu.in',
    full_name: 'SI Arjun Verma (Traffic Officer)',
    role: 'traffic_officer',
    badge_id: 'TRF-302',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006',
    preferred_language: 'hi',
  },
  {
    id: 'user-event-admin-01',
    email: 'eventadmin@pushkaralu.in',
    full_name: 'Smt. Vasudha IAS (Event Administrator)',
    role: 'event_admin',
    badge_id: 'EADM-01',
    assigned_helpdesk_id: '22222222-0001-0001-0001-000000000006',
    preferred_language: 'en',
  },
];

export function buildIntelSeedData() {
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60_000).toISOString();

  // 4 Monitoring Zones
  const monitoring_zones = [
    {
      id: 'zone-pushkar',
      event_id: EVENT_ID,
      ghat_ref: 'Pushkar Ghat',
      name: 'Zone 1: Pushkar Ghat Main Steps',
      polygon: [
        [17.0018, 81.7694],
        [17.0018, 81.7716],
        [16.9994, 81.7716],
        [16.9994, 81.7694],
      ],
      capacity_estimate: 3500,
      calibration: { area_sqm: 1800, px_per_meter: 18.5 },
      is_demo: true,
    },
    {
      id: 'zone-kotilingala',
      event_id: EVENT_ID,
      ghat_ref: 'Kotilingala Ghat',
      name: 'Zone 2: Kotilingala Temple Approach',
      polygon: [
        [17.0095, 81.7674],
        [17.0095, 81.7698],
        [17.0068, 81.7698],
        [17.0068, 81.7674],
      ],
      capacity_estimate: 2800,
      calibration: null, // Uncalibrated -> must show relative density + "uncalibrated" label
      is_demo: true,
    },
    {
      id: 'zone-saraswati',
      event_id: EVENT_ID,
      ghat_ref: 'Saraswati Ghat',
      name: 'Zone 3: Saraswati Family Snan Zone',
      polygon: [
        [16.9977, 81.7720],
        [16.9977, 81.7744],
        [16.9952, 81.7744],
        [16.9952, 81.7720],
      ],
      capacity_estimate: 2400,
      calibration: { area_sqm: 1400, px_per_meter: 16.0 },
      is_demo: true,
    },
    {
      id: 'zone-kovvur',
      event_id: EVENT_ID,
      ghat_ref: 'Kovvur Bank',
      name: 'Zone 4: Kovvur West Ferry Bank',
      polygon: [
        [17.0102, 81.7502],
        [17.0102, 81.7528],
        [17.0074, 81.7528],
        [17.0074, 81.7502],
      ],
      capacity_estimate: 1800,
      calibration: null,
      is_demo: true,
    },
  ];

  // 6 Connected Road Segments (used for Traffic & Dijkstra Ambulance Routing)
  const roads = [
    {
      id: 'road-01',
      event_id: EVENT_ID,
      name: 'Riverfront Bund Road (Pushkar - Kotilingala)',
      geometry: [
        [17.0005, 81.7704],
        [17.0044, 81.7695],
        [17.0082, 81.7685],
      ],
      from_node: 'pushkar',
      to_node: 'kotilingala',
      length_m: 920,
      base_speed_kmph: 28,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Route via Morampudi Ring Corridor (road-04)',
      diversion_approved: false,
      is_demo: true,
    },
    {
      id: 'road-02',
      event_id: EVENT_ID,
      name: 'Main Bazaar Ghat Road (Pushkar - Saraswati)',
      geometry: [
        [17.0005, 81.7704],
        [16.9985, 81.7718],
        [16.9965, 81.7732],
      ],
      from_node: 'pushkar',
      to_node: 'saraswati',
      length_m: 560,
      base_speed_kmph: 24,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Route via East Ring Bypass',
      diversion_approved: false,
      is_demo: true,
    },
    {
      id: 'road-03',
      event_id: EVENT_ID,
      name: 'Station Approach Road (Saraswati - Markandeya)',
      geometry: [
        [16.9965, 81.7732],
        [16.9942, 81.7746],
        [16.9922, 81.7760],
      ],
      from_node: 'saraswati',
      to_node: 'markandeya',
      length_m: 610,
      base_speed_kmph: 30,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Use Dowleswaram River Highway',
      diversion_approved: false,
      is_demo: true,
    },
    {
      id: 'road-04',
      event_id: EVENT_ID,
      name: 'Morampudi East Ring Corridor (Markandeya - Pushkar - Kotilingala)',
      geometry: [
        [16.9922, 81.7760],
        [16.9965, 81.7845],
        [17.0040, 81.7830],
        [17.0082, 81.7685],
      ],
      from_node: 'markandeya',
      to_node: 'kotilingala',
      length_m: 2650,
      base_speed_kmph: 42,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Primary ambulance express bypass',
      diversion_approved: false,
      is_demo: true,
    },
    {
      id: 'road-05',
      event_id: EVENT_ID,
      name: 'Godavari Bridge Link (Kotilingala - Kovvur)',
      geometry: [
        [17.0082, 81.7685],
        [17.0085, 81.7600],
        [17.0088, 81.7515],
      ],
      from_node: 'kotilingala',
      to_node: 'kovvur',
      length_m: 1850,
      base_speed_kmph: 38,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Use Kovvur South Approach',
      diversion_approved: false,
      is_demo: true,
    },
    {
      id: 'road-06',
      event_id: EVENT_ID,
      name: 'Dowleswaram River Highway (Markandeya - Command HQ)',
      geometry: [
        [16.9922, 81.7760],
        [16.9875, 81.7805],
        [16.9825, 81.7845],
      ],
      from_node: 'markandeya',
      to_node: 'dowleswaram',
      length_m: 1420,
      base_speed_kmph: 40,
      status: 'open',
      status_source: 'simulated',
      diversion_suggestion: 'Route via Morampudi Ring',
      diversion_approved: false,
      is_demo: true,
    },
  ];

  // 5 Ambulances
  const ambulances = [
    {
      id: 'amb-01',
      callsign: 'AMB-101 (Pushkar ALS)',
      capability: 'advanced',
      status: 'available',
      lat: 17.0010,
      lng: 81.7710,
      last_gps_at: minsAgo(1),
      source: 'simulated',
      is_demo: true,
    },
    {
      id: 'amb-02',
      callsign: 'AMB-102 (Kotilingala BLS)',
      capability: 'basic',
      status: 'available',
      lat: 17.0085,
      lng: 81.7690,
      last_gps_at: minsAgo(2),
      source: 'simulated',
      is_demo: true,
    },
    {
      id: 'amb-03',
      callsign: 'AMB-103 (Markandeya ALS)',
      capability: 'advanced',
      status: 'available',
      lat: 16.9924,
      lng: 81.7762,
      last_gps_at: minsAgo(1),
      source: 'simulated',
      is_demo: true,
    },
    {
      id: 'amb-04',
      callsign: 'AMB-104 (Kovvur BLS)',
      capability: 'basic',
      status: 'available',
      lat: 17.0086,
      lng: 81.7518,
      last_gps_at: minsAgo(3),
      source: 'simulated',
      is_demo: true,
    },
    {
      id: 'amb-05',
      callsign: 'AMB-105 (Dowleswaram Trauma ALS)',
      capability: 'advanced',
      status: 'busy',
      lat: 16.9830,
      lng: 81.7842,
      last_gps_at: minsAgo(5),
      source: 'simulated',
      is_demo: true,
    },
  ];

  // 20 Sample Incidents across categories
  const incidentTemplates = [
    ['medical', 'critical', 'new', 'Pushkar Ghat North Steps', 17.0011, 81.7705, 'zone-pushkar', 'human', 'Elderly pilgrim experiencing chest pain and dizziness near Pole 02.'],
    ['crowd_surge', 'high', 'assigned', 'Pushkar Ghat Clock Tower Gate', 17.0012, 81.7715, 'zone-pushkar', 'crowd_engine', 'Crowd risk: Zone 1 Pushkar Ghat Main Steps (auto-detected, needs human confirmation)'],
    ['water_rescue', 'critical', 'en_route', 'Kotilingala Deep Steps', 17.0080, 81.7684, 'zone-kotilingala', 'human', 'Pilgrim slipped past safety rope; lifeguards responding.'],
    ['missing_person_link', 'high', 'acknowledged', 'Help Point A - Pushkar Ghat', 17.0005, 81.7704, 'zone-pushkar', 'assistant', 'Linked to SANGAMA missing child case SGM-1042 for field coordination.'],
    ['traffic_blockage', 'medium', 'new', 'Riverfront Bund Road', 17.0044, 81.7695, 'zone-pushkar', 'traffic_engine', 'Heavy pilgrim bus bottleneck slowing shuttle bay entry.'],
    ['medical', 'high', 'new', 'Saraswati Ghat Changing Zone', 16.9964, 81.7731, 'zone-saraswati', 'human', 'Severe dehydration and heat exhaustion reported by volunteer.'],
    ['sanitation_infrastructure', 'low', 'resolved', 'Pushkar Ghat Toilet Block 1', 17.0014, 81.7706, 'zone-pushkar', 'human', 'Water supply valve repaired and restored.'],
    ['fire_hazard', 'high', 'assigned', 'Kotilingala Temple Mandapam', 17.0078, 81.7690, 'zone-kotilingala', 'human', 'Overheated camphor stand near cloth stall; extinguisher team deployed.'],
    ['security', 'medium', 'acknowledged', 'Pushkar Cloakroom Queue', 17.0010, 81.7712, 'zone-pushkar', 'human', 'Unattended bag reported by pilgrim; bomb squad screening cleared.'],
    ['medical', 'medium', 'on_scene', 'Kovvur Ferry Terminal', 17.0093, 81.7512, 'zone-kovvur', 'human', 'Minor foot laceration on wet river steps; first aid ongoing.'],
    ['crowd_surge', 'medium', 'new', 'Kotilingala Temple Road', 17.0075, 81.7686, 'zone-kotilingala', 'crowd_engine', 'Queue density rising at temple entry gate.'],
    ['traffic_blockage', 'high', 'assigned', 'Godavari Bridge Link', 17.0085, 81.7600, 'zone-kovvur', 'human', 'Stalled tour van blocking eastbound lane; tow requested.'],
    ['sanitation_infrastructure', 'medium', 'new', 'Saraswati Bio-Toilets A', 16.9968, 81.7736, 'zone-saraswati', 'human', 'Overflow alert logged by sector sanitation supervisor.'],
    ['medical', 'critical', 'resolved', 'Markandeya Medical Camp', 16.9922, 81.7760, 'zone-saraswati', 'human', 'Hypoglycemia patient stabilized at HP-D camp.'],
    ['security', 'low', 'resolved', 'Morampudi Parking P1', 16.9905, 81.7920, 'zone-saraswati', 'human', 'Unauthorized hawker lane cleared.'],
    ['water_rescue', 'high', 'resolved', 'Saraswati Ghat Buoy Line', 16.9960, 81.7730, 'zone-saraswati', 'human', 'Child pulled back from step edge safely by SDRF volunteer.'],
    ['missing_person_link', 'high', 'assigned', 'Help Point B - Kotilingala', 17.0082, 81.7685, 'zone-kotilingala', 'human', 'Elderly pilgrim separation coordinated with HP-B desk.'],
    ['medical', 'medium', 'new', 'Pushkar RO Water Kiosk 1', 17.0009, 81.7705, 'zone-pushkar', 'human', 'Fainting episode due to midday heat.'],
    ['traffic_blockage', 'low', 'resolved', 'Station Approach Road', 16.9942, 81.7746, 'zone-saraswati', 'human', 'Shuttle queue cleared after signal timing adjustment.'],
    ['sanitation_infrastructure', 'medium', 'acknowledged', 'Kovvur West Bank Toilets', 17.0091, 81.7518, 'zone-kovvur', 'human', 'Handwash tank refill requested.'],
  ];

  const sevBase = { low: 25, medium: 50, high: 75, critical: 95 };
  const incidents = incidentTemplates.map((tpl, idx) => {
    const [category, severity, status, location_label, lat, lng, zone_id, source, description] = tpl;
    const isAuto = source === 'crowd_engine' || source === 'traffic_engine';
    return {
      id: `inc-seed-${String(idx + 1).padStart(2, '0')}`,
      event_id: EVENT_ID,
      code: `INC-${2001 + idx}`,
      category,
      severity,
      priority_score: sevBase[severity] + (idx % 5),
      status,
      lat,
      lng,
      location_label,
      zone_id,
      reporter_ref: isAuto ? 'edge-cv-agent' : 'helpdesk-staff',
      source,
      data_source_kind: 'simulated',
      auto_detected: isAuto,
      human_confirmed: !isAuto,
      description,
      linked_case_ref: category === 'missing_person_link' && idx === 3 ? 'miss-seed-01' : undefined,
      created_at: minsAgo(45 - idx * 2),
      updated_at: minsAgo(Math.max(1, 35 - idx * 2)),
      is_demo: true,
    };
  });

  // Sample Crowd Events time series
  const crowd_events = [];
  const zonesForCrowd = [
    ['zone-pushkar', 640, 'per_sqm', 0.36, 'high'],
    ['zone-kotilingala', 480, 'relative', 0.68, 'moderate'],
    ['zone-saraswati', 310, 'per_sqm', 0.22, 'low'],
    ['zone-kovvur', 220, 'relative', 0.35, 'low'],
  ];
  for (let step = 3; step >= 0; step--) {
    zonesForCrowd.forEach(([zone_id, baseCount, density_unit, baseDens, risk_level], zIdx) => {
      const factor = 1 - step * 0.08;
      crowd_events.push({
        id: `ce-seed-${zIdx}-${step}`,
        zone_id,
        ts: minsAgo(step * 5 + 1),
        people_count: Math.round(baseCount * factor),
        density_value: Number((baseDens * factor).toFixed(2)),
        density_unit,
        risk_level: step === 0 ? risk_level : 'moderate',
        flow_direction: zIdx % 2 === 0 ? 'northbound_steps' : 'temple_approach',
        flow_magnitude: Number((0.4 + zIdx * 0.1).toFixed(2)),
        model_ref: 'yolov8n-cpu (simulated-seed)',
        source: 'simulated',
        correlation_id: `corr-seed-${zIdx}-${step}`,
        is_demo: true,
      });
    });
  }

  // Sample Traffic Events
  const traffic_events = roads.map((r, idx) => ({
    id: `te-seed-${idx + 1}`,
    road_id: r.id,
    ts: minsAgo(3),
    vehicle_count: 18 + idx * 7,
    avg_speed_est: null, // Uncalibrated -> never invent km/h
    speed_unit: 'relative_flow_uncalibrated',
    congestion_level: idx === 0 ? 'moderate' : 'low',
    source: 'simulated',
    is_demo: true,
  }));

  // Sample Alerts
  const alerts = [
    {
      id: 'alert-seed-01',
      event_id: EVENT_ID,
      type: 'crowd_risk',
      severity: 'high',
      title_i18n: {
        en: 'High Crowd Density at Pushkar Ghat Main Steps',
        te: 'పుష్కర్ ఘాట్ ప్రధాన మెట్ల వద్ద అధిక రద్దీ',
        hi: 'पुष्कर घाट मुख्य सीढ़ियों पर अधिक भीड़',
      },
      body_i18n: {
        en: 'Divert incoming pilgrim batches to Saraswati Ghat (Zone 3) until queue clears.',
        te: 'రద్దీ తగ్గే వరకు యాత్రికులను సరస్వతి ఘాట్ (జోన్ 3) వైపు మళ్లించండి.',
        hi: 'भीड़ कम होने तक तीर्थयात्रियों को सरस्वती घाट (ज़ोन 3) की ओर मोड़ें।',
      },
      target_geom: { lat: 17.0007, lng: 81.7702, radius_m: 400, label: 'Pushkar Ghat' },
      target_roles: ['control_room', 'police', 'volunteer', 'helpdesk'],
      status: 'active',
      dedupe_key: 'crowd-zone-pushkar-high',
      critical: false,
      created_by: 'user-control-01',
      created_at: minsAgo(8),
      is_demo: true,
    },
    {
      id: 'alert-seed-02',
      event_id: EVENT_ID,
      type: 'medical_critical',
      severity: 'critical',
      title_i18n: {
        en: 'CRITICAL: Medical Emergency at Pushkar Pole 02',
        te: 'అత్యవసరం: పుష్కర్ పోల్ 02 వద్ద వైద్య అత్యవసర పరిస్థితి',
        hi: 'गंभीर: पुष्कर पोल 02 पर चिकित्सा आपातकाल',
      },
      body_i18n: {
        en: 'Clear riverfront lane for ALS ambulance AMB-101 approaching Pushkar Ghat.',
        te: 'పుష్కర్ ఘాట్ వైపు వస్తున్న అంబులెన్స్ AMB-101 కోసం దారి క్లియర్ చేయండి.',
        hi: 'पुष्कर घाट आ रही एम्बुलेंस AMB-101 के लिए रास्ता साफ करें।',
      },
      target_geom: { lat: 17.0011, lng: 81.7705, radius_m: 300, label: 'Pushkar Pole 02' },
      target_roles: ['medical_team', 'control_room', 'police', 'traffic_officer'],
      status: 'active',
      dedupe_key: 'crit-med-inc-01',
      critical: true,
      created_by: 'user-medical-01',
      created_at: minsAgo(3),
      is_demo: true,
    },
  ];

  const alert_deliveries = [
    {
      id: 'adel-seed-01',
      alert_id: 'alert-seed-01',
      recipient_id: 'user-police-01',
      channel: 'dashboard',
      status: 'delivered',
      attempts: 1,
    },
    {
      id: 'adel-seed-02',
      alert_id: 'alert-seed-02',
      recipient_id: 'user-medical-01',
      channel: 'push',
      status: 'delivered',
      attempts: 1,
    },
    {
      id: 'adel-seed-03',
      alert_id: 'alert-seed-02',
      recipient_id: 'user-traffic-01',
      channel: 'sms_simulated',
      status: 'sent',
      attempts: 1,
    },
  ];

  const edge_devices = [
    {
      id: 'edev-cam-01',
      device_id: 'cam-pushkar-01',
      device_name: 'Pushkar Ghat North Overhead Camera',
      type: 'camera',
      zone_id: 'zone-pushkar',
      status: 'online',
      queue_depth: 0,
      model_status: 'edge-ready (awaiting /edge worker)',
      last_seen: minsAgo(1),
    },
    {
      id: 'edev-cam-02',
      device_id: 'cam-kotilingala-01',
      device_name: 'Kotilingala Approach Camera',
      type: 'camera',
      zone_id: 'zone-kotilingala',
      status: 'online',
      queue_depth: 0,
      model_status: 'uncalibrated',
      last_seen: minsAgo(2),
    },
    {
      id: 'edev-agent-01',
      device_id: 'edge-laptop-01',
      device_name: 'Local Edge CV Worker (/edge FastAPI)',
      type: 'edge_agent',
      zone_id: 'zone-pushkar',
      status: 'offline',
      queue_depth: 0,
      model_status: 'unavailable until /edge started',
      last_seen: minsAgo(10),
    },
    {
      id: 'edev-gps-01',
      device_id: 'gps-amb-101',
      device_name: 'AMB-101 GPS Tracker (Simulated)',
      type: 'gps_tracker',
      zone_id: 'zone-pushkar',
      status: 'online',
      queue_depth: 0,
      model_status: 'gps-sim',
      last_seen: minsAgo(1),
    },
  ];

  const model_registry = [
    {
      id: 'mod-yolov8n-crowd',
      model_name: 'yolov8n',
      version: '8.x-pretrained-coco',
      task: 'crowd_detection',
      runtime: 'ultralytics / cpu',
      status: 'unavailable',
      notes: 'Pretrained person detector + ByteTrack + Farneback optical flow in /edge. Status becomes ready when /edge worker runs.',
    },
    {
      id: 'mod-yolov8n-traffic',
      model_name: 'yolov8n-traffic',
      version: '8.x-pretrained-coco',
      task: 'traffic_detection',
      runtime: 'ultralytics / cpu',
      status: 'unavailable',
      notes: 'Vehicle counting + ByteTrack + EMA congestion rules in /edge/traffic_worker.py.',
    },
    {
      id: 'mod-rule-triage',
      model_name: 'sangam-rule-triage',
      version: 'v1.0',
      task: 'incident_triage',
      runtime: 'node-ts',
      status: 'ready',
      notes: 'Deterministic rule-based categorization, weighted severity scoring & priority queue with aging.',
    },
  ];

  return {
    monitoring_zones,
    roads,
    ambulances,
    incidents,
    incident_assignments: [],
    incident_updates: [],
    crowd_events,
    traffic_events,
    alerts,
    alert_deliveries,
    event_outbox: [],
    event_dead_letter: [],
    edge_devices,
    model_registry,
    benchmark_runs: [],
  };
}
