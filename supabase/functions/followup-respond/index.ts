import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { followup_id, answer } = await req.json();
    if (!['yes', 'no'].includes(answer)) {
      return new Response(JSON.stringify({ error: 'Invalid answer' }), { status: 400, headers: corsHeaders });
    }
    const { data: fu } = await admin.from('followup_schedule').select('*').eq('id', followup_id).single();
    if (!fu) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: corsHeaders });
    if (fu.response_used_at) {
      return new Response(JSON.stringify({ error: 'Response already recorded (replay rejected)' }), { status: 409, headers: corsHeaders });
    }

    const nowIso = new Date().toISOString();
    await admin.from('followup_schedule').update({
      status: 'answered',
      response_answer: answer,
      response_used_at: nowIso,
      answered_at: nowIso,
    }).eq('id', followup_id);

    if (answer === 'yes') {
      // YES sets verifying (PENDING_VERIFICATION), never closes directly
      await admin.from('missing_reports').update({ status: 'verifying', followup_status: 'yes_pending_staff_verification', updated_at: nowIso }).eq('id', fu.case_id);
    } else {
      await admin.from('missing_reports').update({ status: 'missing', followup_status: 'no_continuing_search', updated_at: nowIso }).eq('id', fu.case_id);
      if (fu.attempt < fu.max_attempts) {
        const nextDue = new Date(Date.now() + (fu.interval_minutes || 60) * 60_000).toISOString();
        await admin.from('followup_schedule').insert({
          event_id: fu.event_id,
          case_id: fu.case_id,
          family_id: fu.family_id,
          attempt: fu.attempt + 1,
          due_at: nextDue,
          interval_minutes: fu.interval_minutes,
          max_attempts: fu.max_attempts,
          preferred_language: fu.preferred_language,
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, answer }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), { status: 500, headers: corsHeaders });
  }
});
