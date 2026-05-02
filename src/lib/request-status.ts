export const PORTAL_REQUEST_STATUSES = ["Open", "In Progress", "Blocked", "Resolved"] as const;

export type PortalRequestStatus = (typeof PORTAL_REQUEST_STATUSES)[number];

export const STATUS_COLORS: Record<PortalRequestStatus, string> = {
  Open: "border-blue-200 bg-blue-50 text-blue-700",
  "In Progress": "border-amber-200 bg-amber-50 text-amber-700",
  Blocked: "border-rose-200 bg-rose-50 text-rose-700",
  Resolved: "border-green-200 bg-green-50 text-green-700",
};

export const normalizePortalStatus = (value: unknown): PortalRequestStatus => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();

  if (normalized === "in progress") return "In Progress";
  if (normalized === "blocked") return "Blocked";
  if (normalized === "resolved" || normalized === "closed") return "Resolved";
  if (normalized === "pending" || normalized === "open") return "Open";
  return "Open";
};
