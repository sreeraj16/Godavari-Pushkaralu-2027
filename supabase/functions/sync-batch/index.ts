import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const { device_id, helpdesk_id, items } = await req.json();
    const results: Array<{ idempotency_key: string; status: string; conflict?: boolean }> = [];

    for (const item of items ?? []) {
      const { data: existing } = await admin
        .from('sync_queue')
        .select('id')
        .eq('idempotency_key', item.idempotency_key)
        .maybeSingle();

      if (existing) {
        results.push({ idempotency_key: item.idempotency_key, status: 'duplicate_skipped' });
        continue;
      }

      let conflictDetected = false;
      if (item.entity_type === 'missing_reports' || item.entity_type === 'found_reports') {
        const { data: current } = await admin
          .from(item.entity_type)
          .select('id, version, status')
          .eq('id', item.entity_id)
          .maybeSingle();

        if (current && item.expected_version && current.version !== item.expected_version) {
          conflictDetected = true;
          await admin
            .from(item.entity_type)
            .update({
              conflict_flag: true,
              conflict_payload: {
                incoming_payload: item.payload,
                incoming_device: device_id,
                incoming_timestamp: item.client_timestamp,
                existing_status: current.status,
              },
            })
            .eq('id', item.entity_id);
        } else if (!current && item.operation === 'upsert') {
          await admin.from(item.entity_type).insert(item.payload);
        } else if (current) {
          await admin
            .from(item.entity_type)
            .update({ ...item.payload, version: current.version + 1 })
            .eq('id', item.entity_id);
        }
      }

      await admin.from('sync_queue').insert({
        idempotency_key: item.idempotency_key,
        device_id,
        helpdesk_id,
        entity_type: item.entity_type,
        entity_id: item.entity_id,
        operation: item.operation,
        payload: item.payload,
        client_timestamp: item.client_timestamp,
        conflict_detected: conflictDetected,
      });

      results.push({
        idempotency_key: item.idempotency_key,
        status: conflictDetected ? 'conflict_flagged' : 'applied',
        conflict: conflictDetected,
      });
    }

    await admin
      .from('devices')
      .upsert({
        device_id,
        device_name: device_id,
        helpdesk_id,
        is_online: true,
        pending_queue_count: 0,
        last_sync_at: new Date().toISOString(),
      }, { onConflict: 'device_id' });

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
