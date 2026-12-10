import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const contentType = req.headers.get('content-type') || '';

    let from = '';
    let text = '';
    let modality: 'text' | 'voice' = 'text';
    let format: 'twilio' | 'meta' | 'json' = 'json';
    let language: string | undefined;

    if (contentType.includes('application/x-www-form-urlencoded')) {
      format = 'twilio';
      const form = await req.formData();
      from = String(form.get('From') || 'whatsapp:unknown');
      text = String(form.get('Body') || '');
      const numMedia = Number(form.get('NumMedia') || '0');
      const mediaType = String(form.get('MediaContentType0') || '');
      if (numMedia > 0 && mediaType.startsWith('audio/')) {
        modality = 'voice';
        if (!text) text = String(form.get('Transcript') || 'Voice note received');
      }
    } else {
      const json = await req.json();
      if (json.entry?.[0]?.changes?.[0]?.value?.messages?.[0]) {
        format = 'meta';
        const msg = json.entry[0].changes[0].value.messages[0];
        from = msg.from || 'meta-user';
        modality = msg.type === 'audio' ? 'voice' : 'text';
        text = msg.text?.body || msg.audio?.transcript || 'Voice note received';
      } else {
        from = json.From || json.from || 'whatsapp-sim';
        text = json.Body || json.text || '';
        modality = json.modality === 'voice' ? 'voice' : 'text';
        language = json.language;
      }
    }

    const qRes = await fetch(`${supabaseUrl}/functions/v1/assistant-query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({
        query: text,
        channel: format === 'json' ? 'simulator' : 'whatsapp',
        modality,
        language,
        user_ref: from,
        consent_given: true,
      }),
    });
    const data = await qRes.json();
    const replyText = data?.message?.content_redacted || 'A volunteer will help you shortly.';

    if (format === 'twilio') {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(replyText)}</Message></Response>`;
      return new Response(twiml, { headers: { ...corsHeaders, 'Content-Type': 'text/xml' } });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        provider: format,
        simulated: !Deno.env.get('TWILIO_ACCOUNT_SID'),
        reply: replyText,
        assistant: data,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
