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
    const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: 'Invalid session' }), { status: 401, headers: corsHeaders });

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: staff } = await admin.from('volunteers').select('role, full_name').eq('user_id', user.id).single();
    if (!staff) {
      return new Response(JSON.stringify({ error: 'Staff access only' }), { status: 403, headers: corsHeaders });
    }

    const { family_id, pilgrim_id, event_id, channel, message } = await req.json();
    const { data: family } = await admin.from('families').select('id, guardian_phone').eq('id', family_id).single();
    if (!family) return new Response(JSON.stringify({ error: 'Family not found' }), { status: 404, headers: corsHeaders });

    // Mask phone number: staff NEVER receives the full guardian number
    const maskedPhone = family.guardian_phone.replace(/(\+?\d{2,3})\d+(\d{2})$/, '$1******$2');

    await admin.from('notifications').insert({
      event_id,
      recipient_family_id: family_id,
      channel: channel === 'call' ? 'masked_call_sim' : 'sms_sim',
      title: 'Help Desk Contact (Masked Bridge)',
      body: message,
      is_simulated: true,
    });

    await admin.from('audit_logs').insert({
      actor_id: user.id,
      actor_role: staff.role,
      actor_name: staff.full_name,
      action: 'masked_guardian_contact',
      target_table: 'families',
      target_id: family_id,
      pilgrim_id: pilgrim_id ?? null,
      family_id,
      sensitive_access: true,
      metadata: { channel, maskedPhone },
    });

    return new Response(JSON.stringify({ ok: true, maskedPhone, simulated: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
