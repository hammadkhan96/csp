import { randomUUID } from "crypto";
import { requestDb } from "../db.js";

const normalizeText = (value) => String(value || "").trim();

const requireOneOf = (values, message) => {
  if (values.some((value) => normalizeText(value).length > 0)) {
    return null;
  }
  return message;
};

const ensureComplaintReadyForLogging = (toolArgs) => {
  const title = normalizeText(toolArgs.title);
  const description = normalizeText(toolArgs.description);
  const productModule = normalizeText(toolArgs.productModule);
  const platform = normalizeText(toolArgs.platform);
  const environment = normalizeText(toolArgs.environment);
  const loggingReason = normalizeText(toolArgs.loggingReason);

  if (title.length < 5) return "Please collect a short complaint title before logging the issue.";
  if (description.length < 25) return "Please collect a clearer complaint description before logging the issue.";
  if (!productModule) return "Please confirm the affected product or module before logging the issue.";
  if (!platform) return "Please confirm the affected platform before logging the issue.";
  if (!environment) return "Please confirm the affected environment before logging the issue.";
  if (!loggingReason) return "Please confirm why the issue should be logged now before creating a ticket.";
  return null;
};

const buildReference = (prefix, id) => `${prefix}-${String(id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`;

export const executeVoiceAssistantAction = async ({
  toolName,
  args,
  session,
  actor,
  createPortalTicket,
  inferIntent,
}) => {
  const toolArgs = args && typeof args === "object" ? args : {};

  if (toolName === "capture_lead") {
    const name = normalizeText(toolArgs.name || actor?.createdByName);
    const email = normalizeText(toolArgs.email || actor?.createdByEmail);
    const phone = normalizeText(toolArgs.phone);
    const validationError =
      (!name && "Lead name is required.") ||
      requireOneOf([email, phone], "Lead email or phone is required.") ||
      (!normalizeText(toolArgs.serviceInterest) && "serviceInterest is required.") ||
      (!normalizeText(toolArgs.interestSummary) && "interestSummary is required.");

    if (validationError) {
      const error = new Error(validationError);
      error.code = "voice_action_validation_failed";
      throw error;
    }

    const now = new Date().toISOString();
    const lead = requestDb.createAssistantLead({
      id: randomUUID(),
      session_id: session.id,
      name,
      email: email || null,
      phone: phone || null,
      company: normalizeText(toolArgs.company) || null,
      interest_summary: normalizeText(toolArgs.interestSummary),
      service_interest: normalizeText(toolArgs.serviceInterest),
      created_at: now,
      updated_at: now,
    });

    const referenceNumber = buildReference("LEAD", lead.id);
    requestDb.updateVoiceSession({
      id: session.id,
      detected_intent: inferIntent({
        actionTaken: "lead_created",
        explicitIntent: normalizeText(toolArgs.intentFamily) || "sales_interest",
      }),
      action_taken: "lead_created",
      action_reference: referenceNumber,
      action_status: "completed",
      summary: "A new lead was captured for follow-up.",
    });

    return {
      detectedIntent: "sales_interest",
      actionTaken: "lead_created",
      outcome: "lead_created",
      referenceNumber,
      result: {
        success: true,
        message: `I've captured the lead for follow-up. Your reference is ${referenceNumber}.`,
        referenceNumber,
      },
    };
  }

  if (toolName === "request_human_callback") {
    const name = normalizeText(toolArgs.name || actor?.createdByName);
    const email = normalizeText(toolArgs.email || actor?.createdByEmail);
    const phone = normalizeText(toolArgs.phone);
    const validationError =
      (!name && "Callback contact name is required.") ||
      requireOneOf([email, phone], "Callback email or phone is required.") ||
      (!normalizeText(toolArgs.callbackReason) && "callbackReason is required.");

    if (validationError) {
      const error = new Error(validationError);
      error.code = "voice_action_validation_failed";
      throw error;
    }

    const now = new Date().toISOString();
    const callback = requestDb.createAssistantCallbackRequest({
      id: randomUUID(),
      session_id: session.id,
      name,
      email: email || null,
      phone: phone || null,
      callback_reason: normalizeText(toolArgs.callbackReason),
      preferred_time: normalizeText(toolArgs.preferredTime) || null,
      created_at: now,
      updated_at: now,
    });

    const referenceNumber = buildReference("CALL", callback.id);
    const detectedIntent = inferIntent({
      actionTaken: "callback_requested",
      explicitIntent: normalizeText(toolArgs.intentFamily) || null,
    });

    requestDb.updateVoiceSession({
      id: session.id,
      detected_intent: detectedIntent,
      action_taken: "callback_requested",
      action_reference: referenceNumber,
      action_status: "completed",
      summary: "A human callback request was submitted.",
    });

    return {
      detectedIntent,
      actionTaken: "callback_requested",
      outcome: "callback_requested",
      referenceNumber,
      result: {
        success: true,
        message: `I've requested a human callback. Your reference is ${referenceNumber}.`,
        referenceNumber,
      },
    };
  }

  if (toolName === "create_portal_ticket") {
    const reporterEmail = normalizeText(toolArgs.reporterEmail || actor?.createdByEmail);
    const reporterName = normalizeText(toolArgs.reporterName || actor?.createdByName);

    const ticketPayload = {
      title: normalizeText(toolArgs.title),
      description: normalizeText(toolArgs.description),
      requestType: normalizeText(toolArgs.requestType) || "Support",
      priority: normalizeText(toolArgs.priority) || "Medium",
      productModule: normalizeText(toolArgs.productModule),
      platform: normalizeText(toolArgs.platform),
      environment: normalizeText(toolArgs.environment),
      regions: Array.isArray(toolArgs.regions) ? toolArgs.regions.map((item) => normalizeText(item)).filter(Boolean) : [],
      createdByName: reporterName || null,
      createdByEmail: reporterEmail || null,
      source: "voice_ai",
    };

    const complaintReadinessError = ensureComplaintReadyForLogging(toolArgs);
    if (complaintReadinessError) {
      const error = new Error(complaintReadinessError);
      error.code = "voice_action_validation_failed";
      throw error;
    }

    if (!actor?.createdBy && !reporterEmail) {
      const error = new Error("Reporter email is required when creating a ticket for an anonymous voice session.");
      error.code = "voice_action_validation_failed";
      throw error;
    }

    const created = await createPortalTicket({
      body: ticketPayload,
      actor: {
        createdBy: actor?.createdBy || null,
        createdByEmail: reporterEmail || null,
        createdByName: reporterName || null,
      },
    });

    const referenceNumber = created?.request?.request_id || created?.request?.id || null;
    requestDb.updateVoiceSession({
      id: session.id,
      detected_intent: "complaint",
      action_taken: "ticket_created",
      action_reference: referenceNumber,
      action_status: "completed",
      summary: "A portal ticket was created from the voice session.",
    });

    return {
      detectedIntent: "complaint",
      actionTaken: "ticket_created",
      outcome: "ticket_created",
      referenceNumber,
      result: {
        success: true,
        message: `I've logged the issue and created ticket ${referenceNumber}.`,
        referenceNumber,
      },
      createdRequest: created?.request || null,
    };
  }

  const error = new Error(`Unsupported voice tool: ${toolName}`);
  error.code = "voice_action_unsupported";
  throw error;
};
