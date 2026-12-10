import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_ATTEMPTS = 4;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const nowIso = new Date().toISOString();
    const { data: pending, error } = await admin
      .from('event_outbox')
      .select('*')
      .eq('status', 'pending')
      .lte('next_retry_at', nowIso)
      .limit(50);

    if (error) throw error;

    let delivered = 0;
    let retried = 0;
    let deadLettered = 0;

    for (const item of pending || []) {
      const nextAttempts = Number(item.attempts || 0) + 1;
      try {
        // Dispatch to internal alert_deliveries or external webhook if needed
        if (item.event_type === 'alert.created' && item.payload?.payload?.alert_id) {
          await admin
            .from('alert_deliveries')
            .update({ status: 'delivered', attempts: nextAttempts })
            .eq('alert_id', item.payload.payload.alert_id)
            .eq('status', 'pending');
        }
        await admin
          .from('event_outbox')
          .update({ status: 'delivered', attempts: nextAttempts })
          .eq('id', item.id);
        delivered++;
      } catch (err) {
        if (nextAttempts >= MAX_ATTEMPTS) {
          await admin.from('event_dead_letter').insert({
            outbox_id: item.id,
            event_type: item.event_type,
            payload: item.payload,
            idempotency_key: item.idempotency_key,
            error_message: String(err),
            attempts: nextAttempts,
          });
          await admin
            .from('event_outbox')
            .update({ status: 'dead_letter', attempts: nextAttempts, last_error: String(err) })
            .eq('id', item.id);
          deadLettered++;
        } else {
          const expMs = Math.min(60_000, 1000 * 2 ** nextAttempts);
          const jitterMs = Math.round(expMs * 0.25 * Math.random());
          const nextRetry = new Date(Date.now() + expMs + jitterMs).toISOString();
          await admin
            .from('event_outbox')
            .update({ attempts: nextAttempts, next_retry_at: nextRetry, last_error: String(err) })
            .eq('id', item.id);
          retried++;
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, delivered, retried, deadLettered }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
