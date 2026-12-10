import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
    const embeddingModel = Deno.env.get('EMBEDDING_MODEL') || 'text-embedding-004';
    const admin = createClient(supabaseUrl, serviceKey);

    const { document_id } = await req.json();
    let query = admin.from('knowledge_documents').select('id, topic, title_i18n, body_i18n');
    if (document_id) query = query.eq('id', document_id);
    const { data: docs, error } = await query;
    if (error) throw error;

    let embedded = 0;
    for (const d of docs || []) {
      const text = [
        d.topic,
        ...Object.values((d.title_i18n as Record<string, string>) || {}),
        ...Object.values((d.body_i18n as Record<string, string>) || {}),
      ].join('\n');

      if (!geminiKey) continue;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${embeddingModel}:embedContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${embeddingModel}`,
            content: { parts: [{ text }] },
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const values = json?.embedding?.values;
        if (Array.isArray(values)) {
          await admin.from('knowledge_documents').update({ embedding: values }).eq('id', d.id);
          embedded++;
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, embedded, total: (docs || []).length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
