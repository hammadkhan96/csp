import { TypedEmitter } from './emitter.js';
import { toWsUrl } from './utils.js';
import type { ChatEventMap, ChatSessionOptions, KBChunk, FeedbackAck } from './types.js';

export class ChatSession extends TypedEmitter<ChatEventMap> {
  private _ws: WebSocket | null = null;
  private _connected = false;

  constructor(
    private readonly _baseUrl: string,
    private readonly _getToken: () => string,
    private readonly _opts: ChatSessionOptions = {},
  ) {
    super();
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const params = new URLSearchParams({ token: this._getToken() });
      if (this._opts.profileId) params.set('profile_id', this._opts.profileId);

      const url = `${toWsUrl(this._baseUrl)}/ws/chat?${params}`;
      const ws = new WebSocket(url);
      this._ws = ws;

      ws.onopen = () => {
        this._connected = true;
        this.emit('open', undefined as void);
        resolve();
      };

      ws.onerror = () => {
        reject(new Error('WebSocket connection failed'));
      };

      ws.onclose = (ev) => {
        this._connected = false;
        this.emit('close', ev);
      };

      ws.onmessage = (ev) => {
        this._handleMessage(ev.data as string);
      };
    });
  }

  send(text: string, kbMode?: string): void {
    if (!this._connected || !this._ws) throw new Error('ChatSession not connected');
    this._ws.send(
      JSON.stringify({ type: 'message', text, kb_mode: kbMode ?? this._opts.kbMode }),
    );
  }

  sendFeedback(signal: string): void {
    if (!this._connected || !this._ws) throw new Error('ChatSession not connected');
    this._ws.send(JSON.stringify({ type: 'feedback', signal }));
  }

  disconnect(): void {
    this._ws?.close(1000);
  }

  private _handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'kb_chunks':
        this.emit('kb_chunks', msg.chunks as KBChunk[]);
        break;
      case 'token':
        this.emit('token', msg.text as string);
        break;
      case 'done':
        this.emit('done', msg.text as string);
        break;
      case 'feedback_ack':
        this.emit('feedback_ack', msg as unknown as FeedbackAck);
        break;
      case 'error':
        this.emit('error', msg.message as string);
        break;
    }
  }
}
