import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import * as ed from 'https://esm.sh/@noble/ed25519@2.2.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function randomOpaqueToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateShortCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const pick = (i: number) => chars[bytes[i] % chars.length];
  return `${pick(0)}${pick(1)}${pick(2)}-${pick(3)}${pick(4)}${pick(5)}`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const privateKeyHex = Deno.env.get('SANGAM_SIGNING_PRIVATE_KEY')!;

    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });
    }

    const { pilgrim_id, family_id, event_id, nfc_uid } = await req.json();
    if (!pilgrim_id || !event_id) {
      return new Response(JSON.stringify({ error: 'pilgrim_id and event_id are required' }), { status: 400, headers: corsHeaders });
    }

    const token = randomOpaqueToken();
    const shortCode = generateShortCode();
    const message = new TextEncoder().encode(`${token}|${event_id}`);
    const sigBytes = await ed.signAsync(message, privateKeyHex);
    const signature = Array.from(sigBytes, (b) => b.toString(16).padStart(2, '0')).join('');

    const admin = createClient(supabaseUrl, serviceKey);
    const { data, error } = await admin
      .from('wristbands')
      .insert({
        event_id,
        pilgrim_id,
        family_id: family_id ?? null,
        token,
        signature,
        short_code: shortCode,
        nfc_uid: nfc_uid ?? null,
        issued_by: user.id,
      })
      .select()
      .single();

    if (error) throw error;

    await admin.from('audit_logs').insert({
      actor_id: user.id,
      action: 'wristband_issued',
      target_table: 'wristbands',
      target_id: data.id,
      pilgrim_id,
      family_id: family_id ?? null,
      sensitive_access: false,
    });

    return new Response(JSON.stringify({ wristband: data }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
