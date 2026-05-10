import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Dual auth: service role (from deploy monitor) or user JWT (manual refresh)
  const authHeader = req.headers.get("Authorization") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const body = await req.json().catch(() => ({}));

  let owner_id: string;

  if (authHeader === `Bearer ${serviceKey}`) {
    owner_id = body.owner_id;
  } else {
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    owner_id = user.id;
  }

  const now = Date.now();
  const d7 = new Date(now - 7 * 86400000).toISOString();
  const d14 = new Date(now - 14 * 86400000).toISOString();
  const d30 = new Date(now - 30 * 86400000).toISOString();

  // ── 1. Error rate score (0–25) ────────────────────────────────────────
  const [{ count: cur7 }, { count: prev7 }] = await Promise.all([
    supabase.from("error_events").select("*", { count: "exact", head: true })
      .eq("owner_id", owner_id).gte("captured_at", d7),
    supabase.from("error_events").select("*", { count: "exact", head: true })
      .eq("owner_id", owner_id).gte("captured_at", d14).lt("captured_at", d7),
  ]);

  const cur = cur7 ?? 0;
  const prev = prev7 ?? 0;
  let errorRateScore = 15;
  if (prev === 0 && cur === 0) errorRateScore = 25;
  else if (prev === 0) errorRateScore = 10;
  else {
    const ratio = cur / prev;
    if (ratio <= 0.5) errorRateScore = 25;
    else if (ratio <= 0.75) errorRateScore = 20;
    else if (ratio <= 1.0) errorRateScore = 15;
    else if (ratio <= 1.25) errorRateScore = 10;
    else if (ratio <= 1.5) errorRateScore = 5;
    else errorRateScore = 0;
  }

  // ── 2. Resolution speed score (0–25) ──────────────────────────────────
  const { data: resolvedBugs } = await supabase
    .from("bugs")
    .select("first_seen_at, resolved_at")
    .eq("owner_id", owner_id)
    .eq("status", "resolved")
    .not("resolved_at", "is", null)
    .gte("resolved_at", d30);

  let resolutionScore = 15;
  let avgResolutionHours = 0;

  if (resolvedBugs && resolvedBugs.length > 0) {
    const hours = resolvedBugs.map((b: any) =>
      (new Date(b.resolved_at).getTime() - new Date(b.first_seen_at).getTime()) / 3600000
    );
    avgResolutionHours = hours.reduce((a: number, b: number) => a + b, 0) / hours.length;
    if (avgResolutionHours < 1) resolutionScore = 25;
    else if (avgResolutionHours < 4) resolutionScore = 22;
    else if (avgResolutionHours < 24) resolutionScore = 18;
    else if (avgResolutionHours < 72) resolutionScore = 12;
    else if (avgResolutionHours < 168) resolutionScore = 6;
    else resolutionScore = 2;
  }

  // ── 3. Recurring bug score (0–25) ─────────────────────────────────────
  const [{ data: recurringBugs }, { count: totalResolved }] = await Promise.all([
    supabase.from("bugs").select("id")
      .eq("owner_id", owner_id).eq("status", "open").not("resolved_at", "is", null),
    supabase.from("bugs").select("*", { count: "exact", head: true })
      .eq("owner_id", owner_id).not("resolved_at", "is", null),
  ]);

  const recurringCount = recurringBugs?.length ?? 0;
  const totalRes = totalResolved ?? 0;
  const recurringRatio = totalRes > 0 ? recurringCount / totalRes : 0;

  let recurringScore = 25;
  if (recurringRatio === 0) recurringScore = 25;
  else if (recurringRatio < 0.05) recurringScore = 20;
  else if (recurringRatio < 0.1) recurringScore = 15;
  else if (recurringRatio < 0.2) recurringScore = 10;
  else if (recurringRatio < 0.3) recurringScore = 5;
  else recurringScore = 0;

  // ── 4. Commit quality score (0–25) ────────────────────────────────────
  const { data: recentCommits } = await supabase
    .from("commits")
    .select("sha, committed_at")
    .eq("owner_id", owner_id)
    .gte("committed_at", d30);

  let commitQualityScore = 15;

  if (recentCommits && recentCommits.length > 0) {
    let bugsAfterCommit = 0;
    for (const commit of recentCommits) {
      const windowEnd = new Date(
        new Date(commit.committed_at).getTime() + 86400000,
      ).toISOString();
      const { count } = await supabase
        .from("bugs")
        .select("*", { count: "exact", head: true })
        .eq("owner_id", owner_id)
        .eq("source", "error_tracker")
        .gte("first_seen_at", commit.committed_at)
        .lt("first_seen_at", windowEnd);
      if ((count ?? 0) > 0) bugsAfterCommit++;
    }
    const cleanRatio = 1 - bugsAfterCommit / recentCommits.length;
    if (cleanRatio > 0.9) commitQualityScore = 25;
    else if (cleanRatio > 0.75) commitQualityScore = 20;
    else if (cleanRatio > 0.6) commitQualityScore = 15;
    else if (cleanRatio > 0.5) commitQualityScore = 10;
    else if (cleanRatio > 0.3) commitQualityScore = 5;
    else commitQualityScore = 0;
  }

  // ── Final ─────────────────────────────────────────────────────────────
  const score = clamp(
    errorRateScore + resolutionScore + recurringScore + commitQualityScore,
    0,
    100,
  );

  const { error: insertError } = await supabase.from("health_scores").insert({
    owner_id,
    score,
    error_rate_score: errorRateScore,
    resolution_score: resolutionScore,
    recurring_score: recurringScore,
    commit_quality_score: commitQualityScore,
    error_count_7d: cur,
    error_count_prev_7d: prev,
    bugs_resolved_7d: resolvedBugs?.length ?? 0,
    avg_resolution_hours: Math.round(avgResolutionHours * 10) / 10,
    recurring_count: recurringCount,
  });

  if (insertError) {
    return new Response(JSON.stringify({ error: insertError.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(
    JSON.stringify({
      score,
      error_rate_score: errorRateScore,
      resolution_score: resolutionScore,
      recurring_score: recurringScore,
      commit_quality_score: commitQualityScore,
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
