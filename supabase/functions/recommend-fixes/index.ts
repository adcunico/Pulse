import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: bugs, error: bugsError } = await supabase
    .from("bugs")
    .select(
      "id, title, description, severity, status, module, source, error_count, first_seen_at, last_seen_at, analysis_status, analysis_root_cause, analysis_confidence, error_stack",
    )
    .eq("owner_id", user.id)
    .in("status", ["open", "in_progress"])
    .order("last_seen_at", { ascending: false });

  if (bugsError) {
    return new Response(JSON.stringify({ error: bugsError.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!bugs || bugs.length === 0) {
    return new Response(
      JSON.stringify({ recommendations: [], summary: "No open bugs. Great work!" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  const now = new Date();

  const bugList = bugs.map((b: any) => {
    const hoursSinceSeen = Math.floor(
      (now.getTime() - new Date(b.last_seen_at).getTime()) / 3600000,
    );
    const daysSinceFirst = Math.floor(
      (now.getTime() - new Date(b.first_seen_at).getTime()) / 86400000,
    );
    return {
      id: b.id,
      title: b.title,
      description: b.description?.slice(0, 200) ?? null,
      severity: b.severity,
      status: b.status,
      module: b.module ?? null,
      source: b.source,
      occurrences: b.error_count,
      last_seen_hours_ago: hoursSinceSeen,
      first_seen_days_ago: daysSinceFirst,
      has_analysis: b.analysis_status === "complete",
      root_cause_summary: b.analysis_root_cause?.slice(0, 150) ?? null,
      analysis_confidence: b.analysis_confidence ?? null,
      stack_hint: b.error_stack?.split("\n").slice(0, 3).join(" | ") ?? null,
    };
  });

  const systemPrompt = `You are a senior engineering manager helping a solo developer prioritize their bug backlog.
Your job: pick the top 3 bugs to fix today, in order, and explain why concisely.

Consider these factors (in rough order of importance):
1. Severity (critical > high > medium > low)
2. Recency and frequency (many occurrences recently = actively hurting users)
3. Fix complexity (if root cause is already known, it's cheaper to fix)
4. Module/area (auth, payments, core data = higher priority than cosmetic)
5. Age (old bugs that haven't been touched may be less urgent than fresh ones)

You MUST return valid JSON matching this schema exactly:
{
  "recommendations": [
    {
      "bug_id": "<uuid from the list>",
      "priority": 1,
      "reasoning": "<2-3 sentences: why this bug, why now, what impact>",
      "estimated_complexity": "low" | "medium" | "high",
      "estimated_time": "<human string like '~30min', '~2h', '~half day'>",
      "impact": "<one sentence: who is affected and how>"
    }
  ],
  "summary": "<1-2 sentences: the big picture of the backlog health and what to focus on today>"
}

Return at most 3 recommendations. If there are fewer than 3 open bugs, return fewer.
Be direct and specific — avoid generic advice. Reference the actual bug titles and data.`;

  const userMessage = `Here are all open bugs:\n\n${JSON.stringify(bugList, null, 2)}`;

  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) {
    return new Response(JSON.stringify({ error: "ANTHROPIC_API_KEY not configured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const aiRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-opus-4-7",
      max_tokens: 2048,
      temperature: 1,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
    }),
  });

  if (!aiRes.ok) {
    const err = await aiRes.text();
    return new Response(JSON.stringify({ error: `Anthropic error: ${err}` }), {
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

  const bugsById = Object.fromEntries(bugs.map((b: any) => [b.id, b]));
  const enriched = (parsed.recommendations ?? []).map((r: any) => ({
    ...r,
    bug: bugsById[r.bug_id] ?? null,
  }));

  return new Response(
    JSON.stringify({ recommendations: enriched, summary: parsed.summary ?? "" }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
