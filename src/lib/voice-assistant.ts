export type VoiceAssistantStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "creating_request"
  | "completed"
  | "error";

export type VoiceTranscriptTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  live?: boolean;
};

export type VoiceSessionSummary = {
  userType?: string;
  detectedIntent: string;
  actionTaken: string;
  outcome: "lead_created" | "ticket_created" | "callback_requested" | "info_only" | string;
  referenceNumber: string | null;
  status: string;
  summary: string;
};

export type VoiceBootstrapResponse = {
  ok: boolean;
  config: {
    provider: string;
    publicKey: string;
    assistant: Record<string, unknown>;
  };
  callLog: {
    id: string;
    status: string;
  };
};

export type VoiceActionResponse = {
  [key: string]: unknown;
};

export type VoiceCompleteResponse = {
  success: boolean;
  summary: VoiceSessionSummary;
};
