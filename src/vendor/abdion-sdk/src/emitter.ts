type Listener<T> = (payload: T) => void;

export class TypedEmitter<TMap extends Record<string, any>> {
  private _listeners = new Map<string, Set<Listener<unknown>>>();

  on<K extends keyof TMap>(event: K, listener: Listener<TMap[K]>): this {
    const key = event as string;
    if (!this._listeners.has(key)) this._listeners.set(key, new Set());
    this._listeners.get(key)!.add(listener as Listener<unknown>);
    return this;
  }

  off<K extends keyof TMap>(event: K, listener: Listener<TMap[K]>): this {
    this._listeners.get(event as string)?.delete(listener as Listener<unknown>);
    return this;
  }

  once<K extends keyof TMap>(event: K, listener: Listener<TMap[K]>): this {
    const wrapper: Listener<TMap[K]> = (payload) => {
      this.off(event, wrapper);
      listener(payload);
    };
    return this.on(event, wrapper);
  }

  protected emit<K extends keyof TMap>(event: K, payload: TMap[K]): void {
    const set = this._listeners.get(event as string);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(payload);
      } catch {
        // swallow to prevent socket loop crash
      }
    }
  }
}
