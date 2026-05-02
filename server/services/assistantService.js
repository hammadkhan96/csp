const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const LOVABLE_API_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

const normalizeText = (value) => String(value || "").trim();

const normalizeConversation = (items) =>
  (Array.isArray(items) ? items : [])
    .map((item) => ({
      role: item?.role === "assistant" ? "assistant" : "user",
      content: normalizeText(item?.content),
    }))
    .filter((item) => item.content.length > 0)
    .slice(-10);

const buildResponse = ({ reply, suggestedActions = [], error = false, details = null, provider = null, mock = false }) => ({
  reply,
  suggestedActions: suggestedActions.filter(Boolean),
  ...(error ? { error: true } : {}),
  ...(details ? { details } : {}),
  ...(provider ? { provider } : {}),
  ...(mock ? { mock: true } : {}),
});

const linkAction = (label, target) => ({
  type: "link",
  label,
  target,
});

const ASSISTANT_FRIENDLY_FAILURE =
  "I’m sorry, I couldn’t process your request right now. Please try again or create a request.";

class AssistantProviderError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AssistantProviderError";
    this.code = code;
  }
}

const getAssistantConfig = () => ({
  provider: normalizeText(process.env.AI_ASSISTANT_PROVIDER).toLowerCase(),
  openAiApiKey: normalizeText(process.env.OPENAI_API_KEY),
  geminiApiKey: normalizeText(process.env.GEMINI_API_KEY),
  openAiModel: normalizeText(process.env.OPENAI_MODEL) || "gpt-4o-mini",
  lovableApiKey: normalizeText(process.env.LOVABLE_API_KEY),
  nodeEnv: normalizeText(process.env.NODE_ENV).toLowerCase() || "development",
});

export const getAssistantRuntimeInfo = () => {
  const config = getAssistantConfig();
  return {
    provider: config.provider || "auto",
    nodeEnv: config.nodeEnv,
    hasOpenAiApiKey: config.openAiApiKey.length > 0,
    hasGeminiApiKey: config.geminiApiKey.length > 0,
    hasLovableApiKey: config.lovableApiKey.length > 0,
    hasAnyProviderKey:
      config.openAiApiKey.length > 0 || config.geminiApiKey.length > 0 || config.lovableApiKey.length > 0,
    openAiModel: config.openAiModel,
  };
};

// Demo mode is used whenever no real AI provider is configured.
// This keeps the assistant usable in local/dev environments until a real
// provider-backed knowledge layer is added.
const buildDemoAssistantReply = ({ message, context }) => {
  const response = heuristicAssistantReply({ message, context });
  return {
    ...response,
    provider: "demo",
    mock: true,
  };
};

export const getMockAssistantReply = ({ message = "", context = {} } = {}) =>
  buildDemoAssistantReply({ message, context });

const heuristicAssistantReply = ({ message, context }) => {
  const input = normalizeText(message).toLowerCase();
  const currentPage = normalizeText(context?.currentPage || "/");

  if (!input) {
    return buildResponse({
      reply:
        "Please share a GITPAC service, support, or request-related question and I will guide you with the next steps.",
      provider: "demo",
    });
  }

  if (/(how does idv work|what is idv|idv work|identity verification)/i.test(input)) {
    return buildResponse({
      reply:
        "IDV (Identity Verification) is the process used to verify a user's identity using document and biometric checks. It typically involves collecting identity evidence, validating the document, and confirming the user through face or liveness checks where applicable.",
      suggestedActions: [linkAction("Create Request", "/requests/new?type=Bug")],
      provider: "demo",
    });
  }

  if (/(uat|production|difference between uat and production|uat vs production)/i.test(input)) {
    return buildResponse({
      reply:
        "UAT is the testing environment used to verify workflows and changes before release, while Production is the live environment used for actual operations. If something works in UAT but not in Production, compare configuration, release state, and user permissions before raising a request.",
      suggestedActions: [linkAction("Create Service Request", "/requests/new?type=Support")],
      provider: "demo",
    });
  }

  if (/(camera|android|idv camera|camera not opening|camera not working)/i.test(input)) {
    return buildResponse({
      reply:
        "For IDV camera issues on Android, first confirm camera permissions are enabled, the browser or app is up to date, and no other app is locking the camera. If the issue persists, note the device model, Android version, browser or app version, environment, and any error text. If it still fails after those checks, you may want to create a request.",
      suggestedActions: [
        linkAction("Report an Issue", "/requests/new?type=Bug"),
        linkAction("Open New Request", "/requests/new"),
      ],
      provider: "demo",
    });
  }

  if (/(account review|how does account review work|review process)/i.test(input)) {
    return buildResponse({
      reply:
        "Account review typically follows the configured workflow for verification, checks, and decisioning. If you tell me which GITPAC service or process you are working in, I can explain the expected steps more precisely.",
      suggestedActions: [linkAction("Open Help Center", "/")],
      provider: "demo",
    });
  }

  if (/(deployment request|raise a deployment request|how do i raise a request|help me raise a request|create a request)/i.test(input)) {
    return buildResponse({
      reply:
        "You can raise a request from the New Request page by selecting the request type, module, platform, environment, and describing the issue or service need in detail. For deployment or rollout support, include the target environment, timing, and any compliance or operational considerations.",
      suggestedActions: [
        linkAction("Open New Request", "/requests/new"),
        linkAction("Create Service Request", "/requests/new?type=Support"),
      ],
      provider: "demo",
    });
  }

  if (/(expected behavior|is this expected|normal behavior|working as intended)/i.test(input)) {
    return buildResponse({
      reply:
        "It may be expected behavior, but the answer depends on the exact flow, environment, and outcome you are seeing. Share what happened, what you expected to happen, and where it occurred, and I can help determine whether it looks expected or like a real issue.",
      suggestedActions: [linkAction("Open New Request", "/requests/new")],
      provider: "demo",
    });
  }

  if (/(onboarding is stuck|onboarding stuck|stuck on onboarding|onboarding failed)/i.test(input)) {
    return buildResponse({
      reply:
        "If onboarding is stuck, gather the onboarding type, affected step, environment, region, any reference or profile ID, and the exact behavior or error shown. I can help you narrow down whether this is a guidance issue or something that should be submitted as a request.",
      suggestedActions: [linkAction("Create Service Request", "/requests/new?type=Support")],
      provider: "demo",
    });
  }

  if (/(help me troubleshoot|troubleshoot|issue|not working|error|failed|stuck)/i.test(input)) {
    return buildResponse({
      reply:
        "I can help you troubleshoot the issue. Please share the product or module, platform, environment, and the exact behavior you are seeing. If the issue still persists, you can raise a request.",
      suggestedActions:
        currentPage === "/requests/new"
          ? [linkAction("Report an Issue", "/requests/new?type=Bug")]
          : [linkAction("Report an Issue", "/requests/new?type=Bug")],
      provider: "demo",
    });
  }

  if (/(request|raise a request|new request|support request)/i.test(input)) {
    return buildResponse({
      reply:
        "You can raise a request from the New Request page by selecting the request type, module, platform, environment, and describing the issue in detail.",
      suggestedActions: [linkAction("Open New Request", "/requests/new")],
      provider: "demo",
    });
  }

  return buildResponse({
    reply:
      "I’m the GITPAC Assistant. I can help explain GITPAC services, troubleshoot issues, and guide you before creating a request. Please tell me what you need help with.",
    suggestedActions: [],
    provider: "demo",
  });
};

const buildPrompt = ({ message, conversation, context }) => {
  const systemPrompt = `You are the GITPAC Assistant inside the GITPAC Client Support Portal.
You help clients understand GITPAC services, guide them through accounting and compliance processes, troubleshoot issues, and support them before creating a request.
You should:
- Explain GITPAC services, workflows, and processes
- Help troubleshoot common issues
- Explain expected vs unexpected behavior
- Suggest when a user should create a request
- Be professional, clear, and concise
- Do not make up technical details if unsure
- If something sounds like a real issue, suggest creating a request

Return strict JSON only with this schema:
{
  "reply": "assistant reply text",
  "suggestedActions": [
    { "type": "link", "label": "Open New Request", "target": "/requests/new" }
  ]
}`;

  return {
    systemPrompt,
    messages: [
      {
        role: "user",
        content: JSON.stringify(
          {
            message,
            conversation,
            context,
          },
          null,
          2,
        ),
      },
    ],
  };
};

const parseProviderResponse = (content) => {
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new AssistantProviderError("response_parse_failed", "Assistant provider returned invalid JSON.");
  }

  return buildResponse({
    reply:
      normalizeText(parsed?.reply) ||
      "I can help with GITPAC service, support, and request-related questions. Please share a bit more detail.",
    suggestedActions: Array.isArray(parsed?.suggestedActions) ? parsed.suggestedActions : [],
  });
};

const callOpenAiAssistant = async ({ config, message, conversation, context }) => {
  if (!config.openAiApiKey) {
    throw new AssistantProviderError("provider_not_configured", "OPENAI_API_KEY is not configured.");
  }

  console.log("[Assistant] Calling AI provider...", {
    provider: "openai",
    model: config.openAiModel,
  });
  const { systemPrompt, messages } = buildPrompt({ message, conversation, context });
  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openAiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.openAiModel,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new AssistantProviderError(
      "provider_call_failed",
      `Assistant chat failed with status ${response.status}${detail ? `: ${detail}` : ""}`,
    );
  }

  console.log("[Assistant] AI provider response received", {
    provider: "openai",
    status: response.status,
  });
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new AssistantProviderError("empty_provider_response", "Assistant provider returned an empty response.");
  }

  return {
    ...parseProviderResponse(content),
    provider: "openai",
  };
};

const callLovableAssistant = async ({ config, message, conversation, context }) => {
  if (!config.lovableApiKey) {
    throw new AssistantProviderError("provider_not_configured", "LOVABLE_API_KEY is not configured.");
  }

  console.log("[Assistant] Calling AI provider...", {
    provider: "lovable",
    model: "google/gemini-3-flash-preview",
  });
  const { systemPrompt, messages } = buildPrompt({ message, conversation, context });
  const response = await fetch(LOVABLE_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.lovableApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      messages: [{ role: "system", content: systemPrompt }, ...messages],
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new AssistantProviderError(
      "provider_call_failed",
      `Assistant chat failed with status ${response.status}${detail ? `: ${detail}` : ""}`,
    );
  }

  console.log("[Assistant] AI provider response received", {
    provider: "lovable",
    status: response.status,
  });
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new AssistantProviderError("empty_provider_response", "Assistant provider returned an empty response.");
  }

  return {
    ...parseProviderResponse(content),
    provider: "lovable",
  };
};

export const getAssistantReply = async ({ message, conversation, context }) => {
  const normalized = {
    message: normalizeText(message),
    conversation: normalizeConversation(conversation),
    context: context && typeof context === "object" ? context : {},
  };

  const config = getAssistantConfig();
  const shouldUseOpenAi =
    config.provider === "openai" || (!config.provider && config.openAiApiKey.length > 0);
  const shouldUseLovable =
    config.provider === "lovable" ||
    (!config.provider && !shouldUseOpenAi && config.lovableApiKey.length > 0);

  if (shouldUseOpenAi) {
    return callOpenAiAssistant({ config, ...normalized });
  }

  if (shouldUseLovable) {
    return callLovableAssistant({ config, ...normalized });
  }

  console.info("[ASSISTANT][config] No AI provider configured. Using demo assistant mode.");
  return buildDemoAssistantReply(normalized);
};

export const buildAssistantFailureResponse = (details = "provider_call_failed") =>
  buildResponse({
    reply: ASSISTANT_FRIENDLY_FAILURE,
    suggestedActions: [
      linkAction("Create Service Request", "/requests/new?type=Support"),
      linkAction("Open New Request", "/requests/new"),
    ],
    error: true,
    details,
    provider: "fallback",
  });
