import { hubFetch, isSupabaseConfigured, supabase } from '@/lib/backend/client';
import { offlineDb } from '@/lib/db/dexie';
import { EMERGENCY_NUMBERS } from '@/lib/assistant/config';
import type {
  AssistantAnalytics,
  AssistantChannel,
  AssistantEscalation,
  AssistantLanguageCode,
  AssistantMessage,
  AssistantQueryResponse,
  AssistantUnansweredItem,
  FacilityType,
  KnowledgeDocument,
  OfflineFaqEntry,
  OfficialInformationSource,
  PilgrimFacility,
  SupportedLanguage,
} from '@/types/assistant';

export async function syncAssistantOfflinePack(isOffline: boolean): Promise<{
  faqs: OfflineFaqEntry[];
  facilities: PilgrimFacility[];
}> {
  if (!isOffline && navigator.onLine) {
    try {
      if (isSupabaseConfigured && supabase) {
        const [{ data: docs }, { data: facs }, { data: langs }] = await Promise.all([
          supabase
            .from('knowledge_documents')
            .select('id, topic, title_i18n, body_i18n, verified_at, is_demo, official_information_sources(name)')
            .eq('status', 'verified')
            .limit(30),
          supabase.from('pilgrim_facilities').select('*, facility_operating_status(opens,closes,status)'),
          supabase.from('supported_languages').select('*').eq('enabled', true).order('sort_order'),
        ]);
        if (docs && docs.length > 0) {
          const faqs: OfflineFaqEntry[] = docs.map((d: Record<string, unknown>) => ({
            id: String(d.id),
            topic: String(d.topic),
            title_i18n: (d.title_i18n as Record<string, string>) || {},
            body_i18n: (d.body_i18n as Record<string, string>) || {},
            source_name: (d.official_information_sources as { name?: string } | null)?.name || 'Official Bulletin',
            verified_at: String(d.verified_at || '2026-12-01').slice(0, 10),
            is_demo: Boolean(d.is_demo),
          }));
          const facilities: PilgrimFacility[] = (facs || []).map((f: Record<string, unknown>) => {
            const st = (f.facility_operating_status as { opens?: string; closes?: string; status?: string } | null) || {};
            return {
              ...(f as unknown as PilgrimFacility),
              opens: st.opens || '04:00',
              closes: st.closes || '22:00',
              status: (st.status as PilgrimFacility['status']) || 'open',
            };
          });
          await offlineDb.transaction('rw', [offlineDb.offline_faqs, offlineDb.pilgrim_facilities, offlineDb.supported_languages], async () => {
            await offlineDb.offline_faqs.clear();
            await offlineDb.offline_faqs.bulkPut(faqs);
            await offlineDb.pilgrim_facilities.clear();
            await offlineDb.pilgrim_facilities.bulkPut(facilities);
            if (langs) await offlineDb.supported_languages.bulkPut(langs as SupportedLanguage[]);
          });
          return { faqs, facilities };
        }
      }
      {
        const res = await hubFetch<{
          faqs: OfflineFaqEntry[];
          facilities: PilgrimFacility[];
          languages: SupportedLanguage[];
        }>('/api/assistant/offline-pack');
        await offlineDb.transaction('rw', [offlineDb.offline_faqs, offlineDb.pilgrim_facilities, offlineDb.supported_languages], async () => {
          await offlineDb.offline_faqs.clear();
          await offlineDb.offline_faqs.bulkPut(res.faqs || []);
          await offlineDb.pilgrim_facilities.clear();
          await offlineDb.pilgrim_facilities.bulkPut(res.facilities || []);
          await offlineDb.supported_languages.bulkPut(res.languages || []);
        });
        return { faqs: res.faqs || [], facilities: res.facilities || [] };
      }
    } catch {
      // fall through to offline cache
    }
  }

  const [faqs, facilities] = await Promise.all([
    offlineDb.offline_faqs.toArray(),
    offlineDb.pilgrim_facilities.toArray(),
  ]);
  return { faqs, facilities };
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export async function queryOfflineFaqPack(
  query: string,
  language: AssistantLanguageCode,
  location?: { lat?: number; lng?: number; pole_code?: string; ghat_name?: string }
): Promise<AssistantQueryResponse> {
  const qLower = query.toLowerCase();
  const [faqs, facilities] = await Promise.all([
    offlineDb.offline_faqs.toArray(),
    offlineDb.pilgrim_facilities.toArray(),
  ]);

  // Safety check offline for emergency & lost child
  if (/(emergency|ambulance|police|\b100\b|\b108\b|\b112\b|\b1098\b|heart|unconscious|drown|అత్యవసర|అంబులెన్స్|పోలీస|పోలీస్|आपातकाल|एम्बुलेंस|पुलिस|ଆପାତକାଳୀନ|ଆମ୍ବୁଲାନ୍ସ|ପୋଲିସ|அவசரம்|ஆம்புலன்ஸ்|போலீஸ்|காவல்|ಪೊಲೀಸ್|ಆಂಬ್ಯುಲೆನ್ಸ್|পুলিশ|অ্যাম্বুলেন্স)/i.test(qLower)) {
    const meds = facilities
      .filter((f) => f.type === 'medical')
      .map((f) => ({ ...f, distance_m: haversineMeters(location?.lat || 17.0005, location?.lng || 81.7704, f.lat, f.lng) }))
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 2);
    const text = `OFFLINE EMERGENCY ALERT: Call ${EMERGENCY_NUMBERS.join(', ')} immediately. Nearest medical camp: ${meds[0]?.name_i18n?.[language] || meds[0]?.name_i18n?.en || 'Markandeya Medical Camp (HP-D)'}.`;
    return {
      conversation_id: 'offline-local',
      detected_language: language,
      intent: 'emergency',
      confidence: 1,
      escalated: false,
      emergency_numbers: EMERGENCY_NUMBERS,
      nearest_facilities: meds,
      is_demo: true,
      voice_summary: text,
      message: {
        id: `off-${crypto.randomUUID().slice(0, 8)}`,
        conversation_id: 'offline-local',
        role: 'assistant',
        modality: 'text',
        content_redacted: text,
        detected_language: language,
        intent: 'emergency',
        confidence: 1,
        emergency_numbers: EMERGENCY_NUMBERS,
        facilities: meds,
        offline_answer: true,
        is_demo: true,
        created_at: new Date().toISOString(),
      },
    };
  }

  if (/(lost|missing|mera bachcha|kho gaya|తప్పిపో|కనిపించ|खो गया|ହଜିଯାଇଛି|காணவில்லை)/i.test(qLower)) {
    const hps = facilities
      .filter((f) => f.type === 'help_point')
      .map((f) => ({ ...f, distance_m: haversineMeters(location?.lat || 17.0005, location?.lng || 81.7704, f.lat, f.lng) }))
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 2);
    const hpName = hps[0]?.name_i18n?.[language] || hps[0]?.name_i18n?.en || 'Help Point A';
    const text = `Stay calm and stay at a safe spot. Go to the nearest Help Point: ${hpName} (${hps[0]?.distance_m ?? 0}m). (Offline safety guide)`;
    return {
      conversation_id: 'offline-local',
      detected_language: language,
      intent: 'lost_person',
      confidence: 1,
      escalated: false,
      nearest_facilities: hps,
      missing_person_guidance: true,
      requires_consent_for_helpdesk_draft: false,
      is_demo: true,
      voice_summary: text,
      message: {
        id: `off-${crypto.randomUUID().slice(0, 8)}`,
        conversation_id: 'offline-local',
        role: 'assistant',
        modality: 'text',
        content_redacted: text,
        detected_language: language,
        intent: 'lost_person',
        confidence: 1,
        facilities: hps,
        missing_person_guidance: true,
        offline_answer: true,
        is_demo: true,
        created_at: new Date().toISOString(),
      },
    };
  }

  // Offline facility lookup
  const typeMatch = (
    [['toilet', /(toilet|washroom|మరుగుదొడ్డి|शौचालय|ଶୌଚାଳୟ|கழிப்பறை)/i],
     ['water', /(water|paani|తాగునీరు|पानी|ପାଣି|தண்ணீர்)/i],
     ['medical', /(medical|doctor|వైద్య|चिकित्सा|ଚିକିତ୍ସା|மருத்துவ)/i],
     ['parking', /(parking|పార్కింగ్|पार्किंग|ପାର୍କିଂ|பார்க்கிங்)/i],
     ['transport', /(bus|train|shuttle|బస్సు|बस|ବସ୍|பேருந்து)/i],
     ['help_point', /(help\s*point|helpdesk|సహాయ|सहायता|ସହାୟତା|உதவி)/i]] as Array<[FacilityType, RegExp]>
  ).find(([, re]) => re.test(qLower));

  if (typeMatch) {
    const facs = facilities
      .filter((f) => f.type === typeMatch[0])
      .map((f) => ({ ...f, distance_m: haversineMeters(location?.lat || 17.0005, location?.lng || 81.7704, f.lat, f.lng) }))
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 3);
    if (facs.length > 0) {
      const topName = facs[0].name_i18n?.[language] || facs[0].name_i18n?.en;
      const text = `Offline facility directory:\n${facs.map((f, i) => `${i + 1}. ${f.name_i18n?.[language] || f.name_i18n?.en} — ${f.distance_m}m (${f.opens}-${f.closes})`).join('\n')}`;
      return {
        conversation_id: 'offline-local',
        detected_language: language,
        intent: typeMatch[0] as AssistantQueryResponse['intent'],
        confidence: 0.9,
        escalated: false,
        nearest_facilities: facs,
        is_demo: true,
        voice_summary: `${topName}, ${facs[0].distance_m} meters.`,
        message: {
          id: `off-${crypto.randomUUID().slice(0, 8)}`,
          conversation_id: 'offline-local',
          role: 'assistant',
          modality: 'text',
          content_redacted: text,
          detected_language: language,
          intent: typeMatch[0] as AssistantQueryResponse['intent'],
          confidence: 0.9,
          facilities: facs,
          offline_answer: true,
          is_demo: true,
          created_at: new Date().toISOString(),
        },
      };
    }
  }

  // Offline FAQ lexical match
  const tokens = qLower.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((t) => t.length >= 2);
  let best: OfflineFaqEntry | null = null;
  let bestScore = 0;

  for (const faq of faqs) {
    const hay = `${faq.topic} ${Object.values(faq.title_i18n).join(' ')} ${Object.values(faq.body_i18n).join(' ')}`.toLowerCase();
    const hits = tokens.filter((t) => hay.includes(t)).length;
    const score = tokens.length > 0 ? hits / tokens.length : 0;
    if (hits > 0 && score > bestScore) {
      bestScore = score;
      best = faq;
    }
  }

  if (best && bestScore >= 0.25) {
    const title = best.title_i18n[language] || best.title_i18n.en;
    const body = best.body_i18n[language] || best.body_i18n.en;
    const text = `${body}\nSource: ${best.source_name} • Verified on ${best.verified_at} [Offline Pack]`;
    return {
      conversation_id: 'offline-local',
      detected_language: language,
      intent: 'other',
      confidence: bestScore,
      escalated: false,
      citations: [
        {
          document_id: best.id,
          title,
          source_name: best.source_name,
          source_org: 'Official Offline Pack',
          verified_at: best.verified_at,
          is_demo: best.is_demo,
        },
      ],
      is_demo: best.is_demo,
      voice_summary: body,
      message: {
        id: `off-${crypto.randomUUID().slice(0, 8)}`,
        conversation_id: 'offline-local',
        role: 'assistant',
        modality: 'text',
        content_redacted: text,
        detected_language: language,
        confidence: bestScore,
        citations: [
          {
            document_id: best.id,
            title,
            source_name: best.source_name,
            source_org: 'Official Offline Pack',
            verified_at: best.verified_at,
            is_demo: best.is_demo,
          },
        ],
        offline_answer: true,
        is_demo: best.is_demo,
        created_at: new Date().toISOString(),
      },
    };
  }

  const noMatch = 'Offline mode: No matching verified FAQ found in your offline pack. Please visit the nearest Help Point or reconnect to ask a live volunteer.';
  return {
    conversation_id: 'offline-local',
    detected_language: language,
    intent: 'other',
    confidence: 0,
    escalated: false,
    is_demo: true,
    voice_summary: noMatch,
    message: {
      id: `off-${crypto.randomUUID().slice(0, 8)}`,
      conversation_id: 'offline-local',
      role: 'assistant',
      modality: 'text',
      content_redacted: noMatch,
      detected_language: language,
      confidence: 0,
      offline_answer: true,
      is_demo: true,
      created_at: new Date().toISOString(),
    },
  };
}

export async function sendAssistantQuery(params: {
  query: string;
  channel?: AssistantChannel;
  language?: AssistantLanguageCode;
  modality?: 'text' | 'voice';
  conversation_id?: string;
  user_ref?: string;
  location?: { lat?: number; lng?: number; pole_code?: string; ghat_name?: string; label?: string };
  consent_given?: boolean;
  isOffline?: boolean;
}): Promise<AssistantQueryResponse> {
  if (params.isOffline || !navigator.onLine) {
    return queryOfflineFaqPack(params.query, params.language || 'en', params.location);
  }
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);

  if (isLocalHost) {
    try {
      return await hubFetch<AssistantQueryResponse>('/api/assistant/query', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    } catch {
      return queryOfflineFaqPack(params.query, params.language || 'en', params.location);
    }
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('assistant-query', { body: params });
      if (!error && data && typeof data === 'object' && 'message' in data) {
        return data as AssistantQueryResponse;
      }
    } catch {
      // Edge Function unavailable; fall back to camp hub / offline pack
    }
  }
  try {
    return await hubFetch<AssistantQueryResponse>('/api/assistant/query', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  } catch {
    return queryOfflineFaqPack(params.query, params.language || 'en', params.location);
  }
}

export async function submitHelpdeskConsentDraft(params: {
  conversation_id?: string;
  language: AssistantLanguageCode;
  location?: { lat?: number; lng?: number; pole_code?: string; ghat_name?: string };
  summary: string;
}): Promise<{ escalation: AssistantEscalation; message: string }> {
  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);

  if (!isLocalHost && isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.functions.invoke('assistant-query', {
        body: { ...params, consent_helpdesk_draft: true, query: params.summary },
      });
      if (!error && data && typeof data === 'object' && 'escalation' in data) {
        return data;
      }
    } catch {
      // Fall back to local camp hub
    }
  }
  return hubFetch('/api/assistant/consent-helpdesk', {
    method: 'POST',
    body: JSON.stringify({ ...params, consent_given: true }),
  });
}

export async function fetchConversationState(conversationId: string): Promise<{
  messages: AssistantMessage[];
  escalation?: AssistantEscalation;
}> {
  if (isSupabaseConfigured && supabase) {
    try {
      const [{ data: msgs, error: mErr }, { data: esc, error: eErr }] = await Promise.all([
        supabase.from('assistant_messages').select('*').eq('conversation_id', conversationId).order('created_at'),
        supabase.from('assistant_escalations').select('*').eq('conversation_id', conversationId).maybeSingle(),
      ]);
      if (!mErr && !eErr && ((msgs && msgs.length > 0) || esc)) {
        return { messages: (msgs || []) as AssistantMessage[], escalation: esc as AssistantEscalation | undefined };
      }
    } catch {
      // Fall back to camp hub
    }
  }
  return hubFetch(`/api/assistant/conversation/${conversationId}`);
}

export async function sendAssistantFeedback(messageId: string, helpful: boolean, comment?: string) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.from('assistant_feedback').insert({ message_id: messageId, helpful, comment });
      if (!error) return;
    } catch {
      // Fall back to camp hub
    }
  }
  await hubFetch('/api/assistant/feedback', {
    method: 'POST',
    body: JSON.stringify({ message_id: messageId, helpful, comment }),
  });
}

export async function fetchFacilities(params?: {
  type?: string;
  pole_code?: string;
  lat?: number;
  lng?: number;
  ghat_name?: string;
  isOffline?: boolean;
}): Promise<{ facilities: PilgrimFacility[]; origin: { lat: number; lng: number; label: string; pole_code?: string } }> {
  const fallbackOffline = async () => {
    const all = await offlineDb.pilgrim_facilities.toArray();
    const lat = params?.lat || 17.0005;
    const lng = params?.lng || 81.7704;
    const filtered = all
      .filter((f) => (!params?.type || f.type === params.type) && (!params?.ghat_name || (f.ghat_name || '').toLowerCase().includes(params.ghat_name.toLowerCase())))
      .map((f) => ({ ...f, distance_m: haversineMeters(lat, lng, f.lat, f.lng) }))
      .sort((a, b) => (a.distance_m || 0) - (b.distance_m || 0));
    return { facilities: filtered, origin: { lat, lng, label: params?.pole_code || 'Offline Cache' } };
  };

  if (params?.isOffline || !navigator.onLine) {
    return fallbackOffline();
  }
  const qs = new URLSearchParams();
  if (params?.type) qs.set('type', params.type);
  if (params?.pole_code) qs.set('pole_code', params.pole_code);
  if (params?.lat) qs.set('lat', String(params.lat));
  if (params?.lng) qs.set('lng', String(params.lng));
  if (params?.ghat_name) qs.set('ghat_name', params.ghat_name);
  try {
    return await hubFetch(`/api/facilities?${qs.toString()}`);
  } catch {
    return fallbackOffline();
  }
}

export async function fetchAssistantConfig() {
  return hubFetch<{
    enabled: boolean;
    twilio_configured: boolean;
    gemini_configured: boolean;
    emergency_numbers: string[];
    languages: SupportedLanguage[];
  }>('/api/assistant/config');
}

// Staff / Admin endpoints
export async function fetchEscalations(userId: string) {
  return hubFetch<{ escalations: Array<AssistantEscalation & { messages: AssistantMessage[] }> }>(
    '/api/assistant/escalations',
    {},
    userId
  );
}

export async function claimEscalation(escId: string, userId: string) {
  return hubFetch<{ escalation: AssistantEscalation }>(
    `/api/assistant/escalations/${escId}/claim`,
    { method: 'POST', body: JSON.stringify({}) },
    userId
  );
}

export async function replyEscalation(escId: string, reply: string, machineTranslate: boolean, userId: string) {
  return hubFetch<{ escalation: AssistantEscalation; message: AssistantMessage }>(
    `/api/assistant/escalations/${escId}/reply`,
    { method: 'POST', body: JSON.stringify({ reply, machine_translate: machineTranslate }) },
    userId
  );
}

export async function resolveEscalation(escId: string, userId: string) {
  return hubFetch<{ escalation: AssistantEscalation }>(
    `/api/assistant/escalations/${escId}/resolve`,
    { method: 'POST', body: JSON.stringify({}) },
    userId
  );
}

export async function fetchAdminKnowledge(userId?: string) {
  return hubFetch<{ documents: KnowledgeDocument[]; sources: OfficialInformationSource[] }>(
    '/api/assistant/knowledge',
    {},
    userId
  );
}

export async function saveKnowledgeDoc(doc: Partial<KnowledgeDocument> & { resolved_unanswered_id?: string }, userId: string) {
  if (doc.id) {
    return hubFetch<{ document: KnowledgeDocument }>(
      `/api/assistant/knowledge/${doc.id}`,
      { method: 'PUT', body: JSON.stringify(doc) },
      userId
    );
  }
  return hubFetch<{ document: KnowledgeDocument }>(
    '/api/assistant/knowledge',
    { method: 'POST', body: JSON.stringify(doc) },
    userId
  );
}

export async function reembedKnowledgeDoc(docId: string, userId: string) {
  return hubFetch<{ ok: boolean; embedded: boolean }>(
    `/api/assistant/knowledge/${docId}/reembed`,
    { method: 'POST', body: JSON.stringify({}) },
    userId
  );
}

export async function importKnowledgeCsv(rows: Array<Record<string, string>>, userId: string) {
  return hubFetch<{ imported_count: number }>(
    '/api/assistant/knowledge/import-csv',
    { method: 'POST', body: JSON.stringify({ rows, status: 'draft' }) },
    userId
  );
}

export async function saveFacility(fac: Partial<PilgrimFacility>, userId: string) {
  if (fac.id) {
    return hubFetch<{ facility: PilgrimFacility }>(
      `/api/facilities/${fac.id}`,
      { method: 'PATCH', body: JSON.stringify(fac) },
      userId
    );
  }
  return hubFetch<{ facility: PilgrimFacility }>(
    '/api/facilities',
    { method: 'POST', body: JSON.stringify(fac) },
    userId
  );
}

export async function fetchAssistantAnalytics(userId: string) {
  return hubFetch<{ analytics: AssistantAnalytics; unanswered: AssistantUnansweredItem[] }>(
    '/api/assistant/analytics',
    {},
    userId
  );
}

export async function ignoreUnansweredGap(id: string, userId: string) {
  return hubFetch(`/api/assistant/unanswered/${id}/ignore`, { method: 'POST', body: JSON.stringify({}) }, userId);
}

export async function simulateWhatsAppWebhook(payload: {
  from: string;
  text: string;
  modality?: 'text' | 'voice';
  language?: AssistantLanguageCode;
  conversation_id?: string;
}) {
  return hubFetch<{ ok: boolean; simulated: boolean; provider: string; reply: string; assistant: AssistantQueryResponse }>(
    '/api/webhooks/whatsapp',
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export async function simulateVoiceWebhook(payload: {
  from: string;
  digits?: string;
  speech?: string;
  language?: AssistantLanguageCode;
  conversation_id?: string;
}) {
  return hubFetch<{ ok: boolean; simulated: boolean; greeting?: string; spoken_reply?: string; twiml_lang?: string; assistant?: AssistantQueryResponse }>(
    '/api/webhooks/voice',
    { method: 'POST', body: JSON.stringify(payload) }
  );
}
