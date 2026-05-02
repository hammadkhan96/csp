import { randomUUID } from "crypto";
import { requestDb } from "../db.js";
import { searchGitPacKnowledge } from "./gitpacKnowledgeService.js";

const normalizeText = (value) => String(value || "").trim();

const buildReference = (prefix, id) => `${prefix}-${String(id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`;

const getCompanyNameFromEmail = (email) => {
  const normalized = normalizeText(email);
  if (!normalized.includes("@")) return null;
  const root = normalized.split("@")[1]?.split(".")[0] || "";
  if (!root) return null;
  return root
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const safeJsonParse = (value, fallback) => {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};

export const verifyVoiceClient = ({ email, companyName, referenceNumber }) => {
  const normalizedEmail = normalizeText(email).toLowerCase();
  const normalizedCompany = normalizeText(companyName).toLowerCase();
  const normalizedReference = normalizeText(referenceNumber);

  let matchedUser = normalizedEmail ? requestDb.getAuthUserByEmail(normalizedEmail) : null;
  let matchedRequest = normalizedReference ? requestDb.getRequestByDisplayId(normalizedReference) : null;

  if (!matchedRequest && normalizedEmail) {
    matchedRequest = requestDb
      .listRequests({ createdBy: null })
      .find((item) => String(item.created_by_email || "").trim().toLowerCase() === normalizedEmail) || null;
  }

  const companyGuess =
    normalizeText(companyName) ||
    normalizeText(matchedUser?.org_id) ||
    normalizeText(matchedRequest?.created_by_email ? getCompanyNameFromEmail(matchedRequest.created_by_email) : "") ||
    normalizeText(normalizedEmail ? getCompanyNameFromEmail(normalizedEmail) : "");

  const matched =
    Boolean(matchedUser) ||
    Boolean(matchedRequest) ||
    (normalizedCompany &&
      requestDb
        .listRequests({ createdBy: null })
        .some((item) => String(getCompanyNameFromEmail(item.created_by_email || "") || "").toLowerCase() === normalizedCompany));

  const knownTickets = requestDb
    .listRequests({ createdBy: null })
    .filter((item) => {
      if (normalizedEmail && String(item.created_by_email || "").trim().toLowerCase() === normalizedEmail) return true;
      if (normalizedReference && (item.request_id === normalizedReference || item.display_id === normalizedReference)) return true;
      if (normalizedCompany) {
        const derived = String(getCompanyNameFromEmail(item.created_by_email || "") || "").toLowerCase();
        return derived === normalizedCompany;
      }
      return false;
    })
    .slice(0, 3)
    .map((item) => ({
      ticketId: item.request_id || item.display_id || item.id,
      status: item.status,
      shortSummary: item.title,
      lastUpdated: item.updated_at,
    }));

  return {
    matched,
    clientName: normalizeText(matchedUser?.name) || null,
    companyName: companyGuess || null,
    knownTickets,
    message: matched
      ? "I found a matching client record or request reference."
      : "I could not confidently verify the client from the details provided.",
  };
};

export const getVoiceTicketStatus = ({ email, companyName, referenceNumber }) => {
  const verification = verifyVoiceClient({ email, companyName, referenceNumber });
  const normalizedReference = normalizeText(referenceNumber);
  const ticket =
    (normalizedReference ? requestDb.getRequestByDisplayId(normalizedReference) : null) ||
    verification.knownTickets[0] ||
    null;

  if (!ticket) {
    return {
      found: false,
      ticketId: null,
      status: null,
      shortSummary: null,
      lastUpdated: null,
      humanReadableStatus: "I could not find a matching ticket from the provided details.",
    };
  }

  const ticketId = ticket.request_id || ticket.display_id || ticket.ticketId || ticket.id || null;
  const status = ticket.status || null;
  const shortSummary = ticket.title || ticket.shortSummary || null;
  const lastUpdated = ticket.updated_at || ticket.lastUpdated || null;

  return {
    found: true,
    ticketId,
    status,
    shortSummary,
    lastUpdated,
    humanReadableStatus: status
      ? `Your request ${ticketId} is currently ${status}.`
      : `I found request ${ticketId}, but its latest status was not available.`,
  };
};

export const normalizeVoiceTicketInput = (input) => {
  const companyName = normalizeText(input.companyName);
  const contactName = normalizeText(input.contactName);
  const email = normalizeText(input.email);
  const phone = normalizeText(input.phone);
  const issueSummary = normalizeText(input.issueSummary);
  const module = normalizeText(input.module);
  const urgency = normalizeText(input.urgency) || "Medium";

  const missing = [];
  if (!companyName) missing.push("companyName");
  if (!contactName) missing.push("contactName");
  if (!issueSummary || issueSummary.length < 12) missing.push("issueSummary");

  return {
    valid: missing.length === 0,
    missing,
    payload: {
      companyName,
      contactName,
      email: email || null,
      phone: phone || null,
      issueSummary,
      module: module || "General Support",
      urgency,
      source: "voice_ai",
    },
  };
};

export const createVoiceLeadRecord = ({ sessionId = null, fullName, companyName, email, phone, interestedService, requirementSummary }) => {
  const now = new Date().toISOString();
  const lead = requestDb.createAssistantLead({
    id: randomUUID(),
    session_id: sessionId,
    name: normalizeText(fullName),
    email: normalizeText(email) || null,
    phone: normalizeText(phone) || null,
    company: normalizeText(companyName) || null,
    interest_summary: normalizeText(requirementSummary),
    service_interest: normalizeText(interestedService),
    created_at: now,
    updated_at: now,
  });

  return {
    created: true,
    lead,
    leadId: buildReference("LEAD", lead.id),
    confirmationMessage: "Thank you. I have noted your requirement and the relevant team will follow up.",
  };
};

export const createVoiceCallbackRecord = ({ sessionId = null, fullName, companyName, email, phone, callbackReason, preferredTime }) => {
  const now = new Date().toISOString();
  const callback = requestDb.createAssistantCallbackRequest({
    id: randomUUID(),
    session_id: sessionId,
    name: normalizeText(fullName),
    email: normalizeText(email) || null,
    phone: normalizeText(phone) || null,
    callback_reason: [normalizeText(callbackReason), normalizeText(companyName)].filter(Boolean).join(" | "),
    preferred_time: normalizeText(preferredTime) || null,
    created_at: now,
    updated_at: now,
  });

  return {
    created: true,
    callback,
    callbackId: buildReference("CALL", callback.id),
    confirmationMessage: "Our team will call you back.",
  };
};

export const finalizeVoiceCallRecord = ({
  callRecord,
  transcript,
  detectedIntent,
  outcome,
  createdTicket,
  createdLead,
  escalationRequested,
  summary,
}) => {
  const transcriptEntries = Array.isArray(transcript) ? transcript : safeJsonParse(callRecord?.transcript_json, []);
  return {
    success: true,
    callId: callRecord?.id || null,
    detectedIntent: normalizeText(detectedIntent) || callRecord?.detected_intent || "inquiry",
    outcome: normalizeText(outcome) || callRecord?.outcome || "info_only",
    createdTicket: normalizeText(createdTicket) || callRecord?.ticket_reference || null,
    createdLead: normalizeText(createdLead) || callRecord?.lead_reference || null,
    escalationRequested: Boolean(escalationRequested || Number(callRecord?.escalation_requested || 0)),
    summary: normalizeText(summary) || `Call completed with ${transcriptEntries.length} captured transcript turns.`,
  };
};

export const searchVoiceKnowledge = ({ query, intent }) => searchGitPacKnowledge({ query, intent });

export const gitpacVoiceService = {
  verifyVoiceClient,
  getVoiceTicketStatus,
  normalizeVoiceTicketInput,
  createVoiceLeadRecord,
  createVoiceCallbackRecord,
  finalizeVoiceCallRecord,
  searchVoiceKnowledge,
};
