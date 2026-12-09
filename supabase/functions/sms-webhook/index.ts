import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const { From, Body, CallStatus, event_id, helpdesk_id } = await req.json();
    const isMissedCall = CallStatus === 'no-answer' || CallStatus === 'ringing' || !Body;
    const caseCode = `SMS-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const { data, error } = await admin
      .from('missing_reports')
      .insert({
        case_code: caseCode,
        event_id,
        helpdesk_id,
        status: 'missing',
        priority: 'high',
        description: isMissedCall
          ? `[SIMULATED MISSED-CALL INTAKE] Callback requested from masked caller ending ${String(From ?? '0000').slice(-4)}`
          : `[SIMULATED TWILIO SMS] ${Body}`,
        last_seen_label: 'Reported via SMS / Missed Call',
        device_id: 'twilio-webhook-sim',
      })
      .select()
      .single();

    if (error) throw error;

    await admin.from('case_updates').insert({
      missing_report_id: data.id,
      helpdesk_id,
      event_type: 'sms_webhook_intake',
      summary: isMissedCall ? 'Missed-call alert logged (simulated Twilio)' : 'SMS missing report logged (simulated Twilio)',
    });

    return new Response(JSON.stringify({ ok: true, case_code: caseCode, simulated: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
