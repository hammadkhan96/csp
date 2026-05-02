import { readStoredSession } from "@/lib/auth";

const rawApiBase = import.meta.env.VITE_API_BASE_URL ?? "/api";
export const API_BASE_URL = rawApiBase.endsWith("/") ? rawApiBase.slice(0, -1) : rawApiBase;

export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

const withTimeout = async <T>(promise: Promise<T>, timeoutMs = 10000): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const buildUrl = (path: string) => {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
};

const getLocalActorHeaders = () => {
  const session = readStoredSession();
  const stored = session?.user?.id || localStorage.getItem("idenfo-local-user") || "local-user";
  const email =
    session?.user?.email ||
    (stored.includes("@") ? stored : "local-user@idenfo.local");

  localStorage.setItem("idenfo-local-user", stored);
  return {
    "x-user-id": stored,
    "x-user-email": email,
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  };
};

async function requestJson<TResponse>(
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  const actorHeaders = getLocalActorHeaders();
  const url = buildUrl(path);

  console.info("[API][request]", { method, url });

  const response = await withTimeout(
    fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...actorHeaders,
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    timeoutMs
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[API][request-failed]", {
      status: response.status,
      url,
      method,
      payload,
    });
    throw new ApiError(payload?.error || `Request failed with status ${response.status}`, response.status, payload);
  }

  return payload as TResponse;
}

async function requestFormData<TResponse>(
  method: "POST",
  path: string,
  body: FormData,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  const actorHeaders = getLocalActorHeaders();
  const url = buildUrl(path);

  const response = await withTimeout(
    fetch(url, {
      method,
      headers: {
        ...actorHeaders,
        ...headers,
      },
      body,
    }),
    timeoutMs
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("[API][request-failed]", {
      status: response.status,
      url,
      method,
      payload,
    });
    throw new ApiError(payload?.error || `Request failed with status ${response.status}`, response.status, payload);
  }

  return payload as TResponse;
}

export async function postJson<TResponse>(
  path: string,
  body: unknown,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  return requestJson<TResponse>("POST", path, body, timeoutMs, headers);
}

export async function patchJson<TResponse>(
  path: string,
  body: unknown,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  return requestJson<TResponse>("PATCH", path, body, timeoutMs, headers);
}

export async function postFormData<TResponse>(
  path: string,
  body: FormData,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  return requestFormData<TResponse>("POST", path, body, timeoutMs, headers);
}

export async function getJson<TResponse>(
  path: string,
  timeoutMs = 10000,
  headers: Record<string, string> = {}
): Promise<TResponse> {
  return requestJson<TResponse>("GET", path, undefined, timeoutMs, headers);
}
