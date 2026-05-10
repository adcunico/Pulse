import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function makeSignature(msg: string, stack: string): string {
  return ((msg ?? "") + ((stack ?? "").split("\n")[1] ?? ""))
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 40);
}

function triggerAnalysis(bugId: string, ownerId: string, triggeredBy: string) {
  fetch(
    `${Deno.env.get("SUPABASE_URL")}/functions/v1/analyse-bug`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      },
      body: JSON.stringify({ bug_id: bugId, owner_id: ownerId, triggered_by: triggeredBy }),
    },
  ).catch(() => {});
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const payload = await req.json() as {
      project_id: string;
      error_message?: string;
      error_stack?: string;
      error_signature?: string;
      url?: string;
    };

    const { data: config } = await supabase
      .from("config")
      .select("id, owner_id")
      .eq("id", payload.project_id)
      .maybeSingle();

    if (!config) {
      return new Response(JSON.stringify({ received: false }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sig = payload.error_signature || makeSignature(payload.error_message ?? "", payload.error_stack ?? "");

    const { data: activeBug } = await supabase
      .from("bugs")
      .select("id, error_count, analysed_at, analysis_status")
      .eq("owner_id", config.owner_id)
      .eq("error_signature", sig)
      .eq("source", "error_tracker")
      .in("status", ["open", "in_progress"])
      .is("discarded_at", null)
      .maybeSingle();

    let bug_id: string;
    let isNewBug = false;
    let isRegression = false;

    if (activeBug) {
      await supabase
        .from("bugs")
        .update({ error_count: activeBug.error_count + 1, last_seen_at: new Date().toISOString() })
        .eq("id", activeBug.id);
      bug_id = activeBug.id;
    } else {
      const { data: resolvedBug } = await supabase
        .from("bugs")
        .select("id, title, resolved_at")
        .eq("owner_id", config.owner_id)
        .eq("error_signature", sig)
        .eq("source", "error_tracker")
        .eq("status", "resolved")
        .is("discarded_at", null)
        .order("resolved_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (resolvedBug) {
        isNewBug = true;
        isRegression = true;
        const title = (payload.error_message ?? resolvedBug.title).slice(0, 200);
        const { data: newBug } = await supabase
          .from("bugs")
          .insert({
            owner_id: config.owner_id,
            title,
            error_signature: sig,
            error_stack: payload.error_stack ?? null,
            source: "error_tracker",
            status: "open",
            severity: "high",
            is_regression: true,
            regressed_from_bug_id: resolvedBug.id,
            regressed_from_resolved_at: resolvedBug.resolved_at ?? null,
          })
          .select("id")
          .single();
        bug_id = newBug!.id;
      } else {
        isNewBug = true;
        const title = (payload.error_message ?? "Unknown error").slice(0, 200);
        const { data: newBug } = await supabase
          .from("bugs")
          .insert({
            owner_id: config.owner_id,
            title,
            error_signature: sig,
            error_stack: payload.error_stack ?? null,
            source: "error_tracker",
            status: "open",
            severity: "medium",
          })
          .select("id")
          .single();
        bug_id = newBug!.id;
      }
    }

    await supabase.from("error_events").insert({
      owner_id: config.owner_id,
      bug_id,
      error_message: payload.error_message ?? null,
      error_stack: payload.error_stack ?? null,
      error_signature: sig,
      url: payload.url ?? null,
    });

    const { data: detectionConfig } = await supabase
      .from("detection_config")
      .select("*")
      .eq("owner_id", config.owner_id)
      .maybeSingle();

    if (detectionConfig) {
      if (isRegression) {
        if (detectionConfig.auto_analyse_new_errors) {
          triggerAnalysis(bug_id, config.owner_id, "auto_new_error");
        }
      } else if (isNewBug && detectionConfig.auto_analyse_new_errors) {
        triggerAnalysis(bug_id, config.owner_id, "auto_new_error");
      } else if (!isNewBug && detectionConfig.auto_analyse_spikes && activeBug) {
        const windowStart = new Date(Date.now() - detectionConfig.spike_window_minutes * 60 * 1000).toISOString();
        const { count } = await supabase
          .from("error_events")
          .select("*", { count: "exact", head: true })
          .eq("bug_id", bug_id)
          .gte("captured_at", windowStart);

        if ((count ?? 0) >= detectionConfig.spike_threshold) {
          const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
          const recentlyAnalysed = activeBug.analysed_at && activeBug.analysed_at > thirtyMinsAgo;
          if (!recentlyAnalysed && activeBug.analysis_status !== "analysing") {
            triggerAnalysis(bug_id, config.owner_id, "auto_spike");
          }
        }
      }
    }

    return new Response(JSON.stringify({ received: true, is_regression: isRegression }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return new Response(JSON.stringify({ received: false }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
