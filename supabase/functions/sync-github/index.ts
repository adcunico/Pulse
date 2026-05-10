import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { config_id } = await req.json() as { config_id: string };

    const authHeader = req.headers.get("Authorization") ?? "";
    const { data: { user } } = await createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    ).auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const { data: config } = await supabase
      .from("config")
      .select("*")
      .eq("id", config_id)
      .eq("owner_id", user.id)
      .single();
    if (!config) return new Response(JSON.stringify({ error: "Config not found" }), { status: 404, headers: corsHeaders });

    const ghHeaders = {
      Authorization: `Bearer ${config.github_token}`,
      Accept: "application/vnd.github+json",
    };
    const base = `https://api.github.com/repos/${config.github_owner}/${config.github_repo}`;

    const issuesRes = await fetch(`${base}/issues?state=all&per_page=50`, { headers: ghHeaders });
    const issues: any[] = await issuesRes.json();
    let issues_synced = 0;

    for (const issue of issues) {
      if (issue.pull_request) continue;

      const { data: existing } = await supabase
        .from("bugs")
        .select("id, status")
        .eq("owner_id", user.id)
        .eq("github_issue_number", issue.number)
        .maybeSingle();

      if (!existing && issue.state === "open") {
        await supabase.from("bugs").insert({
          owner_id: user.id,
          title: issue.title,
          description: issue.body ? issue.body.slice(0, 1000) : null,
          source: "github_issue",
          github_issue_number: issue.number,
          github_issue_url: issue.html_url,
          status: "open",
          severity: "medium",
        });
        issues_synced++;
      } else if (existing && existing.status !== "resolved" && issue.state === "closed") {
        await supabase.from("bugs").update({
          status: "resolved",
          resolved_at: new Date().toISOString(),
        }).eq("id", existing.id);
        issues_synced++;
      }
    }

    const commitsRes = await fetch(`${base}/commits?per_page=30`, { headers: ghHeaders });
    const commits: any[] = await commitsRes.json();
    let commits_synced = 0;

    const commitPattern = /^(feat|fix|bug|chore)(\(([^)]+)\))?:\s(.+)/;

    for (const c of commits) {
      const sha: string = c.sha;
      const msg: string = c.commit?.message?.split("\n")[0] ?? "";
      const match = msg.match(commitPattern);
      const type = match?.[1] ?? null;
      const module = match?.[3] ?? null;

      const { data: existing } = await supabase
        .from("commits")
        .select("id")
        .eq("owner_id", user.id)
        .eq("sha", sha)
        .maybeSingle();
      if (existing) continue;

      let files_changed: string[] = [];
      try {
        const detailRes = await fetch(`${base}/commits/${sha}`, { headers: ghHeaders });
        const detail = await detailRes.json();
        files_changed = (detail.files ?? []).map((f: any) => f.filename).slice(0, 20);
      } catch { /* non-fatal */ }

      await supabase.from("commits").insert({
        owner_id: user.id,
        sha,
        message: msg,
        type,
        module,
        author: c.commit?.author?.name ?? null,
        committed_at: c.commit?.author?.date ?? null,
        files_changed,
      });
      commits_synced++;
    }

    return new Response(
      JSON.stringify({ issues_synced, commits_synced }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
