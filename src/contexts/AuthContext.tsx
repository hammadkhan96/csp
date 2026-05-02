import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { AuthProfile, AuthSession, AuthUser, readStoredSession, writeStoredSession } from "@/lib/auth";
import { getJson, postJson } from "@/lib/api";

interface AuthContextType {
  session: AuthSession | null;
  user: AuthUser | null;
  profile: AuthProfile | null;
  profileWarning: string | null;
  configError: string | null;
  initError: string | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  retryInit: () => void;
  applyAuthState: (session: AuthSession | null, profile?: AuthProfile | null) => void;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  profileWarning: null,
  configError: null,
  initError: null,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
  retryInit: () => {},
  applyAuthState: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [profileWarning, setProfileWarning] = useState<string | null>(null);
  const [configError] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [initTick, setInitTick] = useState(0);

  const applyAuthState = useCallback((nextSession: AuthSession | null, nextProfile: AuthProfile | null = null) => {
    writeStoredSession(nextSession);
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
    setProfile(nextProfile);
    setProfileWarning(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const stored = readStoredSession();
    if (!stored?.access_token) return;

    const result = await getJson<{ session: AuthSession; user: AuthUser; profile: AuthProfile }>("/auth/session");
    applyAuthState(result.session, result.profile);
  }, [applyAuthState]);

  const retryInit = useCallback(() => {
    setLoading(true);
    setInitError(null);
    setInitTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      try {
        await getJson<{ ok: boolean }>("/health");

        const stored = readStoredSession();
        if (!stored?.access_token) {
          if (!active) return;
          applyAuthState(null, null);
          setInitError(null);
          return;
        }

        const result = await getJson<{ session: AuthSession; user: AuthUser; profile: AuthProfile }>("/auth/session");
        if (!active) return;
        applyAuthState(result.session, result.profile);
        setInitError(null);
      } catch (error) {
        if (!active) return;
        console.error("[AUTH] init failed", error);
        applyAuthState(null, null);
        const status = typeof error === "object" && error && "status" in error ? Number((error as { status?: number }).status) : null;
        if (status === 401) {
          setInitError(null);
        } else {
          setInitError("We couldn't reach required services. Please check that server is running and try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void initAuth();
    return () => {
      active = false;
    };
  }, [applyAuthState, initTick]);

  const signOut = useCallback(async () => {
    try {
      await postJson("/auth/logout", {});
    } catch (error) {
      console.error("[AUTH] sign out failed", error);
    } finally {
      applyAuthState(null, null);
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("sb-")) localStorage.removeItem(key);
      });
    }
  }, [applyAuthState]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        profileWarning,
        configError,
        initError,
        loading,
        signOut,
        refreshProfile,
        retryInit,
        applyAuthState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
