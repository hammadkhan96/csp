import { Loader2, Mic, MicOff, PhoneOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { VoiceAssistantStatus } from "@/lib/voice-assistant";

type CallControlsProps = {
  supported: boolean;
  status: VoiceAssistantStatus;
  hasActiveSession: boolean;
  isMuted: boolean;
  onStart: () => void;
  onEnd: () => void;
  onRetry: () => void;
  onReset: () => void;
  onToggleMute: () => void;
};

export default function CallControls({
  supported,
  status,
  hasActiveSession,
  isMuted,
  onStart,
  onEnd,
  onRetry,
  onReset,
  onToggleMute,
}: CallControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {hasActiveSession ? (
        <>
          <Button type="button" variant="outline" onClick={onToggleMute}>
            {isMuted ? <Mic className="mr-2 h-4 w-4" /> : <MicOff className="mr-2 h-4 w-4" />}
            {isMuted ? "Unmute" : "Mute"}
          </Button>
          <Button type="button" variant="outline" onClick={onEnd}>
            <PhoneOff className="mr-2 h-4 w-4" />
            End Call
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" onClick={onReset}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Reset
        </Button>
      )}

      {!hasActiveSession && status === "error" ? (
        <Button type="button" variant="outline" onClick={onRetry}>
          Reconnect
        </Button>
      ) : null}

      {!hasActiveSession ? (
        <Button
          type="button"
          onClick={onStart}
          disabled={!supported || status === "connecting"}
          className="bg-brand-purple text-white hover:bg-brand-purple/90"
        >
          {status === "connecting" ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Connecting...
            </>
          ) : (
            <>
              <Mic className="mr-2 h-4 w-4" />
              Talk to Support
            </>
          )}
        </Button>
      ) : null}
    </div>
  );
}
