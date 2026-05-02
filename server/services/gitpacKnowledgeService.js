import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const knowledgePath = path.resolve(__dirname, "..", "data", "gitpacKnowledge.json");

const normalizeText = (value) => String(value || "").trim();

const safeParseKnowledge = () => {
  try {
    const raw = fs.readFileSync(knowledgePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("[VOICE][knowledge][load-error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return [];
  }
};

const knowledgeEntries = safeParseKnowledge();

const scoreKnowledgeItem = (entry, query) => {
  const normalizedQuery = normalizeText(query).toLowerCase();
  if (!normalizedQuery) return 0;

  let score = 0;
  const haystacks = [
    entry.title,
    entry.category,
    entry.summary,
    ...(Array.isArray(entry.keywords) ? entry.keywords : []),
    ...(Array.isArray(entry.details) ? entry.details : []),
  ]
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean);

  for (const haystack of haystacks) {
    if (haystack === normalizedQuery) score += 8;
    if (haystack.includes(normalizedQuery)) score += 5;
    const queryWords = normalizedQuery.split(/\s+/).filter(Boolean);
    for (const word of queryWords) {
      if (word.length >= 3 && haystack.includes(word)) {
        score += 1;
      }
    }
  }

  return score;
};

export const listGitPacKnowledge = () => knowledgeEntries;

export const searchGitPacKnowledge = ({ query, intent = "" }) => {
  const normalizedQuery = normalizeText(query);
  const normalizedIntent = normalizeText(intent).toLowerCase();

  if (!normalizedQuery) {
    return {
      snippets: [],
      answerHint: "Please share a little more detail so I can guide you properly.",
      confidence: 0,
    };
  }

  const ranked = knowledgeEntries
    .map((entry) => ({ entry, score: scoreKnowledgeItem(entry, normalizedQuery) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  if (ranked.length === 0) {
    return {
      snippets: [],
      answerHint:
        "I can help note your requirement and have the relevant team connect with you if you would like.",
      confidence: 0.18,
    };
  }

  const snippets = ranked.map(({ entry, score }) => ({
    id: entry.id,
    title: entry.title,
    category: entry.category,
    summary: entry.summary,
    details: Array.isArray(entry.details) ? entry.details.slice(0, 2) : [],
    guardrails: Array.isArray(entry.guardrails) ? entry.guardrails : [],
    handoffWhen: Array.isArray(entry.handoffWhen) ? entry.handoffWhen : [],
    score,
  }));

  const primary = snippets[0];
  const answerHint =
    normalizedIntent === "sales_interest"
      ? `${primary.summary} If you would like, I can also note your requirement for follow-up by the relevant team.`
      : `${primary.summary} If you need anything more specific, I can help record your requirement for follow-up.`;

  return {
    snippets,
    answerHint,
    confidence: Math.min(0.95, 0.45 + primary.score / 20),
  };
};

export const gitPacKnowledgeService = {
  listGitPacKnowledge,
  searchGitPacKnowledge,
};
