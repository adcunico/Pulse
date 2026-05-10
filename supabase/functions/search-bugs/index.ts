import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { query } = await req.json() as { query: string };
  if (!query?.trim()) {
    return new Response(JSON.stringify({ results: [] }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: bugs } = await supabase
    .from("bugs")
    .select("id, title, description, module, severity, status, source, last_seen_at, analysis_root_cause, error_stack")
    .eq("owner_id", user.id)
    .is("discarded_at", null)
    .order("last_seen_at", { ascending: false });

  if (!bugs || bugs.length === 0) {
    return new Response(JSON.stringify({ results: [] }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const compact = bugs.map((b: any) => ({
    id: b.id,
    title: b.title,
    description: b.description?.slice(0, 150) ?? null,
    module: b.module ?? null,
    severity: b.severity,
    status: b.status,
    source: b.source,
    last_seen_at: b.last_seen_at,
    root_cause: b.analysis_root_cause?.slice(0, 100) ?? null,
    stack_hint: b.error_stack?.split("\n").slice(0, 2).join(" | ") ?? null,
  }));

  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) throw new Error("ANTHROPIC_API_KEY not configured");

  const aiRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 256,
      temperature: 0,
      system: `You are a bug search engine. Given a natural-language query and a list of bugs, return the IDs of the most relevant bugs ranked by relevance.

Return ONLY valid JSON: { "results": ["id1", "id2", ...] }

Rules:
- Return at most 5 results. Return [] if nothing matches.
- Match liberally: "auth bug" → authentication, login, JWT, token, session issues
- "last week" / "recent" → look at last_seen_at dates
- "mobile" → match mobile in URLs, modules, or descriptions
- Match across any field: title, description, module, root_cause, stack_hint`,
      messages: [{
        role: "user",
        content: `Query: "${query.trim()}"\n\nBugs:\n${JSON.stringify(compact, null, 2)}`,
      }],
    }),
  });

  if (!aiRes.ok) {
    const err = await aiRes.text();
    return new Response(JSON.stringify({ error: `Anthropic error: ${err.slice(0, 200)}` }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const aiData = await aiRes.json();
  const rawText = aiData.content[0].text.trim();
  const jsonText = rawText.startsWith("```")
    ? rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : rawText;
  const parsed = JSON.parse(jsonText);

  return new Response(
    JSON.stringify({ results: parsed.results ?? [] }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
