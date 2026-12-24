// Edge Function: webhook-ingest
// Generic POST intake for webhooks, writes to api_logs table

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { timingSafeEqual } from "node:crypto";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-webhook-source, x-webhook-id",
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  // The service role bypasses RLS, so the gateway's public client key alone
  // must never authorize an insertion. Fail closed until a secret is configured.
  const secret = Deno.env.get("WEBHOOK_INGEST_SECRET");
  if (!secret) {
    return new Response("Webhook ingestion is not configured", { status: 503, headers: corsHeaders });
  }
  const supplied = req.headers.get("x-webhook-secret") ?? "";
  const expectedBytes = new TextEncoder().encode(secret);
  const suppliedBytes = new TextEncoder().encode(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return new Response("Unauthorized", { status: 401, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: "Missing Supabase credentials" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Use service role for writes
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const MAX_WEBHOOK_BYTES = 262_144;
    const body = await req.text();
    if (new TextEncoder().encode(body).length > MAX_WEBHOOK_BYTES) {
      return new Response(
        JSON.stringify({ error: "Webhook payload too large" }),
        {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      payload = body;
    }

    const source = req.headers.get("x-webhook-source") || "unknown";
    const externalId = req.headers.get("x-webhook-id") || `webhook_${Date.now()}`;

    // Write to api_logs (or webhook_events if that table exists)
    const { data, error } = await supabase
      .from("api_logs")
      .insert({
        source,
        external_id: externalId,
        payload: typeof payload === "object" ? payload : { raw: payload },
        processed_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      // Try webhook_events table as fallback
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("webhook_events")
        .insert({
          source,
          external_id: externalId,
          payload: typeof payload === "object" ? payload : { raw: payload },
          processed_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (fallbackError) {
        return new Response(
          JSON.stringify({ error: "Failed to log webhook" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      return new Response(
        JSON.stringify({ ok: true, id: fallbackData.id }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({ ok: true, id: data.id }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: "Failed to log webhook" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
