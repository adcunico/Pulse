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

  const body = await req.json().catch(() => ({}));
  const durationDays: number = body.duration_days ?? 7;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const now = new Date();
  const d14 = new Date(now.getTime() - 14 * 86400000).toISOString();
  const d7  = new Date(now.getTime() -  7 * 86400000).toISOString();

  const [
    { data: bugs },
    { data: commits },
    { data: health },
    { data: budget },
    { count: errors7d },
  ] = await Promise.all([
    supabase
      .from("bugs")
      .select("id, title, description, severity, status, module, error_count, last_seen_at, analysis_status, analysis_confidence, analysis_root_cause, is_regression")
      .eq("owner_id", user.id)
      .in("status", ["open", "in_progress"])
      .is("discarded_at", null)
      .order("last_seen_at", { ascending: false }),
    supabase
      .from("commits")
      .select("sha, message, type, module, committed_at")
      .eq("owner_id", user.id)
      .gte("committed_at", d14)
      .order("committed_at", { ascending: false }),
    supabase
      .from("health_scores")
      .select("score, error_rate_score, resolution_score, recurring_score, commit_quality_score")
      .eq("owner_id", user.id)
      .order("calculated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("detection_config")
      .select("daily_error_budget, weekly_error_budget")
      .eq("owner_id", user.id)
      .maybeSingle(),
    supabase
      .from("error_events")
      .select("*", { count: "exact", head: true })
      .eq("owner_id", user.id)
      .gte("captured_at", d7),
  ]);

  const commitsPerWeek = ((commits?.length ?? 0) / 2).toFixed(1);

  const bugSummary = (bugs ?? []).map((b: any) => ({
    id: b.id,
    title: b.title,
    severity: b.severity,
    status: b.status,
    module: b.module ?? null,
    occurrences: b.error_count,
    days_open: Math.floor((now.getTime() - new Date(b.last_seen_at).getTime()) / 86400000),
    analysis: b.analysis_status === "complete"
      ? `root cause known (${b.analysis_confidence} confidence): ${b.analysis_root_cause?.slice(0, 100)}`
      : b.analysis_status === "analysing" ? "analysis in progress" : "no analysis",
    is_regression: b.is_regression,
  }));

  const sprintStart = now.toISOString().split("T")[0];
  const sprintEnd = new Date(now.getTime() + durationDays * 86400000).toISOString().split("T")[0];

  const systemPrompt = `You are a senior engineering manager planning a sprint for a solo developer.
Propose a realistic, balanced sprint plan based on their actual data.

Guidelines:
- Solo devs can realistically do 4-5 hours of focused engineering per day. For a ${durationDays}-day sprint that's ${durationDays * 4}–${durationDays * 5}h total.
- Always include buffer time (≥15% of total) for unexpected issues and new errors.
- Bugs with known root cause (analysis complete) are cheaper to fix — use that in estimates.
- Regressions are highest priority — they broke something that was working.
- Critical bugs that are actively occurring (high error_count, recent last_seen_at) come before old low-frequency bugs.
- If commit_quality_score is low, suggest at most 1 new feature — focus on stability first.
- Be specific about time estimates. Reference the actual bug titles and analysis data.

Return ONLY valid JSON:
{
  "sprint_name": "<e.g. 'Sprint · May 10–17'>",
  "summary": "<2-3 sentences: the overall theme of this sprint and why>",
  "velocity_assessment": "<1 sentence on commit velocity and what it implies for sprint capacity>",
  "total_estimated_hours": <number>,
  "buffer_hours": <number>,
  "items": [
    {
      "type": "bug_fix" | "feature" | "buffer" | "debt",
      "title": "<specific, actionable title>",
      "description": "<1-2 sentences: what to do and why>",
      "estimated_hours": <number>,
      "priority": <1-based rank>,
      "bug_id": "<uuid from bug list, or null if not linked to a specific bug>",
      "rationale": "<1 sentence: why this item is in the sprint>"
    }
  ]
}

Order items by priority. Buffer should be the last item. Max 6 items total.`;

  const userMessage = `Sprint: ${sprintStart} → ${sprintEnd} (${durationDays} days)

OPEN BUGS (${bugSummary.length} total):
${JSON.stringify(bugSummary, null, 2)}

RECENT ACTIVITY (last 14 days):
- Commits: ${commits?.length ?? 0} (≈${commitsPerWeek}/week velocity)
- Errors last 7 days: ${errors7d ?? 0}
- Daily error budget: ${budget?.daily_error_budget ?? 10}/day

HEALTH SCORE:
${health ? `Overall: ${health.score}/100
- Error rate: ${health.error_rate_score}/25
- Resolution speed: ${health.resolution_score}/25
- Recurring bugs: ${health.recurring_score}/25
- Commit quality: ${health.commit_quality_score}/25` : "No health score calculated yet"}`;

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
      model: "claude-sonnet-4-6",
      max_tokens: 2048,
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
  const plan = JSON.parse(jsonText);

  return new Response(
    JSON.stringify({
      plan,
      meta: { start_date: sprintStart, end_date: sprintEnd, duration_days: durationDays },
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
