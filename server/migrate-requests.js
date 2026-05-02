import { createClient } from "@supabase/supabase-js";
import { requestDb } from "./db.js";

const toPortalType = (input) => {
  const normalized = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (normalized === "bug") return "Bug";
  if (normalized === "support" || normalized === "technicalsupport") return "Support";
  if (normalized === "feature" || normalized === "newfeature") return "New Feature";
  if (normalized === "other" || normalized === "otherquestions") return "Other";
  return String(input || "Other").trim() || "Other";
};

const normalizeRequestStatus = (input) => {
  const normalized = String(input || "")
    .trim()
    .toLowerCase();

  if (normalized === "in progress") return "In Progress";
  if (normalized === "blocked") return "Blocked";
  if (normalized === "resolved" || normalized === "closed") return "Resolved";
  if (normalized === "pending" || normalized === "open") return "Open";
  return "Open";
};

const toIso = (value, fallback) => {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toISOString();
};

const mapSupabaseRowToSQLite = (row) => {
  const nowIso = new Date().toISOString();
  const createdAt = toIso(row?.created_at, nowIso);
  const updatedAt = toIso(row?.updated_at, createdAt);
  const requestType = toPortalType(row?.request_type || row?.type);
  const status = normalizeRequestStatus(row?.status || "Open");
  const displayId = String(row?.request_id || row?.display_id || "").trim();
  const region = Array.isArray(row?.regions)
    ? row.regions.join(", ")
    : String(row?.region || row?.regions || "").trim() || null;

  return {
    id: row?.id || null,
    display_id: displayId,
    request_id: displayId,
    sequence_number: row?.sequence_number || null,
    created_by: row?.created_by || row?.created_by_user_id || null,
    created_by_email: row?.created_by_email || null,
    created_by_name: row?.created_by_name || null,
    title: String(row?.title || "").trim() || "Untitled Request",
    description: String(row?.description || "").trim() || "-",
    request_type: requestType,
    priority: String(row?.priority || "Medium").trim() || "Medium",
    product_module: String(row?.product_module || row?.module || row?.product || "").trim() || null,
    platform: String(row?.platform || "Web").trim() || "Web",
    environment: String(row?.environment || "Production").trim() || "Production",
    region,
    status,
    created_at: createdAt,
    updated_at: updatedAt,
    closed_at: row?.closed_at || (status === "Resolved" ? updatedAt : null),
    jira_key: row?.jira_key || row?.jira_issue_key || null,
    jira_url: row?.jira_url || row?.jira_issue_url || null,
    jira_sync_status: row?.jira_sync_status || (row?.jira_key || row?.jira_issue_key ? "connected" : null),
    jira_last_error: row?.jira_last_error || null,
  };
};

const fetchAllSupabaseRequests = async (supabase) => {
  const allRows = [];
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await supabase.from("requests").select("*").range(from, to);
    if (error) throw new Error(error.message || "Failed to fetch requests from Supabase");

    const rows = Array.isArray(data) ? data : [];
    allRows.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
};

export async function migrateRequestsFromSupabase() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      skipped: true,
      message: "Migration skipped: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing.",
      inserted: 0,
      updated: 0,
      total: 0,
    };
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const sourceRows = await fetchAllSupabaseRequests(supabase);
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of sourceRows) {
    const mapped = mapSupabaseRowToSQLite(row);
    if (!mapped.request_id) {
      skipped += 1;
      continue;
    }

    const result = requestDb.upsertRequestFromMigration(mapped);
    if (result.operation === "inserted") inserted += 1;
    if (result.operation === "updated") updated += 1;
  }

  return {
    ok: true,
    skipped: false,
    message: "Migration completed.",
    inserted,
    updated,
    skippedRows: skipped,
    total: sourceRows.length,
  };
}
