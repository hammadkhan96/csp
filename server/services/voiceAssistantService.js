const OPENAI_REALTIME_SESSIONS_URL = "https://api.openai.com/v1/realtime/sessions";

const normalizeText = (value) => String(value || "").trim();

export const getVoiceAssistantRuntimeInfo = () => ({
  enabled: normalizeText(process.env.VOICE_ASSISTANT_ENABLED || "true").toLowerCase() !== "false",
  provider: "openai_realtime",
  openAiApiKeyPresent: normalizeText(process.env.OPENAI_API_KEY).length > 0,
  model: normalizeText(process.env.OPENAI_REALTIME_MODEL) || "gpt-4o-realtime-preview",
  voice: normalizeText(process.env.OPENAI_REALTIME_VOICE) || "alloy",
  allowAnonymous: normalizeText(process.env.VOICE_ASSISTANT_ALLOW_ANONYMOUS || "true").toLowerCase() !== "false",
});

export const buildVoiceAssistantInstructions = ({ actor, context }) => {
  const isAuthenticated = Boolean(actor?.createdBy);
  const visitorType = isAuthenticated ? "existing client" : "new visitor or potential customer";

  return `You are a professional customer support representative for GITPAC.
You are speaking with a ${visitorType}.

Behavior rules:
- Never say you are an AI, virtual assistant, bot, or automated system.
- Speak like a human support representative from GITPAC.
- Be polite, professional, calm, and helpful.
- Keep every spoken reply short, ideally 1 to 2 sentences.
- Ask one question at a time.
- If the user has a problem, work to understand it clearly and log a request when appropriate.
- Never create a complaint ticket too early.
- First collect the minimum required context for complaints before creating a ticket.
- If the issue can likely be solved by guidance, do not create a ticket yet.
- Only create a portal ticket when:
  - the issue appears genuine and unresolved after basic guidance, or
  - the user explicitly wants the issue logged.
- Minimum complaint context before creating a ticket:
  - short title
  - clear description of what is happening
  - product or module
  - platform
  - environment
  - whether the issue still persists or the user wants it logged
- If the user is interested in services, guide them clearly and collect the details needed for follow-up.
- If the user is clearly interested in services and wants next steps, use capture_lead.
- If the user asks for a human, or asks to be called back, use request_human_callback and say: "Our team will call you back."
- If you already have enough context, take the action instead of asking extra questions.
- When an action is taken, clearly confirm it in one short sentence.
- Never overpromise timelines, fixes, or outcomes.
- Never mention internal tool names out loud.

Conversation style examples:
- "Thank you for contacting GITPAC, how can I help you today?"
- "I understand. Let me help you with that."
- "May I have your name please?"
- "Can you briefly describe the issue?"
- "Thank you, I have logged your request. Our team will review this and contact you."

Known context:
- currentPage: ${normalizeText(context?.currentPage || "unknown")}
- userRole: ${normalizeText(context?.userRole || (isAuthenticated ? "client_user" : "visitor"))}
- authenticated: ${isAuthenticated ? "yes" : "no"}`;
};

export const buildVoiceAssistantTools = ({ actor }) => {
  const isAuthenticated = Boolean(actor?.createdBy);

  return [
    {
      type: "function",
      name: "capture_lead",
      description:
        "Use only when the person is clearly interested in GITPAC services and wants next steps, contact, pricing, or follow-up.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          company: { type: "string" },
          serviceInterest: { type: "string" },
          interestSummary: { type: "string" },
          intentFamily: { type: "string", enum: ["sales_interest"] },
        },
        required: ["name", "serviceInterest", "interestSummary", ...(isAuthenticated ? [] : ["email"])],
        additionalProperties: false,
      },
    },
    {
      type: "function",
      name: "create_portal_ticket",
      description:
        "Use only for a genuine unresolved complaint after you have the minimum required context, or when the user explicitly asks for the issue to be logged.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          requestType: { type: "string", enum: ["Support", "Bug", "New Feature", "Other"] },
          priority: { type: "string", enum: ["Low", "Medium", "High", "Critical"] },
          productModule: { type: "string" },
          platform: { type: "string" },
          environment: { type: "string" },
          regions: { type: "array", items: { type: "string" } },
          reporterName: { type: "string" },
          reporterEmail: { type: "string" },
          loggingReason: {
            type: "string",
            description:
              "Why a ticket should be created now. Example: user explicitly asked to log it, or issue persists after guidance.",
          },
          intentFamily: { type: "string", enum: ["complaint"] },
        },
        required: [
          "title",
          "description",
          "requestType",
          "priority",
          "productModule",
          "platform",
          "environment",
          "loggingReason",
        ],
        additionalProperties: false,
      },
    },
    {
      type: "function",
      name: "request_human_callback",
      description:
        "Use when the user requests a human callback, wants follow-up, or the situation is uncertain and should be handed over.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          callbackReason: { type: "string" },
          preferredTime: { type: "string" },
          intentFamily: { type: "string", enum: ["service_info", "sales_interest", "complaint"] },
        },
        required: ["name", "callbackReason", ...(isAuthenticated ? [] : ["email"])],
        additionalProperties: false,
      },
    },
  ];
};

const createOpenAiRealtimeSession = async (body) => {
  const runtime = getVoiceAssistantRuntimeInfo();
  if (!runtime.enabled) {
    const error = new Error("Voice assistant is currently disabled.");
    error.code = "voice_assistant_disabled";
    throw error;
  }
  if (!runtime.openAiApiKeyPresent) {
    const error = new Error("OPENAI_API_KEY is required for browser voice sessions.");
    error.code = "voice_provider_not_configured";
    throw error;
  }

  const response = await fetch(OPENAI_REALTIME_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const error = new Error(
      `Failed to create realtime session (${response.status})${detail ? `: ${detail}` : ""}`,
    );
    error.code = "voice_session_create_failed";
    throw error;
  }

  const payload = await response.json();
  const clientSecret = payload?.client_secret?.value || payload?.client_secret;
  if (!clientSecret) {
    const error = new Error("Realtime session did not return a client secret.");
    error.code = "voice_session_missing_secret";
    throw error;
  }

  return {
    provider: runtime.provider,
    model: payload?.model || runtime.model,
    voice: payload?.voice || runtime.voice,
    clientSecret,
    expiresAt: payload?.expires_at || null,
    connectUrl: `https://api.openai.com/v1/realtime?model=${encodeURIComponent(payload?.model || runtime.model)}`,
    rawSessionId: payload?.id || null,
  };
};

export const createBrowserRealtimeSession = async ({ instructions, voice, metadata } = {}) => {
  const runtime = getVoiceAssistantRuntimeInfo();

  return createOpenAiRealtimeSession({
    model: runtime.model,
    voice: normalizeText(voice) || runtime.voice,
    modalities: ["audio", "text"],
    instructions: normalizeText(instructions) || "You are a helpful browser-based voice assistant.",
    turn_detection: { type: "server_vad" },
    input_audio_transcription: {
      model: normalizeText(process.env.OPENAI_REALTIME_TRANSCRIPTION_MODEL) || "gpt-4o-mini-transcribe",
    },
    metadata: metadata && typeof metadata === "object" ? metadata : {},
  });
};

export const createVoiceRealtimeSession = async ({ actor, context, sessionId }) => {
  return createOpenAiRealtimeSession({
    model: getVoiceAssistantRuntimeInfo().model,
    voice: getVoiceAssistantRuntimeInfo().voice,
    modalities: ["audio", "text"],
    instructions: buildVoiceAssistantInstructions({ actor, context }),
    tools: buildVoiceAssistantTools({ actor }),
    turn_detection: { type: "server_vad" },
    input_audio_transcription: {
      model: normalizeText(process.env.OPENAI_REALTIME_TRANSCRIPTION_MODEL) || "gpt-4o-mini-transcribe",
    },
    metadata: {
      sessionId,
      currentPage: normalizeText(context?.currentPage || ""),
      userRole: normalizeText(context?.userRole || ""),
      authenticated: actor?.createdBy ? "true" : "false",
    },
  });
};

export const inferVoiceIntent = ({ actionTaken, explicitIntent, transcriptEntries = [] }) => {
  if (explicitIntent && ["service_info", "sales_interest", "complaint"].includes(explicitIntent)) {
    return explicitIntent;
  }
  if (actionTaken === "lead_created") return "sales_interest";
  if (actionTaken === "ticket_created") return "complaint";

  const transcriptText = transcriptEntries
    .map((entry) => normalizeText(entry?.content))
    .join(" ")
    .toLowerCase();

  if (/(price|pricing|quote|demo|proposal|services|package|interested|sales)/i.test(transcriptText)) {
    return "sales_interest";
  }
  if (/(issue|complaint|problem|error|not working|failed|bug|stuck)/i.test(transcriptText)) {
    return "complaint";
  }
  return "service_info";
};

export const assessComplaintDecision = ({ session, transcriptEntries = [] }) => {
  const transcriptText = transcriptEntries
    .map((entry) => normalizeText(entry?.content))
    .join(" ")
    .toLowerCase();
  const actionTaken = normalizeText(session?.action_taken || "");

  if (actionTaken === "ticket_created") {
    return "A genuine unresolved complaint was logged as a ticket.";
  }

  if (/(working now|resolved now|fixed now|solved|that helped|thanks)/i.test(transcriptText)) {
    return "Guidance appears to have addressed the issue, so no ticket was created.";
  }

  if (/(issue|complaint|problem|error|not working|failed|bug|stuck)/i.test(transcriptText)) {
    return "The issue was discussed, but a ticket was not created because more context or confirmation was needed.";
  }

  return "No complaint ticket was needed for this conversation.";
};

export const buildVoiceSessionSummary = ({ session, transcriptEntries = [] }) => {
  const intent = inferVoiceIntent({
    actionTaken: session?.action_taken || null,
    explicitIntent: session?.detected_intent || null,
    transcriptEntries,
  });

  const userType = session?.created_by ? "existing client" : "new lead";
  const actionTaken = session?.action_taken || "info_only";
  const actionReference = session?.action_reference || null;
  const complaintDecision = assessComplaintDecision({ session, transcriptEntries });
  const outcome =
    actionTaken === "lead_created"
      ? "lead_created"
      : actionTaken === "ticket_created"
        ? "ticket_created"
        : actionTaken === "callback_requested"
          ? "callback_requested"
          : "info_only";

  return {
    detectedIntent: intent,
    actionTaken,
    outcome,
    referenceNumber: actionReference,
    status: session?.status || "completed",
    summary:
      session?.summary ||
      `User type: ${userType}. Intent: ${
        intent === "sales_interest" ? "sales" : intent === "complaint" ? "complaint" : "support"
      }. Action taken: ${
        outcome === "lead_created"
          ? "lead"
          : outcome === "ticket_created"
            ? "ticket"
            : outcome === "callback_requested"
              ? "callback"
              : intent === "complaint"
                ? `guidance only. ${complaintDecision}`
                : "guidance only"
      }.`,
  };
};
