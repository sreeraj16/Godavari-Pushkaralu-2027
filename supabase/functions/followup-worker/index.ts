import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PROMPTS: Record<string, { title: string; body: string }> = {
  en: { title: 'Missing Family Check-in', body: 'Have you reunited with your missing family member?' },
  te: { title: 'కుటుంబ సభ్యుల తనిఖీ', body: 'మీ కుటుంబ సభ్యుడితో మీరు మళ్ళీ కలిశారా?' },
  hi: { title: 'परिवार मिलन अपडेट', body: 'क्या आप अपने परिवार के सदस्य से फिर से मिल गए हैं?' },
  ta: { title: 'குடும்ப நல விசாரிப்பு', body: 'உங்கள் குடும்ப உறுப்பினருடன் மீண்டும் இணைந்துவிட்டீர்களா?' },
  kn: { title: 'ಕುಟುಂಬದ ಮರುಸೇರ್ಪಡೆ ಪರಿಶೀಲನೆ', body: 'ನಿಮ್ಮ ಕುಟುಂಬದ ಸದಸ್ಯರೊಂದಿಗೆ ನೀವು ಮತ್ತೆ ಸೇರಿದ್ದೀರಾ?' },
  or: { title: 'ପରିବାର ମିଳନ ସୂଚନା', body: 'ଆପଣ ଆପଣଙ୍କ ପରିବାର ସଦସ୍ୟଙ୍କ ସହ ପୁଣି ମିଶିଲେ କି?' },
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const nowIso = new Date().toISOString();
    const { data: dueRows } = await admin
      .from('followup_schedule')
      .select('*, missing_reports(id, case_code, status, event_id, family_id, helpdesk_id, preferred_language)')
      .eq('status', 'pending')
      .lte('due_at', nowIso)
      .limit(100);

    let sent = 0;
    for (const fu of dueRows || []) {
      const mr = fu.missing_reports;
      if (!mr || mr.status === 'reunited' || mr.status === 'closed') {
        await admin.from('followup_schedule').update({ status: 'cancelled' }).eq('id', fu.id);
        continue;
      }

      // Idempotent conditional update so concurrent cron workers never double-send
      const { data: claimed } = await admin
        .from('followup_schedule')
        .update({ status: 'sent', sent_at: nowIso, delivery_status: 'delivered', delivery_attempts: fu.delivery_attempts + 1 })
        .eq('id', fu.id)
        .eq('status', 'pending')
        .select()
        .maybeSingle();

      if (!claimed) continue;
      const lang = fu.preferred_language || mr.preferred_language || 'te';
      const copy = PROMPTS[lang] || PROMPTS.en;
      await admin.from('notifications').insert({
        event_id: mr.event_id,
        recipient_family_id: mr.family_id,
        helpdesk_id: mr.helpdesk_id,
        channel: 'in_app',
        title: `${copy.title} (${mr.case_code})`,
        body: copy.body,
        language: lang,
        is_simulated: false,
      });
      sent++;
    }

    return new Response(JSON.stringify({ sent }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), { status: 500, headers: corsHeaders });
  }
});
