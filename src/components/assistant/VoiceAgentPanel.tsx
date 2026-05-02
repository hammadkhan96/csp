import { useMemo } from "react";
import { Loader2, Mic, MicOff, PhoneOff, PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { SupportAssistantContext } from "@/services/abdionClient";
import { useAbdionVoice } from "@/hooks/useAbdionVoice";

type VoiceAgentPanelProps = {
  context: SupportAssistantContext;
  isActive: boolean;
};

const STATUS_COPY: Record<string, string> = {
  idle: "Ready to connect",
  connecting: "Connecting you to support...",
  connected: "You are connected",
  muted: "You are connected",
  ended: "Call ended",
  error: "Call ended",
};

export default function VoiceAgentPanel({ context }: VoiceAgentPanelProps) {
  const { callStatus, transcript, isMuted, error, startCall, endCall, toggleMute } = useAbdionVoice(context);

  const canStart = callStatus === "idle" || callStatus === "ended" || callStatus === "error";
  const canEnd = callStatus === "connecting" || callStatus === "connected" || callStatus === "muted";
  const canMute = callStatus === "connected" || callStatus === "muted";

  const transcriptLines = useMemo(() => transcript.filter((entry) => entry.text.trim().length > 0), [transcript]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Voice Support</p>
            <p className="mt-1 text-sm text-muted-foreground">{STATUS_COPY[callStatus]}</p>
          </div>
          {callStatus === "connecting" ? (
            <Loader2 className="h-4 w-4 animate-spin text-brand-purple" />
          ) : (
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold",
                callStatus === "connected" || callStatus === "muted"
                  ? "bg-emerald-50 text-emerald-700"
                  : callStatus === "ended"
                    ? "bg-slate-100 text-slate-700"
                    : callStatus === "error"
                      ? "bg-red-50 text-red-700"
                      : "bg-muted text-muted-foreground",
              )}
            >
              {callStatus === "muted" ? "Muted" : STATUS_COPY[callStatus]}
            </span>
          )}
        </div>
      </div>

      <ScrollArea className="flex-1 px-5 py-5">
        <div className="space-y-4">
          {transcriptLines.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-white/80 px-5 py-6 text-sm text-muted-foreground shadow-sm">
              Start a call to view your conversation here.
            </div>
          ) : (
            transcriptLines.map((entry, index) => (
              <div
                key={`${entry.speaker}-${index}`}
                className={cn("flex", entry.speaker === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-3xl px-4 py-3 text-sm leading-6 shadow-sm",
                    entry.speaker === "user"
                      ? "bg-brand-purple text-white"
                      : "border border-border/70 bg-white text-foreground",
                  )}
                >
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] opacity-70">
                    {entry.speaker === "user" ? "You" : "Support"}
                  </div>
                  <p>{entry.text}</p>
                </div>
              </div>
            ))
          )}

          {error ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}
        </div>
      </ScrollArea>

      <div className="border-t border-border bg-background px-5 py-4">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => toggleMute()}
            disabled={!canMute}
          >
            {isMuted ? <Mic className="mr-2 h-4 w-4" /> : <MicOff className="mr-2 h-4 w-4" />}
            {isMuted ? "Unmute" : "Mute"}
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => endCall()}
            disabled={!canEnd}
          >
            <PhoneOff className="mr-2 h-4 w-4" />
            End Call
          </Button>

          <Button
            type="button"
            onClick={() => startCall()}
            disabled={!canStart}
            className="bg-brand-purple text-white hover:bg-brand-purple/90"
          >
            {callStatus === "connecting" ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Connecting...
              </>
            ) : (
              <>
                <PhoneOutgoing className="mr-2 h-4 w-4" />
                Start Call
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
