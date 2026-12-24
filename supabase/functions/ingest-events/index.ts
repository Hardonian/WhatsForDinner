import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  const authorization = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401, headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  const { data: { user }, error: authError } = await supabase.auth.getUser(match[1]);
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Invalid session" }), {
      status: 401, headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }

  const MAX_BODY_BYTES = 65_536;
  const rawBody = await req.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify({ error: "Payload too large" }),
      { status: 413, headers: { ...corsHeaders, "content-type": "application/json" } }
    );
  }
  let payload: Record<string, unknown> = {};
  try {
    const parsed = rawBody ? JSON.parse(rawBody) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON payload" }),
      { status: 400, headers: { ...corsHeaders, "content-type": "application/json" } }
    );
  }
  const { user_id: requestedUserId, session_id, app = "web", type, path, meta } = payload;

  if (requestedUserId && requestedUserId !== user.id) {
    return new Response(JSON.stringify({ error: "User ID does not match session" }), {
      status: 403, headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  if (typeof type !== "string" || !type.trim() || type.length > 128) {
    return new Response(
      JSON.stringify({ error: "Missing or invalid required field: type" }),
      { status: 400, headers: { ...corsHeaders, "content-type": "application/json" } }
    );
  }

  const { error } = await supabase
    .from("events")
    .insert({ user_id: user.id, session_id, app, type, path, meta });

  if (error) {
    return new Response(
      JSON.stringify({ error: "Failed to record event" }),
      { status: 500, headers: { ...corsHeaders, "content-type": "application/json" } }
    );
  }

  return new Response(
    JSON.stringify({ ok: true }),
    { headers: { ...corsHeaders, "content-type": "application/json" } }
  );
});
