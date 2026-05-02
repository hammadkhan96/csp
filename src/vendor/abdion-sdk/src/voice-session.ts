import { TypedEmitter } from './emitter.js';
import { toWsUrl, apiFetch } from './utils.js';
import type { VoiceEventMap, VoiceSessionOptions, JoinTokenInfo, LogEntry, TranscriptEntry } from './types.js';

export class VoiceSession extends TypedEmitter<VoiceEventMap> {
  private _ws: WebSocket | null = null;

  constructor(
    private readonly _baseUrl: string,
    private readonly _getToken: () => string,
    private readonly _opts: VoiceSessionOptions,
  ) {
    super();
  }

  getJoinToken(identity?: string): Promise<JoinTokenInfo> {
    const params = new URLSearchParams({ room: this._opts.roomName });
    if (identity) params.set('identity', identity);
    return apiFetch<JoinTokenInfo>(
      this._baseUrl,
      `/join-token?${params}`,
      this._getToken(),
    );
  }

  dispatch(config?: Record<string, unknown>): Promise<unknown> {
    const body: Record<string, unknown> = { room_name: this._opts.roomName };
    if (this._opts.callerId) body.caller_id = this._opts.callerId;
    if (this._opts.profileId) body.profile_id = this._opts.profileId;
    if (config) body.config = config;

    return apiFetch<unknown>(this._baseUrl, '/on-call', this._getToken(), {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  connectLogs(): Promise<void> {
    return new Promise((resolve, reject) => {
      const params = new URLSearchParams({ token: this._getToken(), room: this._opts.roomName });
      const url = `${toWsUrl(this._baseUrl)}/ws/logs?${params}`;
      const ws = new WebSocket(url);
      this._ws = ws;

      ws.onopen = () => {
        this.emit('open', undefined as void);
        resolve();
      };

      ws.onerror = () => {
        reject(new Error('Log WebSocket connection failed'));
      };

      ws.onclose = (ev) => {
        this.emit('close', ev);
      };

      ws.onmessage = (ev) => {
        this._handleLogMessage(ev.data as string);
      };
    });
  }

  disconnectLogs(): void {
    this._ws?.close(1000);
  }

  private _handleLogMessage(raw: string): void {
    let entry: LogEntry;
    try {
      entry = JSON.parse(raw) as LogEntry;
    } catch {
      return;
    }

    // Client-side room filter: drop bot logs that belong to a different room.
    // Server logs have no room field and always pass through.
    if (entry.source === 'bot' && entry.room !== this._opts.roomName) {
      return;
    }

    this.emit('log', entry);

    if (entry.source === 'bot' && entry.stream === 'stdout') {
      try {
        const parsed = JSON.parse(entry.msg) as { type?: string; role?: string; text?: string; ts_ms?: number };
        if (parsed.type === 'transcript') {
          const transcript: TranscriptEntry = {
            role: parsed.role === 'assistant' ? 'bot' : (parsed.role as 'user' | 'bot'),
            text: parsed.text ?? '',
            ts_ms: parsed.ts_ms ?? Date.now(),
          };
          this.emit('transcript', transcript);
        }
      } catch {
        // not a transcript line
      }
    }
  }
}
