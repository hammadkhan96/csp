import axios from "axios";

const GRAPH_SCOPE = "https://graph.microsoft.com/.default";
const TOKEN_EXPIRY_BUFFER_MS = 60_000;
const MICROSOFT_FROM_NAME = "Idenfo Success Hub";

let cachedAccessToken = null;
let cachedAccessTokenExpiresAt = 0;

const getRequiredEnv = (name) => {
  const value = String(process.env[name] || "").trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
};

const getMicrosoftConfig = () => {
  const tenantId = getRequiredEnv("MICROSOFT_TENANT_ID");
  const clientId = getRequiredEnv("MICROSOFT_CLIENT_ID");
  const clientSecret = getRequiredEnv("MICROSOFT_CLIENT_SECRET");
  const fromEmail = getRequiredEnv("MICROSOFT_FROM_EMAIL");

  return {
    tenantId,
    clientId,
    clientSecret,
    fromEmail,
  };
};

const clearTokenCache = () => {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
};

const getCachedToken = () => {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedAccessTokenExpiresAt - TOKEN_EXPIRY_BUFFER_MS) {
    clearTokenCache();
    return null;
  }
  return cachedAccessToken;
};

const describeGraphError = (error) => {
  const status = error?.response?.status;
  const graphError = error?.response?.data?.error;
  const code = String(graphError?.code || "").trim();
  const message = String(graphError?.message || error?.message || "Unknown Graph error").trim();

  if (status === 404) {
    return "Microsoft Graph could not find the sender mailbox or sendMail resource. Verify MICROSOFT_FROM_EMAIL exists in the tenant and the request is using /users/{fromEmail}/sendMail for application permissions.";
  }

  if (status === 403 || /Mail\.Send|SendAs|AccessDenied|Authorization/i.test(`${code} ${message}`)) {
    return "Microsoft Graph rejected the mail send request. Verify the Azure app has Mail.Send application permission with admin consent, and that the sender mailbox is allowed to send mail.";
  }

  return message;
};

const fetchAccessToken = async () => {
  const { tenantId, clientId, clientSecret, fromEmail } = getMicrosoftConfig();
  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: GRAPH_SCOPE,
    grant_type: "client_credentials",
  });

  console.info("[EMAIL][GRAPH][token-request]", {
    tokenUrl,
    tenantIdPresent: Boolean(tenantId),
    clientIdPresent: Boolean(clientId),
    clientSecretPresent: Boolean(clientSecret),
    fromEmailPresent: Boolean(fromEmail),
    fromEmail,
  });

  try {
    const response = await axios.post(
      tokenUrl,
      body.toString(),
      {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        timeout: 15000,
      },
    );

    const accessToken = String(response.data?.access_token || "").trim();
    const expiresInSeconds = Number(response.data?.expires_in || 0);

    if (!accessToken || !Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
      throw new Error("Microsoft Graph token response was missing access token details");
    }

    cachedAccessToken = accessToken;
    cachedAccessTokenExpiresAt = Date.now() + expiresInSeconds * 1000;
    return accessToken;
  } catch (error) {
    console.error("[EMAIL][GRAPH][token-failed]", {
      tokenUrl,
      status: error?.response?.status || null,
      message: describeGraphError(error),
      responseBody: error?.response?.data || null,
      stack: error?.stack || null,
    });
    throw new Error("Unable to authenticate with Microsoft Graph.");
  }
};

const getAccessToken = async () => getCachedToken() || fetchAccessToken();

const buildRecipients = (emails = []) =>
  emails
    .map((email) => String(email || "").trim())
    .filter(Boolean)
    .map((address) => ({
      emailAddress: { address },
    }));

const buildFileAttachments = (attachments = []) =>
  attachments
    .filter(Boolean)
    .map((attachment) => ({
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: String(attachment.name || "attachment").trim() || "attachment",
      contentType: String(attachment.contentType || "application/octet-stream").trim() || "application/octet-stream",
      contentBytes: String(attachment.contentBytes || "").trim(),
      ...(attachment.contentId ? { contentId: String(attachment.contentId).trim() } : {}),
      ...(attachment.contentLocation ? { contentLocation: String(attachment.contentLocation).trim() } : {}),
      ...(attachment.isInline ? { isInline: true } : {}),
    }))
    .filter((attachment) => attachment.contentBytes);

const sendMailRequest = async ({ accessToken, to, cc, subject, html, attachments = [] }) => {
  const { fromEmail } = getMicrosoftConfig();
  const endpoint = `https://graph.microsoft.com/v1.0/users/${fromEmail}/sendMail`;
  const fileAttachments = buildFileAttachments(attachments);

  console.info("[EMAIL][GRAPH][send-request]", {
    endpoint,
    fromEmailPresent: Boolean(fromEmail),
    fromEmail,
    to,
    ccCount: Array.isArray(cc) ? cc.length : 0,
    attachmentCount: fileAttachments.length,
    subject,
  });

  return axios.post(
    endpoint,
    {
      message: {
        from: {
          emailAddress: {
            name: MICROSOFT_FROM_NAME,
            address: fromEmail,
          },
        },
        sender: {
          emailAddress: {
            name: MICROSOFT_FROM_NAME,
            address: fromEmail,
          },
        },
        replyTo: buildRecipients([fromEmail]),
        subject,
        body: {
          contentType: "HTML",
          content: html,
        },
        toRecipients: buildRecipients([to]),
        ...(Array.isArray(cc) && cc.length > 0 ? { ccRecipients: buildRecipients(cc) } : {}),
        ...(fileAttachments.length > 0 ? { attachments: fileAttachments } : {}),
      },
      saveToSentItems: false,
    },
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      timeout: 15000,
    },
  );
};

// Prerequisites:
// - The Azure app needs Microsoft Graph Mail.Send application permission with admin consent.
// - MICROSOFT_FROM_EMAIL must be a mailbox in the tenant that the app is allowed to send as.
// - SPF, DKIM, and DMARC should be configured for the sending domain to improve deliverability.
export const sendEmail = async ({ to, subject, html, cc = [], attachments = [] }) => {
  if (!to || !subject || !html) {
    throw new Error("sendEmail requires to, subject, and html");
  }

  let accessToken = await getAccessToken();

  try {
    await sendMailRequest({ accessToken, to, cc, subject, html, attachments });
  } catch (error) {
    if (error?.response?.status === 401) {
      console.warn("[EMAIL][GRAPH][send-unauthorized] Retrying once after clearing token cache.");
      clearTokenCache();
      accessToken = await getAccessToken();
      try {
        await sendMailRequest({ accessToken, to, cc, subject, html, attachments });
        return;
      } catch (retryError) {
        console.error("[EMAIL][GRAPH][send-retry-failed]", {
          status: retryError?.response?.status || null,
          message: describeGraphError(retryError),
          responseBody: retryError?.response?.data || null,
          to,
          from: process.env.MICROSOFT_FROM_EMAIL || null,
          endpoint: process.env.MICROSOFT_FROM_EMAIL
            ? `https://graph.microsoft.com/v1.0/users/${process.env.MICROSOFT_FROM_EMAIL}/sendMail`
            : null,
          stack: retryError?.stack || null,
        });
        throw new Error(describeGraphError(retryError));
      }
    }

    console.error("[EMAIL][GRAPH][send-failed]", {
      status: error?.response?.status || null,
      message: describeGraphError(error),
      responseBody: error?.response?.data || null,
      to,
      from: process.env.MICROSOFT_FROM_EMAIL || null,
      endpoint: process.env.MICROSOFT_FROM_EMAIL
        ? `https://graph.microsoft.com/v1.0/users/${process.env.MICROSOFT_FROM_EMAIL}/sendMail`
        : null,
      stack: error?.stack || null,
    });
    throw new Error(describeGraphError(error));
  }
};

export const microsoftEmailService = {
  sendEmail,
  clearTokenCache,
};
