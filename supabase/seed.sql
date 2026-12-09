-- ============================================================================
-- SANGAM: Seed SQL for Godavari Pushkaralu 2027
-- 1 event, 6 help points, 30 pole QRs, 50 families (~200 pilgrims)
-- ============================================================================

INSERT INTO events (
  id, slug, name, name_te, name_hi, location_name,
  start_date, end_date, auto_expiry_at,
  supported_languages, emergency_contacts, safe_meeting_points
) VALUES (
  '11111111-1111-1111-1111-111111112027',
  'godavari-pushkaralu-2027',
  'Godavari Pushkaralu 2027',
  'గోదావరి పుష్కరాలు 2027',
  'गोदावरी पुष्करालु 2027',
  'Rajahmundry & Kovvur Riverfront, Andhra Pradesh',
  '2027-06-25T04:00:00Z',
  '2027-07-06T22:00:00Z',
  '2027-08-05T23:59:59Z',
  ARRAY['te', 'hi', 'en'],
  '[
    {"label": "Central Command Control Room", "phone": "100 / +91-883-244-2027"},
    {"label": "Pushkaralu Medical Helpline", "phone": "108"},
    {"label": "Childline India", "phone": "1098"}
  ]'::jsonb,
  '[
    {"id": "smp-1", "name": "Pushkar Ghat Clock Tower Gate", "name_te": "పుష్కర్ ఘాట్ క్లాక్ టవర్ గేట్", "name_hi": "पुष्कर घाट क्लॉक टावर गेट", "lat": 17.0012, "lng": 81.7715},
    {"id": "smp-2", "name": "Kotilingala Temple Mandapam", "name_te": "కోటిలింగాల ఆలయ మండపం", "name_hi": "कोटिलिंगाला मंदिर मंडपम", "lat": 17.0078, "lng": 81.7690},
    {"id": "smp-3", "name": "Kovvur Ferry Terminal Pavilion", "name_te": "కొవ్వూరు ఫెర్రీ టెర్మినల్", "name_hi": "कोव्वुर फेरी टर्मिनल", "lat": 17.0095, "lng": 81.7510}
  ]'::jsonb
) ON CONFLICT (slug) DO NOTHING;

-- 6 Help Points
INSERT INTO helpdesks (id, event_id, code, name, name_te, name_hi, desk_type, lat, lng, sector, is_online, capacity_score, active_cases_count)
VALUES
  ('22222222-0001-0001-0001-000000000001', '11111111-1111-1111-1111-111111112027', 'HP-A', 'Help Point A - Pushkar Ghat Main', 'సహాయ కేంద్రం A - పుష్కర్ ఘాట్ ప్రధాన', 'सहायता केंद्र A - पुष्कर घाट मुख्य', 'help_point', 17.0005, 81.7704, 'Sector 1 - Pushkar Ghat', true, 12, 2),
  ('22222222-0001-0001-0001-000000000002', '11111111-1111-1111-1111-111111112027', 'HP-B', 'Help Point B - Kotilingala Ghat', 'సహాయ కేంద్రం B - కోటిలింగాల ఘాట్', 'सहायता केंद्र B - कोटिलिंगाला घाट', 'help_point', 17.0082, 81.7685, 'Sector 2 - Kotilingala', true, 10, 1),
  ('22222222-0001-0001-0001-000000000003', '11111111-1111-1111-1111-111111112027', 'HP-C', 'Help Point C - Saraswati Ghat', 'సహాయ కేంద్రం C - సరస్వతి ఘాట్', 'सहायता केंद्र C - सरस्वती घाट', 'help_point', 16.9965, 81.7732, 'Sector 3 - Saraswati Ghat', true, 10, 1),
  ('22222222-0001-0001-0001-000000000004', '11111111-1111-1111-1111-111111112027', 'HP-D', 'Help Point D - Markandeya & Gowthami', 'సహాయ కేంద్రం D - మార్కండేయ ఘాట్', 'सहायता केंद्र D - मार्कंडेय घाट', 'medical', 16.9922, 81.7760, 'Sector 4 - Markandeya', true, 8, 0),
  ('22222222-0001-0001-0001-000000000005', '11111111-1111-1111-1111-111111112027', 'HP-E', 'Help Point E - Kovvur West Bank', 'సహాయ కేంద్రం E - కొవ్వూరు పడమర తీరం', 'सहायता केंद्र E - कोव्वुर पश्चिमी तट', 'help_point', 17.0088, 81.7515, 'Sector 5 - Kovvur', false, 8, 1),
  ('22222222-0001-0001-0001-000000000006', '11111111-1111-1111-1111-111111112027', 'HP-F', 'Central Police Command - Dowleswaram', 'కేంద్ర పోలీస్ కమాండ్ - ధవళేశ్వరం', 'केंद्रीय पुलिस कमांड - धवलेश्वरम', 'police', 16.9825, 81.7845, 'Sector 6 - Command HQ', true, 20, 0)
ON CONFLICT (code) DO NOTHING;

-- 30 Location Poles across the 6 sectors
INSERT INTO location_poles (event_id, pole_code, label, label_te, label_hi, sector, lat, lng, nearest_helpdesk_id)
SELECT
  '11111111-1111-1111-1111-111111112027',
  'POLE-' || lpad(i::text, 2, '0'),
  'Ghat Pole #' || lpad(i::text, 2, '0') || ' - ' || CASE
    WHEN i <= 6 THEN 'Pushkar Ghat'
    WHEN i <= 12 THEN 'Kotilingala Ghat'
    WHEN i <= 18 THEN 'Saraswati Ghat'
    WHEN i <= 23 THEN 'Markandeya Ghat'
    WHEN i <= 27 THEN 'Kovvur Bank'
    ELSE 'Dowleswaram Approach'
  END,
  'ఘాట్ స్తంభం #' || lpad(i::text, 2, '0'),
  'घाट खंभा #' || lpad(i::text, 2, '0'),
  'Sector ' || (((i - 1) / 5) + 1),
  16.985 + (i * 0.0009),
  81.752 + ((i % 6) * 0.0045),
  ('22222222-0001-0001-0001-00000000000' || (((i - 1) / 5) + 1))::uuid
FROM generate_series(1, 30) AS s(i)
ON CONFLICT (pole_code) DO NOTHING;

-- Seed 50 Families (~200 Pilgrims) with realistic Telugu, Hindi, English names
DO $$
DECLARE
  f_idx INTEGER;
  m_idx INTEGER;
  fam_id UUID;
  pil_id UUID;
  wb_token TEXT;
  wb_code TEXT;
  surnames TEXT[] := ARRAY['Rao','Reddy','Sharma','Verma','Naidu','Sastry','Patel','Gupta','Chowdary','Kulkarni','Iyer','Das','Murthy','Singh','Babu','Prasad','Raju','Yadav','Mishra','Goud'];
  adult_first TEXT[] := ARRAY['Srinivas','Lakshmi','Venkatesh','Padma','Rajesh','Sunita','Ramesh','Kavitha','Mahesh','Anitha','Suresh','Meena','Prakash','Radha','Narayana','Deepa','Arjun','Priya','Kiran','Swathi'];
  child_first TEXT[] := ARRAY['Sai','Ananya','Rohan','Divya','Karthik','Niharika','Aarav','Sravani','Vihaan','Keerthi','Aditya','Harika','Reyansh','Sahasra','Teja','Moksha','Siddharth','Vaishnavi','Pranav','Lasya'];
  elder_first TEXT[] := ARRAY['Subba','Seethamma','Ramayya','Satyavati','Narasimha','Annapurna','Venkata','Kamala','Appa','Mangamma','Gopal','Parvathi','Raghava','Kameswari','Bhadra','Tulasi','Krishna','Janaki','Soma','Sharada'];
  langs TEXT[] := ARRAY['te','te','te','hi','hi','en'];
  chosen_lang TEXT;
  chosen_surname TEXT;
  leader_name TEXT;
  member_name TEXT;
  member_age INTEGER;
  member_group age_group_type;
  member_gender TEXT;
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  IF (SELECT COUNT(*) FROM families) > 0 THEN
    RETURN;
  END IF;

  FOR f_idx IN 1..50 LOOP
    chosen_surname := surnames[1 + ((f_idx - 1) % array_length(surnames, 1))];
    chosen_lang := langs[1 + ((f_idx - 1) % array_length(langs, 1))];
    leader_name := adult_first[1 + ((f_idx - 1) % array_length(adult_first, 1))] || ' ' || chosen_surname;

    INSERT INTO families (event_id, family_code, leader_name, guardian_phone, emergency_contact, preferred_language, safe_meeting_point)
    VALUES (
      '11111111-1111-1111-1111-111111112027',
      'FAM-2027-' || lpad(f_idx::text, 4, '0'),
      leader_name,
      '+9198480' || lpad((10000 + f_idx * 13)::text, 5, '0'),
      '+9194400' || lpad((20000 + f_idx * 17)::text, 5, '0'),
      chosen_lang,
      CASE WHEN f_idx % 3 = 0 THEN 'Kotilingala Temple Mandapam'
           WHEN f_idx % 2 = 0 THEN 'Kovvur Ferry Terminal Pavilion'
           ELSE 'Pushkar Ghat Clock Tower Gate' END
    )
    RETURNING id INTO fam_id;

    -- 4 members per family = 200 pilgrims
    FOR m_idx IN 1..4 LOOP
      IF m_idx = 1 THEN
        member_name := leader_name;
        member_age := 32 + (f_idx % 15);
        member_group := 'adult';
        member_gender := CASE WHEN f_idx % 2 = 0 THEN 'female' ELSE 'male' END;
      ELSIF m_idx = 2 THEN
        member_name := adult_first[1 + ((f_idx + 7) % array_length(adult_first, 1))] || ' ' || chosen_surname;
        member_age := 30 + (f_idx % 14);
        member_group := 'adult';
        member_gender := CASE WHEN f_idx % 2 = 0 THEN 'male' ELSE 'female' END;
      ELSIF m_idx = 3 THEN
        member_name := child_first[1 + ((f_idx + m_idx) % array_length(child_first, 1))] || ' ' || chosen_surname;
        member_age := 4 + (f_idx % 9);
        member_group := 'child';
        member_gender := CASE WHEN f_idx % 3 = 0 THEN 'female' ELSE 'male' END;
      ELSE
        member_name := elder_first[1 + ((f_idx + 3) % array_length(elder_first, 1))] || ' ' || chosen_surname;
        member_age := 64 + (f_idx % 16);
        member_group := 'elderly';
        member_gender := CASE WHEN f_idx % 2 = 1 THEN 'female' ELSE 'male' END;
      END IF;

      INSERT INTO pilgrims (
        event_id, family_id, full_name, age, age_group, gender, preferred_language,
        elderly_flag, medical_flags, guardian_phone, emergency_contact,
        photo_consented, is_minor, auto_expiry_at
      ) VALUES (
        '11111111-1111-1111-1111-111111112027',
        fam_id,
        member_name,
        member_age,
        member_group,
        member_gender,
        chosen_lang,
        (member_group = 'elderly'),
        CASE WHEN member_group = 'elderly' AND f_idx % 4 = 0 THEN 'Diabetes - carries insulin'
             WHEN member_group = 'elderly' AND f_idx % 5 = 0 THEN 'Hypertension / Mild memory loss'
             ELSE NULL END,
        '+9198480' || lpad((10000 + f_idx * 13)::text, 5, '0'),
        '+9194400' || lpad((20000 + f_idx * 17)::text, 5, '0'),
        (f_idx % 2 = 0),
        (member_group = 'child'),
        '2027-08-05T23:59:59Z'
      )
      RETURNING id INTO pil_id;

      INSERT INTO family_members (family_id, pilgrim_id, relationship, is_leader)
      VALUES (
        fam_id,
        pil_id,
        CASE WHEN m_idx = 1 THEN 'leader' WHEN m_idx = 2 THEN 'spouse' WHEN m_idx = 3 THEN 'child' ELSE 'elder' END,
        (m_idx = 1)
      );

      INSERT INTO consents (pilgrim_id, family_id, share_basic_with_staff, share_photo, share_medical, auto_expiry_at, consented_by_name)
      VALUES (pil_id, fam_id, true, (f_idx % 2 = 0), true, '2027-08-05T23:59:59Z', leader_name);

      wb_token := encode(gen_random_bytes(16), 'hex');
      wb_code := substr(chars, 1 + ((f_idx * 7 + m_idx) % 32), 1)
              || substr(chars, 1 + ((f_idx * 3 + m_idx * 5) % 32), 1)
              || substr(chars, 1 + ((f_idx * 11 + m_idx) % 32), 1)
              || '-'
              || substr(chars, 1 + ((f_idx * 5 + m_idx * 3) % 32), 1)
              || substr(chars, 1 + ((f_idx * 13 + m_idx) % 32), 1)
              || substr(chars, 1 + ((f_idx * 2 + m_idx * 9) % 32), 1);

      INSERT INTO wristbands (event_id, pilgrim_id, family_id, token, signature, short_code, status)
      VALUES (
        '11111111-1111-1111-1111-111111112027',
        pil_id,
        fam_id,
        wb_token,
        'seed-signature-pending-reissue-' || substr(wb_token, 1, 16),
        wb_code,
        'active'
      );
    END LOOP;
  END LOOP;
END $$;
