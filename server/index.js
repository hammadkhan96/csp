import express from "express";
import cors from "cors";
import helmet from "helmet";
import axios from "axios";
import multer from "multer";
import dotenv from "dotenv";
import { existsSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "crypto";
import { fileURLToPath } from "url";
import { requestDb, requestDbPath } from "./db.js";
import { sendEmail } from "./services/microsoftEmailService.js";
import { buildValidationInput, validateRequestWithAi } from "./services/requestValidationService.js";
import { buildAssistantFailureResponse, getAssistantReply, getAssistantRuntimeInfo, getMockAssistantReply } from "./services/assistantService.js";
import {
  buildVoiceSessionSummary,
  createBrowserRealtimeSession,
  createVoiceRealtimeSession,
  getVoiceAssistantRuntimeInfo,
  inferVoiceIntent,
} from "./services/voiceAssistantService.js";
import { executeVoiceAssistantAction } from "./services/voiceAssistantActions.js";
import { buildVoiceCallSummary, extractConversationTurnsFromVapiArtifact } from "./services/callAuditService.js";
import {
  createVoiceCallbackRecord,
  createVoiceLeadRecord,
  finalizeVoiceCallRecord,
  getVoiceTicketStatus,
  normalizeVoiceTicketInput,
  searchVoiceKnowledge,
  verifyVoiceClient,
} from "./services/gitpacVoiceService.js";
import { buildGitPacVapiAssistant, getVapiRuntimeInfo } from "./services/vapiService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, ".env") });

const PORT = Number(process.env.PORT || 5050);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:8080";
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const AUTH_EMAIL_LOGO_CID = "idenfo-white-logo";
const AUTH_EMAIL_LOGO_PATH = path.resolve(__dirname, "..", "public", "id-white.png");
const AUTH_EMAIL_LOGO_ROUTE = "/email-assets/id-white.png";
const CLIENT_DIST_DIR = path.resolve(__dirname, "..", "dist");
const CLIENT_INDEX_HTML = path.resolve(CLIENT_DIST_DIR, "index.html");
const OPENAI_CONNECT_ORIGINS = ["https://api.openai.com"];
const MAX_ATTACHMENT_COUNT = 5;
const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;
const ATTACHMENTS_DIR = path.resolve(__dirname, "uploads", "request-attachments");
const ALLOWED_REQUEST_STATUSES = new Set(["Open", "In Progress", "Blocked", "Resolved"]);
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  "application/json",
  "application/msword",
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/zip",
  "application/x-zip-compressed",
  "audio/mpeg",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/webp",
  "text/csv",
  "text/plain",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);
const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  ".csv",
  ".doc",
  ".docx",
  ".gif",
  ".jpeg",
  ".jpg",
  ".json",
  ".mp3",
  ".mp4",
  ".mov",
  ".pdf",
  ".png",
  ".ppt",
  ".pptx",
  ".svg",
  ".txt",
  ".webm",
  ".webp",
  ".xls",
  ".xlsx",
  ".zip",
]);

const {
  JIRA_BASE_URL,
  JIRA_EMAIL,
  JIRA_API_TOKEN,
  JIRA_PROJECT_KEY = "ICAO",
  JIRA_WEBHOOK_SECRET,
  JIRA_ISSUE_TYPE_DEFAULT = "Task",
  JIRA_ISSUE_TYPE_BUG,
  JIRA_ISSUE_TYPE_SUPPORT,
  JIRA_ISSUE_TYPE_FEATURE,
  JIRA_ISSUE_TYPE_OTHER,
  JIRA_CLIENT_NAME_FIELD_ID,
  JIRA_SUBMITTED_BY_FIELD_ID,
  JIRA_SUBMITTER_EMAIL_FIELD_ID,
  JIRA_PORTAL_SOURCE_FIELD_ID,
  MIGRATION_TOKEN,
  FRONTEND_PUBLIC_URL,
  EMAIL_PUBLIC_BASE_URL,
} = process.env;

const getMissingJiraConfigKeys = () =>
  [
    ["JIRA_BASE_URL", JIRA_BASE_URL],
    ["JIRA_EMAIL", JIRA_EMAIL],
    ["JIRA_API_TOKEN", JIRA_API_TOKEN],
    ["JIRA_PROJECT_KEY", JIRA_PROJECT_KEY],
  ]
    .filter(([, value]) => String(value || "").trim().length === 0)
    .map(([key]) => key);

const getJiraConfigWarning = () => {
  const missingKeys = getMissingJiraConfigKeys();
  return missingKeys.length > 0
    ? `Jira not configured. Missing: ${missingKeys.join(", ")}`
    : null;
};

console.info("[REQUESTS] Storage mode: SQLite", {
  dbPath: requestDbPath,
  attachmentsDir: ATTACHMENTS_DIR,
});

const jiraConfigWarning = getJiraConfigWarning();
const hasJiraConfig = !jiraConfigWarning;
if (jiraConfigWarning) {
  console.warn("[SERVER]", jiraConfigWarning);
}

const jiraAuth = Buffer.from(`${JIRA_EMAIL || ""}:${JIRA_API_TOKEN || ""}`).toString("base64");
const jiraApi = axios.create({
  baseURL: `${JIRA_BASE_URL || "https://example.atlassian.net"}/rest/api/3`,
  headers: {
    Authorization: `Basic ${jiraAuth}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  },
  timeout: 15000,
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: MAX_ATTACHMENT_COUNT,
    fileSize: MAX_ATTACHMENT_SIZE_BYTES,
  },
});

const getLocalOriginVariants = (origin) => {
  const value = String(origin || "").trim();
  if (!value) return [];

  try {
    const url = new URL(value);
    const isLocalHost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!isLocalHost) return [url.origin];

    const alternateHost = url.hostname === "localhost" ? "127.0.0.1" : "localhost";
    const alternateUrl = new URL(url.origin);
    alternateUrl.hostname = alternateHost;
    return [url.origin, alternateUrl.origin];
  } catch {
    return [value];
  }
};

const ALLOWED_FRONTEND_ORIGINS = Array.from(
  new Set([
    ...getLocalOriginVariants(FRONTEND_ORIGIN),
    ...getLocalOriginVariants(FRONTEND_PUBLIC_URL),
  ].filter(Boolean)),
);

const getUploadedAttachments = (files) => {
  const parsedFiles = Array.isArray(files) ? files : [];
  const attachments = parsedFiles.filter((file) => file?.fieldname === "attachments");

  if (attachments.length !== parsedFiles.length) {
    throw new Error("Invalid upload field. Only attachments are allowed.");
  }

  return attachments;
};

const sanitizeFileName = (fileName) =>
  String(fileName || "attachment")
    .replace(/[^\w.\-() ]+/g, "_")
    .replace(/\s+/g, " ")
    .trim() || "attachment";

const isAllowedAttachmentType = (file) => {
  const mimeType = String(file?.mimetype || "")
    .trim()
    .toLowerCase();
  const extension = path.extname(String(file?.originalname || "")).trim().toLowerCase();

  if (ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
    return true;
  }

  return ALLOWED_ATTACHMENT_EXTENSIONS.has(extension);
};

const validateUploadedAttachments = (files) => {
  const attachments = Array.isArray(files) ? files : [];

  for (const file of attachments) {
    const fileName = String(file?.originalname || "attachment").trim() || "attachment";
    const fileSize = Number(file?.size || 0);

    if (fileSize <= 0) {
      return `${fileName} is empty. Please upload a non-empty file.`;
    }

    if (fileSize > MAX_ATTACHMENT_SIZE_BYTES) {
      return `${fileName} exceeds the 10 MB upload limit.`;
    }

    if (!isAllowedAttachmentType(file)) {
      return `${fileName} is not a supported attachment type. Allowed files include PDF, Office documents, images, text, ZIP, MP3, and MP4/WebM/MOV videos.`;
    }
  }

  return null;
};

const app = express();
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'", ...ALLOWED_FRONTEND_ORIGINS, ...OPENAI_CONNECT_ORIGINS],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    hsts: IS_PRODUCTION,
    referrerPolicy: { policy: "no-referrer" },
  }),
);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_FRONTEND_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }

      console.warn("[CORS] Blocked origin", {
        origin,
        allowedOrigins: ALLOWED_FRONTEND_ORIGINS,
      });
      callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-user-id", "x-user-email"],
  }),
);
app.use("/webhooks/jira", express.raw({ type: "application/json", limit: "2mb" }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.get(AUTH_EMAIL_LOGO_ROUTE, async (_req, res) => {
  try {
    const fileBuffer = await fs.readFile(AUTH_EMAIL_LOGO_PATH);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(fileBuffer);
  } catch (error) {
    console.error("[EMAIL] Unable to serve auth email logo", error);
    res.status(404).end();
  }
});

const getAuthRedirectBaseUrl = () => {
  const candidate = String(FRONTEND_PUBLIC_URL || FRONTEND_ORIGIN || "").trim();
  if (!candidate) return null;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
};

const getPublicHttpsBaseUrl = () => {
  const candidates = [EMAIL_PUBLIC_BASE_URL, FRONTEND_PUBLIC_URL];

  for (const candidate of candidates) {
    const value = String(candidate || "").trim();
    if (!value) continue;

    try {
      const url = new URL(value);
      if (url.protocol === "https:") {
        return url.origin;
      }
    } catch {
      // ignore invalid candidates
    }
  }

  return null;
};

const getSafeAbsoluteUrl = (candidate) => {
  const value = String(candidate || "").trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
};

const getAuthRedirectUrl = (pathname, preferredUrl) => {
  const safePreferredUrl = getSafeAbsoluteUrl(preferredUrl);
  if (safePreferredUrl) {
    return safePreferredUrl;
  }

  const baseUrl = getAuthRedirectBaseUrl();
  return baseUrl ? `${baseUrl}${pathname}` : undefined;
};

const AUTH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const AUTH_RESET_TTL_MS = 60 * 60 * 1000;
const AUTH_SESSION_STORAGE_PREFIX = "idenfo-auth";

const hashSecret = (value) => createHash("sha256").update(String(value || "")).digest("hex");

const hashPassword = (password) => {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(String(password || ""), salt, 64).toString("hex");
  return `${salt}:${derived}`;
};

const verifyPassword = (password, passwordHash) => {
  const [salt, expected] = String(passwordHash || "").split(":");
  if (!salt || !expected) return false;

  const derived = scryptSync(String(password || ""), salt, 64);
  const expectedBuffer = Buffer.from(expected, "hex");
  if (derived.length !== expectedBuffer.length) return false;
  return timingSafeEqual(derived, expectedBuffer);
};

const createOpaqueToken = () => randomBytes(32).toString("hex");
let cachedAuthEmailLogoAttachmentPromise = null;

const getAuthEmailLogoUrl = () => {
  const baseUrl = getPublicHttpsBaseUrl();
  if (!baseUrl) return null;

  try {
    return new URL(AUTH_EMAIL_LOGO_ROUTE, `${baseUrl}/`).toString();
  } catch {
    return null;
  }
};

const getAuthEmailLogoAttachment = async () => {
  if (!cachedAuthEmailLogoAttachmentPromise) {
    cachedAuthEmailLogoAttachmentPromise = fs
      .readFile(AUTH_EMAIL_LOGO_PATH)
      .then((fileBuffer) => ({
        name: "id-white.png",
        contentType: "image/png",
        contentBytes: fileBuffer.toString("base64"),
        contentId: AUTH_EMAIL_LOGO_CID,
        contentLocation: `cid:${AUTH_EMAIL_LOGO_CID}`,
        isInline: true,
      }))
      .catch((error) => {
        cachedAuthEmailLogoAttachmentPromise = null;
        throw error;
      });
  }

  return cachedAuthEmailLogoAttachmentPromise;
};

const normalizeAuthUser = (userRow) => {
  if (!userRow) return null;
  const userId = userRow.user_id || userRow.id;

  return {
    id: userId,
    email: userRow.email,
    user_metadata: {
      full_name: userRow.name,
      name: userRow.name,
      role: userRow.role || "client_user",
      org_id: userRow.org_id || null,
    },
  };
};

const normalizeAuthProfile = (userRow) => {
  if (!userRow) return null;
  const userId = userRow.user_id || userRow.id;

  return {
    id: userId,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role || "client_user",
    org_id: userRow.org_id || null,
    avatar_url: null,
  };
};

const buildFrontendLink = (path, params = {}) => {
  const baseUrl = getAuthRedirectBaseUrl();
  if (!baseUrl) {
    throw new Error("FRONTEND_PUBLIC_URL or FRONTEND_ORIGIN must be configured for auth links");
  }

  const url = new URL(path, baseUrl);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  });
  return url.toString();
};

const createSessionForUser = (userRow) => {
  const rawToken = createOpaqueToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + AUTH_SESSION_TTL_MS);
  const sessionRow = requestDb.createAuthSession({
    id: randomUUID(),
    user_id: userRow.id,
    token_hash: hashSecret(rawToken),
    created_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
  });

  if (!sessionRow) {
    throw new Error("Unable to create auth session");
  }

  return {
    access_token: rawToken,
    token_type: "bearer",
    expires_at: expiresAt.toISOString(),
    user: normalizeAuthUser(userRow),
    profile: normalizeAuthProfile(userRow),
  };
};

const createUserToken = (userId, tokenType, ttlMs) => {
  const rawToken = createOpaqueToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  requestDb.createAuthToken({
    id: randomUUID(),
    user_id: userId,
    token_hash: hashSecret(rawToken),
    token_type: tokenType,
    created_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    used_at: null,
  });

  return rawToken;
};

const getBearerToken = (req) => {
  const authorization = String(req.header("authorization") || "").trim();
  if (!authorization.toLowerCase().startsWith("bearer ")) return null;
  return authorization.slice(7).trim() || null;
};

const getAuthenticatedUser = (req) => {
  const token = getBearerToken(req);
  if (!token) return null;

  const sessionRow = requestDb.getAuthSessionByTokenHash(hashSecret(token));
  if (!sessionRow) return null;

  return {
    session: {
      access_token: token,
      token_type: "bearer",
      expires_at: sessionRow.expires_at,
      user: normalizeAuthUser(sessionRow),
    },
    user: normalizeAuthUser(sessionRow),
    profile: normalizeAuthProfile(sessionRow),
    raw: sessionRow,
  };
};

const requireAuthenticatedUser = (req, res) => {
  const authState = getAuthenticatedUser(req);
  if (!authState?.user) {
    res.status(401).json({ error: "Authentication required." });
    return null;
  }
  return authState;
};

const buildAuthEmailHtml = ({ preheader, title, message, buttonText, actionLink }) => {
  const logoSrc = getAuthEmailLogoUrl() || `cid:${AUTH_EMAIL_LOGO_CID}`;

  console.info("[EMAIL][TEMPLATE][logo-src]", { logoSrc });

  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0; padding:0; background-color:#F3F6FB; font-family:Arial, Helvetica, sans-serif; line-height:1.5; color:#111827;">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all;">
      ${preheader}
    </div>
    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="width:100%; background-color:#F3F6FB; margin:0; padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px; width:100%;">
            <tr>
              <td align="center" style="background-color:#2563EB; height:70px; padding:14px 24px; border-radius:16px 16px 0 0;">
                <img src="${logoSrc}" alt="Idenfo" width="120" style="display:block; margin:0 auto; width:120px; max-width:120px; height:auto; border:0; outline:none; text-decoration:none;" />
              </td>
            </tr>
            <tr>
              <td style="background-color:#FFFFFF; padding:40px; border:1px solid #DCE5F2; border-top:0; border-radius:0 0 16px 16px;">
                <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                  <tr>
                    <td align="center" style="padding-bottom:8px; color:#2563EB; font-size:14px; font-weight:700; letter-spacing:0.6px; text-transform:uppercase; font-family:Arial, Helvetica, sans-serif;">
                      Idenfo Success Hub
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding-bottom:16px; color:#111827; font-size:30px; font-weight:700; line-height:1.2; font-family:Arial, Helvetica, sans-serif;">
                      ${title}
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding-bottom:28px; color:#4B5563; font-size:16px; line-height:1.6; font-family:Arial, Helvetica, sans-serif;">
                      ${message}
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding:0 0 32px 0;">
                      <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center">
                        <tr>
                          <td align="center">
                            <a href="${actionLink}" style="display:inline-block; background-color:#2563EB; color:#FFFFFF; padding:14px 28px; text-decoration:none; border-radius:8px; font-weight:700; font-family:Arial, Helvetica, sans-serif; font-size:16px; mso-padding-alt:0;">
                              ${buttonText}
                            </a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding-top:24px; border-top:1px solid #E5E7EB; color:#6B7280; font-size:12px; line-height:1.7; font-family:Arial, Helvetica, sans-serif;">
                      <strong style="color:#374151;">Idenfo Success Hub</strong><br />
                      Helping you manage requests and support efficiently.<br />
                      If you did not request this email, please ignore it.<br />
                      &copy; Idenfo
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
};

const buildSignupEmailHtml = (actionLink) =>
  buildAuthEmailHtml({
    preheader: "Verify your email address to finish setting up your Idenfo Success Hub account.",
    title: "Verify Your Email",
    message: "Follow the link below to verify your email address and finish setting up your account.",
    buttonText: "Verify Email",
    actionLink,
  });

const buildResetPasswordEmailHtml = (actionLink) =>
  buildAuthEmailHtml({
    preheader: "Reset your password to regain access to your Idenfo Success Hub account.",
    title: "Reset Your Password",
    message: "Follow the link below to reset your password and regain access to your account.",
    buttonText: "Reset Password",
    actionLink,
  });

app.post("/api/auth/signup", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const name = String(req.body?.name || "").trim();

    console.info("[AUTH] signup request received", {
      route: "/api/auth/signup",
      email,
      hasName: Boolean(name),
      hasPassword: Boolean(password),
    });

    if (!email || !password || !name) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }

    const existingUser = requestDb.getAuthUserByEmail(email);
    if (existingUser?.email_verified_at) {
      return res.status(409).json({ error: "An account already exists for this email." });
    }

    const now = new Date().toISOString();
    const userRow =
      existingUser
        ? requestDb.updateAuthUser({
            id: existingUser.id,
            name,
            role: existingUser.role || "client_user",
            org_id: existingUser.org_id || null,
            email_verified_at: null,
            password_hash: hashPassword(password),
            updated_at: now,
          })
        : requestDb.createAuthUser({
            id: randomUUID(),
            email,
            name,
            password_hash: hashPassword(password),
            role: "client_user",
            org_id: null,
            email_verified_at: null,
            created_at: now,
            updated_at: now,
          });

    if (!userRow) {
      throw new Error("Unable to create the account.");
    }

    const verifyToken = createUserToken(userRow.id, "verify_email", AUTH_VERIFY_TTL_MS);
    const actionLink = buildFrontendLink("/login", {
      verify_token: verifyToken,
      verified_email: email,
      ...(req.body?.redirectTo ? { origin: req.body.redirectTo } : {}),
    });
    const authEmailLogoAttachment = await getAuthEmailLogoAttachment();
    await sendEmail({
      to: email,
      subject: "Verify your email - Idenfo Success Hub",
      html: buildSignupEmailHtml(actionLink),
      attachments: [authEmailLogoAttachment],
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[AUTH] signup failed", error);
    console.error("[AUTH] signup failed stack", error?.stack || null);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Unable to send verification email.",
    });
  }
});

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();

    console.info("[AUTH] forgot-password request received", {
      route: "/api/auth/forgot-password",
      email,
    });

    if (!email) {
      return res.status(400).json({ error: "Email is required." });
    }
    const userRow = requestDb.getAuthUserByEmail(email);
    if (userRow?.email_verified_at) {
      const resetToken = createUserToken(userRow.id, "reset_password", AUTH_RESET_TTL_MS);
      const actionLink = buildFrontendLink("/login", {
        reset_token: resetToken,
        reset_email: email,
        ...(req.body?.redirectTo ? { origin: req.body.redirectTo } : {}),
      });
      const authEmailLogoAttachment = await getAuthEmailLogoAttachment();

      await sendEmail({
        to: email,
        subject: "Reset your password - Idenfo Success Hub",
        html: buildResetPasswordEmailHtml(actionLink),
        attachments: [authEmailLogoAttachment],
      });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[AUTH] forgot password failed", error);
    console.error("[AUTH] forgot password failed stack", error?.stack || null);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Unable to send password reset email.",
    });
  }
});

app.post("/api/auth/verify-email", async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    if (!token) {
      return res.status(400).json({ error: "Verification token is required." });
    }

    const tokenRow = requestDb.getAuthToken(hashSecret(token), "verify_email");
    if (!tokenRow || tokenRow.used_at) {
      return res.status(400).json({ error: "Verification link is invalid or has expired." });
    }

    const now = new Date().toISOString();
    const userRow = requestDb.updateAuthUser({
      id: tokenRow.user_id,
      name: tokenRow.name,
      role: tokenRow.role || "client_user",
      org_id: tokenRow.org_id || null,
      email_verified_at: now,
      password_hash: tokenRow.password_hash,
      updated_at: now,
    });
    requestDb.markAuthTokenUsed(tokenRow.id, now);

    return res.status(200).json({
      success: true,
      message: "Your email has been verified. You can now sign in.",
      user: normalizeAuthUser(userRow),
      profile: normalizeAuthProfile(userRow),
    });
  } catch (error) {
    console.error("[AUTH] verify email failed", error);
    return res.status(500).json({ error: "Unable to verify email." });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  try {
    const token = String(req.body?.token || "").trim();
    const password = String(req.body?.password || "");

    if (!token || !password) {
      return res.status(400).json({ error: "Reset token and new password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }

    const tokenRow = requestDb.getAuthToken(hashSecret(token), "reset_password");
    if (!tokenRow || tokenRow.used_at) {
      return res.status(400).json({ error: "Reset link is invalid or has expired." });
    }

    const now = new Date().toISOString();
    requestDb.updateAuthUser({
      id: tokenRow.user_id,
      name: tokenRow.name,
      role: tokenRow.role || "client_user",
      org_id: tokenRow.org_id || null,
      email_verified_at: tokenRow.email_verified_at || now,
      password_hash: hashPassword(password),
      updated_at: now,
    });
    requestDb.deleteAuthSessionsByUserId(tokenRow.user_id);
    requestDb.markAuthTokenUsed(tokenRow.id, now);

    return res.status(200).json({
      success: true,
      message: "Password updated successfully. You can now sign in.",
    });
  } catch (error) {
    console.error("[AUTH] reset password failed", error);
    return res.status(500).json({ error: "Unable to reset password." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const userRow = requestDb.getAuthUserByEmail(email);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    if (!userRow.email_verified_at) {
      return res.status(403).json({ error: "Please verify your email before signing in." });
    }

    const session = createSessionForUser(userRow);
    return res.status(200).json({ session, user: session.user, profile: session.profile });
  } catch (error) {
    console.error("[AUTH] login failed", error);
    return res.status(500).json({ error: "Unable to sign in." });
  }
});

app.get("/api/auth/session", async (req, res) => {
  const authState = getAuthenticatedUser(req);
  if (!authState?.user) {
    return res.status(401).json({ error: "No active session." });
  }

  return res.status(200).json({
    session: authState.session,
    user: authState.user,
    profile: authState.profile,
  });
});

app.post("/api/auth/logout", async (req, res) => {
  const token = getBearerToken(req);
  if (token) {
    requestDb.deleteAuthSessionByTokenHash(hashSecret(token));
  }
  return res.status(200).json({ success: true });
});

app.get("/api/auth/organizations", async (_req, res) => {
  return res.status(200).json(requestDb.listOrganizations());
});

app.patch("/api/auth/profile", async (req, res) => {
  const authState = requireAuthenticatedUser(req, res);
  if (!authState) return;

  const name = String(req.body?.name || "").trim();
  const orgId = String(req.body?.org_id || "").trim() || null;
  if (!name) {
    return res.status(400).json({ error: "Name is required." });
  }

  const updated = requestDb.updateAuthUserProfile({
    id: authState.user.id,
    name,
    org_id: authState.profile?.role === "client_user" ? authState.profile.org_id || null : orgId,
    updated_at: new Date().toISOString(),
  });

  return res.status(200).json({
    success: true,
    profile: normalizeAuthProfile(updated),
    user: normalizeAuthUser(updated),
  });
});

app.get("/api/admin/stats", async (req, res) => {
  const authState = requireAuthenticatedUser(req, res);
  if (!authState) return;
  if (authState.profile?.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }

  return res.status(200).json({
    totalReqs: requestDb.listRequests({ createdBy: null }).length,
    totalUsers: requestDb.countUsers(),
    totalOrgs: requestDb.countOrganizations(),
  });
});

const makeAdfParagraph = (text) => ({
  type: "paragraph",
  content: [{ type: "text", text: String(text || "") }],
});

const makeAdfDoc = (lines) => ({
  type: "doc",
  version: 1,
  content: lines.map((line) => makeAdfParagraph(line)),
});

const toPortalType = (input) => {
  const normalized = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");

  if (normalized === "bug") return "Bug";
  if (normalized === "support" || normalized === "technicalsupport") return "Support";
  if (normalized === "feature" || normalized === "newfeature") return "New Feature";
  if (normalized === "other" || normalized === "otherquestions") return "Other";
  return String(input || "Other").trim() || "Other";
};

const resolveIssueTypeName = (requestType) => {
  const portalType = toPortalType(requestType);
  const normalized = portalType.toLowerCase();

  if (normalized === "bug") return JIRA_ISSUE_TYPE_BUG || JIRA_ISSUE_TYPE_DEFAULT || "Task";
  if (normalized === "support") return JIRA_ISSUE_TYPE_SUPPORT || JIRA_ISSUE_TYPE_DEFAULT || "Task";
  if (normalized === "new feature") return JIRA_ISSUE_TYPE_FEATURE || JIRA_ISSUE_TYPE_DEFAULT || "Task";
  if (normalized === "other") return JIRA_ISSUE_TYPE_OTHER || JIRA_ISSUE_TYPE_DEFAULT || "Task";
  return JIRA_ISSUE_TYPE_DEFAULT || "Task";
};

const mapPriorityName = (priority) => {
  const normalized = String(priority || "").trim().toLowerCase();
  if (normalized === "high" || normalized === "critical" || normalized === "urgent") return "High";
  if (normalized === "medium") return "Medium";
  if (normalized === "low") return "Low";
  return null;
};

const normalizeRequestStatus = (input) => {
  const normalized = String(input || "")
    .trim()
    .toLowerCase();

  if (normalized === "in progress") return "In Progress";
  if (normalized === "blocked") return "Blocked";
  if (normalized === "resolved" || normalized === "closed") return "Resolved";
  if (normalized === "pending" || normalized === "open") return "Open";
  return "Open";
};

const mapJiraStatusToPortalStatus = (input) => {
  const normalized = String(input || "")
    .trim()
    .toLowerCase();

  if (!normalized) return null;
  if (normalized === "open" || normalized === "to do" || normalized === "todo") return "Open";
  if (normalized === "in progress" || normalized === "inprogress") return "In Progress";
  if (normalized === "blocked") return "Blocked";
  if (normalized === "done" || normalized === "resolved") return "Resolved";
  return null;
};

const extractTextFromAdfNode = (node) => {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) {
    return node.map((item) => extractTextFromAdfNode(item)).join("");
  }

  const text = typeof node.text === "string" ? node.text : "";
  const contentText = Array.isArray(node.content) ? node.content.map((item) => extractTextFromAdfNode(item)).join("") : "";
  const separator = node.type === "paragraph" || node.type === "hardBreak" ? "\n" : "";
  return `${text}${contentText}${separator}`;
};

const extractJiraCommentText = (body) =>
  extractTextFromAdfNode(body)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();

const logJiraWebhook = ({ level = "info", eventType, issueKey, requestId = null, action, error = null, extra = null }) => {
  const logger = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
  logger("[JIRA][webhook]", {
    eventType,
    issueKey: issueKey || null,
    requestId: requestId || null,
    action,
    error: error ? String(error) : null,
    ...(extra ? { extra } : {}),
  });
};

const parseJiraWebhookPayload = (req) => {
  if (Buffer.isBuffer(req.body)) {
    const raw = req.body.toString("utf8").trim();
    if (!raw) return {};
    return JSON.parse(raw);
  }

  if (req.body && typeof req.body === "object") {
    return req.body;
  }

  return {};
};

const getJiraWebhookSignatureParts = (signatureHeader) => {
  const raw = String(signatureHeader || "").trim();
  if (!raw) return null;

  const [algorithm, signature] = raw.split("=", 2);
  const normalizedAlgorithm = String(algorithm || "").trim().toLowerCase();
  const normalizedSignature = String(signature || "").trim().toLowerCase();

  if (!normalizedAlgorithm || !normalizedSignature) {
    return null;
  }

  if (!["sha256", "sha1", "sha512"].includes(normalizedAlgorithm)) {
    return null;
  }

  if (!/^[a-f0-9]+$/i.test(normalizedSignature)) {
    return null;
  }

  return {
    algorithm: normalizedAlgorithm,
    signature: normalizedSignature,
  };
};

const verifyJiraWebhookSignature = (req) => {
  if (!JIRA_WEBHOOK_SECRET) {
    return { ok: false, mode: "missing-secret", reason: "JIRA_WEBHOOK_SECRET is not configured." };
  }

  const signatureHeader = req.header("x-hub-signature");
  const signatureParts = getJiraWebhookSignatureParts(signatureHeader);

  if (signatureParts && Buffer.isBuffer(req.body)) {
    const expectedSignature = createHmac(signatureParts.algorithm, JIRA_WEBHOOK_SECRET).update(req.body).digest("hex");
    const receivedBuffer = Buffer.from(signatureParts.signature, "hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");

    if (receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer)) {
      return { ok: true, mode: "x-hub-signature" };
    }

    return { ok: false, mode: "x-hub-signature", reason: "Invalid Jira webhook signature." };
  }

  if (!IS_PRODUCTION) {
    const providedSecret = req.header("x-webhook-secret");
    if (providedSecret && providedSecret === JIRA_WEBHOOK_SECRET) {
      return { ok: true, mode: "x-webhook-secret-dev" };
    }
  }

  return {
    ok: false,
    mode: signatureHeader ? "x-hub-signature" : "missing-signature",
    reason: IS_PRODUCTION
      ? "Missing or invalid Jira webhook signature."
      : "Missing valid Jira webhook signature or dev webhook secret.",
  };
};

const slugifyLabelPart = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const deriveClientNameFromEmail = (email) => {
  const domain = String(email || "").split("@")[1] || "";
  const root = domain.split(".")[0] || "";
  if (!root) return null;
  return root
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const resolveClientContext = async (requestRow) => {
  const submittedBy = String(requestRow?.created_by_name || "").trim() || "Unknown User";
  const submitterEmail = String(requestRow?.created_by_email || "").trim() || "-";
  let clientName = String(
    requestRow?.client_name || requestRow?.company_name || requestRow?.organization_name || ""
  ).trim();

  if (!clientName) {
    clientName = deriveClientNameFromEmail(submitterEmail) || "Unknown Client";
  }

  return {
    clientName,
    submittedBy,
    submitterEmail,
  };
};

const buildJiraDescription = (payload) => {
  const regionsValue = Array.isArray(payload.regions) ? payload.regions.join(", ") : "";
  const lines = [
    "Client Information",
    `Client Name / Company Name: ${payload.clientName || "-"}`,
    `Submitted By: ${payload.submittedBy || "-"}`,
    `Submitter Email: ${payload.submitterEmail || "-"}`,
    `Source: ${payload.source || "Customer Success Portal"}`,
    `Portal Request ID: ${payload.requestId || "-"}`,
    "",
    `Request ID: ${payload.requestId || "-"}`,
    `Type: ${payload.requestType || "-"}`,
    `Priority: ${payload.priority || "-"}`,
    `Module: ${payload.productModule || "-"}`,
    `Platform: ${payload.platform || "-"}`,
    `Environment: ${payload.environment || "-"}`,
    `Regions: ${regionsValue || "-"}`,
    "",
    "Description:",
    payload.description || "-",
  ];
  return makeAdfDoc(lines);
};

const createJiraIssueStrict = async (payload) => {
  const issueTypeName = resolveIssueTypeName(payload.requestType);
  const priorityName = mapPriorityName(payload.priority);
  const clientLabelPart = slugifyLabelPart(payload.clientName);
  const labels = ["source-csp", clientLabelPart ? `client-${clientLabelPart}` : null].filter(Boolean);

  console.info("[JIRA][create] issueType", {
    portalType: payload.requestType,
    jiraIssueType: issueTypeName,
  });

  const fields = {
    project: { key: JIRA_PROJECT_KEY },
    summary: payload.title,
    issuetype: { name: issueTypeName },
    description: buildJiraDescription(payload),
    labels,
  };

  if (priorityName) {
    fields.priority = { name: priorityName };
  }

  if (JIRA_CLIENT_NAME_FIELD_ID) {
    fields[JIRA_CLIENT_NAME_FIELD_ID] = payload.clientName || "";
  }
  if (JIRA_SUBMITTED_BY_FIELD_ID) {
    fields[JIRA_SUBMITTED_BY_FIELD_ID] = payload.submittedBy || "";
  }
  if (JIRA_SUBMITTER_EMAIL_FIELD_ID) {
    fields[JIRA_SUBMITTER_EMAIL_FIELD_ID] = payload.submitterEmail || "";
  }
  if (JIRA_PORTAL_SOURCE_FIELD_ID) {
    fields[JIRA_PORTAL_SOURCE_FIELD_ID] = payload.source || "Customer Success Portal";
  }

  const response = await jiraApi.post("/issue", { fields });
  const issueKey = response?.data?.key;
  return {
    issueKey,
    issueUrl: `${JIRA_BASE_URL}/browse/${issueKey}`,
  };
};

const addJiraComment = async (issueKey, commentBody) => {
  const response = await jiraApi.post(`/issue/${issueKey}/comment`, {
    body: makeAdfDoc([String(commentBody)]),
  });
  return response?.data || null;
};

const uploadJiraAttachment = async (issueKey, file) => {
  const form = new FormData();
  const contentType = file.mimetype || "application/octet-stream";
  form.append("file", new Blob([file.buffer], { type: contentType }), file.originalname || "attachment");

  const response = await fetch(`${JIRA_BASE_URL}/rest/api/3/issue/${issueKey}/attachments`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${jiraAuth}`,
      Accept: "application/json",
      "X-Atlassian-Token": "no-check",
    },
    body: form,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Attachment upload failed (${response.status}): ${detail || "Unknown error"}`);
  }

  const payload = await response.json().catch(() => []);
  return Array.isArray(payload) ? payload[0] || null : payload || null;
};

const uploadJiraAttachments = async (issueKey, files, localAttachments = []) => {
  const validFiles = Array.isArray(files)
    ? files.filter((file) => file && Number(file.size || 0) > 0 && Buffer.isBuffer(file.buffer))
    : [];

  if (!issueKey || validFiles.length === 0) {
    return { uploaded: 0, failed: 0, linked: 0 };
  }

  let uploaded = 0;
  let failed = 0;
  let linked = 0;

  for (const [index, file] of validFiles.entries()) {
    try {
      const jiraAttachment = await uploadJiraAttachment(issueKey, file);
      uploaded += 1;

      const localAttachment = Array.isArray(localAttachments) ? localAttachments[index] : null;
      if (localAttachment?.id && jiraAttachment?.id) {
        requestDb.updateAttachmentExternalLink({
          id: localAttachment.id,
          requestId: localAttachment.request_id,
          source: "portal",
          externalId: String(jiraAttachment.id),
          externalUrl: jiraAttachment.content || jiraAttachment.self || null,
        });
        linked += 1;
      }
    } catch (error) {
      failed += 1;
      console.error("[JIRA][attachment][error]", {
        issueKey,
        fileName: file.originalname || "unknown",
        size: file.size || 0,
        message: error?.message || "Unknown error",
      });
    }
  }

  return { uploaded, failed, linked };
};

const fetchJiraIssueAttachments = async (issueKey) => {
  if (!issueKey || !hasJiraConfig) {
    return [];
  }

  const response = await jiraApi.get(`/issue/${issueKey}`, {
    params: { fields: "attachment" },
  });

  const attachments = response?.data?.fields?.attachment;
  return Array.isArray(attachments) ? attachments : [];
};

const downloadJiraAttachment = async (attachment) => {
  const contentUrl = String(attachment?.content || "").trim();
  if (!contentUrl) {
    throw new Error("Attachment content URL is missing.");
  }

  const response = await axios.get(contentUrl, {
    responseType: "arraybuffer",
    timeout: 15000,
    headers: {
      Authorization: `Basic ${jiraAuth}`,
      Accept: "*/*",
    },
  });

  const buffer = Buffer.from(response.data);
  return {
    originalname: attachment.filename || "attachment",
    mimetype: attachment.mimeType || "application/octet-stream",
    size: Number(attachment.size || buffer.length || 0),
    buffer,
  };
};

const persistRequestAttachments = async ({ requestId, uploadedBy, files, source = "portal", createdAt = null }) => {
  const validFiles = Array.isArray(files)
    ? files.filter((file) => file && Number(file.size || 0) > 0 && Buffer.isBuffer(file.buffer))
    : [];

  if (validFiles.length === 0) {
    return [];
  }

  const targetDir = path.join(ATTACHMENTS_DIR, requestId);
  await fs.mkdir(targetDir, { recursive: true });

  const savedAttachments = [];
  for (const file of validFiles) {
    const attachmentId = randomUUID();
    const cleanName = sanitizeFileName(file.originalname);
    const storedName = `${attachmentId}-${cleanName}`;
    const filePath = path.join(targetDir, storedName);

    await fs.writeFile(filePath, file.buffer);

    const saved = requestDb.createAttachment({
      id: attachmentId,
      request_id: requestId,
      file_name: cleanName,
      stored_name: storedName,
      file_path: filePath,
      content_type: file.mimetype || "application/octet-stream",
      size_bytes: Number(file.size || 0),
      uploaded_by: uploadedBy || null,
      created_at: createdAt || new Date().toISOString(),
      source,
      external_id: file.external_id || null,
      external_url: file.external_url || null,
    });
    savedAttachments.push(saved);
  }

  return savedAttachments;
};

const backfillPortalAttachmentsFromJira = async (requestRow) => {
  if (!requestRow?.id || !requestRow?.jira_key || !hasJiraConfig) {
    return [];
  }

  const existing = requestDb.listAttachments(requestRow.id);
  if (existing.length > 0) {
    return existing;
  }

  try {
    const jiraAttachments = await fetchJiraIssueAttachments(requestRow.jira_key);
    if (jiraAttachments.length === 0) {
      return [];
    }

    const downloaded = [];
    for (const attachment of jiraAttachments) {
      try {
        downloaded.push(await downloadJiraAttachment(attachment));
      } catch (error) {
        console.error("[JIRA][attachment][backfill-download-error]", {
          issueKey: requestRow.jira_key,
          requestId: requestRow.id,
          fileName: attachment?.filename || "unknown",
          message: error?.message || "Unknown error",
        });
      }
    }

    if (downloaded.length === 0) {
      return [];
    }

    const saved = await persistRequestAttachments({
      requestId: requestRow.id,
      uploadedBy: requestRow.created_by || null,
      files: downloaded,
      source: "jira",
    });

    console.info("[REQUESTS][attachments][backfilled-from-jira]", {
      requestId: requestRow.id,
      issueKey: requestRow.jira_key,
      imported: saved.length,
    });

    return saved;
  } catch (error) {
    console.error("[REQUESTS][attachments][backfill-error]", {
      requestId: requestRow.id,
      issueKey: requestRow.jira_key,
      message: error?.message || "Unknown error",
    });
    return [];
  }
};

const mapAttachmentForClient = (requestId, attachment) => ({
  id: attachment.id,
  fileName: attachment.file_name,
  contentType: attachment.content_type || "application/octet-stream",
  sizeBytes: Number(attachment.size_bytes || 0),
  createdAt: attachment.created_at,
  downloadUrl: `/api/requests/${requestId}/attachments/${attachment.id}/download`,
});

const getRequestActor = (req) => {
  const createdBy = String(req.header("x-user-id") || req.body?.createdBy || "").trim() || null;
  const createdByEmail = String(req.header("x-user-email") || req.body?.createdByEmail || "").trim() || null;
  const createdByName = String(req.body?.createdByName || "").trim() || null;
  return { createdBy, createdByEmail, createdByName };
};

const syncRequestJiraState = ({ requestId, issueKey, issueUrl, status, error }) => {
  requestDb.updateRequestJiraState({
    id: requestId,
    jira_key: issueKey || null,
    jira_url: issueUrl || null,
    jira_sync_status: status,
    jira_last_error: error || null,
    updated_at: new Date().toISOString(),
  });
};

const syncPortalStatusFromJira = ({ requestRow, jiraStatus, eventType, issueKey }) => {
  const mappedStatus = mapJiraStatusToPortalStatus(jiraStatus);
  if (!requestRow?.id || !mappedStatus) {
    logJiraWebhook({
      level: "warn",
      eventType,
      issueKey,
      requestId: requestRow?.id || null,
      action: "status-skip-unmapped",
      extra: { jiraStatus: jiraStatus || null },
    });
    return requestRow;
  }

  if (requestRow.status === mappedStatus) {
    logJiraWebhook({
      eventType,
      issueKey,
      requestId: requestRow.id,
      action: "status-noop",
      extra: { jiraStatus, portalStatus: mappedStatus },
    });
    return requestRow;
  }

  const updated = requestDb.updateRequestStatus({
    id: requestRow.id,
    status: mappedStatus,
    updatedAt: new Date().toISOString(),
  });

  logJiraWebhook({
    eventType,
    issueKey,
    requestId: requestRow.id,
    action: "status-updated",
    extra: { jiraStatus, portalStatus: mappedStatus },
  });

  return updated;
};

const buildJiraCommentAuthorId = (comment) =>
  String(comment?.author?.accountId || comment?.author?.emailAddress || comment?.author?.displayName || "")
    .trim()
    .slice(0, 255) || null;

const syncJiraCommentToPortal = ({ requestRow, comment, eventType }) => {
  const issueKey = requestRow?.jira_key || null;
  const jiraCommentId = String(comment?.id || "").trim();
  if (!requestRow?.id || !jiraCommentId) {
    logJiraWebhook({
      level: "warn",
      eventType,
      issueKey,
      requestId: requestRow?.id || null,
      action: "comment-skip-missing-id",
    });
    return null;
  }

  const message = extractJiraCommentText(comment?.body);
  const existingByExternalId = requestDb.getCommentByExternalId({ requestId: requestRow.id, externalId: jiraCommentId });
  const recentPortalMatch =
    existingByExternalId ||
    requestDb
      .listComments(requestRow.id)
      .slice()
      .reverse()
      .find((entry) => {
        if (entry?.external_id || entry?.source !== "portal") return false;
        if (String(entry?.message || "").trim() !== String(message || "").trim()) return false;
        const createdAtMs = new Date(entry?.created_at || 0).getTime();
        const jiraCreatedAtMs = new Date(comment?.created || Date.now()).getTime();
        return Number.isFinite(createdAtMs) && Math.abs(jiraCreatedAtMs - createdAtMs) <= 2 * 60 * 1000;
      });

  const existing = existingByExternalId || recentPortalMatch || null;
  const synced = requestDb.upsertSyncedComment({
    id: existing?.id || randomUUID(),
    request_id: requestRow.id,
    created_by: existing?.created_by || buildJiraCommentAuthorId(comment),
    message: message || "(No comment text)",
    is_internal: 0,
    created_at: comment?.created || existing?.created_at || new Date().toISOString(),
    source: existing?.source === "portal" ? "portal" : "jira",
    external_id: jiraCommentId,
    external_updated_at: comment?.updated || comment?.created || new Date().toISOString(),
    deleted_at: null,
  });

  logJiraWebhook({
    eventType,
    issueKey,
    requestId: requestRow.id,
    action: existing ? "comment-updated" : "comment-created",
    extra: { jiraCommentId },
  });

  return synced;
};

const markJiraCommentDeletedInPortal = ({ requestRow, comment, eventType }) => {
  const issueKey = requestRow?.jira_key || null;
  const jiraCommentId = String(comment?.id || "").trim();
  const existing = requestDb.getCommentByExternalId({ requestId: requestRow?.id, externalId: jiraCommentId });

  if (!existing) {
    logJiraWebhook({
      level: "warn",
      eventType,
      issueKey,
      requestId: requestRow?.id || null,
      action: "comment-delete-skip-not-found",
      extra: { jiraCommentId },
    });
    return null;
  }

  const deletedAt = new Date().toISOString();
  const updated = requestDb.upsertSyncedComment({
    id: existing.id,
    request_id: requestRow.id,
    created_by: existing.created_by || null,
    message: "[Deleted in Jira]",
    is_internal: existing.is_internal || 0,
    created_at: existing.created_at,
    source: "jira",
    external_id: jiraCommentId,
    external_updated_at: deletedAt,
    deleted_at: deletedAt,
  });

  logJiraWebhook({
    eventType,
    issueKey,
    requestId: requestRow.id,
    action: "comment-marked-deleted",
    extra: { jiraCommentId },
  });

  return updated;
};

const syncJiraAttachmentsToPortal = async ({ requestRow, attachments, eventType }) => {
  const issueKey = requestRow?.jira_key || null;
  const jiraAttachments = Array.isArray(attachments) ? attachments : [];
  if (!requestRow?.id || jiraAttachments.length === 0) {
    logJiraWebhook({
      eventType,
      issueKey,
      requestId: requestRow?.id || null,
      action: "attachment-noop",
      extra: { attachmentCount: jiraAttachments.length },
    });
    return [];
  }

  const imported = [];
  for (const attachment of jiraAttachments) {
    const jiraAttachmentId = String(attachment?.id || "").trim();
    if (!jiraAttachmentId) continue;
    if (requestDb.getAttachmentByExternalId({ requestId: requestRow.id, externalId: jiraAttachmentId })) {
      continue;
    }

    const recentPortalAttachmentMatch = requestDb
      .listAttachments(requestRow.id)
      .find(
        (entry) =>
          entry?.source === "portal" &&
          !entry?.external_id &&
          String(entry?.file_name || "").trim() === String(attachment?.filename || "").trim() &&
          Number(entry?.size_bytes || 0) === Number(attachment?.size || 0),
      );

    if (recentPortalAttachmentMatch?.id) {
      requestDb.updateAttachmentExternalLink({
        id: recentPortalAttachmentMatch.id,
        requestId: requestRow.id,
        source: "portal",
        externalId: jiraAttachmentId,
        externalUrl: attachment?.content || attachment?.self || null,
      });
      continue;
    }

    try {
      const downloaded = await downloadJiraAttachment(attachment);
      const saved = await persistRequestAttachments({
        requestId: requestRow.id,
        uploadedBy: null,
        source: "jira",
        createdAt: attachment?.created || new Date().toISOString(),
        files: [
          {
            ...downloaded,
            external_id: jiraAttachmentId,
            external_url: attachment?.content || attachment?.self || null,
          },
        ],
      });
      if (saved[0]) {
        imported.push(saved[0]);
      }
    } catch (error) {
      logJiraWebhook({
        level: "error",
        eventType,
        issueKey,
        requestId: requestRow.id,
        action: "attachment-download-error",
        error: error?.message || "Unknown error",
        extra: { jiraAttachmentId, fileName: attachment?.filename || null },
      });
    }
  }

  logJiraWebhook({
    eventType,
    issueKey,
    requestId: requestRow.id,
    action: "attachment-sync-complete",
    extra: { imported: imported.length, totalSeen: jiraAttachments.length },
  });

  return imported;
};

const getJiraIssueAttachmentsFromPayload = (payload) => {
  const attachments = payload?.issue?.fields?.attachment;
  return Array.isArray(attachments) ? attachments : [];
};

const buildRequestPayload = (body, actor) => {
  const sequenceNumber = requestDb.getNextSequenceNumber();
  const nowIso = new Date().toISOString();
  const requestType = toPortalType(body.requestType || body.request_type || body.type);
  const aiConfidenceRaw = String(body.aiConfidence || body.ai_confidence || "").trim();
  const parsedConfidence = aiConfidenceRaw ? Number(aiConfidenceRaw) : NaN;
  const aiOverrideUsed = String(body.aiOverrideUsed || body.ai_override_used || "")
    .trim()
    .toLowerCase();
  const normalizedAiOverrideUsed = aiOverrideUsed === "true" || aiOverrideUsed === "1" ? 1 : 0;

  return {
    id: randomUUID(),
    request_id: `CSP-${String(sequenceNumber).padStart(4, "0")}`,
    display_id: `CSP-${String(sequenceNumber).padStart(4, "0")}`,
    sequence_number: sequenceNumber,
    created_by: actor.createdBy,
    created_by_email: actor.createdByEmail,
    created_by_name: actor.createdByName,
    title: String(body.title || "").trim(),
    description: String(body.description || "").trim(),
    request_type: requestType,
    priority: String(body.priority || "Medium").trim() || "Medium",
    product_module: String(body.productModule || body.product_module || body.module || "").trim() || null,
    platform: String(body.platform || "").trim(),
    environment: String(body.environment || "").trim(),
    region: Array.isArray(body.regions) ? body.regions.join(", ") : String(body.region || "").trim() || null,
    status: normalizeRequestStatus(body.status || "Open"),
    created_at: nowIso,
    updated_at: nowIso,
    closed_at: normalizeRequestStatus(body.status || "Open") === "Resolved" ? nowIso : null,
    jira_key: null,
    jira_url: null,
    jira_sync_status: null,
    jira_last_error: null,
    source: String(body.source || "").trim() || "portal",
    ai_validation_status: String(body.aiValidationStatus || body.ai_validation_status || "").trim() || null,
    ai_validation_reason: String(body.aiValidationReason || body.ai_validation_reason || "").trim() || null,
    ai_confidence: Number.isFinite(parsedConfidence) ? parsedConfidence : null,
    ai_override_used: normalizedAiOverrideUsed,
    ai_suggested_response:
      String(body.aiSuggestedResponse || body.ai_suggested_response || "").trim() || null,
  };
};

const validateCreateRequestPayload = (body) => {
  const required = [
    ["title", body?.title],
    ["requestType", body?.requestType || body?.request_type || body?.type],
    ["priority", body?.priority],
    ["productModule", body?.productModule || body?.product_module || body?.module],
    ["platform", body?.platform],
    ["environment", body?.environment],
    ["description", body?.description],
  ];

  const missing = required
    .filter(([, value]) => String(value || "").trim().length === 0)
    .map(([key]) => key);

  if (missing.length > 0) {
    return `Missing required fields: ${missing.join(", ")}`;
  }
  return null;
};

const createPortalRequestRecord = async ({ body, actor, files = [] }) => {
  const validationError = validateCreateRequestPayload(body);
  if (validationError) {
    const error = new Error(validationError);
    error.status = 400;
    throw error;
  }

  const attachments = getUploadedAttachments(files);
  const attachmentValidationError = validateUploadedAttachments(attachments);
  if (attachmentValidationError) {
    const error = new Error(attachmentValidationError);
    error.status = 400;
    throw error;
  }

  const payload = buildRequestPayload(body, actor);
  const created = requestDb.createRequest(payload);
  const savedAttachments = await persistRequestAttachments({
    requestId: created.id,
    uploadedBy: actor.createdBy,
    files: attachments,
  });
  const jiraResult = await attemptJiraCreateForRequest(created, attachments, savedAttachments);
  const latest = requestDb.getRequestById({ id: created.id, createdBy: null }) || created;
  const latestAttachments = requestDb
    .listAttachments(latest.id)
    .map((attachment) => mapAttachmentForClient(latest.id, attachment));

  return {
    ok: true,
    request: { ...latest, attachments: latestAttachments },
    jira: jiraResult.ok
      ? {
          ok: true,
          issueKey: jiraResult.jira.issueKey,
          issueUrl: jiraResult.jira.issueUrl,
          attachmentsUploaded: jiraResult.attachments?.uploaded || 0,
          attachmentsFailed: jiraResult.attachments?.failed || 0,
        }
      : { ok: false, warning: jiraResult.warning || "Jira not connected yet" },
  };
};

const attemptJiraCreateForRequest = async (requestRow, files = [], localAttachments = []) => {
  if (!hasJiraConfig) {
    const message = jiraConfigWarning || "Jira not configured";
    syncRequestJiraState({
      requestId: requestRow.id,
      status: "failed",
      error: message,
    });
    return { ok: false, warning: message };
  }

  try {
    const clientContext = await resolveClientContext(requestRow);
    const jira = await createJiraIssueStrict({
      requestId: requestRow.request_id || requestRow.id,
      title: requestRow.title,
      clientName: clientContext.clientName,
      submittedBy: clientContext.submittedBy,
      submitterEmail: clientContext.submitterEmail,
      source: "Customer Success Portal",
      requestType: requestRow.request_type,
      priority: requestRow.priority,
      productModule: requestRow.product_module,
      platform: requestRow.platform,
      environment: requestRow.environment,
      regions: requestRow.region ? String(requestRow.region).split(",").map((x) => x.trim()) : [],
      description: requestRow.description,
    });

    const attachmentResult = await uploadJiraAttachments(jira.issueKey, files, localAttachments);

    syncRequestJiraState({
      requestId: requestRow.id,
      issueKey: jira.issueKey,
      issueUrl: jira.issueUrl,
      status: "connected",
    });
    return { ok: true, jira, attachments: attachmentResult };
  } catch (error) {
    const detail = error?.response?.data || error?.message || "Unknown error";
    const message = typeof detail === "string" ? detail : JSON.stringify(detail);
    console.error("[JIRA][create][error]", {
      status: error?.response?.status || 500,
      detail: message,
    });
    syncRequestJiraState({
      requestId: requestRow.id,
      status: "failed",
      error: message,
    });
    return { ok: false, warning: message };
  }
};

app.get("/api/health", (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/healthz", (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/api/healthz", (_req, res) => {
  res.status(200).json({ ok: true });
});

const handleRequestValidation = async (req, res) => {
  try {
    const payload = buildValidationInput(req.body);
    const validation = await validateRequestWithAi(payload);
    return res.status(200).json({ ok: true, validation });
  } catch (error) {
    console.error("[REQUESTS][validate][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(503).json({
      ok: false,
      error: error?.message || "Validation service is currently unavailable.",
    });
  }
};

app.post("/api/validate", handleRequestValidation);
app.post("/api/requests/validate", handleRequestValidation);

const getVoiceActor = (req) => {
  const authState = getAuthenticatedUser(req);
  if (authState?.user) {
    return {
      createdBy: authState.user.id,
      createdByEmail: authState.user.email || authState.profile?.email || null,
      createdByName: authState.profile?.name || authState.user.user_metadata?.full_name || null,
      profile: authState.profile || null,
      authenticated: true,
    };
  }

  return {
    createdBy: null,
    createdByEmail: null,
    createdByName: null,
    profile: null,
    authenticated: false,
  };
};

const parseVoiceMetadata = (sessionRow) => {
  try {
    return sessionRow?.metadata_json ? JSON.parse(sessionRow.metadata_json) : {};
  } catch {
    return {};
  }
};

const safeJsonParse = (value, fallback = null) => {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};

const getVoiceNotificationRecipients = () =>
  String(process.env.VOICE_NOTIFICATIONS_TO || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

const sendVoiceNotification = async ({ subject, title, lines }) => {
  const recipients = getVoiceNotificationRecipients();
  if (recipients.length === 0) {
    return { sent: false, reason: "VOICE_NOTIFICATIONS_TO not configured" };
  }

  const [to, ...cc] = recipients;
  const html = `<!DOCTYPE html>
  <html lang="en">
    <body style="font-family:Arial,Helvetica,sans-serif;background:#f5f7fb;color:#111827;padding:24px;">
      <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #dbe4f0;border-radius:16px;padding:32px;">
        <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#2563eb;">GitPac Voice Support</p>
        <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;color:#111827;">${title}</h1>
        ${lines.map((line) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#374151;">${line}</p>`).join("")}
      </div>
    </body>
  </html>`;

  try {
    await sendEmail({ to, cc, subject, html });
    return { sent: true };
  } catch (error) {
    console.error("[VOICE][email][error]", {
      subject,
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return { sent: false, reason: error?.message || "Email send failed" };
  }
};

const resolveVoiceCallLog = ({ callLogId, externalCallId, actor = null, context = {}, metadata = {} }) => {
  const existingById = callLogId ? requestDb.getVoiceCallLogById(callLogId) : null;
  if (existingById) {
    if (externalCallId && !existingById.external_call_id) {
      return (
        requestDb.updateVoiceCallLog({
          id: existingById.id,
          external_call_id: externalCallId,
          metadata_json: JSON.stringify({
            ...safeJsonParse(existingById.metadata_json, {}),
            ...metadata,
          }),
        }) || existingById
      );
    }
    return existingById;
  }

  const existingByExternal = externalCallId ? requestDb.getVoiceCallLogByExternalId(externalCallId) : null;
  if (existingByExternal) {
    return existingByExternal;
  }

  const now = new Date().toISOString();
  return requestDb.createVoiceCallLog({
    id: randomUUID(),
    external_call_id: externalCallId || null,
    source: "web",
    provider: "vapi",
    caller_name: actor?.createdByName || null,
    email: actor?.createdByEmail || null,
    company_name: actor?.profile?.org_id || null,
    created_by: actor?.createdBy || null,
    status: "started",
    metadata_json: JSON.stringify({ context, ...metadata }),
    created_at: now,
    updated_at: now,
  });
};

const logVoiceCallEvent = ({ voiceCallId, eventType, metadata = {} }) => {
  if (!voiceCallId || !eventType) return null;
  return requestDb.createVoiceCallEvent({
    id: randomUUID(),
    voice_call_id: voiceCallId,
    event_type: eventType,
    metadata_json: JSON.stringify(metadata),
    created_at: new Date().toISOString(),
  });
};

const isAuthorizedVapiRequest = (req) => {
  const expected = String(process.env.VAPI_SERVER_SECRET || "").trim();
  if (!expected) return true;
  const provided = String(req.header("x-vapi-secret") || "").trim();
  return Boolean(provided) && provided === expected;
};

const buildVoiceTicketCreateBody = ({ companyName, contactName, email, phone, issueSummary, module, urgency }) => ({
  title: issueSummary.slice(0, 120),
  description: issueSummary,
  requestType: "Support",
  priority: urgency || "Medium",
  productModule: module || "General Support",
  platform: "Voice Call",
  environment: "Production",
  region: companyName || null,
  createdByName: contactName || null,
  createdByEmail: email || null,
  source: "voice_ai",
  contactPhone: phone || null,
});

const executeGitPacVoiceAction = async ({ toolName, args = {}, actor, callLog }) => {
  if (toolName === "verify_client") {
    return verifyVoiceClient(args);
  }

  if (toolName === "get_ticket_status") {
    return getVoiceTicketStatus(args);
  }

  if (toolName === "search_gitpac_knowledge") {
    return searchVoiceKnowledge(args);
  }

  if (toolName === "create_lead") {
    const fullName = String(args.fullName || "").trim();
    const companyName = String(args.companyName || "").trim();
    const email = String(args.email || "").trim();
    const phone = String(args.phone || "").trim();
    const interestedService = String(args.interestedService || "").trim();
    const requirementSummary = String(args.requirementSummary || "").trim();

    const missing = [];
    if (!fullName) missing.push("fullName");
    if (!companyName) missing.push("companyName");
    if (!interestedService) missing.push("interestedService");
    if (!requirementSummary) missing.push("requirementSummary");
    if (!email && !phone) missing.push("email_or_phone");
    if (missing.length > 0) {
      const error = new Error(`Missing required fields: ${missing.join(", ")}`);
      error.status = 400;
      throw error;
    }

    const created = createVoiceLeadRecord({
      sessionId: callLog?.id || null,
      fullName,
      companyName,
      email,
      phone,
      interestedService,
      requirementSummary,
    });

    if (callLog?.id) {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        caller_name: fullName,
        email: email || null,
        phone: phone || null,
        company_name: companyName || null,
        detected_intent: "sales",
        outcome: "lead_created",
        lead_reference: created.leadId,
        status: "in_progress",
        updated_at: new Date().toISOString(),
      });
      logVoiceCallEvent({
        voiceCallId: callLog.id,
        eventType: "lead_created",
        metadata: { leadId: created.leadId, interestedService },
      });
    }

    await sendVoiceNotification({
      subject: `GitPac voice lead: ${companyName}`,
      title: "New Voice Lead",
      lines: [
        `Name: ${fullName}`,
        `Company: ${companyName}`,
        `Email: ${email || "-"}`,
        `Phone: ${phone || "-"}`,
        `Interested service: ${interestedService}`,
        `Requirement summary: ${requirementSummary}`,
        `Reference: ${created.leadId}`,
      ],
    });

    return created;
  }

  if (toolName === "request_callback") {
    const fullName = String(args.fullName || "").trim();
    const companyName = String(args.companyName || "").trim();
    const email = String(args.email || "").trim();
    const phone = String(args.phone || "").trim();
    const callbackReason = String(args.callbackReason || "").trim();
    const preferredTime = String(args.preferredTime || "").trim();

    const missing = [];
    if (!fullName) missing.push("fullName");
    if (!callbackReason) missing.push("callbackReason");
    if (!email && !phone) missing.push("email_or_phone");
    if (missing.length > 0) {
      const error = new Error(`Missing required fields: ${missing.join(", ")}`);
      error.status = 400;
      throw error;
    }

    const created = createVoiceCallbackRecord({
      sessionId: callLog?.id || null,
      fullName,
      companyName,
      email,
      phone,
      callbackReason,
      preferredTime,
    });

    if (callLog?.id) {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        caller_name: fullName,
        email: email || null,
        phone: phone || null,
        company_name: companyName || null,
        escalation_requested: 1,
        outcome: "callback_requested",
        callback_reference: created.callbackId,
        status: "in_progress",
        updated_at: new Date().toISOString(),
      });
      logVoiceCallEvent({
        voiceCallId: callLog.id,
        eventType: "callback_requested",
        metadata: { callbackId: created.callbackId, callbackReason, preferredTime },
      });
    }

    await sendVoiceNotification({
      subject: `GitPac callback request: ${fullName}`,
      title: "New Voice Callback Request",
      lines: [
        `Name: ${fullName}`,
        `Company: ${companyName || "-"}`,
        `Email: ${email || "-"}`,
        `Phone: ${phone || "-"}`,
        `Reason: ${callbackReason}`,
        `Preferred time: ${preferredTime || "-"}`,
        `Reference: ${created.callbackId}`,
      ],
    });

    return created;
  }

  if (toolName === "create_support_ticket") {
    const normalized = normalizeVoiceTicketInput(args);
    if (!normalized.valid) {
      const error = new Error(`Missing required fields: ${normalized.missing.join(", ")}`);
      error.status = 400;
      throw error;
    }

    const created = await createPortalRequestRecord({
      body: buildVoiceTicketCreateBody(normalized.payload),
      actor: {
        createdBy: actor?.createdBy || null,
        createdByEmail: normalized.payload.email || actor?.createdByEmail || null,
        createdByName: normalized.payload.contactName || actor?.createdByName || null,
      },
      files: [],
    });

    const referenceNumber = created?.request?.request_id || created?.request?.display_id || created?.request?.id || null;
    if (callLog?.id) {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        caller_name: normalized.payload.contactName || null,
        email: normalized.payload.email || null,
        phone: normalized.payload.phone || null,
        company_name: normalized.payload.companyName || null,
        detected_intent: "complaint",
        outcome: "ticket_created",
        ticket_reference: referenceNumber,
        status: "in_progress",
        updated_at: new Date().toISOString(),
      });
      logVoiceCallEvent({
        voiceCallId: callLog.id,
        eventType: "ticket_created",
        metadata: { ticketReference: referenceNumber, issueSummary: normalized.payload.issueSummary },
      });
    }

    await sendVoiceNotification({
      subject: `GitPac voice support ticket: ${referenceNumber || normalized.payload.companyName}`,
      title: "New Voice Support Ticket",
      lines: [
        `Contact: ${normalized.payload.contactName}`,
        `Company: ${normalized.payload.companyName}`,
        `Email: ${normalized.payload.email || "-"}`,
        `Phone: ${normalized.payload.phone || "-"}`,
        `Urgency: ${normalized.payload.urgency}`,
        `Module: ${normalized.payload.module}`,
        `Issue summary: ${normalized.payload.issueSummary}`,
        `Reference: ${referenceNumber || "-"}`,
      ],
    });

    return {
      created: true,
      ticketId: referenceNumber,
      confirmationMessage:
        referenceNumber
          ? `Thank you, I have logged your request. Your reference is ${referenceNumber}.`
          : "Thank you, I have logged your request. Our team will review this and contact you.",
      request: created?.request || null,
      jira: created?.jira || null,
    };
  }

  const error = new Error(`Unsupported voice action: ${toolName}`);
  error.status = 400;
  throw error;
};

const handleCreateVoiceSession = async (req, res) => {
  const actor = getVoiceActor(req);
  const runtimeInfo = getVoiceAssistantRuntimeInfo();
  const context = req.body?.context && typeof req.body.context === "object" ? req.body.context : {};
  const sessionId = randomUUID();

  try {
    console.info("[VOICE][session][received]", {
      currentPage: context.currentPage || null,
      userRole: context.userRole || null,
      authenticated: actor.authenticated,
    });
    const sessionRow = requestDb.createVoiceSession({
      id: sessionId,
      created_by: actor.createdBy,
      created_by_email: actor.createdByEmail,
      created_by_name: actor.createdByName,
      current_page: String(context.currentPage || "").trim() || null,
      user_role: String(context.userRole || (actor.authenticated ? "client_user" : "visitor")).trim() || null,
      started_at: new Date().toISOString(),
      metadata_json: JSON.stringify({ context }),
    });

    if (!runtimeInfo.allowAnonymous && !actor.authenticated) {
      requestDb.updateVoiceSession({
        id: sessionId,
        status: "error",
        ended_at: new Date().toISOString(),
        summary: "Anonymous voice sessions are disabled.",
      });
      return res.status(403).json({ error: "Voice assistant is only available to signed-in users." });
    }

    const realtime = await createVoiceRealtimeSession({
      actor,
      context,
      sessionId,
    });

    requestDb.updateVoiceSession({
      id: sessionId,
      metadata_json: JSON.stringify({
        ...parseVoiceMetadata(sessionRow),
        context,
        realtimeProvider: realtime.provider,
        realtimeModel: realtime.model,
        realtimeVoice: realtime.voice,
        realtimeSessionId: realtime.rawSessionId,
      }),
    });

    return res.status(200).json({
      ok: true,
      sessionId,
      realtime,
    });
  } catch (error) {
    requestDb.updateVoiceSession({
      id: sessionId,
      status: "error",
      ended_at: new Date().toISOString(),
      summary: error?.message || "Failed to start voice session.",
    });
    console.error("[VOICE][session][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(503).json({ error: error?.message || "Voice assistant is unavailable." });
  }
};

const handleCreateRealtimeSession = async (req, res) => {
  const actor = getVoiceActor(req);
  const runtimeInfo = getVoiceAssistantRuntimeInfo();
  const sessionId = randomUUID();
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const context = body.context && typeof body.context === "object" ? body.context : {};
    const instructions = String(body.instructions || "").trim();
    const voice = String(body.voice || "").trim();

    console.info("[REALTIME][session][received]", {
      currentPage: context.currentPage || null,
      userRole: context.userRole || null,
      hasCustomInstructions: Boolean(instructions),
      hasCustomVoice: Boolean(voice),
    });

    const sessionRow = requestDb.createVoiceSession({
      id: sessionId,
      created_by: actor.createdBy,
      created_by_email: actor.createdByEmail,
      created_by_name: actor.createdByName,
      current_page: String(context.currentPage || "").trim() || null,
      user_role: String(context.userRole || (actor.authenticated ? "client_user" : "visitor")).trim() || null,
      started_at: new Date().toISOString(),
      metadata_json: JSON.stringify({ context, source: "browser_voice" }),
    });

    if (!runtimeInfo.allowAnonymous && !actor.authenticated) {
      requestDb.updateVoiceSession({
        id: sessionId,
        status: "error",
        ended_at: new Date().toISOString(),
        summary: "Anonymous voice sessions are disabled.",
      });
      return res.status(403).json({ ok: false, error: "Voice assistant is only available to signed-in users." });
    }

    const realtime = await createBrowserRealtimeSession({
      instructions,
      voice,
      metadata: {
        sessionId,
        currentPage: String(context.currentPage || "").trim(),
        userRole: String(context.userRole || "").trim(),
        source: "browser_voice",
      },
    });

    requestDb.updateVoiceSession({
      id: sessionId,
      metadata_json: JSON.stringify({
        ...parseVoiceMetadata(sessionRow),
        context,
        source: "browser_voice",
        realtimeProvider: realtime.provider,
        realtimeModel: realtime.model,
        realtimeVoice: realtime.voice,
        realtimeSessionId: realtime.rawSessionId,
      }),
    });

    return res.status(200).json({
      ok: true,
      sessionId,
      realtime,
    });
  } catch (error) {
    requestDb.updateVoiceSession({
      id: sessionId,
      status: "error",
      ended_at: new Date().toISOString(),
      summary: error?.message || "Failed to create realtime session.",
    });
    console.error("[REALTIME][session][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    const status = error?.code === "voice_provider_not_configured" ? 503 : 500;
    return res.status(status).json({
      ok: false,
      error: error?.message || "Failed to create realtime session.",
    });
  }
};

const handleVoiceBootstrap = async (req, res) => {
  const actor = getVoiceActor(req);
  const runtime = getVapiRuntimeInfo();
  const context = req.body?.context && typeof req.body.context === "object" ? req.body.context : {};

  try {
    if (!runtime.enabled) {
      return res.status(503).json({ ok: false, error: "Voice calling is currently disabled." });
    }

    const callLog = resolveVoiceCallLog({
      actor,
      context,
      metadata: {
        bootstrapRequestedAt: new Date().toISOString(),
        currentPage: String(context.currentPage || "").trim() || null,
        userRole: String(context.userRole || (actor.authenticated ? "client_user" : "visitor")).trim() || null,
      },
    });

    if (!runtime.hasPublicKey) {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        status: "failed",
        summary: "Vapi public key is not configured.",
        updated_at: new Date().toISOString(),
      });
      return res.status(503).json({
        ok: false,
        error: "Voice calling is not configured right now. Please request a callback instead.",
      });
    }

    if (!runtime.hasPublicServerUrl) {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        status: "failed",
        summary: "BACKEND_PUBLIC_URL is not configured.",
        updated_at: new Date().toISOString(),
      });
      return res.status(503).json({
        ok: false,
        error: "Voice calling is not fully configured. Please contact support.",
      });
    }

    const assistant = buildGitPacVapiAssistant({
      currentPage: String(context.currentPage || "/").trim() || "/",
      userRole: String(context.userRole || (actor.authenticated ? "client_user" : "visitor")).trim() || "visitor",
    });

    logVoiceCallEvent({
      voiceCallId: callLog.id,
      eventType: "bootstrap_requested",
      metadata: { context },
    });

    return res.status(200).json({
      ok: true,
      config: {
        provider: "vapi",
        publicKey: runtime.publicKey,
        assistant,
      },
      callLog: {
        id: callLog.id,
        status: callLog.status,
      },
    });
  } catch (error) {
    console.error("[VOICE][bootstrap][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(500).json({
      ok: false,
      error: "Unable to prepare the call right now. Please try again shortly.",
    });
  }
};

const handleVoiceVerifyClient = async (req, res) => {
  try {
    const result = verifyVoiceClient(req.body || {});
    return res.status(200).json(result);
  } catch (error) {
    console.error("[VOICE][verify-client][error]", error);
    return res.status(500).json({ matched: false, message: "Unable to verify client details right now." });
  }
};

const handleVoiceGetTicketStatus = async (req, res) => {
  try {
    return res.status(200).json(getVoiceTicketStatus(req.body || {}));
  } catch (error) {
    console.error("[VOICE][get-ticket-status][error]", error);
    return res.status(500).json({
      found: false,
      humanReadableStatus: "I could not check the ticket status right now.",
    });
  }
};

const handleVoiceCreateTicket = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const callLog = resolveVoiceCallLog({
      callLogId: String(req.body?.callLogId || "").trim() || null,
      externalCallId: String(req.body?.externalCallId || "").trim() || null,
      actor,
      metadata: { route: "create-ticket" },
    });
    const created = await executeGitPacVoiceAction({
      toolName: "create_support_ticket",
      args: req.body || {},
      actor,
      callLog,
    });
    return res.status(200).json(created);
  } catch (error) {
    console.error("[VOICE][create-ticket][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(Number(error?.status || 500)).json({
      created: false,
      confirmationMessage: error?.message || "Unable to create a support ticket right now.",
    });
  }
};

const handleVoiceCreateLead = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const callLog = resolveVoiceCallLog({
      callLogId: String(req.body?.callLogId || "").trim() || null,
      externalCallId: String(req.body?.externalCallId || "").trim() || null,
      actor,
      metadata: { route: "create-lead" },
    });
    const created = await executeGitPacVoiceAction({
      toolName: "create_lead",
      args: req.body || {},
      actor,
      callLog,
    });
    return res.status(200).json(created);
  } catch (error) {
    console.error("[VOICE][create-lead][error]", error);
    return res.status(Number(error?.status || 500)).json({
      created: false,
      confirmationMessage: error?.message || "Unable to capture the lead right now.",
    });
  }
};

const handleVoiceRequestCallback = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const callLog = resolveVoiceCallLog({
      callLogId: String(req.body?.callLogId || "").trim() || null,
      externalCallId: String(req.body?.externalCallId || "").trim() || null,
      actor,
      metadata: { route: "request-callback" },
    });
    const created = await executeGitPacVoiceAction({
      toolName: "request_callback",
      args: req.body || {},
      actor,
      callLog,
    });
    return res.status(200).json(created);
  } catch (error) {
    console.error("[VOICE][request-callback][error]", error);
    return res.status(Number(error?.status || 500)).json({
      created: false,
      confirmationMessage: error?.message || "Unable to request a callback right now.",
    });
  }
};

const handleVoiceKnowledgeSearch = async (req, res) => {
  try {
    const query = String(req.body?.query || "").trim();
    if (!query) {
      return res.status(400).json({ snippets: [], answerHint: "query is required", confidence: 0 });
    }
    return res.status(200).json(searchVoiceKnowledge(req.body || {}));
  } catch (error) {
    console.error("[VOICE][knowledge-search][error]", error);
    return res.status(500).json({
      snippets: [],
      answerHint: "I can help note your requirement and have the relevant team connect with you.",
      confidence: 0,
    });
  }
};

const handleVoiceLogCallEvent = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const callLog = resolveVoiceCallLog({
      callLogId: String(req.body?.callLogId || "").trim() || null,
      externalCallId: String(req.body?.externalCallId || "").trim() || null,
      actor,
      metadata: {
        lastEventType: String(req.body?.eventType || "").trim() || null,
      },
    });

    const metadata = req.body?.metadata && typeof req.body.metadata === "object" ? req.body.metadata : {};
    logVoiceCallEvent({
      voiceCallId: callLog.id,
      eventType: String(req.body?.eventType || "event").trim() || "event",
      metadata,
    });

    requestDb.updateVoiceCallLog({
      id: callLog.id,
      external_call_id: String(req.body?.externalCallId || "").trim() || callLog.external_call_id || null,
      status: String(req.body?.status || "").trim() || callLog.status || "started",
      metadata_json: JSON.stringify({
        ...safeJsonParse(callLog.metadata_json, {}),
        ...metadata,
      }),
      updated_at: new Date().toISOString(),
    });

    return res.status(200).json({ success: true, callLogId: callLog.id });
  } catch (error) {
    console.error("[VOICE][log-call-event][error]", error);
    return res.status(500).json({ success: false });
  }
};

const handleVoiceFinalizeCall = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const callLog = resolveVoiceCallLog({
      callLogId: String(req.body?.callId || req.body?.callLogId || "").trim() || null,
      externalCallId: String(req.body?.externalCallId || "").trim() || null,
      actor,
      metadata: { finalizedFrom: "route" },
    });

    const transcriptEntries = Array.isArray(req.body?.transcript) ? req.body.transcript : [];
    const summary = buildVoiceCallSummary({
      callerName: String(req.body?.callerName || callLog.caller_name || "").trim() || null,
      companyName: String(req.body?.companyName || callLog.company_name || "").trim() || null,
      detectedIntent: req.body?.detectedIntent || callLog.detected_intent || null,
      transcriptEntries,
      createdTicket: req.body?.createdTicket || callLog.ticket_reference || null,
      createdLead: req.body?.createdLead || callLog.lead_reference || null,
      escalationRequested: req.body?.escalationRequested || callLog.escalation_requested || null,
      ticketReference: req.body?.createdTicket || callLog.ticket_reference || null,
      leadReference: req.body?.createdLead || callLog.lead_reference || null,
      callbackReference: req.body?.callbackReference || callLog.callback_reference || null,
      summary: req.body?.summary || null,
    });

    requestDb.updateVoiceCallLog({
      id: callLog.id,
      external_call_id: String(req.body?.externalCallId || "").trim() || callLog.external_call_id || null,
      caller_name: String(req.body?.callerName || callLog.caller_name || "").trim() || null,
      company_name: String(req.body?.companyName || callLog.company_name || "").trim() || null,
      email: String(req.body?.email || callLog.email || "").trim() || null,
      phone: String(req.body?.phone || callLog.phone || "").trim() || null,
      detected_intent: summary.detectedIntent,
      transcript_json: JSON.stringify(summary.transcriptEntries),
      summary: summary.summary,
      outcome: summary.outcome,
      ticket_reference: summary.actionTaken === "ticket" ? summary.referenceNumber : callLog.ticket_reference || null,
      lead_reference: summary.actionTaken === "lead" ? summary.referenceNumber : callLog.lead_reference || null,
      callback_reference: summary.actionTaken === "callback" ? summary.referenceNumber : callLog.callback_reference || null,
      escalation_requested: summary.actionTaken === "callback" ? 1 : Number(callLog.escalation_requested || 0),
      status: "completed",
      metadata_json: JSON.stringify({
        ...safeJsonParse(callLog.metadata_json, {}),
        finalizedAt: new Date().toISOString(),
      }),
      updated_at: new Date().toISOString(),
    });

    logVoiceCallEvent({
      voiceCallId: callLog.id,
      eventType: "call_finalized",
      metadata: summary,
    });

    return res.status(200).json({
      success: true,
      summary: finalizeVoiceCallRecord({
        callRecord: requestDb.getVoiceCallLogById(callLog.id),
        transcript: summary.transcriptEntries,
        detectedIntent: summary.detectedIntent,
        outcome: summary.outcome,
        createdTicket: summary.actionTaken === "ticket" ? summary.referenceNumber : null,
        createdLead: summary.actionTaken === "lead" ? summary.referenceNumber : null,
        escalationRequested: summary.actionTaken === "callback",
        summary: summary.summary,
      }),
    });
  } catch (error) {
    console.error("[VOICE][finalize-call][error]", error);
    return res.status(500).json({
      success: false,
      error: "Unable to finalize the call right now.",
    });
  }
};

const handleVapiServerUrl = async (req, res) => {
  if (!isAuthorizedVapiRequest(req)) {
    return res.status(401).json({ error: "Unauthorized Vapi request." });
  }

  const message = req.body?.message && typeof req.body.message === "object" ? req.body.message : {};
  const externalCallId = String(message?.call?.id || "").trim() || null;
  const callLog = resolveVoiceCallLog({
    externalCallId,
    metadata: {
      vapiMessageType: String(message?.type || "").trim() || null,
    },
  });

  try {
    const messageType = String(message?.type || "").trim();
    logVoiceCallEvent({
      voiceCallId: callLog.id,
      eventType: messageType || "vapi_message",
      metadata: {
        externalCallId,
        endedReason: message?.endedReason || null,
      },
    });

    if (messageType === "tool-calls") {
      const toolCallList = Array.isArray(message?.toolCallList) ? message.toolCallList : [];
      const results = [];

      for (const toolCall of toolCallList) {
        const toolName = String(toolCall?.function?.name || "").trim();
        const rawArgs = String(toolCall?.function?.arguments || "{}");
        try {
          const args = safeJsonParse(rawArgs, {}) || {};
          const result = await executeGitPacVoiceAction({
            toolName,
            args,
            actor: {
              createdBy: callLog.created_by || null,
              createdByEmail: callLog.email || null,
              createdByName: callLog.caller_name || null,
              profile: null,
              authenticated: Boolean(callLog.created_by),
            },
            callLog,
          });

          results.push({
            toolCallId: String(toolCall?.id || "").trim() || randomUUID(),
            name: toolName,
            result: JSON.stringify(result),
            metadata: {
              callLogId: callLog.id,
            },
          });
        } catch (error) {
          results.push({
            toolCallId: String(toolCall?.id || "").trim() || randomUUID(),
            name: toolName,
            error: error?.message || "Tool call failed.",
            metadata: {
              callLogId: callLog.id,
            },
          });
        }
      }

      return res.status(200).json({
        messageResponse: {
          results,
        },
      });
    }

    if (messageType === "end-of-call-report") {
      const transcriptEntries = extractConversationTurnsFromVapiArtifact(message?.artifact);
      const summary = buildVoiceCallSummary({
        callerName: callLog.caller_name || null,
        companyName: callLog.company_name || null,
        detectedIntent: callLog.detected_intent || null,
        transcriptEntries,
        createdTicket: callLog.ticket_reference || null,
        createdLead: callLog.lead_reference || null,
        escalationRequested: callLog.escalation_requested || null,
        ticketReference: callLog.ticket_reference || null,
        leadReference: callLog.lead_reference || null,
        callbackReference: callLog.callback_reference || null,
        summary:
          safeJsonParse(message?.analysis ? JSON.stringify(message.analysis) : "", null)?.summary ||
          callLog.summary ||
          null,
      });

      requestDb.updateVoiceCallLog({
        id: callLog.id,
        external_call_id: externalCallId || callLog.external_call_id || null,
        transcript_json: JSON.stringify(summary.transcriptEntries),
        detected_intent: summary.detectedIntent,
        outcome: summary.outcome,
        summary: summary.summary,
        status: "completed",
        metadata_json: JSON.stringify({
          ...safeJsonParse(callLog.metadata_json, {}),
          endedReason: message?.endedReason || null,
          analysis: message?.analysis || null,
        }),
        updated_at: new Date().toISOString(),
      });

      return res.status(200).json({ ok: true });
    }

    if (messageType === "conversation-update" || messageType === "transcript" || messageType === "status-update") {
      requestDb.updateVoiceCallLog({
        id: callLog.id,
        external_call_id: externalCallId || callLog.external_call_id || null,
        status:
          messageType === "status-update" && String(message?.status || "").trim()
            ? String(message.status).trim()
            : callLog.status || "started",
        metadata_json: JSON.stringify({
          ...safeJsonParse(callLog.metadata_json, {}),
          lastVapiMessageType: messageType,
          lastVapiTimestamp: message?.timestamp || null,
        }),
        updated_at: new Date().toISOString(),
      });
    }

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("[VAPI][server-url][error]", {
      messageType: message?.type || null,
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(500).json({ error: "Failed to process Vapi event." });
  }
};

const handleVoiceTranscriptAppend = (req, res) => {
  try {
    const sessionId = String(req.params.sessionId || "").trim();
    const role = String(req.body?.role || "").trim();
    const content = String(req.body?.content || "").trim();
    const clientEntryId = String(req.body?.clientEntryId || "").trim() || null;
    if (!sessionId || !role || !content) {
      return res.status(400).json({ error: "sessionId, role, and content are required." });
    }

    const session = requestDb.getVoiceSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Voice session not found." });
    }

    const sequenceNumber = requestDb.appendVoiceTranscriptEntry({
      id: randomUUID(),
      session_id: sessionId,
      client_entry_id: clientEntryId,
      role,
      content,
      sequence_number: Number(req.body?.sequenceNumber || 0),
    });

    return res.status(200).json({ ok: true, sequenceNumber });
  } catch (error) {
    console.error("[VOICE][transcript][error]", error);
    return res.status(500).json({ error: "Failed to store transcript entry." });
  }
};

const handleVoiceAction = async (req, res) => {
  try {
    const actor = getVoiceActor(req);
    const sessionId = String(req.params.sessionId || req.body?.sessionId || "").trim();
    const toolName = String(req.body?.toolName || "").trim();
    const toolArgs = req.body?.arguments && typeof req.body.arguments === "object" ? req.body.arguments : {};

    if (!sessionId || !toolName) {
      return res.status(400).json({ error: "sessionId and toolName are required." });
    }

    const session = requestDb.getVoiceSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Voice session not found." });
    }

    console.info("[VOICE][action][received]", {
      sessionId,
      toolName,
      authenticated: actor.authenticated,
    });
    const actionResult = await executeVoiceAssistantAction({
      toolName,
      args: toolArgs,
      session,
      actor,
      inferIntent: ({ actionTaken, explicitIntent }) =>
        inferVoiceIntent({
          actionTaken,
          explicitIntent,
          transcriptEntries: requestDb.listVoiceTranscript(sessionId),
        }),
      createPortalTicket: ({ body, actor: ticketActor }) =>
        createPortalRequestRecord({
          body,
          actor: ticketActor,
          files: [],
        }),
    });

    return res.status(200).json({
      ok: true,
      ...actionResult,
    });
  } catch (error) {
    console.error("[VOICE][action][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    const status = String(error?.code || "").includes("validation") ? 400 : 500;
    return res.status(status).json({ error: error?.message || "Voice action failed." });
  }
};

const handleCompleteVoiceSession = (req, res) => {
  try {
    const sessionId = String(req.params.sessionId || "").trim();
    const session = requestDb.getVoiceSessionById(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Voice session not found." });
    }

    const transcriptEntries = requestDb.listVoiceTranscript(sessionId);
    const explicitIntent = String(req.body?.detectedIntent || "").trim() || null;
    const endedSession = requestDb.updateVoiceSession({
      id: sessionId,
      status: String(req.body?.status || "").trim() || "completed",
      ended_at: new Date().toISOString(),
      detected_intent:
        explicitIntent ||
        inferVoiceIntent({
          actionTaken: session.action_taken || null,
          explicitIntent: session.detected_intent || null,
          transcriptEntries,
        }),
      summary: String(req.body?.summary || "").trim() || session.summary || null,
      metadata_json: JSON.stringify({
        ...parseVoiceMetadata(session),
        endedBy: String(req.body?.endedBy || "client").trim(),
      }),
    });

    return res.status(200).json({
      ok: true,
      session: endedSession,
      summary: buildVoiceSessionSummary({
        session: endedSession,
        transcriptEntries,
      }),
    });
  } catch (error) {
    console.error("[VOICE][complete][error]", error);
    return res.status(500).json({ error: "Failed to complete voice session." });
  }
};

app.post("/api/realtime/session", handleCreateRealtimeSession);
app.post("/api/voice/bootstrap", handleVoiceBootstrap);
app.post("/api/voice/verify-client", handleVoiceVerifyClient);
app.post("/api/voice/get-ticket-status", handleVoiceGetTicketStatus);
app.post("/api/voice/create-ticket", handleVoiceCreateTicket);
app.post("/api/voice/create-lead", handleVoiceCreateLead);
app.post("/api/voice/request-callback", handleVoiceRequestCallback);
app.post("/api/voice/knowledge-search", handleVoiceKnowledgeSearch);
app.post("/api/voice/log-call-event", handleVoiceLogCallEvent);
app.post("/api/voice/finalize-call", handleVoiceFinalizeCall);
app.post("/api/vapi/server-url", handleVapiServerUrl);
app.get("/api/assistant/voice/analytics", (_req, res) => {
  try {
    return res.status(200).json({
      ok: true,
      analytics: requestDb.getVoiceAnalytics(),
    });
  } catch (error) {
    console.error("[VOICE][analytics][error]", error);
    return res.status(500).json({ error: "Failed to load voice analytics." });
  }
});

app.post("/api/assistant/voice/session", handleCreateVoiceSession);
app.post("/api/assistant/voice/sessions/:sessionId/transcript", handleVoiceTranscriptAppend);
app.post("/api/assistant/voice/sessions/:sessionId/action", handleVoiceAction);
app.post("/api/assistant/voice/sessions/:sessionId/complete", handleCompleteVoiceSession);

const handleAssistantChat = async (req, res) => {
  const runtimeInfo = getAssistantRuntimeInfo();
  console.log("[Assistant] Request received");
  console.log("[Assistant] Route:", req.originalUrl || req.url);
  console.log("[Assistant] API key present:", runtimeInfo.hasAnyProviderKey);
  console.info("[ASSISTANT][chat][received]", { route: req.originalUrl || req.url, runtimeInfo });

  try {
    const message = String(req.body?.message || "").trim();
    const conversation = Array.isArray(req.body?.conversation) ? req.body.conversation : [];
    const context = req.body?.context && typeof req.body.context === "object" ? req.body.context : {};
    console.log("[Assistant] Message:", message);

    console.info("[ASSISTANT][chat][payload]", {
      messagePreview: message.slice(0, 160),
      messageLength: message.length,
      conversationCount: conversation.length,
      currentPage: context.currentPage || null,
      userRole: context.userRole || null,
      hasOpenAiApiKey: runtimeInfo.hasOpenAiApiKey,
      hasLovableApiKey: runtimeInfo.hasLovableApiKey,
      provider: runtimeInfo.provider,
    });

    if (!message) {
      return res.status(400).json({ error: "Message is required." });
    }

    if (!runtimeInfo.hasAnyProviderKey) {
      console.log("[Assistant] Running in mock mode");
      const mockResult = getMockAssistantReply({
        message,
        context,
      });
      console.info("[ASSISTANT][chat][mock-success]", {
        replyLength: String(mockResult?.reply || "").length,
        actionCount: Array.isArray(mockResult?.suggestedActions) ? mockResult.suggestedActions.length : 0,
      });
      return res.status(200).json(mockResult);
    }

    console.log("[Assistant] Provider initialization:", {
      provider: runtimeInfo.provider,
      model: runtimeInfo.openAiModel,
      hasOpenAiApiKey: runtimeInfo.hasOpenAiApiKey,
      hasGeminiApiKey: runtimeInfo.hasGeminiApiKey,
      hasLovableApiKey: runtimeInfo.hasLovableApiKey,
    });
    const result = await getAssistantReply({
      message,
      conversation,
      context,
    });

    console.log("[Assistant] Provider call succeeded");
    console.info("[ASSISTANT][chat][success]", {
      provider: result?.provider || runtimeInfo.provider,
      replyLength: String(result?.reply || "").length,
      actionCount: Array.isArray(result?.suggestedActions) ? result.suggestedActions.length : 0,
      error: Boolean(result?.error),
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error("[Assistant] Error:", error);
    console.error("[Assistant] Stack:", error?.stack || null);
    console.error("[ASSISTANT][chat][error]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
      runtimeInfo,
    });
    const details =
      typeof error === "object" && error && "code" in error
        ? String(error.code || "provider_call_failed")
        : "provider_call_failed";
    if (runtimeInfo.nodeEnv !== "production") {
      console.warn("[Assistant] Provider failed in development. Returning mock assistant response.", { details });
      return res.status(200).json(
        getMockAssistantReply({
          message: String(req.body?.message || ""),
          context: req.body?.context && typeof req.body.context === "object" ? req.body.context : {},
        }),
      );
    }
    return res.status(200).json(buildAssistantFailureResponse(details));
  }
};

app.post("/api/assistant/chat", handleAssistantChat);
app.post("/assistant/chat", handleAssistantChat);

app.post("/api/admin/migrate-requests", async (req, res) => {
  try {
    if (!MIGRATION_TOKEN) {
      return res.status(503).json({ ok: false, error: "MIGRATION_TOKEN is not configured on server." });
    }

    const providedToken = String(req.header("x-migration-token") || "").trim();
    if (!providedToken || providedToken !== MIGRATION_TOKEN) {
      return res.status(401).json({ ok: false, error: "Unauthorized migration token." });
    }

    const { migrateRequestsFromSupabase } = await import("./migrate-requests.js");
    const result = await migrateRequestsFromSupabase();
    return res.status(200).json(result);
  } catch (error) {
    console.error("[MIGRATION][requests][error]", error?.message || error);
    return res.status(500).json({ ok: false, error: "Migration failed." });
  }
});

const handleListRequests = (req, res) => {
  try {
    const actor = getRequestActor(req);
    const rows = requestDb.listRequests({
      createdBy: actor.createdBy,
    });
    return res.status(200).json(rows);
  } catch (error) {
    const status = 500;
    const url = req.originalUrl || req.url;
    console.error("[REQUESTS][list][error]", { status, url, message: error?.message || "Unknown error" });
    return res.status(500).json({ error: "Failed to load requests" });
  }
};

app.get("/api/requests", handleListRequests);
app.get("/requests", handleListRequests);

app.get("/api/requests/:id", (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.id, createdBy: actor.createdBy });
    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }
    const sendResponse = (resolvedAttachments) =>
      res.status(200).json({
        ...request,
        attachments: resolvedAttachments.map((attachment) => mapAttachmentForClient(request.id, attachment)),
      });

    const attachments = requestDb.listAttachments(request.id);
    if (attachments.length > 0 || !request.jira_key || !hasJiraConfig) {
      return sendResponse(attachments);
    }

    backfillPortalAttachmentsFromJira(request)
      .then((backfilled) => {
        if (backfilled.length > 0) {
          return sendResponse(backfilled);
        }
        const latestAttachments = requestDb.listAttachments(request.id);
        return sendResponse(latestAttachments);
      })
      .catch(() => sendResponse(requestDb.listAttachments(request.id)));
    return;
  } catch (error) {
    return res.status(500).json({ error: "Failed to load request" });
  }
});

app.get("/api/requests/:id/attachments/:attachmentId/download", async (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.id, createdBy: actor.createdBy });
    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    const attachment = requestDb.getAttachmentById({ id: req.params.attachmentId, requestId: request.id });
    if (!attachment) {
      return res.status(404).json({ error: "Attachment not found" });
    }

    await fs.access(attachment.file_path);
    res.setHeader("Content-Type", attachment.content_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(attachment.file_name)}"`);
    return res.sendFile(path.resolve(attachment.file_path));
  } catch (error) {
    return res.status(500).json({ error: "Failed to download attachment" });
  }
});

app.post("/api/requests", (req, res) => {
  upload.any()(req, res, async (uploadError) => {
    try {
      if (uploadError instanceof multer.MulterError) {
        if (uploadError.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ error: "Attachment exceeds the 10 MB upload limit." });
        }
        if (uploadError.code === "LIMIT_FILE_COUNT") {
          return res.status(400).json({ error: `A maximum of ${MAX_ATTACHMENT_COUNT} attachments is allowed.` });
        }
        return res.status(400).json({ error: uploadError.message || "Invalid attachment upload." });
      }

      if (uploadError) {
        console.error("[REQUESTS][create][upload-error]", {
          message: uploadError?.message || "Unknown upload error",
          stack: uploadError?.stack || null,
        });
        return res.status(400).json({ error: "Attachment upload failed. Please try a different file." });
      }

      const actor = getRequestActor(req);
      const created = await createPortalRequestRecord({
        body: req.body,
        actor,
        files: req.files,
      });

      return res.status(200).json(created);
    } catch (error) {
      if (error?.message === "Invalid upload field. Only attachments are allowed.") {
        return res.status(400).json({ error: error.message });
      }
      if (Number(error?.status || 0) >= 400 && Number(error?.status || 0) < 500) {
        return res.status(Number(error.status)).json({ error: error.message });
      }

      console.error("[REQUESTS][create][error]", {
        message: error?.message || "Unknown error",
        stack: error?.stack || null,
      });
      return res.status(500).json({ error: "Failed to create request" });
    }
  });
});

app.get("/api/requests/:id/comments", (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.id, createdBy: actor.createdBy });
    if (!request) return res.status(404).json({ error: "Request not found" });
    const comments = requestDb.listComments(req.params.id);
    return res.status(200).json(comments);
  } catch (error) {
    return res.status(500).json({ error: "Failed to load comments" });
  }
});

app.post("/api/requests/:id/status", (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.id, createdBy: actor.createdBy });
    if (!request) return res.status(404).json({ error: "Request not found" });

    const status = normalizeRequestStatus(req.body?.status || "");
    if (!status) return res.status(400).json({ error: "status is required" });
    if (!ALLOWED_REQUEST_STATUSES.has(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const updated = requestDb.updateRequestStatus({
      id: request.id,
      status,
      updatedAt: new Date().toISOString(),
    });

    return res.status(200).json(updated);
  } catch (error) {
    return res.status(500).json({ error: "Failed to update status" });
  }
});

app.post("/api/requests/:id/comments", async (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.id, createdBy: actor.createdBy });
    if (!request) return res.status(404).json({ error: "Request not found" });

    const message = String(req.body?.message || "").trim();
    if (!message) return res.status(400).json({ error: "message is required" });

    const createdAt = new Date().toISOString();
    const entry = requestDb.createComment({
      id: randomUUID(),
      request_id: request.id,
      created_by: actor.createdBy,
      message,
      is_internal: 0,
      created_at: createdAt,
      source: "portal",
    });

    if (request.jira_key) {
      try {
        const jiraComment = await addJiraComment(request.jira_key, message);
        if (jiraComment?.id) {
          requestDb.updateCommentExternalLink({
            id: entry.id,
            externalId: String(jiraComment.id),
            source: "portal",
            externalUpdatedAt: jiraComment.updated || jiraComment.created || createdAt,
          });
        }
      } catch (error) {
        console.error("[JIRA][add-comment][error]", error?.response?.data || error?.message || "Unknown error");
      }
    }

    return res.status(200).json(entry);
  } catch (error) {
    return res.status(500).json({ error: "Failed to add comment" });
  }
});

app.post("/api/jira/retry/:requestId", async (req, res) => {
  try {
    const actor = getRequestActor(req);
    const request = requestDb.getRequestById({ id: req.params.requestId, createdBy: actor.createdBy });
    if (!request) return res.status(404).json({ error: "Request not found" });

    const jiraResult = await attemptJiraCreateForRequest(request);
    const latest = requestDb.getRequestById({ id: request.id, createdBy: null }) || request;

    return res.status(200).json({
      ok: true,
      request: latest,
      jira: jiraResult.ok
        ? { ok: true, issueKey: jiraResult.jira.issueKey, issueUrl: jiraResult.jira.issueUrl }
        : { ok: false, warning: jiraResult.warning || "Jira not connected yet" },
    });
  } catch (error) {
    return res.status(500).json({ error: "Retry failed" });
  }
});

app.post("/api/jira/create-issue", async (req, res) => {
  try {
    const payload = {
      requestId: req.body?.requestId,
      title: req.body?.title,
      requestType: req.body?.requestType,
      priority: req.body?.priority,
      productModule: req.body?.productModule,
      platform: req.body?.platform,
      environment: req.body?.environment,
      regions: Array.isArray(req.body?.regions) ? req.body.regions : [],
      description: req.body?.description,
    };

    const required = [
      ["title", payload.title],
      ["requestType", payload.requestType],
      ["priority", payload.priority],
      ["productModule", payload.productModule],
      ["platform", payload.platform],
      ["environment", payload.environment],
      ["description", payload.description],
    ];
    const missing = required
      .filter(([, value]) => String(value || "").trim().length === 0)
      .map(([key]) => key);

    if (missing.length > 0) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(", ")}` });
    }

    if (!hasJiraConfig) {
      if (payload.requestId) {
        syncRequestJiraState({
          requestId: payload.requestId,
          status: "failed",
          error: jiraConfigWarning || "Jira not configured",
        });
      }
      return res.status(200).json({ ok: false, warning: jiraConfigWarning || "Jira not configured" });
    }

    try {
      const created = await createJiraIssueStrict(payload);
      if (payload.requestId) {
        syncRequestJiraState({
          requestId: payload.requestId,
          issueKey: created.issueKey,
          issueUrl: created.issueUrl,
          status: "connected",
        });
      }
      return res.status(200).json({
        ok: true,
        issueKey: created.issueKey,
        issueUrl: created.issueUrl,
      });
    } catch (error) {
      const detail = error?.response?.data || error?.message || "Unknown error";
      const message = typeof detail === "string" ? detail : JSON.stringify(detail);
      console.error("[JIRA][create-issue][error]", {
        status: error?.response?.status || 500,
        detail: message,
      });

      if (payload.requestId) {
        syncRequestJiraState({
          requestId: payload.requestId,
          status: "failed",
          error: message,
        });
      }
      return res.status(200).json({ ok: false, warning: message });
    }
  } catch (error) {
    return res.status(500).json({ error: "Failed to create Jira issue" });
  }
});

app.post("/api/jira/add-comment", async (req, res) => {
  try {
    if (!hasJiraConfig) {
      return res.status(503).json({ error: jiraConfigWarning || "Jira not configured" });
    }

    const issueKey = String(req.body?.issueKey || "").trim();
    const commentBody = String(req.body?.commentBody || "").trim();

    if (!issueKey || !commentBody) {
      return res.status(400).json({ error: "issueKey and commentBody are required" });
    }

    await addJiraComment(issueKey, commentBody);
    return res.status(200).json({ ok: true });
  } catch (error) {
    const detail = error?.response?.data || error?.message || "Unknown error";
    console.error("[JIRA][add-comment]", detail);
    return res.status(500).json({
      error: "Failed to add Jira comment",
      detail: typeof detail === "string" ? detail : JSON.stringify(detail),
    });
  }
});

app.get("/api/jira/issue/:issueKey", async (req, res) => {
  try {
    if (!hasJiraConfig) {
      return res.status(503).json({ error: jiraConfigWarning || "Jira not configured" });
    }

    const issueKey = req.params.issueKey;
    if (!issueKey) {
      return res.status(400).json({ error: "issueKey is required" });
    }

    const [issueResponse, commentsResponse] = await Promise.all([
      jiraApi.get(`/issue/${issueKey}`),
      jiraApi.get(`/issue/${issueKey}/comment?maxResults=20`),
    ]);

    const comments = Array.isArray(commentsResponse?.data?.comments)
      ? commentsResponse.data.comments.map((comment) => {
          const author = comment?.author?.displayName || "Unknown";
          const bodyText =
            comment?.body?.content?.[0]?.content?.[0]?.text ||
            comment?.body?.content?.[0]?.content?.[0]?.content?.[0]?.text ||
            "";
          return {
            id: comment?.id || null,
            author,
            createdAt: comment?.created || null,
            body: bodyText,
          };
        })
      : [];

    return res.status(200).json({
      issueKey: issueResponse?.data?.key || issueKey,
      status: issueResponse?.data?.fields?.status?.name || null,
      comments,
    });
  } catch (error) {
    const detail = error?.response?.data || error?.message || "Unknown error";
    console.error("[JIRA][issue]", detail);
    return res.status(500).json({
      error: "Failed to fetch Jira issue",
      detail: typeof detail === "string" ? detail : JSON.stringify(detail),
    });
  }
});

app.post("/webhooks/jira", async (req, res) => {
  try {
    if (!JIRA_WEBHOOK_SECRET) {
      return res.status(503).json({ error: "JIRA_WEBHOOK_SECRET is not configured." });
    }

    const verification = verifyJiraWebhookSignature(req);
    if (!verification.ok) {
      logJiraWebhook({
        level: "warn",
        eventType: "unknown",
        issueKey: null,
        action: "auth-failed",
        error: verification.reason,
        extra: {
          authMode: verification.mode,
          hasSignatureHeader: Boolean(req.header("x-hub-signature")),
          hasDevSecretHeader: Boolean(req.header("x-webhook-secret")),
        },
      });
      return res.status(403).json({ error: "Unauthorized" });
    }

    const payload = parseJiraWebhookPayload(req);
    const webhookEvent = String(payload?.webhookEvent || "unknown").trim();
    const issueKey = String(payload?.issue?.key || "").trim() || null;
    const issueStatus = payload?.issue?.fields?.status?.name || null;
    const commentIssueKey = String(payload?.issue?.key || payload?.comment?.issueId || "").trim() || null;
    const resolvedIssueKey = issueKey || commentIssueKey;

    logJiraWebhook({
      eventType: webhookEvent,
      issueKey: resolvedIssueKey,
      action: "received",
      extra: {
        authMode: verification.mode,
        jiraStatus: issueStatus,
        hasComment: Boolean(payload?.comment),
        attachmentCount: Array.isArray(payload?.issue?.fields?.attachment) ? payload.issue.fields.attachment.length : 0,
      },
    });

    const requestRow = resolvedIssueKey ? requestDb.getRequestByJiraKey(resolvedIssueKey) : null;
    if (!requestRow) {
      logJiraWebhook({
        level: "warn",
        eventType: webhookEvent,
        issueKey: resolvedIssueKey,
        action: "skip-unmapped-issue",
      });
      return res.status(200).json({ ok: true, skipped: "unmapped_issue" });
    }

    if (webhookEvent === "comment_created" || webhookEvent === "comment_updated") {
      syncJiraCommentToPortal({
        requestRow,
        comment: payload.comment,
        eventType: webhookEvent,
      });
      return res.status(200).json({ ok: true });
    }

    if (webhookEvent === "comment_deleted") {
      markJiraCommentDeletedInPortal({
        requestRow,
        comment: payload.comment,
        eventType: webhookEvent,
      });
      return res.status(200).json({ ok: true });
    }

    if (webhookEvent === "jira:issue_updated") {
      syncPortalStatusFromJira({
        requestRow,
        jiraStatus: issueStatus,
        eventType: webhookEvent,
        issueKey: requestRow.jira_key,
      });

      const attachmentsFromPayload = getJiraIssueAttachmentsFromPayload(payload);
      let attachmentsToSync = attachmentsFromPayload;
      if (attachmentsToSync.length === 0 && requestRow.jira_key && hasJiraConfig) {
        try {
          attachmentsToSync = await fetchJiraIssueAttachments(requestRow.jira_key);
        } catch (error) {
          logJiraWebhook({
            level: "error",
            eventType: webhookEvent,
            issueKey: requestRow.jira_key,
            requestId: requestRow.id,
            action: "attachment-fetch-error",
            error: error?.message || "Unknown error",
          });
        }
      }

      await syncJiraAttachmentsToPortal({
        requestRow,
        attachments: attachmentsToSync,
        eventType: webhookEvent,
      });

      logJiraWebhook({
        eventType: webhookEvent,
        issueKey: requestRow.jira_key,
        requestId: requestRow.id,
        action: "processed-issue-update",
      });
      return res.status(200).json({ ok: true });
    }

    logJiraWebhook({
      level: "warn",
      eventType: webhookEvent,
      issueKey: requestRow.jira_key,
      requestId: requestRow.id,
      action: "ignored-unsupported-event",
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    if (error instanceof SyntaxError) {
      console.error("[JIRA][webhook][invalid-json]", error?.message || "Invalid JSON");
      return res.status(400).json({ error: "Invalid webhook payload" });
    }

    console.error("[JIRA][webhook]", {
      message: error?.message || "Unknown error",
      stack: error?.stack || null,
    });
    return res.status(500).json({ error: "Webhook processing failed" });
  }
});

if (existsSync(CLIENT_DIST_DIR)) {
  app.use(express.static(CLIENT_DIST_DIR));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/webhooks/") || req.path === AUTH_EMAIL_LOGO_ROUTE) {
      next();
      return;
    }

    if (!existsSync(CLIENT_INDEX_HTML)) {
      next();
      return;
    }

    res.sendFile(CLIENT_INDEX_HTML);
  });
}

let server;
try {
  server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[SERVER] Listening on http://localhost:${PORT}`);
  });

  server.on("error", (error) => {
    if (error?.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is in use. Run: netstat -ano | findstr :${PORT} then taskkill /PID <PID> /F`);
      process.exit(1);
      return;
    }
    console.error(`[SERVER] Failed to start: ${error?.message || "Unknown error"}`);
    process.exit(1);
  });
} catch (error) {
  console.error(`[SERVER] Failed to start: ${error?.message || "Unknown error"}`);
  process.exit(1);
}
