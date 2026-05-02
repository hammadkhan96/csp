import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AbdionChatSessionLike,
  type AbdionClientLike,
  type AbdionKbChunk,
  type SupportAssistantContext,
  SUPPORT_CHAT_UNAVAILABLE_MESSAGE,
  getAbdionClient,
} from "@/services/abdionClient";

export type SupportChatMessage = {
  role: "user" | "support";
  content: string;
};

const appendToLatestSupportMessage = (messages: SupportChatMessage[], fragment: string) => {
  const next = [...messages];

  for (let index = next.length - 1; index >= 0; index -= 1) {
    if (next[index].role === "support") {
      next[index] = {
        ...next[index],
        content: `${next[index].content}${fragment}`,
      };
      return next;
    }
  }

  next.push({ role: "support", content: fragment });
  return next;
};

const replaceLatestSupportMessage = (messages: SupportChatMessage[], content: string) => {
  const next = [...messages];

  for (let index = next.length - 1; index >= 0; index -= 1) {
    if (next[index].role === "support") {
      next[index] = {
        ...next[index],
        content,
      };
      return next;
    }
  }

  next.push({ role: "support", content });
  return next;
};

const removeTrailingEmptySupportMessage = (messages: SupportChatMessage[]) => {
  if (messages.length === 0) return messages;
  const lastMessage = messages[messages.length - 1];

  if (lastMessage.role === "support" && !lastMessage.content.trim()) {
    return messages.slice(0, -1);
  }

  return messages;
};

type ChatSessionListeners = {
  open: () => void;
  close: (event: CloseEvent) => void;
  token: (token: string) => void;
  kb_chunks: (chunks: AbdionKbChunk[]) => void;
  done: (message: string) => void;
  error: (message: string) => void;
};

export function useAbdionChat(context: SupportAssistantContext) {
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kbChunks, setKbChunks] = useState<AbdionKbChunk[]>([]);

  const clientRef = useRef<AbdionClientLike | null>(null);
  const sessionRef = useRef<AbdionChatSessionLike | null>(null);
  const connectPromiseRef = useRef<Promise<void> | null>(null);
  const listenersRef = useRef<ChatSessionListeners | null>(null);
  const disconnectRequestedRef = useRef(false);

  const clearSession = useCallback((disconnectSession: boolean) => {
    const session = sessionRef.current;
    const listeners = listenersRef.current;

    if (session && listeners) {
      session.off("open", listeners.open);
      session.off("close", listeners.close);
      session.off("token", listeners.token);
      session.off("kb_chunks", listeners.kb_chunks);
      session.off("done", listeners.done);
      session.off("error", listeners.error);
    }

    if (disconnectSession && session) {
      try {
        session.disconnect();
      } catch (disconnectError) {
        console.warn("[SupportAgent] Chat disconnect failed.", disconnectError);
      }
    }

    listenersRef.current = null;
    sessionRef.current = null;
    connectPromiseRef.current = null;
    setIsConnected(false);
    setIsStreaming(false);
  }, []);

  const createSession = useCallback(async () => {
    if (sessionRef.current) return sessionRef.current;

    const client = clientRef.current ?? (await getAbdionClient());
    clientRef.current = client;

    const session = client.createChatSession({
      kbMode: "hybrid",
      ...(context.userId ? { profileId: context.userId } : {}),
    });

    const listeners: ChatSessionListeners = {
      open: () => {
        disconnectRequestedRef.current = false;
        setIsConnected(true);
        setError(null);
      },
      close: () => {
        const unexpectedClose = !disconnectRequestedRef.current;
        clearSession(false);

        if (unexpectedClose) {
          setError(SUPPORT_CHAT_UNAVAILABLE_MESSAGE);
        }
      },
      token: (token) => {
        setIsStreaming(true);
        setMessages((previous) => appendToLatestSupportMessage(previous, token));
      },
      kb_chunks: (chunks) => {
        setKbChunks(Array.isArray(chunks) ? chunks : []);
      },
      done: (message) => {
        setIsStreaming(false);

        if (typeof message === "string" && message.trim()) {
          setMessages((previous) => replaceLatestSupportMessage(previous, message));
        }
      },
      error: (message) => {
        console.error("[SupportAgent] Chat session error.", message);
        setIsStreaming(false);
        setError(SUPPORT_CHAT_UNAVAILABLE_MESSAGE);
      },
    };

    session.on("open", listeners.open);
    session.on("close", listeners.close);
    session.on("token", listeners.token);
    session.on("kb_chunks", listeners.kb_chunks);
    session.on("done", listeners.done);
    session.on("error", listeners.error);

    listenersRef.current = listeners;
    sessionRef.current = session;

    return session;
  }, [clearSession, context.userId]);

  const connect = useCallback(async () => {
    if (sessionRef.current && isConnected) {
      return;
    }

    if (!connectPromiseRef.current) {
      connectPromiseRef.current = (async () => {
        setError(null);

        try {
          const session = await createSession();
          await session.connect();
        } catch (connectError) {
          console.error("[SupportAgent] chatSession.connect() failed.", connectError);
          clearSession(false);
          setError(SUPPORT_CHAT_UNAVAILABLE_MESSAGE);
          throw connectError;
        } finally {
          connectPromiseRef.current = null;
        }
      })();
    }

    return connectPromiseRef.current;
  }, [clearSession, createSession, isConnected]);

  const disconnect = useCallback(() => {
    disconnectRequestedRef.current = true;
    clearSession(true);
  }, [clearSession]);

  const sendMessage = useCallback(
    async (rawMessage: string) => {
      const message = rawMessage.trim();
      if (!message || isStreaming) return;

      setError(null);
      setKbChunks([]);
      setMessages((previous) => [...previous, { role: "user", content: message }, { role: "support", content: "" }]);
      setIsStreaming(true);

      try {
        if (!sessionRef.current || !isConnected) {
          await connect();
        }

        sessionRef.current?.send(message, "hybrid");
      } catch (sendError) {
        console.error("[SupportAgent] Chat send failed.", sendError);
        setMessages((previous) => removeTrailingEmptySupportMessage(previous));
        setIsStreaming(false);
        setError(SUPPORT_CHAT_UNAVAILABLE_MESSAGE);
      }
    },
    [connect, isConnected, isStreaming],
  );

  useEffect(() => () => {
    disconnectRequestedRef.current = true;
    clearSession(true);
  }, [clearSession]);

  return {
    messages,
    isConnected,
    isStreaming,
    error,
    kbChunks,
    connect,
    sendMessage,
    disconnect,
  };
}
