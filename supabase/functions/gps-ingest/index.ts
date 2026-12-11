import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { latLngToCell } from 'https://esm.sh/h3-js@4.2.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const minAcc = Number(Deno.env.get('GPS_MIN_ACCURACY_METERS') || 65);
    const retentionHours = Number(Deno.env.get('LOCATION_RETENTION_HOURS') || 24);
    const h3Res = Number(Deno.env.get('H3_RESOLUTION') || 9);

    const body = await req.json();
    const list = Array.isArray(body.observations) ? body.observations : [body];
    const rows = [];
    for (const o of list) {
      if (!o.consent_verified || Number(o.accuracy_m ?? 999) > minAcc) continue;
      const lat = Number(o.lat);
      const lng = Number(o.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const ts = o.observed_at ? new Date(o.observed_at) : new Date();
      rows.push({
        event_id: o.event_id || body.event_id,
        session_hash: String(o.session_hash),
        lat,
        lng,
        accuracy_m: Number(o.accuracy_m),
        h3_index: latLngToCell(lat, lng, h3Res),
        consent_verified: true,
        observed_at: ts.toISOString(),
        expires_at: new Date(ts.getTime() + retentionHours * 3600_000).toISOString(),
        is_demo: Boolean(o.is_demo),
      });
    }
    if (rows.length > 0) {
      await admin.from('location_observations').insert(rows);
    }
    return new Response(JSON.stringify({ accepted: rows.length }), { status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), { status: 500, headers: corsHeaders });
  }
});
