import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function extractFilesFromStack(stack: string | null): string[] {
  if (!stack) return [];
  const matches = [...stack.matchAll(/\(?(src\/[^\s:)]+\.[a-z]+):\d+:\d+\)?/g)];
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const m of matches) {
    const p = m[1];
    if (!seen.has(p)) { seen.add(p); paths.push(p); }
    if (paths.length >= 3) break;
  }
  return paths;
}

async function readGitHubFile(owner: string, repo: string, path: string, token: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${path}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } },
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.encoding !== "base64" || !data.content) return null;
    const full = atob(data.content.replace(/\n/g, ""));
    return full.split("\n").slice(0, 100).join("\n");
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const body = await req.json() as {
    bug_id: string;
    owner_id?: string;
    triggered_by: "manual" | "auto_new_error" | "auto_spike" | "auto_deploy";
  };

  const authHeader = req.headers.get("Authorization") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  let ownerId: string;

  if (authHeader === `Bearer ${serviceKey}`) {
    if (!body.owner_id) {
      return new Response(JSON.stringify({ error: "owner_id required for internal calls" }), { status: 400, headers: corsHeaders });
    }
    ownerId = body.owner_id;
  } else {
    const anonClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user } } = await anonClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    ownerId = user.id;
  }

  const { bug_id, triggered_by } = body;

  await supabase.from("bugs").update({
    analysis_status: "analysing",
    analysis_triggered_by: triggered_by,
  }).eq("id", bug_id);

  try {
    const [{ data: bug }, { data: commits }, { data: events }, { data: config }] = await Promise.all([
      supabase.from("bugs").select("*").eq("id", bug_id).single(),
      supabase.from("commits").select("sha, message, type, module, files_changed, committed_at, author")
        .eq("owner_id", ownerId).order("committed_at", { ascending: false }).limit(10),
      supabase.from("error_events").select("error_message, error_stack, url, captured_at")
        .eq("bug_id", bug_id).order("captured_at", { ascending: false }).limit(5),
      supabase.from("config").select("github_owner, github_repo, github_token")
        .eq("owner_id", ownerId).single(),
    ]);

    if (!bug || !config) throw new Error("Bug or config not found");

    const stackTrace = events?.[0]?.error_stack ?? bug.error_stack ?? null;
    const stackFiles = extractFilesFromStack(stackTrace);

    const fileContents: { path: string; content: string }[] = [];
    for (const path of stackFiles) {
      const content = await readGitHubFile(config.github_owner, config.github_repo, path, config.github_token);
      if (content) fileContents.push({ path, content });
    }

    let likelyCommit: any = null;
    if (stackFiles.length > 0 && commits && commits.length > 0) {
      let bestScore = -1;
      for (const c of commits) {
        const changed: string[] = c.files_changed ?? [];
        const overlap = changed.filter((f: string) => stackFiles.some((sf) => f.includes(sf) || sf.includes(f))).length;
        if (overlap > bestScore) { bestScore = overlap; likelyCommit = c; }
      }
      if (bestScore === 0) likelyCommit = commits[0];
    } else if (commits && commits.length > 0) {
      likelyCommit = commits[0];
    }

    const firstEvent = events?.[0];
    const stackBlock = (firstEvent?.error_stack ?? "").split("\n").slice(0, 20).join("\n");
    const recentCommitsBlock = (commits ?? []).slice(0, 5).map((c: any) => `${c.sha.slice(0, 7)} · ${c.message}`).join("\n");
    const filesBlock = fileContents.map((f) => `--- ${f.path} ---\n${f.content}`).join("\n\n");
    const likelyCommitBlock = likelyCommit
      ? `${likelyCommit.sha.slice(0, 7)} · ${likelyCommit.committed_at} · ${likelyCommit.message}\nFiles it changed: ${(likelyCommit.files_changed ?? []).join(", ")}`
      : "No likely commit identified";

    const systemPrompt = `You are an expert software debugger. Analyse the bug and propose a specific fix.
Respond with ONLY a valid JSON object — no markdown fences, no explanation outside the JSON.

Schema:
{
  "root_cause": "One clear sentence explaining exactly why this error occurs",
  "confidence": "high" | "medium" | "low",
  "confidence_reason": "One sentence explaining your confidence level",
  "likely_commit": "<sha string or null>",
  "diff": "The exact code changes needed, in unified diff format (--- a/file +++ b/file @@ lines)",
  "files_to_change": ["list", "of", "file", "paths"],
  "explanation": "2-3 sentences explaining what the fix does and why it works"
}`;

    const userPrompt = `━━━ BUG ━━━
Title: ${bug.title}
Severity: ${bug.severity}
Occurrences: ${bug.error_count}
First seen: ${bug.first_seen_at}

━━━ ERROR ━━━
Message: ${firstEvent?.error_message ?? bug.title}
URL: ${firstEvent?.url ?? "unknown"}

Stack trace:
${stackBlock || "No stack trace available"}

━━━ LIKELY CAUSE ━━━
${likelyCommitBlock}

━━━ RECENT COMMITS ━━━
${recentCommitsBlock || "No recent commits"}

━━━ FILE CONTENTS ━━━
${filesBlock || "No file contents available"}`;

    const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!anthropicKey) throw new Error("ANTHROPIC_API_KEY not configured");

    const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-opus-4-7",
        max_tokens: 2048,
        temperature: 0,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!claudeRes.ok) {
      const err = await claudeRes.text();
      throw new Error(`Anthropic error: ${err.slice(0, 300)}`);
    }

    const claudeData = await claudeRes.json();
    const rawText = claudeData.content[0].text.trim();
    const jsonText = rawText.startsWith("```")
      ? rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
      : rawText;
    const analysis = JSON.parse(jsonText);

    await supabase.from("bugs").update({
      analysis_status: "complete",
      analysis_confidence: analysis.confidence,
      analysis_root_cause: analysis.root_cause,
      analysis_diff: analysis.diff ?? null,
      analysis_commit_sha: likelyCommit?.sha ?? null,
      analysis_commit_message: likelyCommit?.message ?? null,
      analysed_at: new Date().toISOString(),
    }).eq("id", bug_id);

    return new Response(
      JSON.stringify({ success: true, confidence: analysis.confidence, triggered_by }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    await supabase.from("bugs").update({
      analysis_status: "failed",
      analysis_root_cause: `Analysis failed: ${err.message?.slice(0, 200)}`,
    }).eq("id", bug_id);

    return new Response(
      JSON.stringify({ success: false, error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
