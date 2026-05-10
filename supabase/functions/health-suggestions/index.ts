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

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: score } = await supabase
    .from("health_scores")
    .select("*")
    .eq("owner_id", user.id)
    .order("calculated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!score) {
    return new Response(JSON.stringify({ error: "No health score found — calculate one first." }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) throw new Error("ANTHROPIC_API_KEY not configured");

  const systemPrompt = `You are a senior engineering coach reviewing a solo developer's codebase health metrics.
Your job: produce 2-3 specific, actionable improvement suggestions that target the weakest areas.

Rules:
- Reference the actual numbers (e.g. "your error rate rose from 0 to 3 this week")
- Each suggestion must name a concrete action, tool, or workflow change — no generic advice
- Skip any area that scored 20 or above out of 25 — it's already healthy
- Prioritise the lowest scores

Return ONLY valid JSON matching this schema exactly:
{
  "suggestions": [
    {
      "title": "<action title — max 60 chars, imperative mood e.g. 'Add a pre-push lint step'>",
      "description": "<2 sentences: what to do and why, citing the actual metric numbers>",
      "severity": "high" | "medium" | "low",
      "metric": "error_rate" | "resolution_speed" | "recurring_bugs" | "commit_quality"
    }
  ]
}`;

  const userMessage = `Health score: ${score.score}/100

Sub-scores (each out of 25):
- Error rate:         ${score.error_rate_score}/25  — ${score.error_count_7d} errors this week vs ${score.error_count_prev_7d} the week before
- Resolution speed:   ${score.resolution_score}/25  — avg ${score.avg_resolution_hours}h to resolve a bug
- Recurring bugs:     ${score.recurring_score}/25  — ${score.recurring_count} bugs regressed after being marked resolved
- Commit quality:     ${score.commit_quality_score}/25 — ${score.bugs_resolved_7d} bugs resolved in the last 30 days

Only generate suggestions for scores below 20/25.`;

  const aiRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      temperature: 1,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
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
    JSON.stringify({ suggestions: parsed.suggestions ?? [] }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
