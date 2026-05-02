import type { VoiceSessionSummary } from "@/lib/voice-assistant";

type PostCallSummaryProps = {
  summary: VoiceSessionSummary | null;
};

export default function PostCallSummary({ summary }: PostCallSummaryProps) {
  if (!summary) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-white/70 px-4 py-5 text-sm text-muted-foreground">
        The call summary will appear here after the conversation ends.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-muted/20 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Summary</p>
      <div className="mt-3 space-y-3 text-sm">
        {summary.userType ? (
          <div>
            <p className="text-xs text-muted-foreground">User Type</p>
            <p className="font-medium text-foreground">{summary.userType}</p>
          </div>
        ) : null}
        <div>
          <p className="text-xs text-muted-foreground">Detected Intent</p>
          <p className="font-medium text-foreground">{summary.detectedIntent.replace(/_/g, " ")}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Action Taken</p>
          <p className="font-medium text-foreground">{summary.actionTaken.replace(/_/g, " ")}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Outcome</p>
          <p className="font-medium text-foreground">{summary.outcome.replace(/_/g, " ")}</p>
        </div>
        {summary.referenceNumber ? (
          <div>
            <p className="text-xs text-muted-foreground">Reference Number</p>
            <p className="font-mono font-medium text-foreground">{summary.referenceNumber}</p>
          </div>
        ) : null}
        <div>
          <p className="text-xs text-muted-foreground">Notes</p>
          <p className="text-foreground">{summary.summary}</p>
        </div>
      </div>
    </div>
  );
}
