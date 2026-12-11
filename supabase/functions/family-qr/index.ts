import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import * as ed from 'https://esm.sh/@noble/ed25519@2.2.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const verifyBucket = new Map<string, number[]>();

function checkRateLimit(actorId: string, maxPerMin = 20): boolean {
  const now = Date.now();
  const list = (verifyBucket.get(actorId) || []).filter((ts) => now - ts < 60_000);
  list.push(now);
  verifyBucket.set(actorId, list);
  return list.length <= maxPerMin;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const privateKeyHex = Deno.env.get('SANGAM_SIGNING_PRIVATE_KEY')!;

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });

    if (!checkRateLimit(user.id)) {
      return new Response(JSON.stringify({ error: 'Verification rate limit exceeded', rate_limited: true }), {
        status: 429,
        headers: corsHeaders,
      });
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: staffProfile } = await admin.from('volunteers').select('role, full_name').eq('user_id', user.id).maybeSingle();
    const role = staffProfile?.role || 'pilgrim';
    const body = await req.json();

    if (body.action === 'verify') {
      if (role === 'pilgrim') {
        await admin.from('audit_logs').insert({
          actor_id: user.id,
          actor_role: role,
          action: 'family_qr_verify_denied',
          target_table: 'family_qr_tokens',
          denied: true,
          reason: 'Unauthorized non-staff scan attempt',
        });
        return new Response(JSON.stringify({ error: 'Authorized staff required' }), { status: 403, headers: corsHeaders });
      }

      const code = body.short_code ? String(body.short_code).toUpperCase().trim() : null;
      const { data: fqr } = await admin
        .from('family_qr_tokens')
        .select('*')
        .or(body.token ? `token.eq.${body.token},short_code.eq.${code}` : `short_code.eq.${code}`)
        .maybeSingle();

      const { data: wb } = !fqr
        ? await admin
            .from('wristbands')
            .select('*')
            .or(body.token ? `token.eq.${body.token},short_code.eq.${code}` : `short_code.eq.${code}`)
            .maybeSingle()
        : { data: null };

      const rec = fqr || wb;
      const nowMs = Date.now();
      const result = !rec
        ? 'invalid'
        : rec.status === 'revoked' || rec.revoked_at
        ? 'revoked'
        : rec.status === 'expired' || (rec.expires_at && new Date(rec.expires_at).getTime() <= nowMs)
        ? 'expired'
        : 'valid';

      await admin.from('qr_scan_history').insert({
        token_id: rec?.id || code || body.token || 'unknown',
        token_kind: fqr ? 'family' : 'member',
        family_id: rec?.family_id || null,
        pilgrim_id: wb?.pilgrim_id || null,
        scanned_by: user.id,
        scanner_name: staffProfile?.full_name || 'Staff',
        scanner_role: role,
        device_id: body.device_id || 'edge',
        scan_lat: body.scan_lat ?? null,
        scan_lng: body.scan_lng ?? null,
        location_label: body.location_label || 'Help Point',
        result,
      });

      if (result !== 'valid') {
        return new Response(JSON.stringify({ error: `Token ${result}`, result }), {
          status: result === 'invalid' ? 404 : 403,
          headers: corsHeaders,
        });
      }

      const { data: fam } = await admin.from('families').select('*').eq('id', rec.family_id).single();
      const { data: members } = await admin.from('pilgrims').select('id,full_name,age,age_group,preferred_language,special_assistance,medical_flags').eq('family_id', rec.family_id);
      const isSenior = ['helpdesk', 'police', 'admin', 'event_admin', 'control_room'].includes(role);

      return new Response(
        JSON.stringify({
          result: 'valid',
          token_kind: fqr ? 'family' : 'member',
          family: {
            id: fam.id,
            family_code: fam.family_code,
            leader_name: role === 'volunteer' ? `${fam.leader_name.split(' ')[0]} (Guardian)` : fam.leader_name,
            guardian_phone: isSenior ? fam.guardian_phone : undefined,
            safe_meeting_point: fam.safe_meeting_point,
            preferred_language: fam.preferred_language,
          },
          members: (members || []).map((m) => ({
            ...m,
            full_name: role === 'volunteer' ? m.full_name.split(' ')[0] : m.full_name,
            medical_flags: isSenior ? m.medical_flags : undefined,
          })),
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'recover') {
      const { family_id, event_id, reason } = body;
      await admin.from('family_qr_tokens').update({ status: 'revoked', revoked_at: new Date().toISOString(), revoked_reason: reason || 'Lost QR recovery', revoked_by: user.id }).eq('family_id', family_id).eq('status', 'active');
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const token = `ftok_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
      const sigBytes = await ed.signAsync(new TextEncoder().encode(`${token}|${event_id}`), privateKeyHex);
      const signature = Array.from(sigBytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const short_code = `F${token.slice(5, 7).toUpperCase()}-${token.slice(7, 10).toUpperCase()}`;
      const { data: created } = await admin.from('family_qr_tokens').insert({ event_id, family_id, token, signature, short_code, issued_by: user.id }).select().single();
      await admin.from('audit_logs').insert({ actor_id: user.id, actor_role: role, action: 'qr_token_recovered_and_revoked', target_table: 'family_qr_tokens', family_id, sensitive_access: true });
      return new Response(JSON.stringify({ family_qr: created }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400, headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), { status: 500, headers: corsHeaders });
  }
});
