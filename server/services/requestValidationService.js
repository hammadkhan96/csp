const VALIDATION_STATUSES = new Set([
  "valid_request",
  "knowledge_gap_detected",
  "expected_behavior",
  "possible_duplicate",
  "insufficient_information",
  "needs_manual_review",
]);

const AI_VALIDATION_PROVIDER = String(process.env.AI_VALIDATION_PROVIDER || "")
  .trim()
  .toLowerCase();
const LOVABLE_API_KEY = String(process.env.LOVABLE_API_KEY || "").trim();
const LOVABLE_API_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

const normalizeText = (value) => String(value || "").trim();

const toNullableText = (value) => {
  const text = normalizeText(value);
  return text.length > 0 ? text : null;
};

const normalizeConfidence = (value, fallback = 0.5) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  if (numeric > 1) return Math.max(0, Math.min(1, numeric / 100));
  return Math.max(0, Math.min(1, numeric));
};

const toArray = (value) => (Array.isArray(value) ? value : []);

const parseMatchItems = (items, keyPrefix = "item") =>
  toArray(items)
    .map((item, index) => {
      if (!item) return null;
      if (typeof item === "string") {
        const title = normalizeText(item);
        if (!title) return null;
        return { id: `${keyPrefix}-${index + 1}`, title };
      }

      const title = normalizeText(item.title || item.name || item.label || item.requestTitle);
      if (!title) return null;

      return {
        id: toNullableText(item.id || item.key || item.requestId || `${keyPrefix}-${index + 1}`),
        title,
        summary: toNullableText(item.summary || item.reason || item.description),
        url: toNullableText(item.url),
      };
    })
    .filter(Boolean);

const buildResponse = ({
  status,
  title = null,
  analysis = null,
  reason,
  suggestedResponse = null,
  confidence = 0.5,
  matchedArticles = [],
  possibleDuplicates = [],
  questions = [],
  actions = null,
  raw = null,
}) => {
  const normalizedStatus = VALIDATION_STATUSES.has(status) ? status : "needs_manual_review";
  const titles = {
    valid_request: "Valid Request",
    knowledge_gap_detected: "Knowledge Gap Detected",
    expected_behavior: "Expected Behavior Identified",
    possible_duplicate: "Possible Duplicate Request",
    insufficient_information: "More Information Required",
    needs_manual_review: "Request Needs Human Review",
  };

  const fallbackAnalyses = {
    valid_request:
      "This request appears to describe a genuine issue or support need that should be submitted for review and handling.",
    knowledge_gap_detected:
      "The submitted request appears to describe a documented workflow, expected process, or product usage misunderstanding rather than a genuine platform defect.",
    expected_behavior:
      "The behavior described in this request appears to match current system logic or intended product behavior.",
    possible_duplicate:
      "This request appears similar to an existing issue or request and should be checked before a new one is created.",
    insufficient_information:
      "This request does not contain enough specific detail for the AI to validate it confidently.",
    needs_manual_review:
      "This request needs human review because the AI could not confidently determine whether it should be submitted directly.",
  };

  const fallbackResponses = {
    valid_request: "You can proceed with request creation.",
    knowledge_gap_detected:
      "Please review the relevant product guidance or process instructions before creating a new request. If the issue still persists after following the expected process, you may continue and create the request anyway.",
    expected_behavior:
      "This may not require a new request unless the outcome differs from the documented product flow.",
    possible_duplicate:
      "Please review related requests first. If this request is materially different or still requires action, you may continue and create it anyway.",
    insufficient_information:
      "Please improve the request description with the missing context, expected behavior, affected environment, and any evidence before submitting again.",
    needs_manual_review:
      "Please review the request carefully and continue only if it still needs to be logged for manual investigation.",
  };

  const fallbackActions = {
    valid_request: ["create_request"],
    knowledge_gap_detected: ["cancel", "create_anyway"],
    expected_behavior: ["cancel", "create_anyway"],
    possible_duplicate: ["cancel", "create_anyway"],
    insufficient_information: ["back_to_edit"],
    needs_manual_review: ["back_to_edit", "create_anyway"],
  };

  return {
    status: normalizedStatus,
    allowDirectCreate: normalizedStatus === "valid_request",
    title: toNullableText(title) || titles[normalizedStatus],
    analysis: toNullableText(analysis) || toNullableText(reason) || fallbackAnalyses[normalizedStatus],
    reason:
      toNullableText(reason) ||
      "The request could not be classified confidently. Please review the details before continuing.",
    suggestedResponse: toNullableText(suggestedResponse) || fallbackResponses[normalizedStatus],
    matchedArticles: parseMatchItems(matchedArticles, "article"),
    possibleDuplicates: parseMatchItems(possibleDuplicates, "duplicate"),
    questions: toArray(questions)
      .map((question) => normalizeText(question))
      .filter(Boolean),
    actions: toArray(actions).length > 0 ? toArray(actions) : fallbackActions[normalizedStatus],
    confidence: normalizeConfidence(confidence),
    raw,
  };
};

const buildMissingInfoResponse = (missingFields) =>
  buildResponse({
    status: "insufficient_information",
    title: "More Information Required",
    analysis: `The request is missing key details that are needed to validate it confidently: ${missingFields.join(", ")}.`,
    reason: `The request is missing key details: ${missingFields.join(", ")}.`,
    suggestedResponse: "Please add the missing information, improve the description, and submit again for validation.",
    confidence: 0.96,
    questions: missingFields.map((field) => `Please provide ${field}.`),
    actions: ["back_to_edit"],
    raw: { source: "input-validation", missingFields },
  });

const heuristicValidation = (payload) => {
  const title = normalizeText(payload.title).toLowerCase();
  const description = normalizeText(payload.description).toLowerCase();
  const combined = `${title}\n${description}`;
  const hasOnlyShortContent = combined.replace(/\s+/g, " ").trim().length < 25;
  const region = normalizeText(payload.region);
  const environment = normalizeText(payload.environment);
  const requestType = normalizeText(payload.requestType);
  const moduleName = normalizeText(payload.module);

  if (
    hasOnlyShortContent ||
    /^(test|hi|hello|help|issue|problem)$/i.test(title) ||
    /(^|\b)(idk|don't know|not working|broken)(\b|$)/i.test(combined)
  ) {
    return buildResponse({
      status: "insufficient_information",
      title: "More Information Required",
      analysis:
        "The request does not yet provide enough operational detail for the AI to confirm whether it represents a genuine issue or request.",
      reason: "The request does not include enough detail for the product team to investigate it yet.",
      suggestedResponse:
        "Please add what happened, what you expected to happen, the affected environment, and any error text or screenshots before trying again.",
      confidence: 0.82,
      questions: [
        "What happened?",
        "What should have happened instead?",
        "Which environment, region, and workflow were affected?",
      ],
      actions: ["back_to_edit"],
      raw: { source: "heuristic", rule: "insufficient-detail" },
    });
  }

  if (/(how do i|how to|where can i|guide|documentation|what is the process|steps to)/i.test(combined)) {
    return buildResponse({
      status: "knowledge_gap_detected",
      title: "Knowledge Gap Detected",
      analysis:
        "This request appears to describe a how-to, process clarification, or documented workflow rather than a new product defect.",
      reason: "This looks more like a guidance or process question than a product defect.",
      suggestedResponse:
        "Please review the relevant product guidance or process documentation before creating a new request. If the issue still persists, you can continue anyway.",
      confidence: 0.73,
      actions: ["cancel", "create_anyway"],
      raw: { source: "heuristic", rule: "knowledge-gap" },
    });
  }

  if (/(expected|as designed|working as intended|normal behavior|by design)/i.test(combined)) {
    return buildResponse({
      status: "expected_behavior",
      title: "Expected Behavior Identified",
      analysis:
        "The AI believes the described outcome matches normal platform behavior or a designed workflow rather than an unexpected defect.",
      reason: "The described behavior appears to match an expected workflow or designed system behavior.",
      suggestedResponse:
        "Please confirm the expected workflow with the requester first. If there is still a genuine issue or business impact, you may continue and create the request anyway.",
      confidence: 0.74,
      actions: ["cancel", "create_anyway"],
      raw: { source: "heuristic", rule: "expected-behavior" },
    });
  }

  if (/(same issue|again|duplicate|already reported|existing ticket|similar request)/i.test(combined)) {
    return buildResponse({
      status: "possible_duplicate",
      title: "Possible Duplicate Request",
      analysis:
        "The AI found signals that this request may overlap with an existing issue or previously reported request.",
      reason: "The request appears similar to an existing report and should be checked before creating a new one.",
      suggestedResponse:
        "Please review related requests first. If the context, customer, or impact is materially different, you can still create this request anyway.",
      confidence: 0.69,
      actions: ["cancel", "create_anyway"],
      possibleDuplicates: [
        {
          id: "RELATED-CHECK",
          title: "Similar request may already exist",
          summary: "Search by title, product module, and environment before creating another request.",
        },
      ],
      raw: { source: "heuristic", rule: "possible-duplicate" },
    });
  }

  if (!environment || !moduleName || !requestType || !region || description.length < 40) {
    return buildResponse({
      status: "needs_manual_review",
      title: "Request Needs Human Review",
      analysis:
        "The AI found enough signal to suggest this may matter, but not enough certainty to clearly classify it as valid, expected behavior, or a knowledge gap.",
      reason:
        "The request might be valid, but the current information is not strong enough for an automatic approval decision.",
      suggestedResponse:
        "Please review the details, add any missing context, and only continue if the request still needs to be formally logged.",
      confidence: 0.58,
      actions: ["back_to_edit", "create_anyway"],
      raw: { source: "heuristic", rule: "manual-review" },
    });
  }

  return buildResponse({
    status: "valid_request",
    title: "Valid Request",
    analysis:
      "The request appears to describe a genuine issue or actionable request and includes enough context to proceed with creation.",
    reason: "The request includes enough context to be created and routed for investigation.",
    suggestedResponse: "You can proceed with request creation.",
    confidence: 0.77,
    actions: ["create_request"],
    raw: { source: "heuristic", rule: "valid-request" },
  });
};

const mapAiStatus = (value) => {
  const normalized = normalizeText(value).toLowerCase();
  if (VALIDATION_STATUSES.has(normalized)) return normalized;
  if (normalized === "approved" || normalized === "valid" || normalized === "valid_request") return "valid_request";
  if (normalized === "knowledge_gap" || normalized === "guidance_needed") return "knowledge_gap_detected";
  if (normalized === "expected" || normalized === "expected_behaviour") return "expected_behavior";
  if (normalized === "duplicate" || normalized === "possible_duplicate") return "possible_duplicate";
  if (
    normalized === "needs_more_info" ||
    normalized === "missing_information" ||
    normalized === "insufficient_information"
  ) {
    return "insufficient_information";
  }
  return "needs_manual_review";
};

const mapLegacyDecision = (decision, issueCategory) => {
  const normalizedDecision = normalizeText(decision).toUpperCase();
  const normalizedCategory = normalizeText(issueCategory).toLowerCase();

  if (normalizedDecision === "APPROVED") {
    if (normalizedCategory.includes("guidance")) return "knowledge_gap_detected";
    return "valid_request";
  }
  if (normalizedDecision === "POSSIBLE_DUPLICATE") return "possible_duplicate";
  if (normalizedDecision === "NEEDS_MORE_INFO") return "insufficient_information";
  if (normalizedDecision === "REJECTED") {
    if (normalizedCategory.includes("guidance")) return "knowledge_gap_detected";
    if (normalizedCategory.includes("not a request")) return "needs_manual_review";
    return "expected_behavior";
  }
  return "needs_manual_review";
};

const normalizeAiResponse = (payload, raw) => {
  const status = raw?.status
    ? mapAiStatus(raw.status)
    : mapLegacyDecision(raw?.decision, raw?.issueCategory);

  return buildResponse({
    status,
    title: raw?.title,
    analysis: raw?.analysis || raw?.reasoning || raw?.rationale || raw?.summary,
    reason: raw?.reason || raw?.summary || raw?.explanation || raw?.decisionRationale,
    suggestedResponse:
      raw?.suggestedResponse ||
      raw?.guidance ||
      raw?.nextBestAction ||
      toArray(raw?.questionsToUser).join(" "),
    confidence: raw?.confidence,
    matchedArticles: raw?.matchedArticles,
    possibleDuplicates: raw?.possibleDuplicates || raw?.duplicates,
    questions: raw?.questions || raw?.questionsToUser || raw?.missingInfoChecklist,
    actions: raw?.actions,
    raw,
  });
};

const buildLovablePrompt = (payload) => {
  const systemPrompt = `You are the Idenfo Customer Success Portal validation engine.

Your job is to validate a request before it is created in the support system.

Classify each request into exactly one of these statuses:
- valid_request
- knowledge_gap_detected
- expected_behavior
- possible_duplicate
- insufficient_information
- needs_manual_review

Decision guidance:
- valid_request: enough context, seems like a real issue or actionable request.
- knowledge_gap_detected: mostly a how-to, process, or documentation gap.
- expected_behavior: the described outcome sounds like normal designed behavior.
- possible_duplicate: likely overlaps an existing request or previously reported issue.
- insufficient_information: missing key facts needed to triage.
- needs_manual_review: uncertain, sensitive, or mixed signals that need a human decision.

Output strict JSON only with this exact schema:
{
  "status": "valid_request" | "knowledge_gap_detected" | "expected_behavior" | "possible_duplicate" | "insufficient_information" | "needs_manual_review",
  "title": "user-facing title",
  "analysis": "assistant-style explanation of what the AI understood and why it classified the request this way",
  "reason": "short explanation",
  "suggestedResponse": "short next-step guidance",
  "actions": ["create_request" | "cancel" | "create_anyway" | "back_to_edit"],
  "confidence": 0-1,
  "matchedArticles": [{ "id": "KB-1", "title": "title", "summary": "summary" }],
  "possibleDuplicates": [{ "id": "REQ-1", "title": "title", "summary": "summary" }],
  "questions": ["question"]
}

Rules:
- Be concise and specific.
- Never invent product facts, KB articles, or duplicate IDs. If unknown, return empty arrays.
- Prefer insufficient_information over valid_request when the report lacks context.
- Prefer needs_manual_review when confidence is low or the signals are mixed.`;

  const userMessage = JSON.stringify(
    {
      title: payload.title,
      requestType: payload.requestType,
      priority: payload.priority,
      module: payload.module,
      platform: payload.platform,
      environment: payload.environment,
      region: payload.region,
      description: payload.description,
    },
    null,
    2,
  );

  return { systemPrompt, userMessage };
};

const callLovableValidation = async (payload) => {
  const { systemPrompt, userMessage } = buildLovablePrompt(payload);
  const response = await fetch(LOVABLE_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`AI validation failed with status ${response.status}${detail ? `: ${detail}` : ""}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("AI validation returned an empty response.");
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("AI validation returned invalid JSON.");
  }

  return normalizeAiResponse(payload, parsed);
};

export const validateRequestPayloadShape = (payload) => {
  const missingFields = [
    ["title", payload?.title],
    ["requestType", payload?.requestType],
    ["priority", payload?.priority],
    ["module", payload?.module],
    ["platform", payload?.platform],
    ["environment", payload?.environment],
    ["description", payload?.description],
  ]
    .filter(([, value]) => !normalizeText(value))
    .map(([key]) => key);

  return missingFields;
};

export const buildValidationInput = (body) => ({
  title: normalizeText(body?.title),
  requestType: normalizeText(body?.requestType || body?.request_type || body?.type),
  priority: normalizeText(body?.priority),
  module: normalizeText(body?.module || body?.productModule || body?.product_module),
  platform: normalizeText(body?.platform),
  environment: normalizeText(body?.environment),
  region: Array.isArray(body?.regions)
    ? body.regions.map((region) => normalizeText(region)).filter(Boolean).join(", ")
    : normalizeText(body?.region),
  description: normalizeText(body?.description),
});

export const validateRequestWithAi = async (payload) => {
  const missingFields = validateRequestPayloadShape(payload);
  if (missingFields.length > 0) {
    return buildMissingInfoResponse(missingFields);
  }

  const shouldUseLovable =
    AI_VALIDATION_PROVIDER === "lovable" || (!AI_VALIDATION_PROVIDER && LOVABLE_API_KEY.length > 0);

  if (shouldUseLovable) {
    return callLovableValidation(payload);
  }

  return heuristicValidation(payload);
};
