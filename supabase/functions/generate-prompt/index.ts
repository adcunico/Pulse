import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function readableDate(iso: string | null): string {
  if (!iso) return "unknown";
  return new Date(iso).toLocaleDateString("en-US", {
    day: "2-digit", month: "short", year: "numeric",
  });
}

function stackLines(stack: string | null, max = 15): string {
  if (!stack) return "";
  return stack.split("\n").slice(0, max).join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const anonClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user } } = await anonClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { bug_id } = await req.json() as { bug_id: string };

    const { data: bug } = await supabase
      .from("bugs")
      .select("*")
      .eq("id", bug_id)
      .eq("owner_id", user.id)
      .single();
    if (!bug) return new Response(JSON.stringify({ error: "Bug not found" }), { status: 404, headers: corsHeaders });

    const commitsQuery = supabase
      .from("commits")
      .select("sha, message, type, module, files_changed, committed_at")
      .eq("owner_id", user.id)
      .order("committed_at", { ascending: false })
      .limit(5);
    if (bug.module) commitsQuery.or(`module.eq.${bug.module},module.is.null`);
    const { data: commits } = await commitsQuery;

    const { data: events } = await supabase
      .from("error_events")
      .select("error_message, error_stack, url, captured_at")
      .eq("bug_id", bug_id)
      .order("captured_at", { ascending: false })
      .limit(3);

    const has_stack = !!events?.[0]?.error_stack;
    const commits_found = commits?.length ?? 0;

    const lines: string[] = [];

    lines.push("There is a bug in this codebase that needs to be fixed.");
    lines.push("");
    lines.push("━━━ BUG DETAILS ━━━");
    lines.push(`Title: ${bug.title}`);
    lines.push(`Severity: ${bug.severity}`);
    lines.push(`Module: ${bug.module ?? "Unknown — infer from context"}`);
    lines.push(`Occurrences: ${bug.error_count}`);
    lines.push(`First seen: ${readableDate(bug.first_seen_at)}`);
    lines.push("");
    lines.push("━━━ DESCRIPTION ━━━");
    lines.push(bug.description ?? "No description. Infer from error details below.");

    if (events && events.length > 0) {
      const first = events[0];
      lines.push("");
      lines.push("━━━ ERROR FROM TRACKER ━━━");
      lines.push(`Message: ${first.error_message ?? "unknown"}`);
      lines.push(`URL: ${first.url ?? "unknown"}`);
      if (first.error_stack) {
        lines.push("");
        lines.push("Stack trace:");
        lines.push(stackLines(first.error_stack));
      }
      if (bug.error_count > 1 && events.length > 1) {
        lines.push("");
        lines.push(`Occurred ${bug.error_count} times. Recent URLs:`);
        for (const e of events) {
          if (e.url) lines.push(`- ${e.url} (${readableDate(e.captured_at)})`);
        }
      }
    }

    if (commits && commits.length > 0) {
      lines.push("");
      lines.push("━━━ RECENT COMMITS IN THIS AREA ━━━");
      for (const c of commits) {
        lines.push(`${c.sha.slice(0, 7)} · ${readableDate(c.committed_at)} · ${c.message}`);
        const files = (c.files_changed ?? []).slice(0, 5);
        if (files.length > 0) lines.push(`  Files: ${files.join(", ")}`);
      }
    }

    lines.push("");
    lines.push("━━━ WHAT TO DO ━━━");
    lines.push("1. Read the files listed in the recent commits above");
    lines.push("2. Identify the root cause");
    lines.push("3. Implement the fix");
    lines.push("4. Explain what you changed before closing");
    lines.push("");
    lines.push("Do not ask clarifying questions. Use your best judgment.");

    const prompt = lines.join("\n");

    return new Response(
      JSON.stringify({ prompt, context_used: { has_stack, commits_found } }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
