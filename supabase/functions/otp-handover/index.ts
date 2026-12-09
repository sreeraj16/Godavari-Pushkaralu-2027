import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function hashCode(code: string, pepper: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${pepper}`));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const pepper = Deno.env.get('OTP_PEPPER') ?? 'dev-pepper';

    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: staff } = await admin.from('volunteers').select('role, full_name').eq('user_id', user.id).single();
    if (!staff || !['helpdesk', 'police', 'admin'].includes(staff.role)) {
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        actor_role: staff?.role ?? 'pilgrim',
        action: 'otp_handover_denied',
        target_table: 'otp_challenges',
        denied: true,
        reason: 'Insufficient role for OTP handover',
      });
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: corsHeaders });
    }

    const body = await req.json();
    if (body.action === 'create') {
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const code_hash = await hashCode(otp, pepper);
      const { data, error } = await admin
        .from('otp_challenges')
        .insert({
          pilgrim_id: body.pilgrim_id,
          family_id: body.family_id,
          missing_report_id: body.missing_report_id,
          purpose: body.purpose ?? 'handover',
          code_hash,
          created_by: user.id,
        })
        .select('id, expires_at')
        .single();
      if (error) throw error;

      // Simulated SMS delivery to guardian without returning phone to staff
      await admin.from('notifications').insert({
        event_id: body.event_id,
        recipient_family_id: body.family_id,
        channel: 'sms_sim',
        title: 'SANGAM Verification OTP',
        body: `Your SANGAM reunification verification code is ${otp}. Share only at the Help Desk.`,
        is_simulated: true,
      });

      return new Response(JSON.stringify({ challenge_id: data.id, expires_at: data.expires_at, simulated_sms_sent: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.action === 'verify') {
      const { data: ch } = await admin.from('otp_challenges').select('*').eq('id', body.challenge_id).single();
      if (!ch || ch.verified_at || new Date(ch.expires_at) < new Date()) {
        return new Response(JSON.stringify({ error: 'OTP expired or invalid' }), { status: 400, headers: corsHeaders });
      }
      const expected = await hashCode(String(body.code), pepper);
      if (expected !== ch.code_hash) {
        await admin.from('otp_challenges').update({ attempts: ch.attempts + 1 }).eq('id', ch.id);
        return new Response(JSON.stringify({ error: 'Incorrect OTP code' }), { status: 400, headers: corsHeaders });
      }

      await admin.from('otp_challenges').update({ verified_at: new Date().toISOString() }).eq('id', ch.id);
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        actor_role: staff.role,
        actor_name: staff.full_name,
        action: 'otp_verified',
        target_table: 'otp_challenges',
        target_id: ch.id,
        pilgrim_id: ch.pilgrim_id,
        family_id: ch.family_id,
        sensitive_access: true,
      });

      return new Response(JSON.stringify({ verified: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unsupported action' }), { status: 400, headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
