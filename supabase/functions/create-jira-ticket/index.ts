import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const JIRA_PROJECT_KEY = "ICAO";

// Preferred issue type names per request type (tried in order)
const TYPE_PREFERENCE: Record<string, string[]> = {
  Bug: ["Bug", "Defect", "Task"],
  Support: ["Task", "Support", "Bug"],
  "New Feature": ["Story", "User Story", "Feature", "Task"],
  Other: ["Task", "Story", "Bug"],
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const JIRA_BASE_URL = Deno.env.get("JIRA_BASE_URL");
    const JIRA_EMAIL = Deno.env.get("JIRA_EMAIL");
    const JIRA_API_TOKEN = Deno.env.get("JIRA_API_TOKEN");

    if (!JIRA_BASE_URL || !JIRA_EMAIL || !JIRA_API_TOKEN) {
      console.error("[Jira] Credentials missing – skipping Jira creation");
      return new Response(
        JSON.stringify({ success: false, error: "Jira not configured", jiraKey: null, jiraUrl: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { requestId, form, orgName } = await req.json();
    console.log("[Jira] Starting ticket creation for requestId:", requestId, "type:", form.request_type);

    const auth = btoa(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`);
    const baseHeaders = {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    // Step 1: Fetch available issue types for the ICAO project
    let availableIssueTypeNames: string[] = [];
    try {
      const projectRes = await fetch(`${JIRA_BASE_URL}/rest/api/3/project/${JIRA_PROJECT_KEY}`, {
        headers: baseHeaders,
      });
      if (projectRes.ok) {
        const projectData = await projectRes.json();
        availableIssueTypeNames = (projectData.issueTypes || []).map((t: any) => t.name as string);
        console.log("[Jira] Available issue types:", availableIssueTypeNames);
      } else {
        console.warn("[Jira] Could not fetch project issue types:", projectRes.status);
      }
    } catch (e) {
      console.warn("[Jira] Failed to fetch project info:", e);
    }

    // Step 2: Pick the best matching issue type
    const preferences = TYPE_PREFERENCE[form.request_type] || TYPE_PREFERENCE["Other"];
    let issueType = "Task"; // universal fallback
    for (const preferred of preferences) {
      const match = availableIssueTypeNames.find(
        (t) => t.toLowerCase() === preferred.toLowerCase()
      );
      if (match) {
        issueType = match;
        break;
      }
    }
    // If no match found from project types and we have types, just use first non-Subtask type
    if (availableIssueTypeNames.length > 0 && !availableIssueTypeNames.map(t => t.toLowerCase()).includes(issueType.toLowerCase())) {
      const fallback = availableIssueTypeNames.find(
        (t) => !["subtask", "sub-task", "epic"].includes(t.toLowerCase())
      );
      if (fallback) issueType = fallback;
    }
    console.log("[Jira] Selected issue type:", issueType);

    const priority = form.priority || "Medium";

    // Region can now be a comma-separated string of multiple regions
    const regionLabel = form.region
      ? form.region.toLowerCase().replace(/[\s,]+/g, "_").replace(/[^a-z0-9_]/g, "")
      : null;

    const labels = [
      "source=customer-portal",
      "portal=true",
      `request_type=${(form.request_type || "").toLowerCase().replace(/\s+/g, "_")}`,
      `client=${(orgName || "unknown").toLowerCase().replace(/[\s,]+/g, "_").replace(/[^a-z0-9_]/g, "")}`,
      `env=${(form.environment || "").toLowerCase()}`,
      ...(regionLabel ? [`region=${regionLabel}`] : []),
    ];

    // Build Jira description (ADF format)
    const regionDisplay = form.region || "Not specified";
    const description = {
      version: 1,
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: form.description || "" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "---", marks: [{ type: "em" }] }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: `Platform: ${form.platform} | Module: ${form.product_module} | Environment: ${form.environment} | Region: ${regionDisplay} | Organization: ${orgName}`,
              marks: [{ type: "em" }],
            },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: `Portal Request ID: ${requestId}`, marks: [{ type: "em" }] },
          ],
        },
      ],
    };

    const jiraPayload = {
      fields: {
        project: { key: JIRA_PROJECT_KEY },
        summary: form.title,
        description,
        issuetype: { name: issueType },
        priority: { name: priority },
        labels,
        // Note: due_date field removed from portal
      },
    };

    console.log("[Jira] Sending payload:", JSON.stringify(jiraPayload, null, 2));

    const jiraRes = await fetch(`${JIRA_BASE_URL}/rest/api/3/issue`, {
      method: "POST",
      headers: baseHeaders,
      body: JSON.stringify(jiraPayload),
    });

    const jiraResponseText = await jiraRes.text();
    console.log("[Jira] Response status:", jiraRes.status);
    console.log("[Jira] Response body:", jiraResponseText);

    if (!jiraRes.ok) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Jira API error: ${jiraRes.status} – ${jiraResponseText}`,
          jiraKey: null,
          jiraUrl: null,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const jiraData = JSON.parse(jiraResponseText);
    const jiraKey = jiraData.key;
    const cleanBaseUrl = JIRA_BASE_URL.replace(/\/$/, "");
    const jiraUrl = `${cleanBaseUrl}/browse/${jiraKey}`;
    console.log("[Jira] Ticket created:", jiraKey, "→", jiraUrl);

    return new Response(
      JSON.stringify({ success: true, jiraKey, jiraUrl }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[Jira] Unexpected error:", err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Unknown error",
        jiraKey: null,
        jiraUrl: null,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
