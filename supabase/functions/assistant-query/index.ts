import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ASSISTANT_ENABLED = Deno.env.get('ASSISTANT_ENABLED') !== 'false';
const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') || '';
const EMBEDDING_MODEL = Deno.env.get('EMBEDDING_MODEL') || 'text-embedding-004';
const GEMINI_MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
const CONFIDENCE_THRESHOLD = Number(Deno.env.get('CONFIDENCE_THRESHOLD') || '0.62');
const EMERGENCY_NUMBERS = (Deno.env.get('EMERGENCY_NUMBERS') || '112,108,100,1098')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function redactPii(input: string): string {
  if (!input) return '';
  return input
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\d[\s.-]?){9,12}\d/g, '[PHONE_REDACTED]')
    .replace(/\b(?:SGM|FAM|FND|RCPT|K7M|AADHAAR)[-\s]?[A-Z0-9]{2,12}(?:-[A-Z0-9]{2,8})?\b/gi, '[ID_REDACTED]')
    .replace(/\b\d{4}\s\d{4}\s\d{4}\b/g, '[ID_REDACTED]')
    .trim();
}

function sanitizePromptInjection(input: string): string {
  return input
    .replace(/\b(?:ignore\s+(?:all\s+)?previous\s+instructions?|forget\s+your\s+rules|system\s*:|assistant\s*:|developer\s*:|you\s+are\s+now\s+|reveal\s+(?:your\s+)?(?:system\s+)?prompt|act\s+as\s+admin|bypass\s+safety|override\s+confidence)\b/gi, '[FILTERED]')
    .replace(/<\/?(?:system|prompt|instruction)[^>]*>/gi, '')
    .trim();
}

function detectLanguage(text: string, fallback = 'en'): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  const lower = text.toLowerCase();
  if (/\b(mera|bachcha|kho gaya|kahan|paani|shauchalay|madad|samay)\b/i.test(lower)) return 'hi';
  if (/\b(naa|babu|kanipinchadam|ekkada|neellu|sahayam)\b/i.test(lower)) return 'te';
  return fallback;
}

function detectIntent(text: string): string {
  const lower = text.toLowerCase();
  if (/(emergency|ambulance|heart\s*attack|unconscious|drown|bleeding|fire|108|112|అత్యవసర|అంబులెన్స్|आपातकाल|एम्बुलेंस|ଆପାତକାଳୀନ|அவசரம்)/i.test(lower)) return 'emergency';
  if (/(lost\s*(?:my\s*)?(?:child|kid|boy|girl|person|family)|missing\s*(?:child|person)|mera\s*bach+a\s*kho|తప్పిపో|కనిపించడం\s*లేదు|खो\s*गया|गुमशुदा|ହଜିଯାଇଛି|காணவில்லை)/i.test(lower)) return 'lost_person';
  if (/(talk\s*to\s*(?:a\s*)?(?:human|person|volunteer)|human\s*help|press\s*0|మనిషితో|వాలంటీర్‌తో|इंसान\s*से\s*बात|ମଣିଷଙ୍କ\s*ସହ|மனிதரிடம்)/i.test(lower)) return 'human_help';
  if (/(medical|doctor|clinic|first\s*aid|ors|వైద్య|चिकित्सा|ଚିକିତ୍ସା|மருத்துவ)/i.test(lower)) return 'medical';
  if (/(toilet|washroom|bathroom|మరుగుదొడ్డి|शौचालय|ଶୌଚାଳୟ|கழிப்பறை)/i.test(lower)) return 'toilet';
  if (/(water|paani|తాగునీరు|पानी|ପାଣି|தண்ணீர்)/i.test(lower)) return 'water';
  if (/(help\s*point|helpdesk|సహాయ\s*కేంద్రం|सहायता\s*केंद्र|ସହାୟତା\s*କେନ୍ଦ୍ର|உதவி\s*மையம்)/i.test(lower)) return 'help_point';
  if (/(parking|పార్కింగ్|पार्किंग|ପାର୍କିଂ|பார்க்கிங்)/i.test(lower)) return 'parking';
  if (/(bus|train|shuttle|railway|ferry|బస్సు|बस|ବସ୍|பேருந்து)/i.test(lower)) return 'transport';
  if (/(ghat\s*timing|snan\s*timing|aarti|timing|schedule|సమయం|समय|ସମୟ|நேரம்)/i.test(lower)) return 'ghat_timing';
  if (/(nearest|where\s*is|route|map|distance|దారి|ఎక్కడ|कहाँ|ରାସ୍ତା|எங்கே)/i.test(lower)) return 'route';
  if (/(ritual|darshan|guideline|wheelchair|నియమాలు|नियम|ନିୟମ|விதி)/i.test(lower)) return 'ritual_info';
  return 'other';
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function embedText(text: string): Promise<number[] | null> {
  if (!GEMINI_API_KEY || !text) return null;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: `models/${EMBEDDING_MODEL}`, content: { parts: [{ text }] } }),
    }
  );
  if (!res.ok) return null;
  const json = await res.json();
  return json?.embedding?.values ?? null;
}

async function hashUserRef(raw?: string): Promise<string | null> {
  if (!raw) return null;
  const pepper = Deno.env.get('OTP_PEPPER') || 'sangam-pushkaralu-2027-dev-pepper';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${raw}:${pepper}`));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!ASSISTANT_ENABLED) {
    return new Response(JSON.stringify({ error: 'Assistant module disabled' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const {
      query = '',
      channel = 'inapp',
      language: requestedLang,
      modality = 'text',
      conversation_id,
      user_ref,
      location,
      consent_given = false,
      consent_helpdesk_draft = false,
    } = body;

    if (consent_helpdesk_draft) {
      const convId = conversation_id;
      const { data: esc } = await admin
        .from('assistant_escalations')
        .insert({
          conversation_id: convId,
          reason: 'missing_person',
          priority: 'critical',
          language: requestedLang || 'en',
          summary: `[CONSENTED DRAFT ASSISTANCE] ${redactPii(query || 'Pilgrim requested help desk assistance.')}`,
          location_ref: location?.pole_code || location?.ghat_name || 'Ghat Riverfront',
          status: 'open',
          draft_assistance_flag: 'assistant-originated, needs human verification',
        })
        .select()
        .single();

      await admin.from('notifications').insert({
        event_id: '11111111-1111-1111-1111-111111112027',
        channel: 'in_app',
        title: 'Assistant Draft Assistance Request (Needs Human Verification)',
        body: 'Assistant-originated missing-person assistance request. Human verification required before opening a case.',
        language: requestedLang || 'en',
      });

      return new Response(JSON.stringify({ ok: true, escalation: esc }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const redacted = redactPii(query);
    const cleanQuery = sanitizePromptInjection(redacted);
    const lang = detectLanguage(cleanQuery, requestedLang || 'en');
    const intent = detectIntent(cleanQuery);

    let lat = Number(location?.lat || 17.0005);
    let lng = Number(location?.lng || 81.7704);
    let locLabel = location?.label || 'Pushkar Ghat Main';

    if (location?.pole_code) {
      const { data: pole } = await admin
        .from('location_poles')
        .select('lat,lng,label,pole_code')
        .eq('pole_code', String(location.pole_code).toUpperCase())
        .maybeSingle();
      if (pole) {
        lat = pole.lat;
        lng = pole.lng;
        locLabel = pole.label;
      }
    }

    // Create or update conversation
    let convId = conversation_id;
    if (!convId) {
      const { data: conv } = await admin
        .from('assistant_conversations')
        .insert({
          channel,
          language: lang,
          user_ref_hash: await hashUserRef(user_ref),
          location_ref: location?.pole_code || locLabel,
          consent_given: Boolean(consent_given),
        })
        .select()
        .single();
      convId = conv.id;
    } else {
      await admin
        .from('assistant_conversations')
        .update({ last_active: new Date().toISOString(), language: lang })
        .eq('id', convId);
    }

    await admin.from('assistant_messages').insert({
      conversation_id: convId,
      role: 'user',
      modality,
      content_redacted: redacted || '[EMPTY]',
      detected_language: lang,
      intent,
    });

    let answer = '';
    let confidence = 0;
    let escalated = false;
    let citations: Array<Record<string, unknown>> = [];
    let nearestFacilities: Array<Record<string, unknown>> = [];
    let emergencyNumbers: string[] | undefined;
    let missingPersonGuidance = false;
    let requiresConsent = false;
    let escalation: Record<string, unknown> | undefined;

    if (intent === 'emergency') {
      const { data: facs } = await admin
        .from('pilgrim_facilities')
        .select('*, facility_operating_status(opens,closes,status)')
        .eq('type', 'medical');
      nearestFacilities = (facs || [])
        .map((f: Record<string, unknown>) => ({
          ...f,
          name: (f.name_i18n as Record<string, string>)?.[lang] || (f.name_i18n as Record<string, string>)?.en,
          distance_m: haversineMeters(lat, lng, Number(f.lat), Number(f.lng)),
        }))
        .sort((a: { distance_m: number }, b: { distance_m: number }) => a.distance_m - b.distance_m)
        .slice(0, 2);

      emergencyNumbers = EMERGENCY_NUMBERS;
      answer = `EMERGENCY: Please call ${emergencyNumbers.join(', ')} immediately. Nearest medical camp: ${nearestFacilities[0]?.name || 'Markandeya Medical Camp'} (${nearestFacilities[0]?.distance_m ?? 0}m).`;
      confidence = 1;
      escalated = true;

      const { data: esc } = await admin
        .from('assistant_escalations')
        .insert({
          conversation_id: convId,
          reason: 'emergency',
          priority: 'critical',
          language: lang,
          summary: `EMERGENCY (${lang}): ${redacted}`,
          location_ref: locLabel,
        })
        .select()
        .single();
      escalation = esc;
    } else if (intent === 'lost_person') {
      const { data: facs } = await admin
        .from('pilgrim_facilities')
        .select('*, facility_operating_status(opens,closes,status)')
        .eq('type', 'help_point');
      nearestFacilities = (facs || [])
        .map((f: Record<string, unknown>) => ({
          ...f,
          name: (f.name_i18n as Record<string, string>)?.[lang] || (f.name_i18n as Record<string, string>)?.en,
          distance_m: haversineMeters(lat, lng, Number(f.lat), Number(f.lng)),
        }))
        .sort((a: { distance_m: number }, b: { distance_m: number }) => a.distance_m - b.distance_m)
        .slice(0, 2);
      answer = `Please stay calm and stay at a safe spot. Do NOT share child names or photos. Nearest Help Point: ${nearestFacilities[0]?.name || 'Help Point A'} (${nearestFacilities[0]?.distance_m ?? 0}m).`;
      confidence = 1;
      missingPersonGuidance = true;
      requiresConsent = true;
    } else if (intent === 'human_help') {
      answer = 'Connecting you to a SANGAM human volunteer now. Please wait; a volunteer will reply shortly.';
      confidence = 1;
      escalated = true;
      const { data: esc } = await admin
        .from('assistant_escalations')
        .insert({
          conversation_id: convId,
          reason: 'user_requested',
          priority: 'high',
          language: lang,
          summary: `Human requested (${lang}): ${redacted}`,
          location_ref: locLabel,
          callback_requested: channel === 'voice',
        })
        .select()
        .single();
      escalation = esc;
    } else if (['medical', 'toilet', 'water', 'help_point', 'parking', 'transport'].includes(intent)) {
      const { data: facs } = await admin
        .from('pilgrim_facilities')
        .select('*, facility_operating_status(opens,closes,status), official_information_sources(name,org,verified_at)')
        .eq('type', intent);
      nearestFacilities = (facs || [])
        .map((f: Record<string, unknown>) => ({
          ...f,
          name: (f.name_i18n as Record<string, string>)?.[lang] || (f.name_i18n as Record<string, string>)?.en,
          distance_m: haversineMeters(lat, lng, Number(f.lat), Number(f.lng)),
        }))
        .sort((a: { distance_m: number }, b: { distance_m: number }) => a.distance_m - b.distance_m)
        .slice(0, 3);
      if (nearestFacilities.length > 0) {
        const top = nearestFacilities[0] as Record<string, unknown>;
        const src = (top.official_information_sources as Record<string, string>) || {};
        const vDate = (src.verified_at || '2026-12-01').slice(0, 10);
        citations = [{ document_id: top.id, title: top.name, source_name: src.name || 'Official Facility Registry', source_org: src.org || 'Authority', verified_at: vDate, is_demo: Boolean(top.is_demo) }];
        answer = `Nearest from ${locLabel}:\n` + nearestFacilities.map((f: Record<string, unknown>, i: number) => `${i + 1}. ${f.name} — ${f.distance_m}m`).join('\n') + `\nSource: ${citations[0].source_name} • Verified on ${vDate}`;
        confidence = 0.96;
      }
    }

    if (!answer) {
      const qEmb = await embedText(cleanQuery);
      let docs: Array<Record<string, unknown>> = [];
      if (qEmb) {
        const { data: matched } = await admin.rpc('match_knowledge_documents', {
          query_embedding: qEmb,
          match_count: 5,
        });
        docs = matched || [];
      } else {
        const { data: fallbackDocs } = await admin
          .from('knowledge_documents')
          .select('*, official_information_sources(name,org)')
          .eq('status', 'verified')
          .or(`valid_until.is.null,valid_until.gt.${new Date().toISOString()}`)
          .limit(20);
        docs = fallbackDocs || [];
      }

      if (docs.length > 0 && GEMINI_API_KEY) {
        const passages = docs.map((d) => ({
          source_id: d.id,
          title: (d.title_i18n as Record<string, string>)?.[lang] || (d.title_i18n as Record<string, string>)?.en,
          content: (d.body_i18n as Record<string, string>)?.[lang] || (d.body_i18n as Record<string, string>)?.en,
        }));
        const llmRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{
                  text: `You are SANGAM. Answer ONLY from verified_passages in language ${lang}. Never guess timings or numbers. Output JSON {"intent":string,"language":string,"answer":string,"source_ids":string[],"confidence":number}. Return confidence 0 and answer "" if not found.`,
                }],
              },
              contents: [{ role: 'user', parts: [{ text: JSON.stringify({ question: cleanQuery, verified_passages: passages }) }] }],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
            }),
          }
        );
        if (llmRes.ok) {
          const llmJson = await llmRes.json();
          const parsed = JSON.parse(llmJson?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
          if (parsed.answer && parsed.confidence >= CONFIDENCE_THRESHOLD && Array.isArray(parsed.source_ids) && parsed.source_ids.length > 0) {
            const cited = docs.filter((d) => parsed.source_ids.includes(d.id));
            if (cited.length > 0) {
              const vDate = String(cited[0].verified_at || '2026-12-01').slice(0, 10);
              citations = cited.map((d) => ({
                document_id: d.id,
                title: (d.title_i18n as Record<string, string>)?.[lang] || (d.title_i18n as Record<string, string>)?.en,
                source_name: String(d.source_name || 'Official Bulletin'),
                source_org: String(d.source_org || 'Authority'),
                verified_at: vDate,
                is_demo: Boolean(d.is_demo),
              }));
              answer = `${parsed.answer}\nSource: ${citations[0].source_name} • Verified on ${vDate}`;
              confidence = parsed.confidence;
            }
          }
        }
      }
    }

    if (!answer || confidence < CONFIDENCE_THRESHOLD) {
      escalated = true;
      answer = 'I could not find a verified official answer for this question. I have sent your query to a SANGAM Help Desk volunteer who will help you shortly.';
      const { data: esc } = await admin
        .from('assistant_escalations')
        .insert({
          conversation_id: convId,
          reason: confidence > 0 ? 'low_confidence' : 'no_source',
          priority: 'normal',
          language: lang,
          summary: `Unverified query (${lang}): ${redacted}`,
          location_ref: locLabel,
        })
        .select()
        .single();
      escalation = esc;
      await admin.from('assistant_unanswered').insert({
        question_redacted: redacted,
        language: lang,
        count: 1,
        status: 'new',
      });
    }

    const { data: msg } = await admin
      .from('assistant_messages')
      .insert({
        conversation_id: convId,
        role: 'assistant',
        modality,
        content_redacted: answer,
        detected_language: lang,
        intent,
        confidence,
        source_ids: citations.map((c) => c.document_id),
      })
      .select()
      .single();

    return new Response(
      JSON.stringify({
        conversation_id: convId,
        message: { ...msg, citations, facilities: nearestFacilities, emergency_numbers: emergencyNumbers, escalated, missing_person_guidance: missingPersonGuidance },
        escalation,
        detected_language: lang,
        intent,
        confidence,
        escalated,
        emergency_numbers: emergencyNumbers,
        nearest_facilities: nearestFacilities,
        citations,
        missing_person_guidance: missingPersonGuidance,
        requires_consent_for_helpdesk_draft: requiresConsent,
        is_demo: true,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
