# SANGAM — Missing Person & Child Reunification System
**Godavari Pushkaralu 2027**

An offline-first, multilingual (Telugu, Hindi, English), cryptographically signed wristband and help-desk reunification platform built for dense pilgrimage crowds.

## Key Capabilities
- **Ed25519 Signed Wristbands (Zero PII in QR/NFC)**: Server/Edge Functions hold the private signing key; the PWA embeds only the public key to verify wristband authenticity offline via `@noble/ed25519`. Includes printed fallback short codes (e.g. `K7M-4Q2`).
- **Offline-First PWA + Outbox Sync**: Powered by Dexie (IndexedDB), Workbox service worker, UUID idempotency keys, version conflict preservation, and a network health dashboard per help point.
- **Cross-Lingual Explainable Matching**: Weighted scoring (`age 0.25, clothing 0.20, location 0.20, time 0.15, gender 0.10, description 0.10`) normalizing Telugu, Hindi, and English clothing/color terms. Never auto-reunifies; requires human officer confirmation. Includes duplicate case detection and authorized merge.
- **Privacy, RBAC & Handover Safety**: Postgres RLS + server enforcement, masked guardian phone numbers for volunteers, anonymized public help screen, suspicious-access flagging on repeated denied lookups, OTP verification, two-person staff approval for children/elderly, and PDF reunification receipts.
- **Multilingual & Accessible**: Complete Telugu (`తెలుగు`), Hindi (`हिन्दी`), and English UI, Elderly Large-Font Mode, High Contrast, Self-Service Kiosk Mode, and Child Pictogram + Text-to-Speech wizard.

## Local Setup & Running
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (optional — defaults work immediately in Local Camp-Hub mode):
   ```bash
   cp .env.example .env
   ```
3. Start both the Local Camp-Hub Server (port `8787`) and Vite PWA (port `5173`):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:5173`.

## Running Tests
```bash
npm test
npm run build
```

## Supabase Deployment
1. Apply `supabase/migrations/0001_schema.sql` and `supabase/seed.sql` to your Supabase Postgres instance.
2. Set Edge Function secrets (`SANGAM_SIGNING_PRIVATE_KEY`, `OTP_PEPPER`, `SUPABASE_SERVICE_ROLE_KEY`) and deploy functions under `supabase/functions/`.
3. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_BAND_PUBLIC_KEY` in `.env`.

## End-to-End Demo Script (Click "Run Demo Scenario" in Header)
1. Registers a family of 4 and issues Ed25519-signed QR wristbands.
2. Switches Help Point A to **OFFLINE** and saves a missing child report locally in Dexie.
3. Volunteer at Help Point B scans the child's wristband **OFFLINE**, verifies the Ed25519 signature, and saves a found report locally.
4. Restores connectivity; both outboxes flush via idempotent batch sync.
5. Matching engine links records with explainable evidence.
6. Help Desk Officer confirms the match; guardian receives a calm alert.
7. OTP verification + distinct two-person approval completes handover.
8. Official Reunification Receipt PDF & audit timeline are generated.

## Clearly Labelled Simulated Integrations (P2 / Local Demo)
- **Simulated SMS & Missed-Call Intake** (`POST /api/sms-webhook` & OTP SMS notifications): Tagged `SIMULATED` in UI.
- **Masked Voice Call Bridge** (`POST /api/masked-contact`): Simulates masked telephony without exposing guardian numbers to staff.
- **Web NFC Writer/Reader**: Uses browser Web NFC where supported and falls back to a clearly labelled simulated NFC notice.
- **Camp-Local LAN Sync Hub**: Implemented as a real local Node server (`server/index.mjs`) for local camp/demo sync.
- **Crowd Hotspot Heatmap & Helpdesk Load Balancing**: Visualized overlays and advisory routing tagged `P2`.
- **WhatsApp & Phone Call Voice Assistant Simulators**: Clearly labelled `WHATSAPP SIMULATOR` and `CALL SIMULATOR` calling the shared `/api/webhooks/whatsapp` and `/api/webhooks/voice` pipeline when Twilio credentials are omitted.

---

## SANGAM Voice Assistant Module (Multilingual Pilgrim Information)
Controlled by `ASSISTANT_ENABLED` / `VITE_ASSISTANT_ENABLED`. When `false`, the app behaves identically to the core reunification release.

### Supported Languages
- **Required**: Telugu (`తెలుగు`), Hindi (`हिन्दी`), Odia (`ଓଡ଼ିଆ`), Tamil (`தமிழ்`), English (`EN`) with Noto Sans fonts (`line-height: 1.65` for Indic scripts).
- **Optional**: Kannada (`ಕನ್ನಡ`), Bengali (`বাংলা`).
- Graceful text + icon fallback notice whenever Web Speech Recognition or Synthesis is unavailable (e.g., Odia on most browsers).

### Additional Environment Variables
See `.env.example` for all keys:
- `ASSISTANT_ENABLED`, `VITE_ASSISTANT_ENABLED` (`true` / `false`)
- `GEMINI_API_KEY` (server / Supabase Edge Functions only — never exposed to frontend)
- `EMBEDDING_MODEL` (default `text-embedding-004`), `CONFIDENCE_THRESHOLD` (default `0.62`)
- `EMERGENCY_NUMBERS` (default `112,108,100,1098`)
- Optional Twilio credentials: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWILIO_VOICE_NUMBER`

### Supabase Assistant Migrations & Edge Functions
1. Apply `supabase/migrations/0002_assistant_schema.sql` (enables `pgvector`, adds 10 tables with RLS and audit triggers) and `supabase/seed_assistant.sql` (demo facilities & 40 multilingual verified FAQs, clearly tagged `is_demo=true`).
2. Deploy Edge Functions: `assistant-query`, `assistant-embed`, `whatsapp-webhook`, `voice-webhook`.

### Voice Assistant Demo Script
1. Open **Talk to SANGAM**, choose **हिन्दी**, tap the mic (or type) *"नज़दीकी मेडिकल कैंप कहाँ है?"* -> spoken/text answer with distance, map link, source, and verified date.
2. Switch to **ଓଡ଼ିଆ** (graceful voice fallback notice shown), ask *"ଘାଟ ସ୍ନାନ ସମୟ କଣ?"* -> verified Odia ghat timings with source citation.
3. Ask an out-of-scope question in **தமிழ்** -> assistant refuses to guess and escalates; volunteer claims and replies in **Volunteer / Help Desk → 5. Assistant Queries**; pilgrim sees *"A volunteer is helping you"* and the reply live.
4. Ask *"mera bachcha kho gaya"* -> calm guidance, nearest Help Point, and consent-based draft request (`assistant-originated, needs human verification`) without creating any automatic missing-person case.
5. Toggle **OFFLINE** in the header -> ask *"Where is drinking water?"* or *"ghat timings"* -> answered from the Dexie **Offline answers** FAQ pack.
6. Sign in as **Admin** → **Police / Admin** → **Analytics & Gaps** -> click **Add Verified Answer** on the unanswered question; re-asking now succeeds with the new verified citation.

---

## SANGAM Event Intelligence Extension (Crowd, Incident, Ambulance, Traffic & Alerts)
Controlled by `INTEL_ENABLED`, `CROWD_ENABLED`, `TRAFFIC_ENABLED`, `AMBULANCE_ENABLED` (`VITE_*` equivalents for UI). When `false`, SANGAM behaves identically to its base release.

### Implemented vs. Simulated vs. Pending Hardware Status
- **Implemented (Real)**:
  - PostGIS spatial schema (`supabase/migrations/0003_intel_schema.sql`), extended `user_role` RLS (`medical_team`, `traffic_officer`, `control_room`, `event_admin`), `audit_logs` triggers.
  - SharedEventContract v1 (`schema_version: 1`) + transactional `event_outbox` with exponential backoff + jitter, `event_dead_letter`, and idempotency keys.
  - Rule-based incident classification, priority scoring with aging, human non-downgrade guard, auto-detected confirmation workflow, responder recommendations, and offline field incident reporting via Dexie.
  - Alert engine with geographic/role targeting, delivery tracking, acknowledgement, escalation, and non-critical dedupe (critical alerts never suppressed).
  - Road-network Dijkstra/A* ambulance routing avoiding confirmed blocked roads and penalizing congested corridors, with human-approved dispatch.
  - Optional Jaro-Winkler + Unicode NFKC fuzzy name helper and synthetic matcher evaluation in `src/lib/matching/matcher.ts`.
  - `/edge` local Python FastAPI + OpenCV + YOLOv8n + ByteTrack + Farneback optical flow + bounded SQLite buffer + real laptop benchmark runner (`edge/benchmark.py`).
- **Simulated (Clearly Labelled `SIMULATED` in UI)**:
  - Synthetic demo seed (`server/intelSeed.mjs` / `supabase/seed_intel.sql`, `is_demo=true`): 4 monitoring zones (2 uncalibrated), 6 roads, 5 GPS-simulated ambulances, 20 incidents, crowd time series, and alerts.
  - Simulated SMS alert delivery (`sms_simulated` channel unless `SMS_GATEWAY_URL`/`SMS_GATEWAY_KEY` are configured).
  - Ambulance GPS movement simulator (`Step GPS Simulator`).
- **Known Limitations / Pending External Dependencies**:
  - Live camera RTSP feeds and real laptop YOLOv8n inference depend on starting the local `/edge` Python service with `ultralytics` and video/RTSP input; when unavailable, UI and `/edge` explicitly display `unavailable` / `not evaluated` without fabricating outputs.
  - OSRM external routing requires a live `OSRM_URL` reachable from the backend; local road-graph Dijkstra fallback handles routing deterministically offline/locally.

---

## SANGAM Add-On Pack (4 Features)
Controlled by `FAMILY_QR_V2`, `FOLLOWUP_ENABLED`, `GPS_CROWD_ENABLED`, `I18N_V2` (`VITE_*` equivalents for frontend). When `false`, SANGAM behaves identically to its base release.

1. **Unified Family Registration QR (`FAMILY_QR_V2`)**: Single Ed25519-signed opaque family QR (`SANGAMF1:...`) alongside per-member wristband tokens, PNG/PDF/Print/Save-to-Device options, role-limited helpdesk lookup, authorized member add/remove, guardian OTP lost-QR recovery with revocation, `qr_scan_history` access log, and verification rate-limiting.
2. **Automated Follow-Up & QR Reunification Verification (`FOLLOWUP_ENABLED`)**: Schedules `followup_schedule` (`due_at = reported_at + FOLLOWUP_FIRST_DELAY_MINUTES`), sends idempotent multilingual prompts (`in_app` + clearly labelled `whatsapp_sim`/`sms_sim` when credentials are omitted), enforces `YES -> verifying (PENDING_VERIFICATION)` / `NO -> missing (OPEN)` / `unanswered -> retry & escalate`, rejects replayed response links, verifies dual-member or family QR proximity (`POSSIBLY TOGETHER - VERIFY` / `NOT YET VERIFIED` / `INSUFFICIENT DATA` across scan-location and optional consented device-location), and feeds the Reunification Audit Dashboard with CSV/PDF export.
3. **GPS Crowd Distribution & Density Map (`GPS_CROWD_ENABLED`)**: Explicit voluntary visitor consent with 1-tap withdrawal and page-hidden pause, anonymous rotating session hashes (no PII in `location_observations`, 24h auto-purge), `h3-js` resolution-9 hexagonal binning with accuracy filtering (`GPS_MIN_ACCURACY_METERS`), time-decay + EMA smoothing, privacy K-suppression (`CROWD_K_THRESHOLD=5`), viewport-limited Leaflet H3 layer with historical time slider, and 4 separate per-zone counts (CCTV, GPS devices, Registrations, Fused estimate when fresh).
4. **Natural, Context-Aware Multilingual Support (`I18N_V2`)**: 6 languages (`en`, `te`, `hi`, `ta`, `kn`, `or`) across 12 `i18next` namespaces under `src/i18n/locales/`, Noto Sans fonts, ICU plurals, form-state-preserving live switching, Admin Translation Review screen (`needs_review` vs `reviewed`, CSV/JSON export/import), and CI check `npm run i18n:check`.

### Add-On Pack Migrations, Edge Functions & Scheduler Setup
- Apply `supabase/migrations/0004_addon_pack_schema.sql` and `supabase/seed_addons.sql`.
- Deploy Edge Functions: `family-qr`, `followup-worker`, `followup-respond`, `gps-ingest`, `gps-aggregate`.
- Schedule `followup-worker` (every minute), `gps-aggregate` (every 5 minutes), and `purge_expired_location_observations()` (hourly) via Supabase `pg_cron` (templates included in `supabase/seed_addons.sql`).
- Clearly labelled simulated channels when `WHATSAPP_*` / `SMS_GATEWAY_*` env vars are absent: `whatsapp_sim` and `sms_sim` delivery notifications.

### Add-On Pack Quick Verification & Demo Script
```bash
npm run i18n:check
npm test
npm run build
```
