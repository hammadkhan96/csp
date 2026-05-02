import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import {
  type AbdionClientLike,
  type AbdionTranscriptEntry,
  type AbdionVoiceSessionLike,
  type SupportAssistantContext,
  SUPPORT_CALL_UNAVAILABLE_MESSAGE,
  getAbdionClient,
} from "@/services/abdionClient";

export type SupportCallStatus = "idle" | "connecting" | "connected" | "muted" | "ended" | "error";

export type SupportTranscriptLine = {
  speaker: "user" | "support";
  text: string;
};

type VoiceSessionListeners = {
  open: () => void;
  close: (event: CloseEvent) => void;
  log: (entry: { source?: string; stream?: string; msg?: string }) => void;
  transcript: (entry: AbdionTranscriptEntry) => void;
  error: (message: string) => void;
};

const createRoomName = () => `support-room-${Date.now()}`;

const createIdentity = (context: SupportAssistantContext) => context.email || "customer";

const getErrorDebugDetails = (error: unknown) => {
  if (error instanceof Error) {
    const next: Record<string, unknown> = {
      name: error.name,
      message: error.message,
    };

    const withExtras = error as Error & {
      statusCode?: number;
      status?: number;
      body?: string;
      cause?: unknown;
    };

    if (typeof withExtras.statusCode === "number") {
      next.statusCode = withExtras.statusCode;
    }

    if (typeof withExtras.status === "number") {
      next.status = withExtras.status;
    }

    if (typeof withExtras.body === "string" && withExtras.body.length > 0) {
      next.body = withExtras.body;
    }

    if (withExtras.cause) {
      next.cause = withExtras.cause;
    }

    return next;
  }

  return { error };
};

export function useAbdionVoice(context: SupportAssistantContext) {
  const [callStatus, setCallStatus] = useState<SupportCallStatus>("idle");
  const [transcript, setTranscript] = useState<SupportTranscriptLine[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientRef = useRef<AbdionClientLike | null>(null);
  const sessionRef = useRef<AbdionVoiceSessionLike | null>(null);
  const roomRef = useRef<Room | null>(null);
  const listenersRef = useRef<VoiceSessionListeners | null>(null);
  const audioElementsRef = useRef<HTMLElement[]>([]);
  const endRequestedRef = useRef(false);

  const clearAttachedAudio = useCallback(() => {
    audioElementsRef.current.forEach((element) => element.remove());
    audioElementsRef.current = [];
  }, []);

  const clearSessionListeners = useCallback(() => {
    const session = sessionRef.current;
    const listeners = listenersRef.current;

    if (session && listeners) {
      session.off("open", listeners.open);
      session.off("close", listeners.close);
      session.off("log", listeners.log);
      session.off("transcript", listeners.transcript);
      session.off("error", listeners.error);
    }

    listenersRef.current = null;
  }, []);

  const cleanup = useCallback(async () => {
    clearSessionListeners();

    if (roomRef.current) {
      try {
        await roomRef.current.disconnect();
      } catch (disconnectError) {
        console.warn("[SupportAgent] LiveKit room disconnect failed.", disconnectError);
      }
    }

    if (sessionRef.current) {
      try {
        sessionRef.current.disconnectLogs();
      } catch (disconnectLogsError) {
        console.warn("[SupportAgent] Voice log disconnect failed.", disconnectLogsError);
      }
    }

    clearAttachedAudio();
    roomRef.current = null;
    sessionRef.current = null;
    setIsMuted(false);
  }, [clearAttachedAudio, clearSessionListeners]);

  const endCall = useCallback(async () => {
    endRequestedRef.current = true;
    await cleanup();
    setCallStatus("ended");
  }, [cleanup]);

  const startCall = useCallback(async () => {
    if (callStatus === "connecting" || callStatus === "connected" || callStatus === "muted") {
      return;
    }

    setError(null);
    setTranscript([]);
    setCallStatus("connecting");
    endRequestedRef.current = false;

    try {
      const client = clientRef.current ?? (await getAbdionClient());
      clientRef.current = client;

      const roomName = createRoomName();
      const callerId = undefined;
      const profileId = context.userId || undefined;
      const identity = createIdentity(context);

      console.info("[SupportAgent][Voice] Step createVoiceSession", {
        roomName,
        callerId: callerId || null,
        profileId: profileId || null,
        identity,
      });

      const session = client.createVoiceSession({
        roomName,
        callerId,
        profileId,
      });

      const listeners: VoiceSessionListeners = {
        open: () => {
          console.info("[SupportAgent] Voice logs connected.");
        },
        close: (event) => {
          console.info("[SupportAgent] Voice logs closed.", event);
          if (!endRequestedRef.current) {
            setCallStatus("error");
            setError(SUPPORT_CALL_UNAVAILABLE_MESSAGE);
          }
        },
        log: (entry) => {
          console.info("[SupportAgent] Voice log.", entry);
        },
        transcript: (entry) => {
          if (!entry.text.trim()) return;

          setTranscript((previous) => [
            ...previous,
            {
              speaker: entry.role === "bot" ? "support" : "user",
              text: entry.text,
            },
          ]);
        },
        error: (message) => {
          console.error("[SupportAgent][Voice] Session event error", {
            message,
          });
          setCallStatus("error");
          setError(SUPPORT_CALL_UNAVAILABLE_MESSAGE);
        },
      };

      session.on("open", listeners.open);
      session.on("close", listeners.close);
      session.on("log", listeners.log);
      session.on("transcript", listeners.transcript);
      session.on("error", listeners.error);

      listenersRef.current = listeners;
      sessionRef.current = session;

      let dispatchFailed = false;

      console.info("[SupportAgent][Voice] Step dispatch() starting", {
        roomName,
      });
      try {
        await session.dispatch();
        console.info("[SupportAgent][Voice] Step dispatch() succeeded", {
          roomName,
        });
      } catch (dispatchError) {
        dispatchFailed = true;
        console.error("[SupportAgent][Voice] Step dispatch() failed", getErrorDebugDetails(dispatchError));
      }

      let joinInfo: Awaited<ReturnType<AbdionVoiceSessionLike["getJoinToken"]>>;
      console.info("[SupportAgent][Voice] Step getJoinToken(identity) starting", {
        identity,
        roomName,
      });
      try {
        joinInfo = await session.getJoinToken(identity);
        console.info("[SupportAgent][Voice] Step getJoinToken(identity) succeeded", {
          identity: joinInfo.identity,
          room: joinInfo.room,
          url: joinInfo.url,
          dispatchFailed,
        });
        if (dispatchFailed) {
          console.warn("[SupportAgent][Voice] dispatch() failed but getJoinToken(identity) succeeded", {
            room: joinInfo.room,
            url: joinInfo.url,
          });
        }
      } catch (joinTokenError) {
        console.error("[SupportAgent][Voice] Step getJoinToken(identity) failed", getErrorDebugDetails(joinTokenError));
        throw joinTokenError;
      }

      console.info("[SupportAgent][Voice] Step LiveKit Room creation", {
        roomName,
      });
      const room = new Room();
      roomRef.current = room;

      room.on(RoomEvent.Disconnected, () => {
        clearAttachedAudio();
        if (!endRequestedRef.current) {
          console.error("[SupportAgent] LiveKit room disconnected unexpectedly.");
          setCallStatus("error");
          setError(SUPPORT_CALL_UNAVAILABLE_MESSAGE);
        }
      });

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        const audio = track.attach();
        audio.autoplay = true;
        audio.style.display = "none";
        document.body.appendChild(audio);
        audioElementsRef.current.push(audio);
      });

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach().forEach((element) => {
          audioElementsRef.current = audioElementsRef.current.filter((item) => item !== element);
          element.remove();
        });
      });

      console.info("[SupportAgent][Voice] Step room.connect(info.url, info.token) starting", {
        url: joinInfo.url,
      });
      try {
        await room.connect(joinInfo.url, joinInfo.token);
        console.info("[SupportAgent][Voice] Step room.connect(info.url, info.token) succeeded", {
          url: joinInfo.url,
        });
      } catch (connectError) {
        console.error("[SupportAgent][Voice] Step room.connect(info.url, info.token) failed", {
          url: joinInfo.url,
          ...getErrorDebugDetails(connectError),
        });
        throw connectError;
      }

      console.info("[SupportAgent][Voice] Step setMicrophoneEnabled(true) starting");
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        setIsMuted(false);
        console.info("[SupportAgent][Voice] Step setMicrophoneEnabled(true) succeeded");
      } catch (microphoneError) {
        console.error("[SupportAgent][Voice] Step setMicrophoneEnabled(true) failed", getErrorDebugDetails(microphoneError));
        throw microphoneError;
      }

      console.info("[SupportAgent][Voice] Step connectLogs() starting", {
        roomName,
      });
      try {
        await session.connectLogs();
        console.info("[SupportAgent][Voice] Step connectLogs() succeeded", {
          roomName,
          dispatchFailed,
        });
      } catch (connectLogsError) {
        console.error("[SupportAgent][Voice] Step connectLogs() failed", getErrorDebugDetails(connectLogsError));
        throw connectLogsError;
      }

      setCallStatus("connected");
    } catch (startError) {
      console.error("[SupportAgent][Voice] Voice start failed", getErrorDebugDetails(startError));
      await cleanup();
      setCallStatus("error");
      setError(SUPPORT_CALL_UNAVAILABLE_MESSAGE);
    }
  }, [callStatus, cleanup, clearAttachedAudio, context]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;

    const nextMuted = !isMuted;

    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setIsMuted(nextMuted);
      setCallStatus(nextMuted ? "muted" : "connected");
    } catch (muteError) {
      console.error("[SupportAgent] LiveKit microphone toggle failed.", muteError);
      setCallStatus("error");
      setError(SUPPORT_CALL_UNAVAILABLE_MESSAGE);
    }
  }, [isMuted]);

  useEffect(() => () => {
    endRequestedRef.current = true;
    void cleanup();
  }, [cleanup]);

  return {
    callStatus,
    transcript,
    isMuted,
    error,
    startCall,
    endCall,
    toggleMute,
  };
}
