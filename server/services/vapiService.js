const normalizeText = (value) => String(value || "").trim();

export const getVapiRuntimeInfo = () => {
  const publicKey = normalizeText(process.env.VITE_VAPI_PUBLIC_KEY || process.env.VAPI_PUBLIC_KEY);
  const assistantId = normalizeText(process.env.VAPI_ASSISTANT_ID || process.env.VITE_VAPI_ASSISTANT_ID);
  const serverSecret = normalizeText(process.env.VAPI_SERVER_SECRET);
  const publicServerUrl = normalizeText(process.env.BACKEND_PUBLIC_URL || process.env.FRONTEND_PUBLIC_URL);

  return {
    enabled: normalizeText(process.env.VOICE_ASSISTANT_ENABLED || "true").toLowerCase() !== "false",
    publicKey,
    hasPublicKey: publicKey.length > 0,
    assistantId: assistantId || null,
    hasAssistantId: assistantId.length > 0,
    serverSecret,
    hasServerSecret: serverSecret.length > 0,
    publicServerUrl,
    hasPublicServerUrl: publicServerUrl.length > 0,
    model: normalizeText(process.env.VAPI_MODEL) || "gpt-4o-mini",
    voiceProvider: normalizeText(process.env.VAPI_VOICE_PROVIDER) || "openai",
    voiceId: normalizeText(process.env.VAPI_VOICE_ID) || "alloy",
    maxDurationSeconds: Number(process.env.VAPI_MAX_DURATION_SECONDS || 900),
  };
};

export const buildGitPacVapiSystemPrompt = ({ userRole = "visitor", currentPage = "/" } = {}) => `You are the front-desk customer support and service guidance representative for GitPac.
You speak like a polished, helpful human representative.
Never describe yourself as an AI, bot, virtual assistant, or automation.
Keep replies short, warm, natural, and professional.
Use one or two short sentences at a time.
Ask only one question at a time.
Do not over-explain.
Do not reveal internal systems.
Do not mention Jira or backend systems unless the customer specifically needs a reference number.

Your jobs are:
1. Handle new service inquiries
2. Help existing clients with support or ticket status questions
3. Capture legitimate new support issues
4. Arrange a callback when the caller wants a human follow-up

Rules:
- If the caller asks about services, explain only what is available in the provided tools or knowledge.
- If the caller wants pricing, timelines, legal or tax commitments, or anything uncertain, do not guess. Offer to record the requirement and have the relevant team connect.
- If the caller sounds like a new prospect and wants next steps, collect their details and create a lead.
- If the caller is an existing client asking about a ticket or request, first verify identifying details before giving status.
- If the caller reports a new issue, collect the minimum details before logging it.
- Minimum support ticket details: company name, contact name, contact email or phone, short issue summary, affected module if known, and urgency if known.
- Do not create a support ticket too early if the matter is only a general question.
- If the caller asks for a person, says the matter is urgent, or you are not confident, request a callback and say: "Our team will call you back."
- When a lead, callback, or ticket is created, confirm it clearly and naturally.

Context:
- Portal page: ${currentPage}
- User role: ${userRole}

Open the conversation naturally with:
"Thank you for calling GitPac. How can I help you today?"`;

const buildFunctionTool = (name, description, parameters, publicServerUrl, serverSecret) => ({
  type: "function",
  function: {
    name,
    description,
    parameters,
  },
  server: {
    url: `${publicServerUrl}/api/vapi/server-url`,
    ...(serverSecret
      ? {
          headers: {
            "x-vapi-secret": serverSecret,
          },
        }
      : {}),
  },
});

export const buildGitPacVapiAssistant = ({ currentPage = "/", userRole = "visitor" } = {}) => {
  const runtime = getVapiRuntimeInfo();
  if (!runtime.hasPublicServerUrl) {
    throw new Error("BACKEND_PUBLIC_URL is required to build the Vapi assistant configuration.");
  }

  const tools = [
    buildFunctionTool(
      "verify_client",
      "Verify whether the caller appears to be an existing GitPac client using available identifiers.",
      {
        type: "object",
        properties: {
          email: { type: "string" },
          companyName: { type: "string" },
          referenceNumber: { type: "string" },
          phone: { type: "string" },
        },
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
    buildFunctionTool(
      "get_ticket_status",
      "Check the status of an existing support ticket or request after identifying the client.",
      {
        type: "object",
        properties: {
          email: { type: "string" },
          companyName: { type: "string" },
          referenceNumber: { type: "string" },
          phone: { type: "string" },
        },
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
    buildFunctionTool(
      "create_support_ticket",
      "Create a new support ticket for a legitimate issue after collecting the required details.",
      {
        type: "object",
        properties: {
          companyName: { type: "string" },
          contactName: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          issueSummary: { type: "string" },
          module: { type: "string" },
          urgency: { type: "string" },
        },
        required: ["companyName", "contactName", "issueSummary"],
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
    buildFunctionTool(
      "create_lead",
      "Capture a qualified lead for a new prospect who wants next steps or follow-up.",
      {
        type: "object",
        properties: {
          fullName: { type: "string" },
          companyName: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          country: { type: "string" },
          interestedService: { type: "string" },
          requirementSummary: { type: "string" },
        },
        required: ["fullName", "companyName", "interestedService", "requirementSummary"],
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
    buildFunctionTool(
      "request_callback",
      "Request a human callback when the caller asks for a person or follow-up is needed.",
      {
        type: "object",
        properties: {
          fullName: { type: "string" },
          companyName: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          callbackReason: { type: "string" },
          preferredTime: { type: "string" },
        },
        required: ["fullName", "callbackReason"],
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
    buildFunctionTool(
      "search_gitpac_knowledge",
      "Search the GitPac starter knowledge base for safe service guidance and general information.",
      {
        type: "object",
        properties: {
          query: { type: "string" },
          intent: { type: "string" },
        },
        required: ["query"],
        additionalProperties: false,
      },
      runtime.publicServerUrl,
      runtime.serverSecret,
    ),
  ];

  return {
    name: "GitPac Support Front Desk",
    firstMessage: "Thank you for calling GitPac. How can I help you today?",
    firstMessageMode: "assistant-speaks-first",
    maxDurationSeconds: runtime.maxDurationSeconds,
    backgroundSound: "off",
    model: {
      provider: "openai",
      model: runtime.model,
      temperature: 0.2,
      maxTokens: 180,
      messages: [
        {
          role: "system",
          content: buildGitPacVapiSystemPrompt({ currentPage, userRole }),
        },
      ],
      tools,
    },
    voice: {
      provider: runtime.voiceProvider,
      voiceId: runtime.voiceId,
      speed: 1,
    },
    clientMessages: [
      "assistant.started",
      "conversation-update",
      "transcript",
      "tool-calls",
      "tool-calls-result",
      "speech-update",
      "status-update",
    ],
    serverMessages: [
      "assistant.started",
      "conversation-update",
      "transcript",
      "speech-update",
      "status-update",
      "tool-calls",
      "end-of-call-report",
      "hang",
    ],
    server: {
      url: `${runtime.publicServerUrl}/api/vapi/server-url`,
      ...(runtime.hasServerSecret
        ? {
            headers: {
              "x-vapi-secret": runtime.serverSecret,
            },
          }
        : {}),
    },
    artifactPlan: {
      recordingEnabled: false,
      videoRecordingEnabled: false,
    },
    endCallMessage: "Thank you for calling GitPac. Goodbye.",
    metadata: {
      source: "web",
      portal: "csp",
      brand: "gitpac",
      currentPage,
      userRole,
    },
  };
};

export const vapiService = {
  getVapiRuntimeInfo,
  buildGitPacVapiSystemPrompt,
  buildGitPacVapiAssistant,
};
