const normalizeText = (value) => String(value || "").trim();

export const sanitizeTranscriptEntries = (entries) => {
  if (!Array.isArray(entries)) return [];

  return entries
    .map((entry, index) => ({
      id: normalizeText(entry?.id) || `turn-${index + 1}`,
      role: normalizeText(entry?.role || "unknown").toLowerCase(),
      content: normalizeText(entry?.content || entry?.transcript || ""),
      timestamp: entry?.timestamp || entry?.createdAt || null,
    }))
    .filter((entry) => entry.content.length > 0);
};

export const summarizeVoiceIntent = ({ detectedIntent, transcriptEntries = [], createdTicket, createdLead, escalationRequested }) => {
  const explicit = normalizeText(detectedIntent).toLowerCase();
  if (explicit) return explicit;
  if (createdTicket) return "complaint";
  if (createdLead) return "sales";
  if (escalationRequested) return "support";

  const text = transcriptEntries
    .map((entry) => normalizeText(entry?.content))
    .join(" ")
    .toLowerCase();

  if (/(price|pricing|proposal|service|outsourcing|setup|advisory|consultancy|interested)/i.test(text)) {
    return "sales";
  }
  if (/(issue|problem|error|complaint|not working|stuck|failed)/i.test(text)) {
    return "complaint";
  }
  if (/(ticket|status|reference|update|request)/i.test(text)) {
    return "support";
  }
  return "inquiry";
};

export const summarizeVoiceOutcome = ({ createdTicket, createdLead, escalationRequested }) => {
  if (createdTicket) return "ticket_created";
  if (createdLead) return "lead_created";
  if (escalationRequested) return "callback_requested";
  return "info_only";
};

export const buildVoiceCallSummary = ({
  callerName,
  companyName,
  detectedIntent,
  transcriptEntries = [],
  createdTicket,
  createdLead,
  escalationRequested,
  ticketReference,
  leadReference,
  callbackReference,
  summary,
}) => {
  const normalizedTranscript = sanitizeTranscriptEntries(transcriptEntries);
  const userType = createdLead || !(companyName || callerName) ? "new lead" : "existing client";
  const intent = summarizeVoiceIntent({
    detectedIntent,
    transcriptEntries: normalizedTranscript,
    createdTicket,
    createdLead,
    escalationRequested,
  });
  const outcome = summarizeVoiceOutcome({ createdTicket, createdLead, escalationRequested });
  const referenceNumber = ticketReference || leadReference || callbackReference || null;

  return {
    userType,
    detectedIntent: intent,
    actionTaken:
      outcome === "ticket_created"
        ? "ticket"
        : outcome === "lead_created"
          ? "lead"
          : outcome === "callback_requested"
            ? "callback"
            : "info_only",
    outcome,
    referenceNumber,
    summary:
      normalizeText(summary) ||
      `User type: ${userType}. Intent: ${intent}. Action taken: ${
        outcome === "ticket_created"
          ? "ticket"
          : outcome === "lead_created"
            ? "lead"
            : outcome === "callback_requested"
              ? "callback"
              : "guidance only"
      }.`,
    transcriptEntries: normalizedTranscript,
  };
};

export const extractConversationTurnsFromVapiArtifact = (artifact) => {
  const messages = Array.isArray(artifact?.messages) ? artifact.messages : [];
  return sanitizeTranscriptEntries(
    messages.map((message, index) => ({
      id: message?.id || `artifact-${index + 1}`,
      role: message?.role || "unknown",
      content:
        typeof message?.message === "string"
          ? message.message
          : typeof message?.content === "string"
            ? message.content
            : Array.isArray(message?.content)
              ? message.content
                  .map((part) => (typeof part?.text === "string" ? part.text : ""))
                  .join(" ")
              : "",
      timestamp: message?.time || null,
    })),
  );
};

export const callAuditService = {
  sanitizeTranscriptEntries,
  summarizeVoiceIntent,
  summarizeVoiceOutcome,
  buildVoiceCallSummary,
  extractConversationTurnsFromVapiArtifact,
};
