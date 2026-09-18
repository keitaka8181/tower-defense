/**
 * 型付きの発行購読。敵撃破・ウェーブ開始などの通知経路。
 * エンティティ間の直接参照を避けるための唯一の連絡路として、各システムはこれ経由で通知しあう。
 */

type Listener<TPayload> = (payload: TPayload) => void;

export class EventBus<TEvents extends Record<string, unknown>> {
  private readonly listeners = new Map<keyof TEvents, Set<Listener<unknown>>>();

  /**
   * 購読を登録する。戻り値の関数を呼ぶと解除できる
   * （シーン破棄時に `exit()` から呼び出す想定）。
   */
  on<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => this.off(event, listener);
  }

  off<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<unknown>);
  }

  /**
   * 購読者を同期的に呼び出す。呼び出し中に購読者が自身を解除しても、
   * Set のイテレーションは仕様上安全に扱えるため例外は起きない。
   */
  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    for (const listener of set) {
      (listener as Listener<TEvents[K]>)(payload);
    }
  }
}
