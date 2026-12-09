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
