import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-edge-device-key',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (Deno.env.get('INTEL_ENABLED') === 'false') {
    return new Response(JSON.stringify({ error: 'Intel module disabled' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  try {
    const expectedKey = Deno.env.get('EDGE_DEVICE_KEY') || '';
    const providedKey = req.headers.get('x-edge-device-key') || '';
    if (expectedKey && providedKey !== expectedKey) {
      return new Response(JSON.stringify({ error: 'Invalid EDGE_DEVICE_KEY' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const events = Array.isArray(body.events) ? body.events : [body];
    const results = [];

    for (const ev of events) {
      if (ev.schema_version !== 1 || !ev.event_id || !ev.event_type || !ev.correlation_id) {
        results.push({ event_id: ev?.event_id, status: 'rejected', error: 'Invalid SharedEventContract v1' });
        continue;
      }

      // Transactional outbox idempotency
      const { error: obxErr } = await admin.from('event_outbox').insert({
        event_type: ev.event_type,
        payload: ev,
        idempotency_key: ev.event_id,
        status: 'pending',
      });
      if (obxErr && obxErr.code === '23505') {
        results.push({ event_id: ev.event_id, status: 'duplicate_skipped' });
        continue;
      }

      if (ev.event_type === 'crowd.detected' && ev.zone_id) {
        await admin.from('crowd_events').insert({
          zone_id: ev.zone_id,
          ts: ev.timestamp,
          people_count: Number(ev.payload?.people_count ?? 0),
          density_value: Number(ev.payload?.density_value ?? 0),
          density_unit: ev.payload?.density_unit === 'per_sqm' ? 'per_sqm' : 'relative',
          risk_level: ev.payload?.risk_level || 'low',
          flow_direction: ev.payload?.flow_direction || 'stationary',
          flow_magnitude: Number(ev.payload?.flow_magnitude ?? 0),
          model_ref: ev.payload?.model_ref || 'yolov8n-edge',
          source: ev.source === 'video_file' ? 'video_file' : 'live',
          correlation_id: ev.correlation_id,
        });
      } else if (ev.event_type === 'traffic.detected' && ev.payload?.road_id) {
        await admin.from('traffic_events').insert({
          road_id: ev.payload.road_id,
          ts: ev.timestamp,
          vehicle_count: Number(ev.payload?.vehicle_count ?? 0),
          avg_speed_est: ev.payload?.avg_speed_est ?? null,
          speed_unit: ev.payload?.speed_unit || 'relative_flow_uncalibrated',
          congestion_level: ev.payload?.congestion_level || 'low',
          source: ev.source === 'video_file' ? 'video_file' : 'live',
        });
      } else if (ev.event_type === 'benchmark.measured') {
        await admin.from('benchmark_runs').insert(ev.payload);
      }

      results.push({ event_id: ev.event_id, status: 'ingested' });
    }

    return new Response(JSON.stringify({ ok: true, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
