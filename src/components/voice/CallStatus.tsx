import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { VoiceAssistantStatus } from "@/lib/voice-assistant";
import { CheckCircle2, Loader2, Mic, PhoneCall, Sparkles, Volume2, Waves, XCircle } from "lucide-react";

const STATUS_LABELS: Record<VoiceAssistantStatus, string> = {
  idle: "Ready",
  connecting: "Connecting",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Speaking",
  creating_request: "Logging Request",
  completed: "Completed",
  error: "Error",
};

const STATUS_STYLES: Record<VoiceAssistantStatus, string> = {
  idle: "bg-muted text-muted-foreground",
  connecting: "bg-blue-50 text-blue-700 border-blue-200",
  listening: "bg-emerald-50 text-emerald-700 border-emerald-200",
  thinking: "bg-amber-50 text-amber-700 border-amber-200",
  speaking: "bg-violet-50 text-violet-700 border-violet-200",
  creating_request: "bg-orange-50 text-orange-700 border-orange-200",
  completed: "bg-green-50 text-green-700 border-green-200",
  error: "bg-red-50 text-red-700 border-red-200",
};

const STATUS_ICONS = {
  idle: Mic,
  connecting: Loader2,
  listening: Waves,
  thinking: Sparkles,
  speaking: Volume2,
  creating_request: PhoneCall,
  completed: CheckCircle2,
  error: XCircle,
} as const;

type CallStatusProps = {
  status: VoiceAssistantStatus;
};

export default function CallStatus({ status }: CallStatusProps) {
  const Icon = STATUS_ICONS[status];

  return (
    <Badge variant="outline" className={cn("gap-2 rounded-full border", STATUS_STYLES[status])}>
      <Icon className={cn("h-3.5 w-3.5", status === "connecting" && "animate-spin")} />
      {STATUS_LABELS[status]}
    </Badge>
  );
}
