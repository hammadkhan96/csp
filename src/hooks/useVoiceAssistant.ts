import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, postJson } from "@/lib/api";
import { getVapiClient, resetVapiClient } from "@/lib/vapi";
import type {
  VoiceAssistantStatus,
  VoiceBootstrapResponse,
  VoiceCompleteResponse,
  VoiceSessionSummary,
  VoiceTranscriptTurn,
} from "@/lib/voice-assistant";

type VoiceAssistantContext = {
  currentPage: string;
  userRole: string;
};

type VapiMessage = {
  type?: string;
  role?: string;
  transcript?: string;
  transcriptType?: string;
  timestamp?: number;
  toolCallResult?: Record<string, unknown>;
};

const isBrowserVoiceSupported = () =>
  typeof window !== "undefined" &&
  typeof navigator !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia);

const buildTranscriptId = (message: VapiMessage) =>
  `${String(message.role || "unknown")}-${String(message.timestamp || Date.now())}-${String(message.transcriptType || "turn")}`;

export function useVoiceAssistant(context: VoiceAssistantContext) {
  const [status, setStatus] = useState<VoiceAssistantStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<VoiceTranscriptTurn[]>([]);
  const [summary, setSummary] = useState<VoiceSessionSummary | null>(null);
  const [isMuted, setIsMuted] = useState(false);

  const supported = useMemo(() => isBrowserVoiceSupported(), []);

  const callLogIdRef = useRef<string | null>(null);
  const externalCallIdRef = useRef<string | null>(null);
  const vapiRef = useRef<ReturnType<typeof getVapiClient> | null>(null);
  const finalizedRef = useRef(false);
  const transcriptRef = useRef<VoiceTranscriptTurn[]>([]);
  const liveDraftRef = useRef<Record<string, string>>({});

  const syncTranscript = useCallback((updater: (previous: VoiceTranscriptTurn[]) => VoiceTranscriptTurn[]) => {
    setTranscript((previous) => {
      const next = updater(previous);
      transcriptRef.current = next;
      return next;
    });
  }, []);

  const resetSession = useCallback(() => {
    setStatus("idle");
    setError(null);
    setNotice(null);
    setSummary(null);
    setTranscript([]);
    setIsMuted(false);
    transcriptRef.current = [];
    liveDraftRef.current = {};
    callLogIdRef.current = null;
    externalCallIdRef.current = null;
    finalizedRef.current = false;
    if (vapiRef.current) {
      vapiRef.current.removeAllListeners();
    }
    resetVapiClient();
    vapiRef.current = null;
  }, []);

  const finalizeSession = useCallback(async () => {
    if (finalizedRef.current || !callLogIdRef.current) return;
    finalizedRef.current = true;

    try {
      const payload = await postJson<VoiceCompleteResponse>("/voice/finalize-call", {
        callId: callLogIdRef.current,
        externalCallId: externalCallIdRef.current,
        transcript: transcriptRef.current.map((entry) => ({
          id: entry.id,
          role: entry.role,
          content: entry.content,
        })),
      });
      if (payload?.summary) {
        setSummary(payload.summary);
      }
      setStatus("completed");
    } catch (err) {
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "The call ended, but the final summary could not be loaded.";
      setError(message);
      setStatus("error");
    }
  }, []);

  const logCallEvent = useCallback(async (eventType: string, metadata: Record<string, unknown> = {}, nextStatus?: string) => {
    try {
      await postJson("/voice/log-call-event", {
        callLogId: callLogIdRef.current,
        externalCallId: externalCallIdRef.current,
        eventType,
        status: nextStatus,
        metadata,
      });
    } catch {
      // Best-effort call analytics should not block the call experience.
    }
  }, []);

  const appendTranscriptMessage = useCallback(
    (message: VapiMessage) => {
      const role = String(message.role || "").toLowerCase();
      const transcriptText = String(message.transcript || "").trim();
      const transcriptType = String(message.transcriptType || "").toLowerCase();
      if (!transcriptText || (role !== "assistant" && role !== "user")) return;

      const liveId = `${role}-live`;
      if (transcriptType === "partial") {
        liveDraftRef.current[liveId] = transcriptText;
        syncTranscript((previous) => {
          const next = previous.filter((entry) => entry.id !== liveId);
          return [...next, { id: liveId, role: role as "user" | "assistant", content: transcriptText, live: true }];
        });
        setStatus(role === "assistant" ? "speaking" : "listening");
        return;
      }

      delete liveDraftRef.current[liveId];
      syncTranscript((previous) => {
        const next = previous.filter((entry) => entry.id !== liveId);
        return [
          ...next,
          {
            id: buildTranscriptId(message),
            role: role as "user" | "assistant",
            content: transcriptText,
            live: false,
          },
        ];
      });
      setStatus(role === "assistant" ? "listening" : "thinking");
    },
    [syncTranscript],
  );

  const startSession = useCallback(async () => {
    if (!supported) {
      setError("This browser does not support microphone calling.");
      setStatus("error");
      return;
    }

    setError(null);
    setNotice(null);
    setSummary(null);
    setTranscript([]);
    transcriptRef.current = [];
    liveDraftRef.current = {};
    finalizedRef.current = false;
    setStatus("connecting");

    try {
      const testStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      testStream.getTracks().forEach((track) => track.stop());
    } catch (err) {
      const message =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone access was denied. Please allow microphone permission and try again."
          : err instanceof DOMException && err.name === "NotFoundError"
            ? "No microphone was found on this device."
            : "Unable to access the microphone right now.";
      setError(message);
      setStatus("error");
      return;
    }

    try {
      const bootstrap = await postJson<VoiceBootstrapResponse>("/voice/bootstrap", { context }, 20000);
      callLogIdRef.current = bootstrap.callLog.id;

      const publicKey = String(bootstrap.config?.publicKey || "").trim();
      if (!publicKey) {
        throw new Error("Voice calling is not configured right now.");
      }

      const vapi = getVapiClient(publicKey);
      vapi.removeAllListeners();
      vapiRef.current = vapi;

      vapi.on("call-start", () => {
        setError(null);
        setNotice(null);
        setStatus("listening");
        void logCallEvent("call_started", { currentPage: context.currentPage }, "listening");
      });

      vapi.on("call-start-success", (event) => {
        externalCallIdRef.current = event?.callId || externalCallIdRef.current;
        void logCallEvent("call_start_success", { callId: event?.callId || null, totalDuration: event?.totalDuration || null }, "listening");
      });

      vapi.on("call-start-failed", (event) => {
        setError(event?.error || "Unable to start the call right now.");
        setStatus("error");
        void logCallEvent("call_start_failed", event || {}, "failed");
      });

      vapi.on("speech-start", () => {
        setStatus("speaking");
      });

      vapi.on("speech-end", () => {
        setStatus("listening");
      });

      vapi.on("message", (message: VapiMessage) => {
        const messageType = String(message?.type || "");
        if (messageType === "transcript") {
          appendTranscriptMessage(message);
          return;
        }
        if (messageType === "tool-calls") {
          setStatus("creating_request");
          return;
        }
        if (messageType === "tool-calls-result") {
          setStatus("speaking");
          return;
        }
        if (messageType === "status-update" && String((message as Record<string, unknown>)?.status || "").toLowerCase() === "ended") {
          void finalizeSession();
        }
      });

      vapi.on("error", (event) => {
        const message =
          typeof event?.error?.message === "string"
            ? event.error.message
            : typeof event?.message === "string"
              ? event.message
              : "The call encountered an error.";
        setError(message);
        setStatus("error");
        void logCallEvent("call_error", { message }, "failed");
      });

      vapi.on("call-end", () => {
        void logCallEvent("call_ended", {}, "completed");
        void finalizeSession();
      });

      const call = await vapi.start(bootstrap.config.assistant as never);
      externalCallIdRef.current = (call as { id?: string } | null)?.id || externalCallIdRef.current;
      setNotice("Call is connecting. Please wait a moment.");
    } catch (err) {
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Unable to create the call session right now.";
      setError(message);
      setStatus("error");
    }
  }, [appendTranscriptMessage, context, finalizeSession, logCallEvent, supported]);

  const endSession = useCallback(async () => {
    try {
      if (vapiRef.current) {
        vapiRef.current.stop();
      }
    } catch {
      // Ignore transport teardown errors.
    } finally {
      await finalizeSession();
    }
  }, [finalizeSession]);

  const retrySession = useCallback(async () => {
    resetSession();
    await startSession();
  }, [resetSession, startSession]);

  const toggleMute = useCallback(() => {
    if (!vapiRef.current) return;
    const next = !isMuted;
    vapiRef.current.setMuted(next);
    setIsMuted(next);
    void logCallEvent(next ? "call_muted" : "call_unmuted", { muted: next });
  }, [isMuted, logCallEvent]);

  useEffect(() => () => {
    if (vapiRef.current) {
      vapiRef.current.removeAllListeners();
    }
    resetVapiClient();
  }, []);

  return {
    status,
    error,
    notice,
    transcript,
    summary,
    supported,
    isMuted,
    hasActiveSession: status !== "idle" && status !== "completed" && status !== "error",
    startSession,
    endSession,
    retrySession,
    resetSession,
    toggleMute,
  };
}
