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

function getTwilioVoiceLang(lang: string): string {
  if (lang === 'te') return 'te-IN';
  if (lang === 'hi') return 'hi-IN';
  if (lang === 'ta') return 'ta-IN';
  return 'en-IN';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const contentType = req.headers.get('content-type') || '';

    let from = 'voice-caller';
    let digits = '';
    let speech = '';
    let language: string | undefined;
    let isTwilio = false;

    if (contentType.includes('application/x-www-form-urlencoded')) {
      isTwilio = true;
      const form = await req.formData();
      from = String(form.get('From') || 'voice-caller');
      digits = String(form.get('Digits') || '');
      speech = String(form.get('SpeechResult') || '');
    } else {
      const json = await req.json();
      from = json.From || json.from || 'voice-sim';
      digits = String(json.Digits || json.digits || '');
      speech = String(json.SpeechResult || json.speech || '');
      language = json.language;
    }

    // Initial greeting if no digits and no speech
    if (!digits && !speech) {
      const greeting = 'Namaste. Welcome to SANGAM Godavari Pushkaralu helpline. Ask your question after the beep, or press 0 to speak to a human volunteer.';
      if (isTwilio) {
        const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather input="speech dtmf" numDigits="1" language="en-IN" speechTimeout="auto">
    <Say language="en-IN">${escapeXml(greeting)}</Say>
  </Gather>
  <Redirect/>
</Response>`;
        return new Response(twiml, { headers: { ...corsHeaders, 'Content-Type': 'text/xml' } });
      }
      return new Response(
        JSON.stringify({ ok: true, greeting, simulated: !Deno.env.get('TWILIO_ACCOUNT_SID') }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const queryText = digits === '0' ? 'Press 0 talk to a human volunteer' : speech || `DTMF ${digits}`;
    const qRes = await fetch(`${supabaseUrl}/functions/v1/assistant-query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({
        query: queryText,
        channel: isTwilio ? 'voice' : 'simulator',
        modality: 'voice',
        language,
        user_ref: from,
        consent_given: true,
      }),
    });
    const data = await qRes.json();
    const spoken = data?.voice_summary || data?.message?.content_redacted || 'A volunteer will call you back shortly.';
    const voiceLang = getTwilioVoiceLang(data?.detected_language || language || 'en');

    if (isTwilio) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say language="${voiceLang}">${escapeXml(spoken)}</Say>
  <Gather input="speech dtmf" numDigits="1" language="${voiceLang}" speechTimeout="auto">
    <Say language="en-IN">Ask another question, or press 0 for a human volunteer.</Say>
  </Gather>
</Response>`;
      return new Response(twiml, { headers: { ...corsHeaders, 'Content-Type': 'text/xml' } });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        simulated: !Deno.env.get('TWILIO_ACCOUNT_SID'),
        spoken_reply: spoken,
        twiml_lang: voiceLang,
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
