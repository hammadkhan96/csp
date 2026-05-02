export class SdkError extends Error {
  statusCode?: number;
  body?: string;

  constructor(message: string, statusCode?: number, body?: string) {
    super(message);
    this.name = 'SdkError';
    this.statusCode = statusCode;
    this.body = body;
  }
}

export function toWsUrl(baseUrl: string): string {
  return baseUrl.replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://');
}

export async function apiFetch<T>(
  baseUrl: string,
  path: string,
  token: string,
  opts: RequestInit = {},
): Promise<T> {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(opts.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new SdkError(`Request failed: ${res.status} ${res.statusText}`, res.status, body);
  }

  return res.json() as Promise<T>;
}
