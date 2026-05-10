import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Called by GitHub webhook on push to main.
// Configure in GitHub: Settings → Webhooks → Add webhook
//   Payload URL: {SUPABASE_URL}/functions/v1/deploy-monitor
//   Content type: application/json
//   Events: Just the push event
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-hub-signature-256",
};

function triggerAnalysis(bugId: string, ownerId: string) {
  fetch(
    `${Deno.env.get("SUPABASE_URL")}/functions/v1/analyse-bug`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      },
      body: JSON.stringify({ bug_id: bugId, owner_id: ownerId, triggered_by: "auto_deploy" }),
    },
  ).catch(() => {});
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const payload = await req.json();

  if (payload.ref !== "refs/heads/main") {
    return new Response(JSON.stringify({ ignored: true, reason: "not main branch" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const repoName = payload.repository?.name as string | undefined;
  const repoOwner = payload.repository?.owner?.login as string | undefined;
  if (!repoName || !repoOwner) {
    return new Response(JSON.stringify({ ignored: true, reason: "no repo info" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: config } = await supabase
    .from("config")
    .select("id, owner_id")
    .eq("github_owner", repoOwner)
    .eq("github_repo", repoName)
    .maybeSingle();

  if (!config) {
    return new Response(JSON.stringify({ ignored: true, reason: "no config for this repo" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Wait 2 minutes for deployment to finish
  await new Promise((resolve) => setTimeout(resolve, 2 * 60 * 1000));

  const windowStart = new Date(Date.now() - 25 * 60 * 1000).toISOString();

  const { data: recentEvents } = await supabase
    .from("error_events")
    .select("bug_id")
    .eq("owner_id", config.owner_id)
    .gte("captured_at", windowStart);

  const uniqueBugIds = [...new Set((recentEvents ?? []).map((e: any) => e.bug_id))];

  let triggeredCount = 0;
  for (const bugId of uniqueBugIds) {
    const { data: bug } = await supabase
      .from("bugs")
      .select("auto_detected, analysis_status")
      .eq("id", bugId)
      .single();

    if (!bug?.auto_detected && bug?.analysis_status !== "analysing") {
      await supabase.from("bugs").update({ auto_detected: true }).eq("id", bugId);
      triggerAnalysis(bugId, config.owner_id);
      triggeredCount++;
    }
  }

  fetch(
    `${Deno.env.get("SUPABASE_URL")}/functions/v1/calculate-health`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      },
      body: JSON.stringify({ owner_id: config.owner_id }),
    },
  ).catch(() => {});

  return new Response(
    JSON.stringify({ deploy_detected: true, new_bugs_found: triggeredCount, window_minutes: 25 }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});
