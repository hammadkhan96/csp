export interface KBChunk {
  documentId: string;
  sourceName: string;
  score: number;
  rawScore: number;
  adjustment: number;
  text: string;
  isLightRAG: boolean;
}

export interface FeedbackAck {
  signal: string;
  chunks_updated: number;
}

export interface ServerLogEntry {
  source: 'server';
  stream: 'stdout' | 'stderr';
  level: string;
  logger: string;
  room: string;
  pid: number;
  msg: string;
  ts: number;
}

export interface BotLogEntry {
  source: 'bot';
  stream: 'stdout' | 'stderr';
  level: string;
  logger: string;
  room: string;
  pid: number;
  msg: string;
  ts: number;
}

export type LogEntry = ServerLogEntry | BotLogEntry;

export interface TranscriptEntry {
  role: 'user' | 'bot';
  text: string;
  ts_ms: number;
}

export interface JoinTokenInfo {
  token: string;
  url: string;
  room: string;
  identity: string;
}

export interface AdbionClientOptions {
  baseUrl: string;
  token: string;
  refreshToken?: () => Promise<string>;
}

export interface ChatSessionOptions {
  profileId?: string;
  kbMode?: string;
}

export interface VoiceSessionOptions {
  roomName: string;
  profileId?: string;
  callerId?: string;
}

export interface ChatEventMap {
  kb_chunks: KBChunk[];
  token: string;
  done: string;
  error: string;
  feedback_ack: FeedbackAck;
  open: void;
  close: CloseEvent;
}

export interface VoiceEventMap {
  transcript: TranscriptEntry;
  log: LogEntry;
  error: string;
  open: void;
  close: CloseEvent;
}
