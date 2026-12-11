-- ============================================================================
-- SANGAM ADD-ON PACK DEMO SEED DATA (is_demo = true, clearly labelled)
-- ============================================================================

-- Demo translation review rows (marked needs_review until native speaker approves)
INSERT INTO i18n_translation_reviews (namespace, key, lang, text_value, status)
VALUES
  ('familyQr', 'regSuccess', 'en', 'Family registration successful', 'reviewed'),
  ('familyQr', 'regSuccess', 'te', 'కుటుంబ నమోదు విజయవంతమైంది', 'needs_review'),
  ('familyQr', 'regSuccess', 'hi', 'परिवार का पंजीकरण सफल रहा', 'needs_review'),
  ('familyQr', 'regSuccess', 'ta', 'குடும்பப் பதிவு வெற்றிகரமாக முடிந்தது', 'needs_review'),
  ('familyQr', 'regSuccess', 'kn', 'ಕುಟುಂಬ ನೋಂದಣಿ ಯಶಸ್ವಿಯಾಗಿದೆ', 'needs_review'),
  ('familyQr', 'regSuccess', 'or', 'ପରିବାର ପଞ୍ଜୀକରଣ ସଫଳ ହୋଇଛି', 'needs_review'),
  ('reunification', 'followupQuestion', 'en', 'Have you reunited with your family member?', 'reviewed'),
  ('reunification', 'followupQuestion', 'te', 'మీ కుటుంబ సభ్యుడితో మీరు మళ్ళీ కలిశారా?', 'needs_review'),
  ('reunification', 'followupQuestion', 'hi', 'क्या आप अपने परिवार के सदस्य से फिर से मिल गए हैं?', 'needs_review'),
  ('reunification', 'followupQuestion', 'ta', 'உங்கள் குடும்ப உறுப்பினருடன் மீண்டும் இணைந்துவிட்டீர்களா?', 'needs_review'),
  ('reunification', 'followupQuestion', 'kn', 'ನಿಮ್ಮ ಕುಟುಂಬದ ಸದಸ್ಯರೊಂದಿಗೆ ನೀವು ಮತ್ತೆ ಸೇರಿದ್ದೀರಾ?', 'needs_review'),
  ('reunification', 'followupQuestion', 'or', 'ଆପଣ ଆପଣଙ୍କ ପରିବାର ସଦସ୍ୟଙ୍କ ସହ ପୁଣି ମିଶିଲେ କି?', 'needs_review')
ON CONFLICT (namespace, key, lang) DO NOTHING;

-- Optional pg_cron setup example (requires Supabase pg_cron extension in hosted project):
-- SELECT cron.schedule('sangam-followup-every-minute', '* * * * *', $$ SELECT net.http_post(url:='https://<PROJECT_REF>.supabase.co/functions/v1/followup-worker', headers:='{"Authorization":"Bearer <SERVICE_ROLE_KEY>"}'::jsonb); $$);
-- SELECT cron.schedule('sangam-gps-aggregate-every-5min', '*/5 * * * *', $$ SELECT net.http_post(url:='https://<PROJECT_REF>.supabase.co/functions/v1/gps-aggregate', headers:='{"Authorization":"Bearer <SERVICE_ROLE_KEY>"}'::jsonb); $$);
-- SELECT cron.schedule('sangam-gps-purge-hourly', '0 * * * *', $$ SELECT purge_expired_location_observations(); $$);
