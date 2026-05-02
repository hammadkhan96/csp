import { useEffect } from "react";
import { Mic } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useVoiceAssistant } from "@/hooks/useVoiceAssistant";
import CallStatus from "@/components/voice/CallStatus";
import CallControls from "@/components/voice/CallControls";
import PostCallSummary from "@/components/voice/PostCallSummary";

type VoiceCallModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPage: string;
  userRole: string;
};

export default function VoiceCallModal({ open, onOpenChange, currentPage, userRole }: VoiceCallModalProps) {
  const voice = useVoiceAssistant({ currentPage, userRole });

  useEffect(() => {
    if (!open && !voice.hasActiveSession && (voice.status === "completed" || voice.status === "error")) {
      voice.resetSession();
    }
  }, [open, voice]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && voice.hasActiveSession) {
      void voice.endSession();
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden border-border p-0">
        <div className="border-b border-border bg-muted/30 px-6 py-5">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-3 text-xl">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-purple/10 text-brand-purple">
                <Mic className="h-5 w-5" />
              </span>
              Talk to Support
            </DialogTitle>
            <DialogDescription className="pt-1 text-sm">
              Speak with our support team for service guidance, sales inquiries, or issue reporting.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="grid gap-0 lg:grid-cols-[1.45fr_0.95fr]">
          <div className="min-h-[460px] border-b border-border bg-[linear-gradient(180deg,rgba(255,255,255,0.86)_0%,rgba(246,248,252,0.96)_100%)] lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between px-6 py-4">
              <div>
                <p className="text-sm font-semibold text-foreground">Conversation</p>
                <p className="text-xs text-muted-foreground">
                  You can speak normally. Our support team will assist you and log your request if needed.
                </p>
              </div>
              <CallStatus status={voice.status} />
            </div>

            <ScrollArea className="h-[360px] px-6 pb-6">
              <div className="space-y-3">
                {voice.transcript.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border bg-white/80 px-4 py-5 text-sm text-muted-foreground">
                    Start talking to see conversation snippets and the action trail here.
                  </div>
                ) : (
                  voice.transcript.map((entry) => (
                    <div key={entry.id} className={cn("flex", entry.role === "user" ? "justify-end" : "justify-start")}>
                      <div
                        className={cn(
                          "max-w-[86%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm",
                          entry.role === "user"
                            ? "bg-brand-purple text-white"
                            : "border border-border/70 bg-white text-foreground",
                          entry.live && "ring-1 ring-brand-purple/20",
                        )}
                      >
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] opacity-70">
                          {entry.role === "user" ? "You" : "Support Agent"}
                        </div>
                        <p>{entry.content}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="flex min-h-[460px] flex-col bg-background">
            <div className="border-b border-border px-6 py-4">
              <p className="text-sm font-semibold text-foreground">Call Summary</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Our support team will capture leads, create tickets, or request callbacks only when appropriate.
              </p>
            </div>

            <div className="flex-1 space-y-4 px-6 py-5">
              <PostCallSummary summary={voice.summary} />

              {voice.error ? (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {voice.error}
                </div>
              ) : null}

              {voice.notice ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  {voice.notice}
                </div>
              ) : null}

              {!voice.supported ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  This browser does not support microphone calling.
                </div>
              ) : null}
            </div>

            <div className="border-t border-border px-6 py-4">
              <CallControls
                supported={voice.supported}
                status={voice.status}
                hasActiveSession={voice.hasActiveSession}
                isMuted={voice.isMuted}
                onStart={() => void voice.startSession()}
                onEnd={() => void voice.endSession()}
                onRetry={() => void voice.retrySession()}
                onReset={voice.resetSession}
                onToggleMute={voice.toggleMute}
              />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
