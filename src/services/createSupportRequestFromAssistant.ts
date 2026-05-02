export type SupportRequestDraft = {
  summary: string;
  details?: string | null;
  requestType?: string | null;
  priority?: string | null;
  productModule?: string | null;
  environment?: string | null;
  route?: string | null;
  requestId?: string | null;
};

export async function createSupportRequestFromAssistant(_draft: SupportRequestDraft) {
  // TODO: Route assistant request handoff through the existing CSP request creation API
  // once the desired ticket-creation flow and confirmation UX are finalized.
  return {
    ok: false as const,
    reason: "not_configured" as const,
  };
}
