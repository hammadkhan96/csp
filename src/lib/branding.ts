export const APP_BRAND_NAME = "GITPAC";
export const APP_PORTAL_NAME = "Customer Success Portal";
export const ASSISTANT_NAME = "Support Agent";
export const TEAM_NAME = "GITPAC Team";
export const SUPPORT_NAME = "GITPAC Support";

const REQUEST_TYPE_LABELS: Record<string, string> = {
  Support: "Service Support",
  Bug: "Report an Issue",
  "New Feature": "Request a Service",
  Other: "General Inquiry",
};

const PRODUCT_MODULE_LABELS: Record<string, string> = {
  "Idenfo Direct": "GITPAC Direct",
};

export function getRequestTypeLabel(value?: string | null) {
  return REQUEST_TYPE_LABELS[String(value || "")] || String(value || "");
}

export function getProductModuleLabel(value?: string | null) {
  return PRODUCT_MODULE_LABELS[String(value || "")] || String(value || "");
}
