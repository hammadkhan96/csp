import { ChatSession } from './chat-session.js';
import { VoiceSession } from './voice-session.js';
import type { AdbionClientOptions, ChatSessionOptions, VoiceSessionOptions } from './types.js';

export class AdbionClient {
  private _token: string;
  private _baseUrl: string;
  private _refreshToken?: () => Promise<string>;

  constructor(opts: AdbionClientOptions) {
    this._token = opts.token;
    this._baseUrl = opts.baseUrl.replace(/\/$/, '');
    this._refreshToken = opts.refreshToken;
  }

  setToken(token: string): void {
    this._token = token;
  }

  async refreshToken(): Promise<void> {
    if (!this._refreshToken) throw new Error('No refreshToken function provided');
    this._token = await this._refreshToken();
  }

  createChatSession(opts?: ChatSessionOptions): ChatSession {
    return new ChatSession(this._baseUrl, () => this._token, opts ?? {});
  }

  createVoiceSession(opts: VoiceSessionOptions): VoiceSession {
    return new VoiceSession(this._baseUrl, () => this._token, opts);
  }
}
