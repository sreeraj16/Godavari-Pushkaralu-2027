import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { cellToBoundary, cellToLatLng } from 'https://esm.sh/h3-js@4.2.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const kThreshold = Number(Deno.env.get('CROWD_K_THRESHOLD') || 5);
    await admin.rpc('purge_expired_location_observations');

    const nowMs = Date.now();
    const winStart = new Date(nowMs - 5 * 60_000).toISOString();
    const winEnd = new Date(nowMs).toISOString();
    const { data: obs } = await admin
      .from('location_observations')
      .select('event_id, session_hash, h3_index, zone_id, observed_at, is_demo')
      .eq('consent_verified', true)
      .gte('observed_at', winStart);

    const buckets = new Map<string, { event_id: string; sessions: Set<string>; zone_id?: string; is_demo: boolean }>();
    for (const o of obs || []) {
      const b = buckets.get(o.h3_index) || { event_id: o.event_id, sessions: new Set(), zone_id: o.zone_id, is_demo: o.is_demo };
      b.sessions.add(o.session_hash);
      buckets.set(o.h3_index, b);
    }

    const upserts = [];
    for (const [h3Index, b] of buckets.entries()) {
      const count = b.sessions.size;
      const suppressed = count < kThreshold;
      const [centerLat, centerLng] = cellToLatLng(h3Index);
      const boundary = cellToBoundary(h3Index);
      upserts.push({
        event_id: b.event_id,
        h3_index: h3Index,
        center_lat: centerLat,
        center_lng: centerLng,
        boundary,
        zone_id: b.zone_id || null,
        window_start: winStart,
        window_end: winEnd,
        device_count: suppressed ? null : count,
        ema_density: suppressed ? null : count,
        suppressed,
        k_threshold: kThreshold,
        concentration_level: suppressed ? 'suppressed' : count >= 20 ? 'high' : count >= 10 ? 'moderate' : 'low',
        trend: 'steady',
        confidence: suppressed ? 'insufficient' : 'medium',
        is_demo: b.is_demo,
      });
    }
    if (upserts.length > 0) {
      await admin.from('crowd_cells').insert(upserts);
    }
    return new Response(JSON.stringify({ cells_aggregated: upserts.length }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), { status: 500, headers: corsHeaders });
  }
});
