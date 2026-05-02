export const SUPPORT_CHAT_UNAVAILABLE_MESSAGE = "Support chat is not available right now. Please try again later.";
export const SUPPORT_CALL_UNAVAILABLE_MESSAGE = "Support call is not available right now. Please try again later.";
export const SUPPORT_NOT_CONFIGURED_MESSAGE = "Support is not configured right now.";

export type SupportAssistantContext = {
  userId: string | null;
  userName: string | null;
  email: string | null;
  clientName: string | null;
  currentRoute: string;
  requestId: string | null;
};

export type AbdionKbChunk = {
  documentId?: string;
  sourceName?: string;
  score?: number;
  rawScore?: number;
  adjustment?: number;
  text: string;
  isLightRAG?: boolean;
};

export type AbdionTranscriptEntry = {
  role: "user" | "bot";
  text: string;
  ts_ms: number;
};

export type AbdionJoinTokenInfo = {
  token: string;
  url: string;
  room: string;
  identity: string;
};

type ChatSessionEventHandlers = {
  open: () => void;
  close: (event: CloseEvent) => void;
  token: (token: string) => void;
  kb_chunks: (chunks: AbdionKbChunk[]) => void;
  done: (message: string) => void;
  error: (message: string) => void;
};

type VoiceSessionEventHandlers = {
  open: () => void;
  close: (event: CloseEvent) => void;
  transcript: (entry: AbdionTranscriptEntry) => void;
  error: (message: string) => void;
};

export interface AbdionChatSessionLike {
  connect(): Promise<void>;
  send(text: string, kbMode?: string): void;
  disconnect(): void;
  on<K extends keyof ChatSessionEventHandlers>(event: K, listener: ChatSessionEventHandlers[K]): AbdionChatSessionLike;
  off<K extends keyof ChatSessionEventHandlers>(event: K, listener: ChatSessionEventHandlers[K]): AbdionChatSessionLike;
}

export interface AbdionVoiceSessionLike {
  getJoinToken(identity?: string): Promise<AbdionJoinTokenInfo>;
  dispatch(config?: Record<string, unknown>): Promise<unknown>;
  connectLogs(): Promise<void>;
  disconnectLogs(): void;
  on<K extends keyof VoiceSessionEventHandlers>(event: K, listener: VoiceSessionEventHandlers[K]): AbdionVoiceSessionLike;
  off<K extends keyof VoiceSessionEventHandlers>(event: K, listener: VoiceSessionEventHandlers[K]): AbdionVoiceSessionLike;
}

export interface AbdionClientLike {
  setToken(token: string): void;
  createChatSession(options?: { profileId?: string; kbMode?: string }): AbdionChatSessionLike;
  createVoiceSession(options: { roomName: string; profileId?: string; callerId?: string }): AbdionVoiceSessionLike;
}

type AbdionSdkModule = {
  AdbionClient: new (options: {
    baseUrl: string;
    token: string;
    refreshToken?: () => Promise<string>;
  }) => AbdionClientLike;
};

let clientPromise: Promise<AbdionClientLike> | null = null;
let clientCacheKey: string | null = null;
let sdkModulePromise: Promise<AbdionSdkModule> | null = null;

const normalizeBaseUrl = (value: string) => {
  try {
    return new URL(value, typeof window !== "undefined" ? window.location.origin : "http://localhost").toString().replace(/\/$/, "");
  } catch {
    throw new Error(SUPPORT_NOT_CONFIGURED_MESSAGE);
  }
};

const getAbdionEnvConfig = () => {
  const baseUrl = String(import.meta.env.VITE_ABDION_BASE_URL || "").trim();
  const token = String(import.meta.env.VITE_ABDION_JWT_TOKEN || "").trim();

  console.info("[ABDION CONFIG]", {
    baseUrl: import.meta.env.VITE_ABDION_BASE_URL,
    hasToken: !!import.meta.env.VITE_ABDION_JWT_TOKEN,
  });

  if (!baseUrl || !token) {
    console.error("ABDION CONFIG MISSING");
    throw new Error(SUPPORT_NOT_CONFIGURED_MESSAGE);
  }

  return {
    baseUrl: normalizeBaseUrl(baseUrl),
    token,
  };
};

const loadAbdionModule = async (): Promise<AbdionSdkModule> => {
  if (!sdkModulePromise) {
    sdkModulePromise = import("@/vendor/abdion-sdk/dist/index.js")
      .then((module) => {
        console.info("[SupportAgent] Abdion SDK loaded.", {
          importPath: "@/vendor/abdion-sdk/dist/index.js",
        });

        if (!module || typeof module.AdbionClient !== "function") {
          throw new Error("Invalid support SDK module.");
        }

        return module as unknown as AbdionSdkModule;
      })
      .catch((error) => {
        sdkModulePromise = null;
        console.error("[SupportAgent] Failed to load vendored support SDK.", error);
        throw new Error(SUPPORT_NOT_CONFIGURED_MESSAGE);
      });
  }

  return sdkModulePromise;
};

export const getAbdionClient = async (): Promise<AbdionClientLike> => {
  const { baseUrl, token } = getAbdionEnvConfig();
  const nextCacheKey = `${baseUrl}::${token}`;

  if (clientPromise && clientCacheKey === nextCacheKey) {
    return clientPromise;
  }

  clientCacheKey = nextCacheKey;
  clientPromise = loadAbdionModule()
    .then(({ AdbionClient }) => {
      console.info("[SupportAgent] Creating Abdion client.", {
        baseUrl,
        hasToken: Boolean(token),
      });

      // TODO: Replace the temporary browser token with a short-lived backend token from GET /api/abdion/token.
      return new AdbionClient({
        baseUrl,
        token,
      });
    })
    .catch((error) => {
      console.error("[SupportAgent] Abdion client initialization failed.", error);
      clientPromise = null;
      clientCacheKey = null;
      throw error instanceof Error ? error : new Error(SUPPORT_NOT_CONFIGURED_MESSAGE);
    });

  return clientPromise;
};
