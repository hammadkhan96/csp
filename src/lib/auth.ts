export interface AuthUser {
  id: string;
  email: string;
  user_metadata: {
    full_name?: string | null;
    name?: string | null;
    role?: "client_user" | "internal_user" | "admin";
    org_id?: string | null;
  };
}

export interface AuthProfile {
  id: string;
  name: string;
  email: string;
  role: "client_user" | "internal_user" | "admin";
  org_id: string | null;
  avatar_url: string | null;
}

export interface AuthSession {
  access_token: string;
  token_type: "bearer";
  expires_at: string;
  user: AuthUser;
}

export const AUTH_STORAGE_KEY = "idenfo-auth-session";

export const readStoredSession = (): AuthSession | null => {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.access_token || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
};

export const writeStoredSession = (session: AuthSession | null) => {
  if (!session) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return;
  }

  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
};
